import assert from 'node:assert/strict';
import test from 'node:test';
import { collectionObject, LEGACY_COLLECTION_TARGETS, readCollectionObject } from '../../assets/Colony/scripts/application/collectionObject';
import { THEME_BASKETS, themeForLevel } from '../../assets/Colony/scripts/application/operationalLevels';
import { createOperationalCatalog } from '../../scripts/board-editor/operationalCatalog';
import { OPERATIONAL_THEME_DATA } from '../../scripts/board-editor/operationalThemeData';
import { RuntimeLevelCatalog } from '../../assets/Colony/scripts/application/runtimeLevelCatalog';
import { readReceiptItem, readConstruction } from '../../assets/Colony/scripts/presentation/constructionPresentation';
import { readFileSync } from 'node:fs';
import { contentSourcePath } from '../../assets/Colony/scripts/application/contentLayout';
import { PlayerProgress, PROGRESS_SAVE_KEY, PROGRESS_BACKUP_KEY, PROGRESS_CALENDAR_START, type ProgressSavePort } from '../../assets/Colony/scripts/application/playerProgress';
import { leaderboardTestConfig, socialTestConfig } from '../ant/support/leaderboardTestConfig';
function setup() {
  const values = new Map<string, string>(); let fail = false, writes = 0;
  const save: ProgressSavePort = { read: key => values.get(key) ?? null, write: (key, value) => {
    if (fail && key === PROGRESS_SAVE_KEY) throw Error('disk full'); values.set(key, value); writes++;
  } };
  const clock = { now: () => PROGRESS_CALENDAR_START };
  let p = new PlayerProgress(save, clock, leaderboardTestConfig, socialTestConfig);
  return { get p() { return p; }, values, writes: () => writes, fail: (value: boolean) => { fail = value; },
    restart: () => p = new PlayerProgress(save, clock, leaderboardTestConfig, socialTestConfig),
    win: (level: number) => { const round = p.startRound(level); return p.settleRound(round.id, 'SUCCESS', 1); } };
}
test('all sixty current objects have one campaign source and permanent display uses', () => {
  const ids = THEME_BASKETS.flatMap(theme => theme.items.map(item => item.id)); assert.equal(new Set(ids).size, 60);
  assert.deepEqual(THEME_BASKETS.map(theme => theme.items.length), [12, 12, 12, 12, 12]);
  const sources = ids.flatMap(id => {
    const detail = readCollectionObject([], id)!;
    assert.equal(detail.count, 0); assert.equal(detail.sourceLevels.length, detail.item.target); assert.ok(detail.purpose.includes('展示'));
    const completed = readCollectionObject(Array.from({ length: 60 }, (_, i) => i + 1), id)!;
    assert.equal(completed.count, completed.item.target); assert.equal(completed.nextLevel, null); return detail.sourceLevels;
  });
  assert.deepEqual(sources.sort((a, b) => a - b), Array.from({ length: 60 }, (_, i) => i + 1));
  assert.equal(collectionObject('made-up-reward'), null); assert.equal(readCollectionObject([], 'made-up-reward'), null);
});
test('five distinct stall art sets change pixels, not existing item identity, counts or source levels', () => {
  const visuals = THEME_BASKETS.flatMap(theme => theme.items.filter(item => item.kind !== 'produce').map(item => item.iconPath));
  assert.equal(new Set(visuals).size, 20);
  for (const path of visuals) {
    const url = new URL(`../../${contentSourcePath(path)}.meta`, import.meta.url);
    assert.equal(JSON.parse(readFileSync(url, 'utf8')).userData.type, 'sprite-frame');
  }
  for (const level of OPERATIONAL_THEME_DATA.levels) {
    const displayed = themeForLevel(level.level)!;
    const legacy = OPERATIONAL_THEME_DATA.themes[displayed.themeIndex]!.items[displayed.itemIndex]!;
    assert.equal(displayed.item.id, level.targetItemId);
    assert.equal(displayed.item.target, legacy.target);
    assert.equal(displayed.item.boardPath, legacy.boardPath);
    assert.equal(displayed.level.sourceId, level.sourceId);
  }
});
test('tracking persists exactly one valid object and failed replacement leaves it unchanged', () => {
  const f = setup(); assert.equal(f.p.snapshot().trackedObjectId, null);
  assert.equal(f.p.trackObject('mango'), true); const writes = f.writes(); assert.equal(f.p.trackObject('mango'), false); assert.equal(f.writes(), writes);
  assert.equal(f.restart().trackedObject()?.item.id, 'mango'); const before = f.p.snapshot();
  f.fail(true); assert.throws(() => f.p.trackObject('banana'), /disk full/); assert.deepEqual(f.p.snapshot(), before);
  f.fail(false); assert.throws(() => f.p.trackObject('made-up-reward'), /不存在/); assert.equal(f.p.snapshot().trackedObjectId, 'mango');
  f.p.trackObject('banana'); assert.equal(f.restart().snapshot().trackedObjectId, 'banana'); f.p.trackObject(null); assert.equal(f.restart().trackedObject(), null);
});
test('completion saves a notice with the first clear and never pays an extra reward', () => {
  const f = setup(); f.p.trackObject('mango'); const end = readCollectionObject([], 'mango')!.sourceLevels.at(-1)!;
  for (let level = 1; level <= end; level++) f.win(level);
  assert.equal(f.p.trackedObject()?.complete, true); assert.equal(f.p.wallet().coins, 40 * end);
  assert.equal(f.restart().takeTrackedObjectNotice(), '收集目标已完成：热带水果·芒果'); assert.equal(f.p.takeTrackedObjectNotice(), null);
  f.p.trackObject(null); f.p.trackObject('mango'); f.win(end); assert.equal(f.p.takeTrackedObjectNotice(), null); assert.equal(f.p.wallet().coins, 40 * end);
});
test('failed completion save and failed acknowledgement retain their retry boundary', () => {
  const f = setup(); f.p.trackObject('tropical-fruit-stall'); f.win(1); const round = f.p.startRound(2); f.fail(true);
  assert.throws(() => f.p.settleRound(round.id, 'SUCCESS', 1), /disk full/); assert.equal(f.p.trackedObject()?.count, 0); assert.equal(f.p.snapshot().pendingMessages.length, 0);
  f.fail(false); f.p.settleRound(round.id, 'SUCCESS', 1); f.fail(true); assert.throws(() => f.p.takeTrackedObjectNotice(), /disk full/);
  f.fail(false); assert.equal(f.restart().takeTrackedObjectNotice(), '收集目标已完成：热带水果·摊位'); assert.equal(f.p.takeTrackedObjectNotice(), null);
});
test('old saves default to no tracker and invalid IDs preserve the corrupt physical data', () => {
  const f = setup(), old = f.p.snapshot() as unknown as Record<string, unknown>; delete old.trackedObjectId;
  f.values.set(PROGRESS_SAVE_KEY, JSON.stringify(old)); assert.equal(f.restart().snapshot().trackedObjectId, null);
  const raw = JSON.stringify({ ...f.p.snapshot(), trackedObjectId: 'unknown' }); f.values.set(PROGRESS_SAVE_KEY, raw); f.values.set(PROGRESS_BACKUP_KEY, raw);
  assert.throws(() => f.restart(), /存档损坏/); assert.equal(f.values.get(PROGRESS_SAVE_KEY), raw);
});
test('legacy first clears retain real inventory and original replay; winning the replacement grants only its item once', () => {
  const f = setup();
  for (let i = 1; i <= 8; i++) f.win(i);
  const old = f.p.snapshot(); delete old.legacyCollectionLevels; delete old.replacementCollectionLevels;
  f.values.set(PROGRESS_SAVE_KEY, JSON.stringify(old)); f.restart();
  const start = f.p.snapshot(); assert.deepEqual(start.legacyCollectionLevels, [7, 8]);
  assert.equal(readCollectionObject(start, 'mango')?.count, 2);
  assert.deepEqual(readCollectionObject(start, 'mango')?.earnedSources, [1, 7]);
  assert.equal(readCollectionObject(start, 'restaurant-papaya')?.count, 0);
  assert.equal(readCollectionObject(start, 'restaurant-papaya')?.nextLevel, 7);
  assert.equal(readConstruction(start, 0).items.length, 12);
  assert.equal(readConstruction(start, 0).primary.action, 'level:7');
  assert.throws(() => f.p.startRound(9, 'main', true), /旧版收货记录/);
  const legacy = f.p.startRound(7, 'main', true);
  assert.equal(f.p.settleRound(legacy.id, 'SUCCESS', 1).collectedReplacement, undefined);
  assert.equal(readReceiptItem(f.p.snapshot(), 7, false, false, undefined, true)?.itemId, 'mango');
  assert.equal(readReceiptItem(f.p.snapshot(), 7, false, false, undefined, true)?.earned, false);
  const retry = f.p.startRound(7);
  f.fail(true); assert.throws(() => f.p.settleRound(retry.id, 'SUCCESS', 1), /disk full/);
  assert.equal(readCollectionObject(f.p.snapshot(), 'restaurant-papaya')?.count, 0);
  f.fail(false);
  assert.deepEqual(f.p.settleRound(retry.id, 'SUCCESS', 1), { duplicate: false, firstClear: false, coins: 0, stars: 0, collectedReplacement: true });
  const updated = f.restart().snapshot();
  assert.equal(updated.coins, start.coins); assert.deepEqual(updated.playDays, start.playDays);
  assert.equal(readReceiptItem(updated, 7, false, false, undefined, false, true)?.itemId, 'restaurant-papaya');
  assert.notEqual(readReceiptItem(updated, 7, false, false, undefined, false, true)?.earned, false);
  assert.equal(readCollectionObject(updated, 'restaurant-papaya')?.count, 1);
  assert.equal(readCollectionObject(updated, 'mango')?.count, 2);
  assert.equal(f.win(7).collectedReplacement, undefined);
  assert.equal(f.win(9).firstClear, true);
  assert.equal(readCollectionObject(f.p.snapshot(), 'restaurant-mangosteen')?.count, 1);
});

