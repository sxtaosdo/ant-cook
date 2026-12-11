import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { GmTestProfile } from '../../../assets/Colony/scripts/testing/gmTestProfile.ts';
import { PlayerProgress } from '../../../assets/Colony/scripts/application/playerProgress.ts';
import { themeForLevel } from '../../../assets/Colony/scripts/application/operationalLevels.ts';
import { successReceiptRoute, swallowMkInterrupt } from '../../../assets/Colony/popups/resultPopupNav.ts';
import { GM_PREFERENCES_KEY, GmPreferences } from '../../../assets/Colony/scripts/application/userSettings.ts';
import { leaderboardTestConfig, socialTestConfig } from '../support/leaderboardTestConfig.ts';

function compile(file, modules) {
  const exports = {};
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(compiled, { exports, require: name => modules[name] ?? {}, Date, performance });
  return exports;
}
function fixture(mode = 'main', development = true, cleared = 0) {
  let writes = 0, page = null;
  const values = new Map(), calls = [], preferences = new Map();
  const save = { allowDeveloperWrites: development, read: key => values.get(key) ?? null, write: (key, value) => { writes++; values.set(key, value); } };
  const clock = { now: () => Date.now() };
  const original = new PlayerProgress(save, clock, leaderboardTestConfig, socialTestConfig);
  for (let level = 1; level <= cleared; level++) original.settleRound(original.startRound(level).id, 'SUCCESS', 1);
  const realAds = { hasPendingReward: () => false, isShowing: () => false, dispose: () => { calls.push('dispose-formal'); } };
  const ctx = { progress: original, ads: realAds, leaderboardConfig: leaderboardTestConfig, socialConfig: socialTestConfig,
    destroyed: false, progressPopup: null, app: { error: null }, round: { levelId: 7, mode }, play: { snapshot: () => ({ level: 7, result: 'PLAYING' }) },
    developerStorage: { getItem: key => preferences.get(key) ?? null, setItem: (key, value) => preferences.set(key, value) },
    syncGmShortcut: () => {} };
  const makePage = () => ({ showResultPreview: async success => { calls.push(success ? 'success' : 'fail'); },
    refreshBoostBalance: () => { calls.push('boost-refresh'); }, stopGmAutoSelection: () => { calls.push('stop-auto'); },
    resumeArmedGmAuto: () => { calls.push('resume-auto'); }, refreshLevelInfo: () => { calls.push('level-info-refresh'); } });
  page = makePage();
  const PlayState = { current: () => page,
    goHome: async context => { calls.push('home'); page = null; context.round = null; },
    enterLevel: async (context, levelId, developer) => {
      assert.equal(Boolean(developer), context.progress === original && !context.gm?.autoNeedsIsolation);
      context.round = developer?.kind === 'isolated' ? developer.startRound(levelId) : developer?.kind === 'live'
        ? context.progress.startDeveloperRound(levelId) : context.gm?.startArmedIsolatedRound(levelId, 'main') ?? context.progress.startRound(levelId);
      calls.push(`level:${levelId}`); page = makePage();
    },
    enterDaily: async context => {
      const level = context.progress.dailyChallengeIndex() + 1;
      context.round = context.gm?.startArmedIsolatedRound(level, 'daily') ?? { mode: 'daily', levelId: 7 };
      assert.notEqual(context.progress, original); calls.push('daily'); page = makePage();
    } };
  const { GmTestSession } = compile('../../../assets/Colony/scripts/testing/gmTestSession.ts', {
    'cc/env': { DEBUG: development, PREVIEW: false }, '../presentation/pageStates/playState': { PlayState }, './gmTestProfile': { GmTestProfile },
    '../application/userSettings': { GmPreferences },
    '../application/rewardedAds': { RewardedAds: class { hasPendingReward() { return false; } isShowing() { return false; } dispose() { calls.push('dispose'); } } },
  });
  const baseline = JSON.stringify(original.snapshot()), saved = writes;
  return { gm: new GmTestSession(ctx), ctx, original, realAds, calls, PlayState, preferences,
    reload: () => new PlayerProgress(save, clock, leaderboardTestConfig, socialTestConfig), reloadGm: () => new GmTestSession(ctx),
    unchanged: () => { assert.equal(JSON.stringify(original.snapshot()), baseline); assert.equal(writes, saved); } };
}

