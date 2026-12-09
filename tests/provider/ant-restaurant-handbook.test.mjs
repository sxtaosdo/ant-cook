import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as player from '../../assets/Colony/scripts/application/playerProgress.ts';
import * as levels from '../../assets/Colony/scripts/application/operationalLevels.ts';
import * as objects from '../../assets/Colony/scripts/application/collectionObject.ts';
import * as dailyTasks from '../../assets/Colony/scripts/application/dailyTasks.ts';
import * as payment from '../../assets/Colony/scripts/application/payment.ts';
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
  progressModel, playerProgress: player, operationalLevels: levels, collectionObject: objects, dailyTasks, payment,
});

function fixture(count) {
  let writes = 0;
  const values = new Map();
  const progress = new player.PlayerProgress({ read: key => values.get(key) ?? null, write: (key, value) => { values.set(key, value); writes++; } },
    { now: () => player.PROGRESS_CALENDAR_START }, leaderboardTestConfig, socialTestConfig);
  for (let level = 1; level <= count; level++) {
    const round = progress.startRound(level);
    progress.settleRound(round.id, 'SUCCESS', 1);
  }
  return { progress, writes: () => writes, open: section => new ProgressPresentation({ progress }, section) };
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
  assert.deepEqual(page.rows.slice(0, 7).map(row => row.action), Array.from({ length: 7 }, (_, i) => `newcomer:${i}`));
  assert.ok(!page.rows.some(row => row.action === 'section:newcomer'));
  assert.equal(writes(), before);
});

test('early handbook access preserves gates and uses the same collection subpage on back', async () => {
  const { open, writes } = fixture(0);
  const menu = open('tasks');
  const before = writes();
  assert.ok(menu.read().rows.some(row => row.title === '每日任务尚未开放'));
  const events = open('events').read();
  assert.equal(events.title, '限时活动');
  assert.equal(events.activeTab, undefined);
  assert.ok(!events.rows.some(row => row.action === 'section:season'));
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

test('daily details retain their handbook tab; event details and their shop return stay independent', async () => {
  const { open, writes } = fixture(24);
  const menu = open('tasks'), before = writes();
  await menu.act('section:orders');
  assert.equal(menu.read().title, '每日目标');
  assert.equal(menu.read().activeTab, 'daily');
  assert.equal(menu.read().showBack, true);
  const events = open('events');
  await events.act('section:season');
  assert.equal(events.read().title, '免费补给季');
  assert.equal(events.read().activeTab, undefined);
  assert.equal(events.read().showBack, true);
  await events.act('section:shop');
  assert.equal(events.read().layout, 'shop');
  await events.act('back');
  assert.equal(events.read().title, '免费补给季');
  await events.act('back');
  assert.equal(events.read().title, '限时活动');
  assert.equal(events.read().activeTab, undefined);
  assert.equal(events.read().showBack, false);
  assert.equal(writes(), before);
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

test('inline growth and canonical stage claims pay once, without leaving the achievements tab', async () => {
  const locked = fixture(0).open('achievements');
  assert.ok(locked.read().rows.slice(0, 7).every(row => !row.enabled && row.button === '第3关开放'));
  const { open, progress } = fixture(6), menu = open('achievements'), gold = progress.wallet().coins;
  const stage = 'stage-goal:6';
  const grow = menu.read().rows.slice(0, 7).find(row => row.enabled);
  assert.ok(grow);
  for (const action of [grow.action, stage]) {
    assert.equal(menu.read().rows.find(row => row.action === action).enabled, true);
    await menu.act(action);
    assert.equal(menu.read().activeTab, 'achievements');
    assert.equal(menu.read().rows.find(row => row.action === action).button, '已领取');
    await assert.rejects(menu.act(action));
  }
  assert.equal(progress.wallet().coins, gold + 70);
});

test('the isolated harbor candidate keeps its own boards without overwriting the live difficulty-tuned boards', () => {
  const { candidate } = buildRestaurantChapterPreview();
  const live = JSON.parse(readFileSync(new URL('../../assets/Colony/config/runtime-levels.json', import.meta.url), 'utf8'));
  assert.deepEqual(candidate.levels.filter(row => ![7, 8, 9, 10].includes(row.level)), live.levels.filter(row => ![7, 8, 9, 10].includes(row.level)));
  assert.equal(levels.themeForLevel(10).item.id, 'restaurant-guava');
  assert.equal(candidate.levels[9].targetItemId, 'restaurant-guava');
  assert.notDeepEqual(candidate.levels[9].groups, live.levels[9].groups);
});
