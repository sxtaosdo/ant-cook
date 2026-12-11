import assert from 'node:assert/strict';
import test from 'node:test';
import { leaderboardTestConfig, socialTestConfig } from '../ant/support/leaderboardTestConfig';
import {
  PlayerProgress, PROGRESS_SAVE_KEY, PROGRESS_BACKUP_KEY, PROGRESS_CALENDAR_START,
  type ProgressSavePort,
} from '../../assets/Colony/scripts/application/playerProgress.js';

import { DAILY_TASKS } from '../../assets/Colony/scripts/application/dailyTasks';
import { readSocialConfig } from '../../assets/Colony/scripts/application/social/social';
import { readReceiptItem, readConstruction } from '../../assets/Colony/scripts/presentation/constructionPresentation';
const DAY = 86400000;
function setup(time = PROGRESS_CALENDAR_START) {
  const values = new Map<string, string>();
  let now = time;
  let failPrimary = false;
  const save: ProgressSavePort = {
    read: key => values.get(key) ?? null,
    write(key, value) { if (failPrimary && key === PROGRESS_SAVE_KEY) throw new Error('disk full'); values.set(key, value); },
  };
  const clock = { now: () => now };
  let progress = new PlayerProgress(save, clock, leaderboardTestConfig, socialTestConfig);
  return { values, save, clock, get progress() { return progress; }, setTime(value: number) { now = value; },
    advance(days: number) { now += days * DAY; }, fail(value: boolean) { failPrimary = value; },
    restart() { progress = new PlayerProgress(save, clock, leaderboardTestConfig, socialTestConfig); return progress; } };
}
function clear(progress: PlayerProgress, level: number) {
  const round = progress.startRound(level, 'main');
  return progress.settleRound(round.id, 'SUCCESS', 100);
}
function clearThrough(progress: PlayerProgress, count: number) {
  for (let n = progress.snapshot().clearedLevels.length + 1; n <= count; n++) clear(progress, n);
}
function challenge(progress: PlayerProgress) {
  const round = progress.startRound(progress.dailyChallengeIndex() + 1, 'daily');
  return progress.settleRound(round.id, 'SUCCESS', 100);
}

test('first stall milestones follow actual saved first clears and offer the next item', () => {
  const { progress } = setup();
  clearThrough(progress, 1);
  const before = readConstruction(progress.snapshot(), 0);
  assert.equal(before.stallCollected, false);
  assert.equal(before.primary.action, 'level:2');

  for (const [level, milestone, nextAction, detail] of [
    [2, 'open', 'level:3', /芒果已摆上/], [6, 'light', 'level:7', /灯笼已挂上/], [12, 'complete', 'theme:1', /摊位已摆满.*\n下一站/],
  ] as const) {
    clearThrough(progress, level);
    const saved = progress.snapshot();
    const result = readReceiptItem(saved, level, true, false)!;
    assert.equal(result.milestone, milestone);
    assert.equal(result.collected, level);
    assert.equal(readReceiptItem(saved, level, false, false)?.earned, false);
    assert.equal(readReceiptItem(saved, level, false, false)?.milestone, undefined);
    assert.equal(readReceiptItem(saved, level, true, true), undefined);
    const theme = readConstruction(saved, 0);
    const selected = theme.items.findIndex(item => item.id === result.itemId);
    const stall = readConstruction(saved, 0, selected);
    assert.equal(stall.primary.action, nextAction);
    assert.equal(stall.stallCollected, true);
    assert.match(stall.detail, detail);
    assert.equal(stall.completed, level === 12);
  }
  assert.equal(readConstruction(progress.snapshot(), 1).primary.action, 'level:13');
});

test('formal GM grants are dev-only and a locked developer round never corrupts the save', () => {
  const f = setup(), before = f.progress.snapshot();
  assert.throws(() => f.progress.applyDeveloperResources('coins'), /Preview/);
  assert.throws(() => f.progress.startDeveloperRound(6), /Preview/);
  const dev = new PlayerProgress({ ...f.save, allowDeveloperWrites: true }, f.clock, leaderboardTestConfig, socialTestConfig);
  assert.throws(() => dev.startRound(6), /前一关/, 'a normal game cannot use the developer bypass');
  dev.applyDeveloperResources('coins');
  const round = dev.startDeveloperRound(6);
  assert.equal(round.levelId, 6);
  assert.equal(dev.settleRound(round.id, 'SUCCESS', 100).firstClear, false);
  assert.equal(dev.isAdEligible(round.id, 'clear'), false);
  const reloaded = f.restart();
  assert.equal(reloaded.snapshot().coins, before.coins + 1000);
  assert.deepEqual(reloaded.snapshot().clearedLevels, before.clearedLevels);
  assert.equal(reloaded.snapshot().rounds[round.id]?.settled, true);
  assert.equal(clear(reloaded, 1).firstClear, true);
});