test('first GM victory preview rebuilds the captured level only after swapping the save owner; exit restores it', async () => {
  const f = fixture();
  await f.gm.enter(); await f.gm.run('success', 7);
  assert.deepEqual(f.calls, ['home', 'level:7', 'success']);
  await f.gm.run('diamonds'); await f.gm.run('speed'); await f.gm.run('next', 7);
  assert.equal(f.ctx.round.levelId, 8); f.unchanged();
  await f.gm.exit();
  assert.equal(f.ctx.progress, f.original); assert.equal(f.ctx.ads, f.realAds); assert.equal(f.gm.active, false); f.unchanged();
});
test('all four GM choices reload without restoring the test save or an active runner', async () => {
  const f = fixture();
  assert.equal(f.gm.levelInfoVisible, false); assert.equal(f.gm.isolated, false);
  assert.equal(f.gm.autoEnabled, false); assert.equal(f.gm.weekendPreview, false);
  assert.equal(f.preferences.size, 0, 'no writes merely by opening GM');
  f.gm.toggleLevelInfo(); assert.equal(f.gm.levelInfoVisible, true);
  assert.equal(f.gm.isolated, false); assert.equal(f.gm.active, false);
  f.gm.selectSave(true);
  assert.deepEqual(f.calls, []); f.unchanged();
  await f.gm.enter(); f.gm.toggleAuto(); f.gm.toggleWeekendPreview();
  const restored = f.reloadGm();
  assert.equal(restored.isolated, true); assert.equal(restored.levelInfoVisible, true);
  assert.equal(restored.active, false); assert.equal(restored.autoEnabled, true);
  assert.equal(restored.weekendPreview, true);
  await f.gm.exit(); assert.equal(f.gm.weekendPreview, true, 'leaving the test save does not overwrite local switches');
  restored.toggleLevelInfo(); restored.selectSave(false); restored.toggleAuto(); restored.toggleWeekendPreview();
  const disabled = f.reloadGm();
  assert.equal(disabled.isolated, false); assert.equal(disabled.levelInfoVisible, false);
  assert.equal(disabled.autoEnabled, false); assert.equal(disabled.weekendPreview, false);
  f.unchanged();
  const release = fixture('main', false);
  release.preferences.set(GM_PREFERENCES_KEY, '{"isolated":true,"levelInfoVisible":true,"autoEnabled":true,"weekendPreview":true}');
  const unavailable = release.reloadGm();
  assert.deepEqual([unavailable.isolated, unavailable.levelInfoVisible, unavailable.autoEnabled, unavailable.weekendPreview], [false, false, false, false]);
  assert.throws(() => release.gm.toggleLevelInfo(), /仅在开发与Preview/);
});

test('first isolated next and specified-level commands load only their destination', async () => {
  const next = fixture(); next.gm.selectSave(true);
  assert.equal(next.gm.isolated, true);
  await next.gm.run('next');
  assert.deepEqual(next.calls, ['level:8']);
  assert.equal(next.ctx.round.levelId, 8);
  assert.equal(Object.keys(next.ctx.progress.snapshot().rounds).length, 1);
  next.unchanged();
  const level = fixture('daily'); level.gm.selectSave(true);
  await level.gm.run('level', 13);
  assert.deepEqual(level.calls, ['level:13']);
  assert.equal(level.ctx.round.mode, 'main');
  level.unchanged();
});

function gmPresentation(f, section = 'gm') {
  const { ProgressPresentation } = compile('../../../assets/Colony/scripts/presentation/progressPresentation.ts', {
    '../application/playerProgress': { MAIN_LEVEL_COUNT: 60 }, './pageStates/playState': { PlayState: f.PlayState },
    '../../popups/resultPopupNav': { swallowMkInterrupt: async promise => promise },
  });
  ProgressPresentation.open = async (_context, next) => { f.calls.push(`popup:${next}`); };
  f.ctx.gm = f.gm;
  return new ProgressPresentation(f.ctx, section);
}

