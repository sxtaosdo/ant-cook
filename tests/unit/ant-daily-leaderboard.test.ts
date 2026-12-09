import assert from 'node:assert/strict';
import test from 'node:test';
import { isPlayDays, markPlayDayClear, projectDailyBoard, touchPlayDay, type PlayDay } from '../../assets/Colony/scripts/application/leaderboard/dailyLeaderboard';
import { PlayerProgress, PROGRESS_SAVE_KEY } from '../../assets/Colony/scripts/application/playerProgress';
import { leaderboardTestConfig, socialTestConfig } from '../ant/support/leaderboardTestConfig';

const noon = (day: number) => new Date(2026, 8, day, 12).getTime();

test('existing v6 saves start an empty daily board; local midnight, replays, restarts, and the 7-play-day limit do not alter lifetime scores', () => {
  const store = new Map<string, string>();
  const save = { read: (k: string) => store.get(k) ?? null, write: (k: string, v: string) => { store.set(k, v); } };
  let now = noon(2);
  const read = () => new PlayerProgress(save, { now: () => now }, leaderboardTestConfig, socialTestConfig);
  let p = read();
  p.settleRound(p.startRound(1).id, 'SUCCESS', 1);
  const old = JSON.parse(store.get(PROGRESS_SAVE_KEY)!); delete old.playDays;
  store.set(PROGRESS_SAVE_KEY, JSON.stringify(old));
  p = read();
  assert.equal(p.readDailyLeaderboard(0).count, 0); assert.equal(p.readDailyLeaderboard(0).self.cleared, 0);
  const active = p.startRound(2); now += 46_000;
  p.settleRound(active.id, 'SUCCESS', 1); p.settleRound(active.id, 'SUCCESS', 1);
  p.settleRound(p.startRound(1).id, 'SUCCESS', 1);
  assert.equal(p.readDailyLeaderboard(0).self.cleared, 1);
  const started = p.startRound(3);
  now = noon(4);
  assert.equal(p.readDailyLeaderboard(0).count, 1, 'no play on the intervening date or simply looking after midnight');
  p.settleRound(started.id, 'SUCCESS', 1);
  assert.equal(p.readDailyLeaderboard(0).day, 2); assert.equal(p.readDailyLeaderboard(2).self.cleared, 1);
  p = read(); assert.equal(p.readDailyLeaderboard(1).self.cleared, 1); assert.equal(p.readLeaderboard().find(x => x.isSelf)?.cleared, 3);
  for (let i = 5; i <= 12; i++) { now = noon(i); p.startRound(1); }
  assert.equal(p.readDailyLeaderboard(0).count, 7); assert.equal(p.readDailyLeaderboard(7).self.cleared, 0);
  p.settleRound(p.startRound(4).id, 'SUCCESS', 1);
  assert.equal(p.readDailyLeaderboard(7).self.cleared, 0); assert.equal(p.readLeaderboard().find(x => x.isSelf)?.cleared, 4);
});

test('daily board ignores formal developer rounds and isolated saves while keeping lifetime progress intact', () => {
  const store = new Map<string, string>();
  const save = { read: (key: string) => store.get(key) ?? null, write: (key: string, raw: string) => { store.set(key, raw); } };
  const clock = { now: () => noon(2) };
  const dev = new PlayerProgress({ ...save, allowDeveloperWrites: true }, clock, leaderboardTestConfig, socialTestConfig);
  dev.settleRound(dev.startDeveloperRound(1).id, 'SUCCESS', 1);
  assert.equal(dev.readDailyLeaderboard(1).count, 0);
  assert.equal(dev.readLeaderboard().find(e => e.isSelf)?.cleared, 1);
  const sandbox = new PlayerProgress({ testOnly: true, read: () => null, write: () => {} }, clock, leaderboardTestConfig, socialTestConfig);
  sandbox.settleRound(sandbox.startRound(1).id, 'SUCCESS', 1);
  assert.equal(sandbox.readDailyLeaderboard(1).count, 0);
  const player = new PlayerProgress(save, clock, leaderboardTestConfig, socialTestConfig);
  const round = player.startRound(2);
  const reopened = new PlayerProgress(save, clock, leaderboardTestConfig, socialTestConfig);
  reopened.settleRound(round.id, 'SUCCESS', 1);
  assert.equal(reopened.readDailyLeaderboard(1).self.cleared, 1);
});

test('daily standings use earliest tie and a stable detached roster with no read-side writes', () => {
  const self = { id: 'self', name: '我', avatarColor: '#888888', cleared: 4, reachedAt: noon(4), rank: 1, change: 3, isSelf: true, isNew: false };
  const bot = { ...self, id: 'bot-1', name: '模拟伙伴', isSelf: false };
  const days: PlayDay[] = [];
  const open = noon(10), day = touchPlayDay(days, open, [bot])!;
  markPlayDayClear(day, 2, open + 80_000);
  const before = JSON.stringify(days);
  assert.equal(projectDailyBoard(days, 1, self, () => open + 90_000).entries[0]!.id, 'bot-1');
  assert.equal(projectDailyBoard(days, 1, self, () => open + 90_000).self.rank, 2);
  assert.equal(JSON.stringify(days), before); assert.ok(isPlayDays(days, open + 90_000));
  const closed = projectDailyBoard(days, 1, self, () => day.closesAt);
  assert.deepEqual(projectDailyBoard(days, 1, self, () => day.closesAt + 86400_000).entries, closed.entries);
  assert.equal(touchPlayDay(days, open - 1, []), null, 'a backward clock cannot reopen a playing day');
  touchPlayDay(days, noon(11), [bot, { ...bot, id: 'bot-2' }, { ...bot, id: 'bot-3' }]);
  assert.ok(isPlayDays(days, noon(11)), 'a small roster with three partners must not produce duplicate IDs');
});