test('first challenge is per saved level, mode and Beijing day, including abandoned starts and reloads', () => {
  const midnight = Date.parse('2026-12-13T00:00:00+08:00');
  const f = setup(midnight - DAY - 50);
  clearThrough(f.progress, 20);
  // Start the measured rounds on a day with no earlier starts for these levels.
  f.setTime(midnight - 50);
  const first = f.progress.startRound(19);
  assert.equal(f.progress.isFirstChallengeToday(first.id), true);
  assert.equal(f.progress.isFirstChallengeToday('round-999'), false);
  const restarted = f.restart();
  const retry = restarted.startRound(19);
  assert.equal(retry.day, first.day);
  assert.equal(restarted.isFirstChallengeToday(retry.id), false, 'an unfinished round also counts');
  assert.equal(restarted.isFirstChallengeToday(first.id), true, 'later starts cannot change which round was first');
  assert.equal(restarted.isFirstChallengeToday(restarted.startRound(20).id), true);
  const order = restarted.startWeekendOrder(19, '2026-12-11');
  assert.equal(restarted.isFirstChallengeToday(order.id), true, 'a weekend board is separate from the same main level');
  assert.equal(restarted.isFirstChallengeToday(restarted.startWeekendOrder(19, '2026-12-11').id), false);
  f.setTime(midnight);
  const tomorrow = restarted.startRound(19);
  assert.notEqual(tomorrow.day, first.day);
  assert.equal(restarted.isFirstChallengeToday(tomorrow.id), true);
  f.setTime(midnight - 2 * 60_000);
  assert.equal(restarted.isFirstChallengeToday(restarted.startRound(19).id), false, 'rolling back does not reopen the previous day');
});

test('failed writes and isolated challenges do not consume the formal save first challenge', () => {
  const f = setup(); clearThrough(f.progress, 3);
  f.fail(true);
  assert.throws(() => f.progress.startRound(4), /disk full/);
  f.fail(false);
  const values = new Map(f.values);
  const isolated = new PlayerProgress({ testOnly: true, read: key => values.get(key) ?? null,
    write: (key, value) => { values.set(key, value); } }, f.clock, leaderboardTestConfig, socialTestConfig);
  assert.equal(isolated.isFirstChallengeToday(isolated.startRound(4).id), true);
  assert.equal(isolated.isFirstChallengeToday(isolated.startRound(4).id), false);
  const formal = f.restart();
  const first = formal.startRound(4);
  assert.equal(formal.isFirstChallengeToday(first.id), true);
  formal.settleRound(first.id, 'FAIL', 0);
  assert.equal(formal.isFirstChallengeToday(formal.startRound(4).id), false);
});