test('GM auto is a session checkbox even on Home; armed entry alone creates the private round and disabling stops the page runner', async () => {
  const f = fixture(); f.gm.selectSave(true);
  f.ctx.round = null;
  const view = gmPresentation(f);
  const status = [];
  f.ctx.syncGmShortcut = () => status.push(f.gm.autoEnabled);
  const autoSwitch = () => view.read().rows.find(row => row.action === 'gm-auto').toggle;
  assert.equal(autoSwitch(), false);
  assert.ok(!view.read().rows.some(row => row.action === 'gm:auto'));
  assert.equal(f.gm.startArmedIsolatedRound(1, 'main'), undefined);
  await view.act('gm-auto');
  assert.equal(autoSwitch(), true);
  assert.equal(f.gm.active, false); f.unchanged();
  assert.equal(f.gm.startArmedIsolatedRound(1, 'main').levelId, 1);
  assert.equal(f.gm.active, true); f.unchanged();
  assert.equal(f.gm.startArmedIsolatedRound(2, 'main'), undefined, 'ordinary continuation uses the existing isolated owner');
  await f.gm.exit();
  assert.equal(f.gm.autoEnabled, true, 'returning Home and restoring the save do not uncheck the toggle');
  assert.throws(() => f.gm.startArmedIsolatedRound(1, 'daily'), /第10关后开放/);
  assert.equal(f.ctx.progress, f.original, 'a failed private entry does not switch save owners');
  const daily = fixture('daily', true, 10);
  daily.gm.selectSave(true); daily.gm.toggleAuto();
  const dailyLevel = daily.original.dailyChallengeIndex() + 1;
  assert.equal(daily.gm.startArmedIsolatedRound(dailyLevel, 'daily').mode, 'daily'); daily.unchanged();
  await view.act('gm-auto');
  assert.equal(f.gm.autoEnabled, false); assert.deepEqual(status, [true, false]); f.unchanged();
  const live = fixture(); live.ctx.round = null; const liveView = gmPresentation(live); live.gm.selectSave(false);
  await liveView.act('gm-auto'); assert.equal(live.gm.startArmedIsolatedRound(7, 'main'), undefined);
  await liveView.act('gm-auto'); assert.deepEqual(live.calls, ['stop-auto']); live.unchanged();
  const release = fixture('main', false); assert.equal(release.gm.autoEnabled, false);
  assert.throws(() => release.gm.toggleAuto(), /仅在开发与Preview/);
});

test('checking GM auto closes the popup and immediately re-enters the same main or daily board in an isolated save', async () => {
  for (const mode of ['main', 'daily']) {
    const f = fixture(mode, true, mode === 'daily' ? 10 : 0), view = gmPresentation(f);
    f.gm.selectSave(true);
    if (mode === 'daily') f.ctx.round.levelId = f.original.dailyChallengeIndex() + 1;
    const round = f.ctx.round;
    const control = { close: () => { assert.equal(f.ctx.progress, f.original); f.calls.push('close'); } };
    f.ctx.progressPopup = view.control = control;
    assert.equal(await view.act('gm-auto'), '');
    assert.deepEqual(f.calls, ['close', mode === 'main' ? 'level:7' : 'daily']);
    assert.equal(f.ctx.progressPopup, null);
    assert.notEqual(f.ctx.round, round);
    assert.equal(f.ctx.round.mode, mode); assert.equal(f.ctx.round.levelId, round.levelId);
    assert.ok(f.gm.active && f.gm.autoEnabled); f.unchanged();
  }
});

test('checking GM auto on the selected save closes the popup and resumes the current board without resetting it', async () => {
  for (const isolated of [false, true]) {
    const f = fixture(), view = gmPresentation(f);
    if (isolated) { f.gm.selectSave(true); await f.gm.run('level', 7); }
    f.calls.length = 0;
    const round = f.ctx.round, owner = f.ctx.progress;
    f.ctx.progressPopup = view.control = { close: () => { f.calls.push('close'); } };
    await view.act('gm-auto');
    assert.deepEqual(f.calls, ['close', 'resume-auto']); assert.equal(f.ctx.round, round);
    assert.equal(f.ctx.progress, owner); assert.equal(f.ctx.progressPopup, null); f.unchanged();
  }
});

test('a stale GM popup close does not restart or resume a different round', async () => {
  const f = fixture(), view = gmPresentation(f); f.gm.selectSave(true);
  f.ctx.progressPopup = view.control = { close: () => { f.ctx.round = { ...f.ctx.round, levelId: 8 }; } };
  await view.act('gm-auto');
  assert.deepEqual(f.calls, []); assert.equal(f.ctx.round.levelId, 8); assert.equal(f.gm.active, false); f.unchanged();
});