test('all twenty historical source boards are validated independently of their replacement', () => {
  const archive = JSON.parse(readFileSync(new URL('../../assets/Colony/config/collection-archive-v1.json', import.meta.url), 'utf8'));
  const live = createOperationalCatalog();
  const keys = Object.keys(LEGACY_COLLECTION_TARGETS).map(Number);
  assert.deepEqual(archive.levels.map((l: { level: number }) => l.level), keys);
  for (const n of keys) {
    const replay = RuntimeLevelCatalog.legacyReplay(archive, live, n);
    assert.equal(replay.levels[n - 1]!.targetItemId, LEGACY_COLLECTION_TARGETS[n]);
    assert.notEqual(replay.levels[n - 1]!.targetItemId, live.levels[n - 1]!.targetItemId);
    assert.equal(replay.levels[n - 1]!.initialSlots ?? 5, live.levels[n - 1]!.initialSlots ?? 5);
    assert.equal(replay.levels[0], live.levels[0]);
  }
  assert.throws(() => RuntimeLevelCatalog.legacyReplay({ ...archive, levels: [] }, live, 7), /不完整/);
});

test('different same-name objects keep separate notices and duplicate wording is acknowledged one at a time', () => {
  const f = setup(); f.p.trackObject('tropical-fruit-stall'); f.win(1); f.win(2);
  f.p.trackObject('tropical-vegetable-stall');
  const end = readCollectionObject([], 'tropical-vegetable-stall')!.sourceLevels.at(-1)!;
  for (let level = 3; level <= end; level++) f.win(level);
  const messages = f.p.snapshot().pendingMessages.filter(value => value.startsWith('收集目标已完成：'));
  assert.equal(messages.length, 2); assert.notEqual(messages[0], messages[1]);
  assert.equal(f.p.takeTrackedObjectNotice(), messages[0]); assert.equal(f.p.takeTrackedObjectNotice(), messages[1]); assert.equal(f.p.takeTrackedObjectNotice(), null);
  const s = f.p.snapshot(); s.pendingMessages.push('收集目标已完成：摊位', '收集目标已完成：摊位');
  f.values.set(PROGRESS_SAVE_KEY, JSON.stringify(s)); f.restart();
  assert.equal(f.p.takeTrackedObjectNotice(), '收集目标已完成：摊位'); assert.equal(f.p.snapshot().pendingMessages.filter(value => value.startsWith('收集目标已完成：')).length, 1);
  assert.equal(f.p.takeTrackedObjectNotice(), '收集目标已完成：摊位'); assert.equal(f.p.takeTrackedObjectNotice(), null);
});
