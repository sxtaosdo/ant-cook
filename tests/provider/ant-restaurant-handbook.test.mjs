import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as player from '../../assets/Colony/scripts/application/playerProgress.ts';
import * as levels from '../../assets/Colony/scripts/application/operationalLevels.ts';
import * as objects from '../../assets/Colony/scripts/application/collectionObject.ts';
import * as dailyTasks from '../../assets/Colony/scripts/application/dailyTasks.ts';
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
  progressModel, playerProgress: player, operationalLevels: levels, collectionObject: objects, dailyTasks,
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
  for (const section of ['events', 'achievements', 'collection', 'stages', 'daily']) {
    await menu.act(`section:${section}`);
    assert.equal(menu.read().title, '配送手册');
    assert.equal(menu.read().activeTab, section);
    assert.equal(menu.read().showBack, false);
  }
  const page = normalize(open('achievements').read());
  assert.deepEqual(normalize(open('task-achievements').read()), page);
  assert.ok(page.rows.some(row => row.action === 'section:newcomer'));
  assert.ok(!page.rows.some(row => row.action === 'section:stages' || row.action.startsWith('stage-goal:')));
  assert.equal(writes(), before);
});

test('early handbook access preserves gates and uses the same collection subpage on back', async () => {
  const { open, writes } = fixture(0);
  const menu = open('tasks');
  const before = writes();
  assert.ok(menu.read().rows.some(row => row.title === '每日任务尚未开放'));
  await menu.act('section:events');
  assert.ok(!menu.read().rows.some(row => row.action === 'section:season'));
  await menu.act('section:collection');
  assert.ok(!menu.read().rows.some(row => row.action.startsWith('collection:')));
  await menu.act('section:themes');
  assert.equal(menu.read().title, '配送收集');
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
  assert.match(tracked.detail, /1\/2/);
  await menu.act(tracked.action);
  assert.ok(menu.read().rows.some(row => row.action === 'untrack-object'));
  await menu.act('back');
  assert.equal(menu.read().activeTab, 'collection');
  assert.equal(writes(), before);
});

test('only the handbook route tab lists chapter levels and pays each canonical stage reward once', async () => {
  const { open, progress } = fixture(6);
  const menu = open('tasks');
  await menu.act('section:collection');
  await menu.act('section:themes');
  await menu.act('theme:0');
  assert.ok(menu.read().rows.some(r => r.action === 'object:mango'));
  assert.ok(!menu.read().rows.some(r => r.action === 'section:theme-levels' || r.action.startsWith('level:')));
  await menu.act('back');
  await menu.act('back');
  await menu.act('section:stages');
  assert.equal(menu.read().activeTab, 'stages');
  const gold = progress.wallet().coins;
  assert.equal(menu.read().rows.length, 5);
  await menu.act('route-chapter:0');
  const ready = menu.read();
  assert.equal(ready.rows[ready.focusRow].action, 'stage-goal:6');
  assert.equal(ready.rows[ready.focusRow - 1].action, 'level:6');
  assert.equal(ready.rows.find(r => r.action === 'level:8').enabled, false);
  await menu.act('stage-goal:6');
  assert.equal(progress.wallet().coins, gold + 20);
  assert.equal(menu.read().rows.find(r => r.action === 'stage-goal:6').enabled, false);
  await assert.rejects(menu.act('stage-goal:6'));
  assert.equal(progress.wallet().coins, gold + 20);
  await menu.act('back');
  assert.equal(menu.read().title, '配送手册');
  assert.equal(menu.read().activeTab, 'stages');
});

test('the candidate changes only Lv7–10 and does not replace the live collection identities', () => {
  const { candidate } = buildRestaurantChapterPreview();
  const live = JSON.parse(readFileSync(new URL('../../assets/Colony/config/runtime-levels.json', import.meta.url), 'utf8'));
  assert.deepEqual(candidate.levels.filter(row => ![7, 8, 9, 10].includes(row.level)), live.levels.filter(row => ![7, 8, 9, 10].includes(row.level)));
  assert.equal(levels.themeForLevel(10).item.id, 'coconut');
  assert.equal(candidate.levels[9].targetItemId, 'restaurant-guava');
});