test('GM grid opens on the current main round, backs out without writing, and jumps only after choosing a valid number', async () => {
  const f = fixture(); f.gm.selectSave(true);
  const view = gmPresentation(f);
  assert.equal(await view.act('gm-level:40'), '请先打开选关列表');
  await view.act('gm:level');
  assert.deepEqual({ ...view.read().gmLevelPicker }, { current: 7, count: 60 });
  assert.equal(await view.act('gm-level:61'), '关卡不存在');
  await view.act('back'); assert.equal(view.read().layout, 'gm');
  assert.deepEqual(f.calls, []); f.unchanged();
  await view.act('gm:level'); await view.act('gm-level:40');
  assert.deepEqual(f.calls, ['level:40']); assert.equal(f.gm.active, true); f.unchanged();
});

test('GM projects four stateful switches as list rows while one-shot commands remain buttons', async () => {
  const f = fixture(), view = gmPresentation(f);
  const states = () => Object.fromEntries(view.read().rows.filter(row => row.toggle !== undefined).map(row => [row.action, row.toggle]));
  assert.equal(view.read().rows[0].action, 'gm-save');
  assert.deepEqual(states(), { 'gm-save': false, 'gm-auto': false, 'gm-level-info': false, 'gm-weekend-preview': false });
  assert.equal(view.read().rows.find(row => row.action === 'gm:level').button, '选关');
  await view.act('gm-weekend-preview'); await view.act('gm-level-info');
  assert.deepEqual(states(), { 'gm-save': false, 'gm-auto': false, 'gm-level-info': true, 'gm-weekend-preview': true });
  assert.deepEqual(f.calls, ['level-info-refresh']); f.unchanged();
});

test('GM save toggle is immediate in both directions and exiting an active isolated save restores Home', async () => {
  const f = fixture();
  const view = gmPresentation(f);
  const isolated = () => view.read().rows.find(row => row.action === 'gm-save').toggle;
  assert.equal(view.read().layout, 'gm'); assert.equal(isolated(), false);
  assert.match(view.read().summary, /写入正式档/); f.unchanged();
  await view.act('gm-save');
  assert.equal(isolated(), true); assert.equal(view.read().summary, ''); f.unchanged();
  assert.equal(f.reloadGm().isolated, true);
  await view.act('gm-save'); assert.equal(f.reloadGm().isolated, false);
  await view.act('gm-save');
  await f.gm.run('level', 32); await f.gm.run('coins');
  await view.act('gm-save');
  assert.equal(f.ctx.progress, f.original); assert.equal(f.gm.active, false);
  assert.equal(isolated(), false); assert.equal(f.ctx.round, null);
  assert.equal(f.reloadGm().isolated, false);
  assert.deepEqual(f.calls, ['level:32', 'home', 'dispose', 'home', 'popup:gm']); f.unchanged();
});

test('GM cache reset needs confirmation; old exit command is not offered and cancellation does not switch owners', async () => {
  const f = fixture(), view = gmPresentation(f);
  f.ctx.resetLocalPlayerCache = () => { throw Error('unconfirmed clear'); };
  assert.ok(view.read().rows.some(row => row.action === 'gm-clear-cache'));
  assert.ok(!view.read().rows.some(row => row.action === 'gm:exit'));
  await view.act('gm-confirm-cache');
  await view.act('gm-clear-cache');
  assert.equal(view.read().layout, 'confirm');
  assert.match(view.read().rows[0].title, /正式存档.*无法撤销/);
  await view.act('back');
  assert.equal(view.read().layout, 'gm');
  await view.act('gm-clear-cache'); await view.act('section:gm');
  assert.equal(view.read().layout, 'gm');
  assert.deepEqual(f.calls, []); f.unchanged();
  f.gm.toggleAuto(); f.gm.toggleWeekendPreview();
  const before = f.preferences.get(GM_PREFERENCES_KEY);
  assert.equal(await f.gm.clearLocalCache(async () => { assert.equal(f.gm.autoEnabled, false); return false; }), false);
  assert.equal(f.preferences.get(GM_PREFERENCES_KEY), before);
  assert.equal(f.gm.autoEnabled, true); assert.equal(f.gm.weekendPreview, true);
  assert.equal(f.ctx.progress, f.original); f.unchanged();
  await assert.rejects(fixture('main', false).gm.clearLocalCache(async () => true), /仅在开发与Preview/);
});