test('a save with nine clears opens level ten after reload, independent of the last GM board', () => {
  const f = setup(); clearThrough(f.progress, 9);
  const dev = new PlayerProgress({ ...f.save, allowDeveloperWrites: true }, f.clock, leaderboardTestConfig, socialTestConfig);
  const skipped = dev.startDeveloperRound(11);
  assert.equal(dev.settleRound(skipped.id, 'SUCCESS', 100).firstClear, false);
  dev.startDeveloperRound(27);
  assert.equal(f.restart().nextLevel(), 10);
  assert.equal(clear(f.progress, 10).firstClear, true);
  assert.equal(f.restart().nextLevel(), 11);
  assert.deepEqual(f.progress.snapshot().clearedLevels, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('partners depend on the completed level ID, including isolated sparse fixtures', () => {
  const values = new Map<string, string>();
  const progress = new PlayerProgress({ testOnly: true, read: key => values.get(key) ?? null,
    write: (key, value) => { values.set(key, value); } }, { now: () => PROGRESS_CALENDAR_START }, leaderboardTestConfig, socialTestConfig);
  const round = progress.startRound(3);
  assert.equal(progress.socialAvailable(), false);
  progress.settleRound(round.id, 'SUCCESS', 0);
  assert.deepEqual(progress.snapshot().clearedLevels, [3]);
  assert.equal(progress.socialAvailable(), true);
  assert.equal(progress.socialUnlockHint(), '通关第3关后解锁伙伴');
});

test('failed third-level save cannot unlock partners; retry and restart preserve the unlock', () => {
  const env = setup(); clearThrough(env.progress, 2);
  const round = env.progress.startRound(3);
  env.fail(true);
  assert.throws(() => env.progress.settleRound(round.id, 'SUCCESS', 0), /disk full/);
  assert.equal(env.progress.socialAvailable(), false);
  assert.throws(() => env.progress.followPartner('bot-1', true), /通关第3关后解锁伙伴/);
  env.fail(false); env.progress.settleRound(round.id, 'SUCCESS', 0);
  assert.equal(env.restart().socialAvailable(), true);
  const before = env.progress.snapshot().coins;
  assert.equal(env.progress.settleRound(round.id, 'SUCCESS', 0).duplicate, true);
  assert.equal(env.progress.snapshot().coins, before);
});

test('partner unlock threshold is validated configuration and supplies its own hint', () => {
  const config = readSocialConfig({ ...socialTestConfig, unlockClears: 5 });
  for (const unlockClears of [0, 61, 2.5, '3']) assert.throws(() => readSocialConfig({ ...socialTestConfig, unlockClears }));
  const values = new Map<string, string>();
  const progress = new PlayerProgress({ read: key => values.get(key) ?? null,
    write: (key, value) => { values.set(key, value); } }, { now: () => PROGRESS_CALENDAR_START }, leaderboardTestConfig, config);
  clearThrough(progress, 4); assert.equal(progress.socialAvailable(), false);
  assert.equal(progress.socialUnlockHint(), '通关第5关后解锁伙伴');
  clear(progress, 5); assert.equal(progress.socialAvailable(), true);
});

test('partner unlock notice is a saved transition, survives retry, and never repeats', () => {
  const env = setup(); clearThrough(env.progress, 2);
  const round = env.progress.startRound(3);
  env.fail(true);
  assert.throws(() => env.progress.settleRound(round.id, 'SUCCESS', 0), /disk full/);
  assert.equal(env.progress.snapshot().rewardLedger.includes('notice:partner-unlock'), false);
  env.fail(false);
  env.progress.settleRound(round.id, 'SUCCESS', 0);
  assert.equal(env.progress.snapshot().coins, 120);
  env.restart().settleRound(round.id, 'SUCCESS', 0);
  env.fail(true); assert.throws(() => env.progress.takePartnerUnlockNotice(), /disk full/);
  env.fail(false); assert.match(env.restart().takePartnerUnlockNotice()!, /伙伴已解锁/);
  assert.equal(env.restart().takePartnerUnlockNotice(), null);
  clear(env.progress, 3); clear(env.progress, 4);
  assert.equal(env.progress.takePartnerUnlockNotice(), null);
  assert.equal(env.progress.snapshot().rewardLedger.filter(id => id === 'notice:partner-unlock').length, 1);
});

test('already unlocked legacy saves do not receive an upgrade unlock notice or reward', () => {
  const env = setup(); clearThrough(env.progress, 3);
  const saved = env.progress.snapshot();
  saved.rewardLedger = saved.rewardLedger.filter(id => !id.startsWith('notice:partner-unlock'));
  saved.pendingMessages = [];
  env.values.set(PROGRESS_SAVE_KEY, JSON.stringify(saved));
  env.restart();
  assert.equal(env.progress.socialAvailable(), true);
  clear(env.progress, 4);
  assert.equal(env.progress.takePartnerUnlockNotice(), null);
  assert.equal(env.progress.snapshot().coins, saved.coins + 40);
});

test('saved partner unlock stays available through threshold increases; threshold decreases do not invent an upgrade notice', () => {
  const env = setup(); clearThrough(env.progress, 3); env.progress.takePartnerUnlockNotice();
  const raised = new PlayerProgress(env.save, env.clock, leaderboardTestConfig, readSocialConfig({ ...socialTestConfig, unlockClears: 5 }));
  assert.equal(raised.socialAvailable(), true);
  clear(raised, 4); clear(raised, 5);
  assert.equal(raised.takePartnerUnlockNotice(), null);
  const old = raised.snapshot(); old.rewardLedger = old.rewardLedger.filter(id => !id.startsWith('notice:partner-unlock'));
  old.rewardLedger.push('notice:partner-unlock:3'); env.values.set(PROGRESS_SAVE_KEY, JSON.stringify(old));
  assert.equal(new PlayerProgress(env.save, env.clock, leaderboardTestConfig, readSocialConfig({ ...socialTestConfig, unlockClears: 6 })).socialAvailable(), true);
  const another = setup(); clearThrough(another.progress, 2);
  const higher = new PlayerProgress(another.save, another.clock, leaderboardTestConfig, readSocialConfig({ ...socialTestConfig, unlockClears: 5 }));
  clear(higher, 3); assert.equal(higher.socialAvailable(), false);
  const lower = new PlayerProgress(another.save, another.clock, leaderboardTestConfig, socialTestConfig);
  assert.equal(lower.socialAvailable(), true); assert.equal(lower.takePartnerUnlockNotice(), null);
});

test('first clear is atomic and idempotent across callbacks, replay and restart', () => {
  const env = setup();
  const round = env.progress.startRound(1);
  env.restart();
  assert.deepEqual(env.progress.settleRound(round.id, 'SUCCESS', 10), { duplicate: false, firstClear: true, coins: 40, stars: 0 });
  assert.equal(env.progress.settleRound(round.id, 'SUCCESS', 10).duplicate, true);
  clear(env.progress, 1);
  env.restart();
  assert.equal(env.progress.snapshot().coins, 40);
  assert.equal(env.progress.snapshot().stars, 0);
  assert.equal(env.progress.snapshot().totals.transported, 110);
  const firstTheme = env.progress.themeBasketProgress()[0]!;
  assert.equal(firstTheme.items.find(item => item.id === 'mango')!.count, 1);
  assert.equal(firstTheme.items.find(item => item.kind === 'stall')!.count, 0);
  assert.throws(() => env.progress.startRound(3), /前一关/);
});

test('theme baskets derive from first main clears across replay, daily challenge and restart', () => {
  const env = setup();
  const first = env.progress.themeBasketProgress();
  assert.equal(first.length, 5);
  assert.equal(first[0]!.unlocked, true);
  assert.equal(first[1]!.unlocked, false);
  clearThrough(env.progress, 12);
  assert.deepEqual(env.progress.themeBasketProgress()[0]!.items.map(item => item.count), Array(12).fill(1));
  assert.equal(env.progress.themeBasketProgress()[1]!.unlocked, true);
  clear(env.progress, 1);
  challenge(env.progress);
  assert.deepEqual(env.restart().themeBasketProgress()[0]!.items.map(item => item.count), Array(12).fill(1));
  clearThrough(env.progress, 60);
  assert.ok(env.progress.themeBasketProgress().every(theme => theme.cleared === 12 && theme.items.every(item => item.count === item.target)));
});

test('failed save rolls back memory and leaves a usable backup; corrupt saves are never silently reset', () => {
  const env = setup();
  const round = env.progress.startRound(1);
  const before = env.progress.snapshot();
  env.fail(true);
  assert.throws(() => env.progress.settleRound(round.id, 'SUCCESS', 10), /disk full/);
  assert.deepEqual(env.progress.snapshot(), before);
  env.fail(false);
  env.values.set(PROGRESS_SAVE_KEY, 'broken');
  assert.equal(env.restart().recoveredBackup, true);
  assert.equal(env.progress.settleRound(round.id, 'SUCCESS', 10).coins, 40);
  env.values.set(PROGRESS_SAVE_KEY, '{}'); env.values.set(PROGRESS_BACKUP_KEY, '{}');
  assert.throws(() => env.restart(), /存档损坏/);
  assert.equal(env.values.get(PROGRESS_SAVE_KEY), '{}');
});

test('all five themes complete from first clears without construction stars or spending legacy assets', () => {
  const env = setup();
  const legacy = env.progress.snapshot(); legacy.stars = 17; legacy.stalls[0] = 3; legacy.districts = [0];
  env.values.set(PROGRESS_SAVE_KEY, JSON.stringify(legacy)); env.restart();
  clearThrough(env.progress, 60);
  const before = env.progress.snapshot();
  assert.equal(before.stars, 17);
  assert.ok(env.progress.themeBasketProgress().every(theme => theme.items.every(item => item.count === item.target)));
  assert.throws(() => env.progress.build(0), /关卡收集/);
  assert.throws(() => env.progress.finishDistrict(0), /自动完成/);
  assert.throws(() => env.progress.redeemDecoration(0), /关卡收集/);
  assert.throws(() => env.progress.equipDecoration(0, 'lantern'), /自动展示/);
  assert.deepEqual(env.progress.snapshot(), before);
  const round = env.progress.startRound(1); env.progress.settleRound(round.id, 'FAIL', 0);
  assert.equal(env.progress.snapshot().coins, before.coins);
  assert.deepEqual(env.progress.snapshot().stalls, before.stalls);
  assert.throws(() => env.progress.startRound(61), /不存在/);
});

test('sign-in is cumulative, Beijing midnight resets once, and clock rollback cannot mint rewards', () => {
  const env = setup(PROGRESS_CALENDAR_START + DAY - 1000);
  clearThrough(env.progress, 3);
  env.progress.claimSignIn();
  assert.throws(() => env.progress.claimSignIn(), /已签到/);
  env.setTime(PROGRESS_CALENDAR_START + DAY);
  env.progress.claimSignIn();
  env.advance(4); env.progress.claimSignIn();
  env.setTime(PROGRESS_CALENDAR_START);
  assert.equal(env.progress.snapshot().clockRolledBack, true);
  assert.throws(() => env.progress.claimSignIn(), /时间回退/);
  env.setTime(PROGRESS_CALENDAR_START + 6 * DAY);
  for (let i = 0; i < 4; i++) { env.progress.claimSignIn(); env.advance(1); }
  assert.equal(env.progress.snapshot().signInCount, 7);
  assert.equal(env.progress.snapshot().vouchers, 1);
});

test('eight daily tasks remain completable at main cap and rewards total sixty', () => {
  const env = setup(); clearThrough(env.progress, 60); env.advance(1); env.progress.snapshot();
  for (let i = 0; i < 5; i++) clear(env.progress, 1);
  challenge(env.progress);
  const round = env.progress.startRound(1); env.progress.recordDailyTool(round.id, 'slot');
  const startAt = env.clock.now(); env.setTime(startAt + 900000);
  env.progress.recordDailyTime({ sequence: 1, startAt, endAt: env.clock.now(), onlineMs: 900000, boostMs: 120000 });
  const coins = env.progress.snapshot().coins;
  for (const task of DAILY_TASKS) env.progress.claimDailyTask(task.id);
  assert.equal(env.progress.snapshot().coins, coins + 60);
  assert.throws(() => env.progress.claimDailyTask('win-1'), /已领取/);
  assert.equal(challenge(env.progress).firstClear, false);
  env.advance(1); assert.deepEqual(env.progress.snapshot().daily.tasks.claimed, []);
  assert.equal('rerollOrder' in env.progress, false);
});

test('streak starts at level six, replay does not advance and failure resets', () => {
  const { progress } = setup();
  clearThrough(progress, 7);
  assert.equal(progress.snapshot().streak, 2);
  clear(progress, 1);
  assert.equal(progress.snapshot().streak, 2);
  assert.equal(clear(progress, 8).coins, 60);
  const round = progress.startRound(9); progress.settleRound(round.id, 'FAIL', 0);
  assert.equal(progress.snapshot().streak, 0);
  assert.equal(clear(progress, 9).coins, 40);
});

test('round captures weekend and season; late settlement auto-delivers expired milestones exactly once', () => {
  const env = setup(PROGRESS_CALENDAR_START + 6 * DAY);
  clearThrough(env.progress, 22); // 21 and 22 score this weekend.
  const round = env.progress.startRound(23);
  env.advance(1);
  env.progress.settleRound(round.id, 'SUCCESS', 100);
  const weekend = round.weekend;
  assert.equal(env.progress.snapshot().weekends[weekend].points, 3);
  assert.deepEqual(env.progress.snapshot().weekends[weekend].claimed, [0]);
  const coins = env.progress.snapshot().coins;
  env.restart();
  assert.equal(env.progress.snapshot().coins, coins);
  env.setTime(PROGRESS_CALENDAR_START + 28 * DAY);
  env.restart();
  const season = env.progress.snapshot().seasons[round.season];
  assert.equal(season.points, 120);
  assert.deepEqual(season.claimed, [1]);
  const after = env.progress.snapshot().coins;
  env.restart(); assert.equal(env.progress.snapshot().coins, after);
});

test('daily challenge opened before midnight retains its original reward day', () => {
  const env = setup(PROGRESS_CALENDAR_START + DAY - 1000);
  clearThrough(env.progress, 10);
  const round = env.progress.startRound(env.progress.dailyChallengeIndex() + 1, 'daily');
  env.advance(1);
  assert.equal(env.progress.settleRound(round.id, 'SUCCESS', 100).coins, 40);
  assert.equal(challenge(env.progress).coins, 40);
  assert.equal(env.progress.snapshot().dailyCompleted.length, 2);
});

test('ad receipts are idempotent and extra supplies cannot grow slots or be bought twice', () => {
  const { progress } = setup();
  clearThrough(progress, 3);
  progress.claimStarterDiamonds();
  const round = progress.startRound(4);
  progress.buyExtraSupply(round.id, 'trowel', 'diamond');
  const { coins, diamonds } = progress.snapshot();
  assert.throws(() => progress.buyExtraSupply(round.id, 'compass', 'diamond'), /无法领取/);
  assert.throws(() => progress.grantAdReward('supply', round.id, 'supply', 'compass'), /无法领取/);
  assert.equal(progress.snapshot().coins, coins);
  assert.equal(progress.snapshot().diamonds, diamonds);
  progress.settleRound(round.id, 'SUCCESS', 100);
  assert.equal(progress.grantAdReward('reward-1', round.id, 'clear'), true);
  assert.equal(progress.grantAdReward('reward-1', round.id, 'clear'), false);
  assert.throws(() => progress.grantAdReward('reward-2', round.id, 'clear'), /无法领取/);
});

test('extra supply uses a return token first then costs ten diamonds without spending coins', () => {
  const env = setup();
  clearThrough(env.progress, 60);
  env.advance(7); env.restart();
  clear(env.progress, 1); env.progress.claimReturn(0);
  env.progress.claimStarterDiamonds();
  const before = env.progress.snapshot();
  const tokenRound = env.progress.startRound(1);
  env.progress.buyExtraSupply(tokenRound.id, 'trowel', 'token');
  assert.equal(env.progress.snapshot().supplyTokens, before.supplyTokens - 1);
  assert.equal(env.progress.snapshot().diamonds, before.diamonds);
  const diamondRound = env.progress.startRound(1);
  env.progress.buyExtraSupply(diamondRound.id, 'compass', 'diamond');
  assert.equal(env.progress.snapshot().diamonds, before.diamonds - 10);
  assert.equal(env.progress.snapshot().coins, before.coins);
});

test('failed diamond supply save preserves diamonds and leaves the round eligible', () => {
  const env = setup(); env.progress.claimStarterDiamonds();
  const round = env.progress.startRound(1);
  const before = env.progress.snapshot();
  env.fail(true);
  assert.throws(() => env.progress.buyExtraSupply(round.id, 'trowel', 'diamond'), /disk full/);
  assert.deepEqual(env.progress.snapshot(), before);
});

test('unfunded supply choices do not consume currency or mark the round', () => {
  const env = setup();
  const round = env.progress.startRound(1);
  const before = env.progress.snapshot();
  assert.throws(() => env.progress.buyExtraSupply(round.id, 'trowel', 'diamond'), /钻石不足/);
  assert.throws(() => env.progress.buyExtraSupply(round.id, 'trowel', 'token'), /补给券不足/);
  assert.deepEqual(env.progress.snapshot(), before);
});

test('newcomer, collection, achievements, return and tutorials have durable one-time rewards', () => {
  const env = setup();
  clearThrough(env.progress, 20);
  env.progress.claimNewcomer(0);
  assert.throws(() => env.progress.claimNewcomer(0), /已领取/);
  env.progress.redeemCollection('lantern');
  env.progress.claimNewcomer(3);
  env.progress.claimAchievement('clear-20');
  assert.throws(() => env.progress.claimAchievement('clear-20'), /已领取/);
  assert.equal(env.progress.takeTutorial(), 'construction');
  assert.equal(env.progress.takeTutorial(), null);
  env.advance(7); env.restart();
  assert.ok(env.progress.snapshot().returnVisit);
  assert.equal(env.progress.takeTutorial(), 'daily');
  clear(env.progress, 21);
  env.progress.claimReturn(0);
  assert.throws(() => env.progress.claimReturn(0), /已领取/);
});

test('structurally valid JSON with broken progression or round identity restores backup', () => {
  for (const mutate of [
    (s: ReturnType<PlayerProgress['snapshot']>) => { s.clearedLevels = [60]; },
    (s: ReturnType<PlayerProgress['snapshot']>) => { s.nextRound = 0; },
    (s: ReturnType<PlayerProgress['snapshot']>) => { s.rounds['round-1'].result = 'FAIL'; },
    (s: ReturnType<PlayerProgress['snapshot']>) => { s.rounds['round-1'].day = '2026-99-90'; },
    (s: ReturnType<PlayerProgress['snapshot']>) => { s.maxTime = Number.MAX_SAFE_INTEGER; },
  ]) {
    const env = setup(); env.progress.startRound(1);
    // Make both storage slots contain this durable, valid round before introducing corruption.
    env.progress.acknowledgeMessages();
    const bad = env.progress.snapshot(); mutate(bad);
    env.values.set(PROGRESS_SAVE_KEY, JSON.stringify(bad));
    assert.equal(env.restart().recoveredBackup, true);
    assert.equal(env.progress.snapshot().rounds['round-1'].settled, false);
  }
});

test('weekend is completable after content cap using three daily challenges', () => {
  const env = setup(); clearThrough(env.progress, 60);
  env.advance(4);
  for (let i = 0; i < 3; i++) { challenge(env.progress); if (i < 2) env.advance(1); }
  const period = env.progress.calendar().weekend;
  assert.equal(env.progress.snapshot().weekends[period].points, 15);
  env.progress.claimWeekend(0); env.progress.claimWeekend(1); env.progress.claimWeekend(2);
  assert.equal(env.progress.snapshot().weekends[period].claimed.length, 3);
});

test('completed rewarded video crossing midnight grants once against the captured day quota', () => {
  const env = setup(PROGRESS_CALENDAR_START + DAY - 1000);
  const round = env.progress.startRound(1); env.progress.settleRound(round.id, 'SUCCESS', 10);
  env.advance(1);
  assert.equal(env.progress.grantAdReward('crossday', round.id, 'clear'), true);
  assert.equal(env.progress.snapshot().coins, 80);
  assert.equal(env.progress.snapshot().daily.adClears, 0);
  assert.equal(env.progress.snapshot().adDays[round.day].clears, 1);
  env.restart();
  assert.equal(env.progress.grantAdReward('crossday', round.id, 'clear'), false);
});

test('return tasks work through replay at content cap, supply tokens and decoration choices persist', () => {
  const env = setup(); clearThrough(env.progress, 60);
  const legacy = env.progress.snapshot(); legacy.stalls[0] = 3; legacy.decorations.push('stall-0-lantern'); legacy.equippedDecorations[0] = 'lantern';
  env.values.set(PROGRESS_SAVE_KEY, JSON.stringify(legacy)); env.restart();
  env.advance(7); env.restart();
  clear(env.progress, 1); env.progress.claimReturn(0);
  const before = env.progress.snapshot().coins;
  const round = env.progress.startRound(1); env.progress.buyExtraSupply(round.id, 'compass', 'token');
  assert.equal(env.progress.snapshot().coins, before);
  assert.equal(env.progress.snapshot().supplyTokens, 0);
  env.restart();
  assert.equal(env.progress.snapshot().equippedDecorations[0], 'lantern');
  assert.throws(() => env.progress.equipDecoration(0, 'base'), /自动展示/);
  assert.equal(env.progress.snapshot().equippedDecorations[0], 'lantern');
});

test('daily challenge ID matches the content catalog UTC day rotation', () => {
  const env = setup(); clearThrough(env.progress, 10);
  for (let day = 0; day < 31; day++) {
    const date = env.progress.snapshot().daily.day;
    const index = Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY) % 30;
    assert.equal(env.progress.dailyChallengeIndex(), index);
    assert.equal(env.progress.startRound(index + 1, 'daily').levelId, index + 1);
    env.advance(1);
  }
});

test('ad preflight uses captured quota and full completion still awards after a mid-video clock change', () => {
  const env = setup();
  const round = env.progress.startRound(1); env.progress.settleRound(round.id, 'SUCCESS', 10);
  assert.equal(env.progress.isAdEligible(round.id, 'clear'), true);
  env.setTime(PROGRESS_CALENDAR_START - DAY);
  assert.equal(env.progress.isAdEligible(round.id, 'clear'), false);
  // Request had already passed preflight; this callback is the platform's complete-watch acknowledgement.
  assert.equal(env.progress.grantAdReward('completed-before-clock-check', round.id, 'clear'), true);
  assert.deepEqual(env.progress.adQuota(round.id), { day: round.day, clears: 1, supplies: 0 });
  assert.equal(env.progress.isAdEligible(round.id, 'clear'), false);
});

test('an unsupported pending content version is retained without granting a mismatched clear', () => {
  const env = setup(); const round = env.progress.startRound(1);
  const saved = env.progress.snapshot(); saved.rounds[round.id].contentVersion = 'unavailable-content-v2';
  env.values.set(PROGRESS_SAVE_KEY, JSON.stringify(saved)); env.restart();
  assert.throws(() => env.progress.settleRound(round.id, 'SUCCESS', 10), /内容版本/);
  assert.equal(env.progress.snapshot().rounds[round.id].settled, false);
  assert.equal(env.progress.snapshot().stars, 0);
});

test('local baseline records cohort, active days, sessions and idempotent failures', () => {
  const env = setup(); clear(env.progress, 1);
  const failed = env.progress.startRound(2);
  env.progress.settleRound(failed.id, 'FAIL', 10); env.progress.settleRound(failed.id, 'FAIL', 10);
  env.advance(1); env.restart(); env.restart();
  const s = env.progress.snapshot();
  assert.equal(s.createdAt, PROGRESS_CALENDAR_START);
  assert.equal(s.firstBuildAt, null);
  assert.equal(s.sessionCount, 3);
  assert.equal(s.activeDays.length, 2);
  assert.equal(s.totals.failures, 1);
  assert.equal(s.rounds[failed.id].completedAt, PROGRESS_CALENDAR_START);
});



test('stage goals advance from first main clears and persist independently of daily tasks', () => {
  const env = setup();
  clearThrough(env.progress, 5);
  assert.equal(env.progress.readStageGoals()[0]!.progress, 5);
  assert.throws(() => env.progress.claimStageGoal('6'), /未完成/);
  clear(env.progress, 1);
  assert.equal(env.progress.readStageGoals()[0]!.progress, 5);
  clear(env.progress, 6);
  const coins = env.progress.snapshot().coins;
  env.progress.claimStageGoal('6');
  assert.equal(env.progress.snapshot().coins, coins + 20);
  assert.equal(env.progress.readStageGoals()[0]!.claimed, true);
  assert.throws(() => env.progress.claimStageGoal('6'), /已领取/);
  assert.throws(() => env.progress.claimStageGoal('unknown'), /未完成/);
  env.advance(1);
  env.restart();
  assert.equal(env.progress.snapshot().daily.tasks.wins, 0);
  assert.equal(env.progress.readStageGoals()[0]!.claimed, true);
  clearThrough(env.progress, 10);
  challenge(env.progress);
  assert.equal(env.progress.readStageGoals()[1]!.progress, 10);
});

test('stage goal reward rolls back on failed primary save and remains retryable after restart', () => {
  const env = setup();
  clearThrough(env.progress, 6);
  const before = env.progress.snapshot();
  env.fail(true);
  assert.throws(() => env.progress.claimStageGoal('6'), /disk full/);
  assert.deepEqual(env.progress.snapshot(), before);
  env.fail(false);
  env.restart();
  assert.equal(env.progress.readStageGoals()[0]!.claimed, false);
  env.progress.claimStageGoal('6');
  assert.equal(env.restart().snapshot().coins, before.coins + 20);
  assert.equal(env.progress.snapshot().rewardLedger.filter(id => id === 'stage-goal:6').length, 1);
});

test('legacy completed campaigns can claim each stage once without schema or board migration', () => {
  const env = setup();
  clearThrough(env.progress, 60);
  const before = env.progress.snapshot();
  const ids = env.progress.readStageGoals().map(goal => goal.id);
  for (const id of ids) env.progress.claimStageGoal(id);
  const after = env.restart().snapshot();
  assert.equal(after.version, 6);
  assert.equal(after.coins, before.coins + 280);
  assert.deepEqual(after.clearedLevels, before.clearedLevels);
  assert.deepEqual(after.daily.tasks, before.daily.tasks);
  assert.deepEqual(after.rounds, before.rounds);
  assert.ok(env.progress.readStageGoals().every(goal => goal.claimed));
});
