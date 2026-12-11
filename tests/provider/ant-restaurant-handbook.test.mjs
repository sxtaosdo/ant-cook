import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as player from '../../assets/Colony/scripts/application/playerProgress.ts';
import * as antParameters from '../../assets/Colony/scripts/application/antParameters.ts';
import * as levels from '../../assets/Colony/scripts/application/operationalLevels.ts';
import * as objects from '../../assets/Colony/scripts/application/collectionObject.ts';
import * as dailyTasks from '../../assets/Colony/scripts/application/dailyTasks.ts';
import * as supplyCatalog from '../../assets/Colony/scripts/application/supplyCatalog.ts';
import * as timedActivities from '../../assets/Colony/scripts/application/timedActivities.ts';
import * as handbookContent from '../../assets/Colony/scripts/presentation/handbookContent.ts';
import { leaderboardTestConfig, socialTestConfig } from '../ant/support/leaderboardTestConfig.ts';
import { buildRestaurantChapterPreview } from '../../scripts/previewAntRestaurantChapter.mjs';

function moduleFixture(path, imports) {
  const exports = {};
  const source = readFileSync(new URL(`../../assets/Colony/${path}.ts`, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { exports, require: name => imports[name.split('/').at(-1)] ?? {} });
  return exports;
}
const progressModel = moduleFixture('popups/progress/script/progressModel', { mk: { MVCModelBase: class {} } });
const { ProgressPresentation } = moduleFixture('scripts/presentation/progressPresentation', {
  antParameters, progressModel, playerProgress: player, operationalLevels: levels, collectionObject: objects, dailyTasks, supplyCatalog, timedActivities, handbookContent,
  playState: { PlayState: { current: () => null } },
});

function fixture(count) {
  let writes = 0, now = player.PROGRESS_CALENDAR_START;
  const values = new Map();
  const save = { read: key => values.get(key) ?? null, write: (key, value) => { values.set(key, value); writes++; } };
  const reload = () => new player.PlayerProgress(save, { now: () => now }, leaderboardTestConfig, socialTestConfig);
  const progress = reload();
  for (let level = 1; level <= count; level++) {
    const round = progress.startRound(level);
    progress.settleRound(round.id, 'SUCCESS', 1);
  }
  return { progress, reload, writes: () => writes, setTime: value => { now = value; }, open: section => new ProgressPresentation({ progress }, section) };
}
const normalize = value => JSON.parse(JSON.stringify(value));

test('the delivery handbook exposes one row set for both former achievements routes and does not write on tab changes', async () => {
  const { open, writes } = fixture(24);
  const menu = open('tasks');
  const before = writes();
  assert.equal(menu.read().activeTab, 'daily');
  assert.deepEqual(normalize(progressModel.DELIVERY_HANDBOOK_TABS.map(tab => tab.section)), ['daily', 'achievements', 'collection']);
  for (const section of ['achievements', 'collection', 'daily']) {
    await menu.act(`section:${section}`);
    assert.equal(menu.read().title, '配送手册');
    assert.equal(menu.read().activeTab, section);
    assert.equal(menu.read().showBack, false);
  }
  const page = normalize(open('achievements').read());
  assert.deepEqual(normalize(open('task-achievements').read()), page);
  assert.equal(page.rows[0].title, '餐桌常客');
  assert.equal(page.rows.filter(row => row.action === 'section:legacy-rewards').length, 1);
  assert.ok(!page.rows.some(row => /^(?:newcomer|achievement|stage-goal):/.test(row.action)));
  assert.equal(writes(), before);
});

test('early handbook access preserves gates and uses the same collection subpage on back', async () => {
  const { open, writes } = fixture(0);
  const menu = open('tasks');
  const before = writes();
  assert.ok(menu.read().rows.some(row => row.title === '每日任务尚未开放'));
  const events = open('events').read();
  assert.equal(events.title, '限时活动');
  assert.equal(events.layout, 'activities');
  assert.equal(events.activeTab, undefined);
  assert.ok(!events.rows.some(row => row.action.startsWith('section:season')));
  await menu.act('section:collection');
  assert.ok(!menu.read().rows.some(row => row.action.startsWith('collection:')));
  await menu.act('section:themes');
  assert.equal(menu.read().title, '配送收集');
  assert.equal(menu.read().activeTab, 'collection');
  assert.equal(menu.read().showBack, true);
  await menu.act('back');
  assert.equal(menu.read().activeTab, 'collection');
  assert.equal(writes(), before);
});

test('the collection tab keeps existing tracked objects reachable without a Home shortcut', async () => {
  const { open, progress, writes } = fixture(6);
  progress.trackObject('mango');
  const menu = open('collection');
  const before = writes();
  const tracked = menu.read().rows[0];
  assert.equal(tracked.action, 'object:mango');
  assert.match(tracked.detail, /1 件 · 已集齐/);
  await menu.act(tracked.action);
  assert.ok(menu.read().rows.some(row => row.action === 'untrack-object'));
  await menu.act('section:shop');
  assert.equal(menu.read().layout, 'shop');
  assert.equal(menu.read().showBack, true);
  await menu.act('back');
  assert.equal(menu.read().title, '芒果 · 对象详情');
  assert.equal(menu.read().activeTab, 'collection');
  await menu.act('back');
  assert.equal(menu.read().title, '配送手册');
  assert.equal(menu.read().activeTab, 'collection');
  assert.equal(writes(), before);
});

test('daily tasks stay on the first list; event details and their shop return stay independent', async () => {
  const { open, writes } = fixture(24);
  const menu = open('tasks'), before = writes();
  assert.deepEqual(normalize(menu.read().rows.map(row => row.action)), ['signin', 'challenge', ...dailyTasks.DAILY_TASKS.map(t => `daily-task:${t.id}`)]);
  await menu.act('section:orders'); // old link goes to the same first-level list
  assert.equal(menu.read().title, '配送手册');
  assert.equal(menu.read().activeTab, 'daily');
  assert.equal(menu.read().showBack, false);
  const events = open('events');
  await events.act(events.read().rows.find(row => row.action.startsWith('section:season:')).action);
  assert.equal(events.read().title, '28 日补给季');
  assert.equal(events.read().layout, 'activity-detail');
  assert.equal(events.read().activeTab, undefined);
  assert.equal(events.read().showBack, true);
  await events.act('section:shop');
  assert.equal(events.read().layout, 'shop');
  await events.act('back');
  assert.equal(events.read().title, '28 日补给季');
  await events.act('back');
  assert.equal(events.read().title, '限时活动');
  assert.equal(events.read().activeTab, undefined);
  assert.equal(events.read().showBack, false);
  assert.equal(writes(), before);
});

test('weekend orders are inline, read-only in preview, open on Friday, and removed at the cutoff', () => {
  const { open, setTime } = fixture(24);
  const events = open('events');
  const orders = () => normalize(events.read().rows.filter(row => row.cardStyle === 'order'));
  setTime(Date.parse('2027-02-18T13:59:59Z'));
  assert.deepEqual(orders(), []);
  setTime(Date.parse('2027-02-18T14:00:00Z'));
  assert.deepEqual(orders().map(row => [row.title, row.button, row.enabled]), [
    ['港口小单', '待开放', false], ['菜棚拼单', '待开放', false], ['夜市大单', '待开放', false],
  ]);
  setTime(Date.parse('2027-02-18T16:00:00Z'));
  assert.equal(events.read().title, '限时活动');
  assert.deepEqual(orders().map(row => row.action), [1, 14, 19].map(level => `weekend-order:${level}:2027-02-19`));
  assert.ok(orders().every(row => row.enabled && row.rewardCoins === 25));
  setTime(Date.parse('2027-02-21T16:00:00Z'));
  assert.deepEqual(orders(), []);
});

test('activity details stay tied to the selected period and return through the list to the handbook', async () => {
  const { open, setTime } = fixture(24);
  const periodEnd = player.PROGRESS_CALENDAR_START + 28 * 86400000;
  setTime(periodEnd - 3600000);
  const menu = open('achievements');
  await menu.act('honor-link:season');
  const list = menu.read(), seasons = list.rows.filter(row => row.action.startsWith('section:season:'));
  assert.equal(list.layout, 'activities');
  assert.equal(list.showBack, true);
  assert.equal(list.focusAction, seasons[0].action);
  assert.equal(seasons[0].enabled, true);
  assert.equal(seasons[1].enabled, false);
  assert.notEqual(seasons[0].action, seasons[1].action);
  await menu.act(seasons[1].action);
  assert.equal(menu.read().layout, 'activities');
  await menu.act(seasons[0].action);
  assert.equal(menu.read().layout, 'activity-detail');
  setTime(periodEnd);
  const nextList = menu.read();
  assert.equal(nextList.layout, 'activities');
  assert.ok(!nextList.rows.some(row => row.action === seasons[0].action));
  await menu.act(seasons[0].action);
  assert.equal(menu.read().layout, 'activities');
  await menu.act('back');
  assert.equal(menu.read().activeTab, 'achievements');
});

test('there is no chapter/level list, but each collected object can replay its source', async () => {
  const menu = fixture(6).open('collection');
  await menu.act('section:themes'); await menu.act('theme:0');
  assert.ok(menu.read().rows.some(row => row.action === 'object:mango'));
  assert.ok(!menu.read().rows.some(row => row.action.startsWith('level:')));
  await menu.act('object:mango');
  const rows = menu.read().rows;
  assert.equal(rows.find(row => row.action === 'level:1').button, '重玩');
  assert.ok(!rows.some(row => row.button === '重玩' && row.action === 'level:7'));
});

test('growth and old achievement claims keep the old qualification and receipt, outside the honor list', async () => {
  const locked = fixture(0).open('growth-rewards');
  assert.ok(locked.read().rows.slice(0, 7).every(row => !row.enabled && row.button === '第3关开放'));
  const { open, progress } = fixture(6), menu = open('achievements'), gold = progress.wallet().coins;
  for (const [section, action] of [['growth-rewards', 'newcomer:0'], ['legacy-rewards', 'achievement:clear-1']]) {
    await menu.act(`section:${section}`);
    assert.equal(menu.read().rows.find(row => row.action === action)?.enabled, true);
    await menu.act(action);
    assert.equal(menu.read().rows.find(row => row.action === action)?.button, '已领取');
    await assert.rejects(menu.act(action));
    await menu.act('back');
    assert.equal(menu.read().activeTab, 'achievements');
  }
  assert.equal(progress.wallet().coins, gold + 50 + player.ACHIEVEMENTS.find(item => item.id === 'clear-1').coins);
});

test('retired mainline milestone never opens or pays through the UI, even with claimable and previously paid goals', async () => {
  for (const count of [0, 6, 18]) {
    const saved = fixture(count);
    if (count === 18) saved.progress.claimStageGoal('6'); // Represent a past version's saved claim.
    const progress = saved.reload(), before = progress.snapshot(), writes = saved.writes();
    if (count > 0) assert.ok(progress.readStageGoals().some(goal => !goal.claimed && goal.progress >= goal.target));
    if (count === 18) assert.ok(before.rewardLedger.includes('stage-goal:6'));
    const context = { progress, guide: { cancel() { assert.fail('Old link must not interrupt the active page'); } } };
    const menu = new ProgressPresentation(context, 'achievements'), page = normalize(menu.read());
    assert.ok(!page.rows.some(row => /stage-rewards|stage-goal|主线里程碑/.test(`${row.action} ${row.title}`)));
    assert.equal(await ProgressPresentation.open(context, 'stage-rewards'), false);
    for (const stale of ['section:stage-rewards', 'stage-goal:6', 'stage-goal:18']) await menu.act(stale);
    assert.deepEqual(normalize(menu.read()), page);
    assert.equal(saved.writes(), writes);
    assert.deepEqual(progress.snapshot(), before);
    const reopened = saved.reload().snapshot();
    assert.equal(reopened.coins, before.coins);
    assert.deepEqual(reopened.rewardLedger, before.rewardLedger);
  }
  assert.equal(progressModel.isCoinClaim('stage-goal:6'), false);
});

test('gameplay and its HUD do not query or mount the retired milestone entry', () => {
  for (const path of ['scripts/presentation/pageStates/playState.ts', 'scripts/views/hudView.ts', 'ui/hud.prefab']) {
    const source = readFileSync(new URL(`../../assets/Colony/${path}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /readStageGoals|StageReward|RailReward|stage-rewards|stage-goal/);
  }
});

test('the isolated harbor candidate keeps its own boards without overwriting the live difficulty-tuned boards', () => {
  const { candidate } = buildRestaurantChapterPreview();
  const live = JSON.parse(readFileSync(new URL('../../assets/Colony/config/runtime-levels.json', import.meta.url), 'utf8'));
  assert.deepEqual(candidate.levels.filter(row => ![7, 8, 9, 10].includes(row.level)), live.levels.filter(row => ![7, 8, 9, 10].includes(row.level)));
  assert.equal(levels.themeForLevel(10).item.id, 'restaurant-guava');
  assert.equal(candidate.levels[9].targetItemId, 'restaurant-guava');
  assert.notDeepEqual(candidate.levels[9].groups, live.levels[9].groups);
});