test('confirmed reset leaves the old round before resetting the local player and drops the isolated owner', async () => {
  const f = fixture('main', true, 3), view = gmPresentation(f); f.gm.selectSave(true);
  await f.gm.run('level', 12); f.gm.toggleAuto(); f.gm.toggleLevelInfo(); f.gm.toggleWeekendPreview();
  const isolated = f.ctx.progress;
  f.ctx.resetLocalPlayerCache = () => {
    assert.equal(f.ctx.round, null); assert.equal(f.ctx.progress, isolated); assert.equal(f.ctx.progressPopup, null);
    f.calls.push('reset-local'); f.ctx.ads.dispose();
    f.ctx.progress = fixture().original; f.ctx.ads = f.realAds; f.preferences.delete(GM_PREFERENCES_KEY);
  };
  f.ctx.toast = { show: message => { f.calls.push(message); } };
  f.ctx.progressPopup = view.control = { close: () => { assert.equal(f.gm.autoEnabled, false); f.calls.push('close'); } };
  await view.act('gm-clear-cache'); await view.act('gm-confirm-cache');
  assert.deepEqual(f.calls, ['level:12', 'stop-auto', 'close', 'home', 'reset-local', 'dispose', 'dispose-formal', 'home', '清除完成，已创建新的本机玩家']);
  assert.equal(f.ctx.progress.nextLevel(), 1);
  assert.equal(f.gm.active, false); assert.equal(f.gm.isolated, false);
  assert.equal(f.gm.autoEnabled, false); assert.equal(f.gm.levelInfoVisible, false); assert.equal(f.gm.weekendPreview, false);
  assert.equal(f.preferences.size, 0);
});

test('GM cannot reset a pending video reward or during a stale confirmation', async () => {
  const f = fixture(), view = gmPresentation(f);
  f.ctx.resetLocalPlayerCache = () => { throw Error('unexpected reset'); };
  f.realAds.hasPendingReward = () => true;
  await assert.rejects(f.gm.clearLocalCache(async () => { throw Error('closed too soon'); }), /重试领奖/);
  f.realAds.hasPendingReward = () => false; f.ctx.generation = 1;
  await view.act('gm-clear-cache');
  assert.equal(view.read().layout, 'gm'); f.unchanged();
});

test('explicit formal mode persists grants and jumps without replacing the save owner or finishing skipped levels', async () => {
  const f = fixture();
  f.gm.selectSave(false);
  const before = f.original.snapshot();
  await f.gm.run('coins'); await f.gm.run('diamonds');
  assert.equal(f.ctx.progress, f.original);
  assert.equal(f.ctx.ads, f.realAds);
  assert.equal(f.gm.active, false);
  assert.equal(f.reload().snapshot().coins, before.coins + 1000);
  assert.equal(f.reload().snapshot().diamonds, before.diamonds + 100);
  assert.deepEqual(f.calls, []);
  await f.gm.run('next');
  assert.deepEqual(f.calls, ['level:8']);
  assert.equal(f.ctx.round.levelId, 8);
  await f.gm.run('success');
  assert.equal(f.calls.at(-1), 'success');
  assert.deepEqual(f.original.snapshot().clearedLevels, before.clearedLevels);
  f.gm.selectSave(true);
  await f.gm.run('level', 3);
  assert.throws(() => f.gm.selectSave(false), /隔离存档开关/);
  await f.gm.exit();
  assert.equal(f.ctx.progress, f.original);
});

