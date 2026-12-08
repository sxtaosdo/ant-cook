import assert from 'node:assert/strict';
import test from 'node:test';
import { PlayerProgress, PROGRESS_SAVE_KEY, PROGRESS_BACKUP_KEY, PROGRESS_CALENDAR_START } from '../../assets/Colony/scripts/application/playerProgress';
import { leaderboardTestConfig, socialTestConfig } from '../ant/support/leaderboardTestConfig';
function setup() {
  const values = new Map<string, string>(); let fail = false, now = PROGRESS_CALENDAR_START;
  const save = { read: (key: string) => values.get(key) ?? null, write: (key: string, value: string) => { if (fail && key === PROGRESS_SAVE_KEY) throw Error('disk full'); values.set(key, value); } };
  let p = new PlayerProgress(save, { now: () => now }, leaderboardTestConfig, socialTestConfig);
  return { get p() { return p; }, values, fail: (v: boolean) => fail = v, restart: (days = 0) => { now += days * 86400000; p = new PlayerProgress(save, { now: () => now }, leaderboardTestConfig, socialTestConfig); } };
}
test('old v6 archives start permanent guide pending without consuming daily tutorial', () => {
  const f = setup(); f.p.startRound(1); const raw = JSON.parse(f.values.get(PROGRESS_SAVE_KEY)!); delete raw.guide;
  f.values.set(PROGRESS_SAVE_KEY, JSON.stringify(raw)); f.restart();
  assert.deepEqual(f.p.readGuide(), { status: 'pending', segment: 0 }); assert.deepEqual(f.p.snapshot().tutorialDays, {});
});
test('the first live main round can remember a gameplay completion exactly once, without rewards', () => {
  const f = setup(), round = f.p.startRound(1); const coins = f.p.snapshot().coins;
  assert.equal(f.p.finishPlayGuide('unknown'), false);
  assert.equal(f.p.finishPlayGuide(round.id), true);
  assert.equal(f.p.finishPlayGuide(round.id), false);
  assert.equal(f.p.snapshot().coins, coins); f.restart();
  assert.deepEqual(f.p.readGuide(), { status: 'done', segment: 4 });
});
test('skip failure rolls back; retry saves permanent skipped across days and repeats', () => {
  const f = setup(); f.fail(true); assert.throws(() => f.p.skipGuide(), /disk full/); assert.equal(f.p.readGuide().status, 'pending');
  f.fail(false); assert.equal(f.p.skipGuide(), true); assert.equal(f.p.skipGuide(), false); f.restart(10);
  assert.deepEqual(f.p.readGuide(), { status: 'skipped', segment: 0 });
  assert.equal(f.p.finishPlayGuide(f.p.startRound(1).id), false);
});
test('a legacy pending story step stays readable, but never advances through replay or partner actions', () => {
  const f = setup(); f.p.settleRound(f.p.startRound(1).id, 'SUCCESS', 1);
  const raw = JSON.parse(f.values.get(PROGRESS_SAVE_KEY)!); raw.guide = { status: 'pending', segment: 3 };
  f.values.set(PROGRESS_SAVE_KEY, JSON.stringify(raw)); f.restart();
  f.p.trackObject('mango');
  assert.equal(f.p.finishPlayGuide(f.p.startRound(1).id), false);
  assert.deepEqual(f.p.readGuide(), { status: 'pending', segment: 3 });
});
test('settled rounds cannot advance; failed guide write leaves the playable round untouched', () => {
  const f = setup(), round = f.p.startRound(1);
  f.fail(true); assert.throws(() => f.p.finishPlayGuide(round.id), /disk full/);
  assert.equal(f.p.readGuide().segment, 0); assert.equal(f.p.snapshot().rounds[round.id]!.settled, false);
  f.fail(false); f.p.settleRound(round.id, 'FAIL', 1);
  assert.equal(f.p.finishPlayGuide(round.id), false);
});
test('invalid permanent status/segment archive preserves corrupt raw input', () => {
  const f = setup(); f.p.startRound(1); const raw = JSON.parse(f.values.get(PROGRESS_SAVE_KEY)!); raw.guide = { status: 'done', segment: 0 };
  const corrupt = JSON.stringify(raw); f.values.set(PROGRESS_SAVE_KEY, corrupt); f.values.delete(PROGRESS_BACKUP_KEY);
  assert.throws(() => f.restart(), /存档损坏/); assert.equal(f.values.get(PROGRESS_SAVE_KEY), corrupt);
});