test('actual PlayState result navigation continues a live GM jump without awarding skipped clears', async () => {
  const { original: progress, ctx: { ads } } = fixture();
  const entries = [];
  class Board {
    result = 'PLAYING';
    constructor(_catalog, _mode, level = 1) { this.level = level; }
    reset(level) { this.level = level; this.result = 'PLAYING'; }
    snapshot() { return { level: this.level, result: this.result, transported: 25, slots: [] }; }
    usedToolList() { return []; }
    lastEventList() { return []; }
    lastDispatchRoundList() { return []; }
    suggestedStack() { return null; }
    feedback() { return {}; }
  }
  class Result { constructor(seed, _parent, nav) { Object.assign(this, { seed, nav }); } }
  class HomeState { static async recover() {} }
  const { PlayState } = compile('../../../assets/Colony/scripts/presentation/pageStates/playState.ts', {
    '../../gameModel': { ColonyFlowModel: Board }, './homeState': { HomeState }, '../hardLevelNotice': { HardLevelNotice: class {} },
    '../../../popups/resultSuccess/script/resultSuccessControl': { ResultSuccessControl: Result },
    '../../../popups/resultFail/script/resultFailControl': { ResultFailControl: Result },
    '../progressPresentation': { ProgressPresentation: { notifyPartnerUnlock() {} } },
    '../../application/operationalLevels': { themeForLevel },
    '../../../popups/resultPopupNav': { successReceiptRoute, swallowMkInterrupt },
    '../gameplayFeedback': { GameplayFeedbackText: { retryAdvice: () => 'retry', status: () => '' } },
    '../constructionPresentation': { readReceiptItem: () => undefined }, '../themePresentation': { refreshThemeCollection() {} },
  });
  const page = new PlayState(); page.playSound = async () => {}; page.closeResultPopups = async () => {};
  const session = page.context = { generation: 0, play: new Board(), progress, ads: { ...ads, cancel() {} },
    gm: { available: true }, hudView: { setFeedback() {} }, catalog: { levels: Array(60) },
    app: { clearError() { this.error = null; }, setError(e) { this.error = e; } },
    StateMachine: { current: page, async changeState(State) {
      entries.push([State.name, session.round?.levelId]); page.ending = null; page.resultControl = null;
      this.current = State === PlayState ? page : null;
    } },
  };
  const coins = progress.wallet().coins;
  await PlayState.enterLevel(session, 2, {kind: 'live'});
  session.play.result = 'SUCCESS'; await page.showResult(true); await page.resultControl.nav.onContinue();
  assert.deepEqual(entries, [['PlayState', 2], ['PlayState', 3]]);
  assert.equal(session.app.error, null); assert.deepEqual(progress.snapshot().clearedLevels, []); assert.equal(progress.wallet().coins, coins);
  session.play.result = 'FAIL'; await page.showResult(false); await page.resultControl.nav.onContinue();
  assert.deepEqual(entries.at(-1), ['PlayState', 3]);
  await PlayState.goHome(session); await PlayState.enterLevel(session, 4);
  assert.equal(session.round, null);
  assert.match(session.app.error.message, /请先完成前一关/);
  assert.deepEqual(progress.snapshot().clearedLevels, []);
});

test('first GM command preserves daily mode and blocks next; release denies entry and commands', async () => {
  const daily = fixture('daily'); await daily.gm.enter(); await daily.gm.run('fail', 7);
  assert.deepEqual(daily.calls.slice(-2), ['daily', 'fail']);
  await assert.rejects(daily.gm.run('next', 7), /下一关/); daily.unchanged();
  const release = fixture('main', false);
  assert.equal(release.gm.available, false);
  assert.throws(() => release.gm.selectSave(false), /Preview/);
  await assert.rejects(release.gm.enter(), /Preview/); await assert.rejects(release.gm.run('diamonds'), /Preview/);
  assert.deepEqual(release.calls, []); release.unchanged();
});
test('removed restart and home GM actions cannot navigate an active test profile', async () => {
  const f = fixture(); await f.gm.enter();
  const calls = [...f.calls];
  for (const action of ['restart', 'home']) await assert.rejects(f.gm.run(action), /未知GM操作/);
  assert.deepEqual(f.calls, calls);
  assert.equal(f.ctx.round.levelId, 7);
  f.unchanged();
});

test('the GM shortcut starts an isolated weekend attempt in place, but cannot start a formal dated order', async () => {
  const f = fixture('weekend-order');
  f.ctx.toast = { show: (_message, key) => f.calls.push(key) };
  f.gm.toggleAuto();
  const formal = f.ctx.round;
  await f.gm.startEnabledAuto();
  assert.equal(f.ctx.round, formal);
  assert.equal(f.ctx.progress, f.original);
  assert.deepEqual(f.calls, ['gm-auto-activity']);
  f.unchanged();

  const trial = fixture();
  await trial.gm.enter();
  const round = trial.ctx.round = trial.ctx.progress.startWeekendOrder(1, 'gm-preview');
  trial.gm.toggleAuto(); trial.calls.length = 0;
  await trial.gm.startEnabledAuto();
  assert.deepEqual(trial.calls, ['resume-auto']);
  assert.equal(trial.ctx.round, round, 'enabling mid-order must neither restart nor turn the order into main level 1');
  const settled = trial.ctx.progress.settleRound(round.id, 'SUCCESS', 433);
  assert.equal(settled.coins, 0); assert.equal(settled.firstClear, false);
  await trial.gm.exit(); trial.unchanged();
});

test('an armed weekend entry starts real PlayState auto only once the isolated round mounts and unlocks', async () => {
  const f = fixture();
  f.gm.toggleWeekendPreview();
  await f.gm.enterWeekendPreview();
  f.gm.toggleAuto();
  const selected = [];
  class Board {
    planningResult = 'PLAYING';
    planningKey() { return 'initial'; }
  }
  const { PlayState } = compile('../../../assets/Colony/scripts/presentation/pageStates/playState.ts', {
    '../../gameModel': { ColonyFlowModel: Board },
    '../../application/timedActivities': { WEEKEND_ORDER_PREVIEW: 'gm-preview' },
    '../../application/runtimeLevelCatalog': { RuntimeLevelCatalog: { forWeekendOrder: catalog => catalog } },
    '../../testing/gmWinningPlan': { nextGmLaunch: (_play, _plan, visible) => visible('slot') ? { stackId: 'slot', rest: [] } : null, GM_ATTEMPT_MS: 50 },
    '../../colonyUtil': { ColonyUtil: { delay: async () => {} } },
    '../hardLevelNotice': { HardLevelNotice: class {} },
  });
  const page = new PlayState();
  const ctx = page.context = {
    gm: f.gm, generation: 0, round: null, play: null, progress: f.ctx.progress, catalog: {},
    app: { clearError() {} }, ads: { hasPendingReward: () => false, cancel() {} }, StateMachine: { current: null, async changeState(State) {
      assert.equal(State, PlayState); assert.equal(ctx.navigating, true);
      this.current = page; page.board = { isVisibleQueueStack: id => id === 'slot' };
      assert.deepEqual(selected, []);
    } },
  };
  page.tapStack = async (id, source) => {
    assert.equal(ctx.navigating, false); assert.equal(ctx.round.mode, 'weekend-order');
    selected.push([id, source]); ctx.play.planningResult = 'SUCCESS';
  };
  await PlayState.enterWeekendOrder(ctx, 1, 'gm-preview');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(selected, [['slot', 'gm-auto']]);
  assert.equal(page.gmAuto, null);
  await f.gm.exitWeekendPreview();
  assert.equal(f.gm.canAutoSelect(ctx.round), false, 'a stale weekend round cannot auto-run after returning to the formal owner');
  f.unchanged();
});

test('pending ad receipt blocks GM before changing the profile or cancelling the reward', async () => {
  const f = fixture(); f.realAds.hasPendingReward = () => true;
  await assert.rejects(f.gm.enter(), /奖励待保存/);
  assert.deepEqual(f.calls, []); assert.equal(f.ctx.progress, f.original); f.unchanged();
});

test('extra shovel finishing the last selectable group starts free boost, but stale clear callbacks do not', async () => {
  const { PlayState } = compile('../../../assets/Colony/scripts/presentation/pageStates/playState.ts', { '../hardLevelNotice': { HardLevelNotice: class {} } });
  const page = new PlayState(), calls = [], event = { phase: 'INTERACT', cellId: 'last' };
  const ctx = { destroyed: false, generation: 1, StateMachine: { current: page }, app: { error: null }, toast: { show() {} }, play: {
    selectableQueueExhausted: true, snapshot: () => ({ result: 'PLAYING' }), usedToolList: () => [], lastEventList: () => [event], lastDispatchRoundList: () => [], suggestedStack: () => null,
  } };
  page.context = ctx; page.collectionFlight = { accept: () => {} }; page.speedBoost = { startFreeFinish: () => { calls.push('free'); } };
  page.board = { clearCell: async () => {}, applyCounts: () => { calls.push('counts'); return new Map(); } };
  await page.presentExtraSupply('trowel'); assert.deepEqual(calls, ['counts', 'free']);
  calls.length = 0; page.board.clearCell = async () => { await Promise.resolve(); ctx.generation++; };
  await page.presentExtraSupply('trowel'); assert.deepEqual(calls, ['counts'], 'the initial count projects, but the stale continuation cannot start a boost');
});
