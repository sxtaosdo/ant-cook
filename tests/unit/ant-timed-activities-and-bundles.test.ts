import test from 'node:test';
import assert from 'node:assert/strict';
import { PlayerProgress, PROGRESS_SAVE_KEY, type PlayerProgressSnapshot } from '../../assets/Colony/scripts/application/playerProgress';
import { eventHonor, eventVisit, MEAL_AIDS, signInRun, visibleActivityWindows, PROGRESS_CALENDAR_START, WEEKEND_ORDER_PREVIEW } from '../../assets/Colony/scripts/application/timedActivities';
import { SUPPLY_BUNDLES } from '../../assets/Colony/scripts/application/supplyCatalog';
import { DispatchComboManager } from '../../assets/Colony/scripts/application/dispatchCombo';
import { leaderboardTestConfig, socialTestConfig } from '../ant/support/leaderboardTestConfig';

const at = (day: string, time: string) => Date.parse(`${day}T${time}+08:00`);
const HOUR = 3600000, DAY = HOUR * 24;
function fixture(start = at('2027-02-19', '12:00:00'), testOnly = false) {
  let now = start, fail = false;
  const store = new Map<string, string>();
  const save = { testOnly, read: (key: string) => store.get(key) ?? null, write(key: string, value: string) {
    if (fail && key === PROGRESS_SAVE_KEY) throw new Error('disk full');
    store.set(key, value);
  } };
  const load = () => new PlayerProgress(save, { now: () => now }, leaderboardTestConfig, socialTestConfig);
  let p = load();
  return { get p() { return p; }, setTime(value: number) { now = value; }, fail(value: boolean) { fail = value; },
    reload() { p = load(); }, seed(edit: (s: PlayerProgressSnapshot) => void) {
      const s = JSON.parse(store.get(PROGRESS_SAVE_KEY)!) as PlayerProgressSnapshot; edit(s); store.set(PROGRESS_SAVE_KEY, JSON.stringify(s)); p = load();
    }, levels(n: number) { for (let i = 1; i <= n; i++) p.settleRound(p.startRound(i).id, 'SUCCESS', 1, ['lamp']); },
  };
}

test('meal, weekend and 28-day windows use one Beijing half-open rule including exact lead, start, and cutoff', () => {
  const verify = (id: string, start: number, end: number) => {
    const find = (t: number) => visibleActivityWindows(t).find(w => w.id === id && w.start === start);
    assert.equal(find(start - 2 * HOUR - 1), undefined);
    assert.equal(find(start - 2 * HOUR)?.phase, 'preview');
    assert.equal(find(start - 1)?.phase, 'preview');
    assert.equal(find(start)?.phase, 'open');
    assert.equal(find(end - 1)?.phase, 'open');
    assert.equal(find(end), undefined);
  };
  for (const { id, hour } of MEAL_AIDS) {
    const start = at('2027-02-20', '00:00:00') + hour * HOUR;
    verify(id, start, start + 2 * HOUR);
  }
  verify('weekend', at('2027-02-19', '00:00:00'), at('2027-02-22', '00:00:00'));
  assert.ok(!visibleActivityWindows(PROGRESS_CALENDAR_START - 28 * DAY - HOUR).some(w => w.id === 'season'));
  verify('season', PROGRESS_CALENDAR_START, PROGRESS_CALENDAR_START + 28 * DAY);
  verify('season', PROGRESS_CALENDAR_START + 28 * DAY, PROGRESS_CALENDAR_START + 56 * DAY);
  const overlap = visibleActivityWindows(PROGRESS_CALENDAR_START + 28 * DAY - HOUR).filter(w => w.id === 'season');
  assert.deepEqual(overlap.map(w => w.phase), ['open', 'preview']);
  assert.deepEqual(visibleActivityWindows(at('2027-02-20', '19:10:00')).slice(0, 2).map(w => [w.id, w.phase]), [['dinner', 'open'], ['supper', 'preview']]);
});

test('meal claims are not earned by opening, fail without credit, save once, and do not pay after cutoff or rollback', () => {
  const f = fixture(at('2027-02-19', '09:59:00'));
  assert.deepEqual(f.p.eventWindows(), []);
  f.levels(20); const base = f.p.wallet().coins;
  f.setTime(at('2027-02-19', '10:00:00'));
  assert.throws(() => f.p.claimMeal('lunch', '2027-02-19'), /时段/);
  f.setTime(at('2027-02-19', '12:00:00'));
  assert.throws(() => f.p.claimMeal('lunch', '2027-02-18'), /时段/);
  f.fail(true); assert.throws(() => f.p.claimMeal('lunch', '2027-02-19'), /disk full/);
  assert.equal(f.p.wallet().coins, base);
  f.fail(false); assert.equal(f.p.claimMeal('lunch', '2027-02-19'), true); f.reload();
  assert.equal(f.p.claimMeal('lunch', '2027-02-19'), false);
  f.setTime(at('2027-02-19', '20:00:00'));
  assert.throws(() => f.p.claimMeal('dinner', '2027-02-19'), /时段/);
  assert.ok(!f.p.eventWindows().some(w => w.id === 'dinner'));
  f.setTime(at('2027-02-19', '19:59:30'));
  assert.ok(!f.p.eventWindows().some(w => w.id === 'dinner'));
  assert.throws(() => f.p.claimMeal('dinner', '2027-02-19'), /时段/);
  f.setTime(at('2027-02-19', '20:00:00')); f.p.flushCurrent();
  f.setTime(at('2027-02-19', '19:10:00'));
  assert.throws(() => f.p.claimMeal('dinner', '2027-02-19'), /回退/);
  assert.equal(f.p.wallet().coins, base + 10);
});

test('event honors count one per successful Beijing settlement day, exclude GM and failures, and retain past honors', () => {
  const fri = at('2027-02-19', '12:00:00'), f = fixture(fri); f.levels(20);
  const visit = (d: string) => eventVisit('weekend', '2027-02-19', d);
  const win = (assisted = false) => f.p.settleRound(f.p.startRound(1).id, 'SUCCESS', 1, [], 0, assisted);
  win(); win();
  assert.equal(f.p.snapshot().rewardLedger.filter(id => id === visit('2027-02-19')).length, 1);
  f.setTime(fri + DAY);
  f.p.settleRound(f.p.startRound(1).id, 'FAIL', 0); win(true);
  assert.ok(!f.p.snapshot().rewardLedger.includes(visit('2027-02-20')));
  const carry = f.p.startRound(1); f.setTime(fri + 2 * DAY); f.p.settleRound(carry.id, 'SUCCESS', 1);
  assert.ok(f.p.snapshot().rewardLedger.includes(visit('2027-02-21')));
  const earned = eventHonor('weekend', '2027-02-19');
  f.setTime(fri + 3 * DAY); f.reload();
  assert.ok(f.p.snapshot().rewardLedger.includes(earned));
  assert.ok(!f.p.eventWindows().some(w => w.id === 'weekend'));
  assert.throws(() => f.p.claimWeekend(0, '2027-02-19'), /结束/);
  const isolated = fixture(fri, true); isolated.levels(20);
  isolated.p.settleRound(isolated.p.startRound(7).id, 'SUCCESS', 1, [], 200);
  assert.ok(!isolated.p.snapshot().rewardLedger.some(id => /^(honor|event-day):/.test(id)));
});

test('longest streak stays earned after a missed day; combo uses distinct actual launches and retains the peak', () => {
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2027, 0, i + 1)).toISOString().slice(0, 10));
  assert.deepEqual(signInRun(days, '2027-01-31'), { current: 30, longest: 30, firstWeek: '2027-01-07', firstMonth: '2027-01-30' });
  assert.deepEqual(signInRun([...days, '2027-02-01', '2027-02-01'], '2027-02-01'), { current: 1, longest: 30, firstWeek: '2027-01-07', firstMonth: '2027-01-30' });
  assert.deepEqual(signInRun(['2027-02-28', '2027-02-29'], '2027-03-01'), { current: 1, longest: 1 });
  const m = new DispatchComboManager();
  for (let i = 0; i < 200; i++) { m.recordDispatch(`cell-${i}`, 1); m.advance(120); }
  m.recordDispatch('cell-1', 1); m.advance(2500);
  assert.equal(m.snapshot().count, 0); assert.equal(m.peakDispatch, 200);
  const f = fixture(); f.levels(7);
  f.p.settleRound(f.p.startRound(7).id, 'SUCCESS', 200, ['slot'], m.peakDispatch);
  assert.ok(!f.p.snapshot().rewardLedger.includes('honor:clean:7'));
  f.p.settleRound(f.p.startRound(7).id, 'SUCCESS', 200);
  assert.ok(f.p.snapshot().rewardLedger.includes('honor:clean:7'));
  assert.ok(f.p.snapshot().rewardLedger.includes('honor:dispatch-200'));
});

test('three season honors require 12 distinct live days in each season, not carried points', () => {
  const start = at('2027-02-08', '12:00:00');
  const f = fixture(start); f.levels(20);
  const deliver = () => f.p.settleRound(f.p.startRound(1).id, 'SUCCESS', 1);
  for (let period = 0; period < 3; period++) {
    for (let day = 0; day < 11; day++) {
      f.setTime(start + (period * 28 + day) * DAY);
      deliver(); deliver();
    }
    assert.equal(f.p.snapshot().rewardLedger.filter(id => id.startsWith('honor:season:')).length, period);
    f.setTime(start + (period * 28 + 11) * DAY); deliver();
    assert.equal(f.p.snapshot().rewardLedger.filter(id => id.startsWith('honor:season:')).length, period + 1);
  }
  f.reload(); assert.equal(f.p.snapshot().rewardLedger.filter(id => id.startsWith('honor:season:')).length, 3);
});

test('bundle buying is all-or-nothing with real base and bonus stock and matching persisted order identity', () => {
  const f = fixture(); f.seed(s => { s.coins = 300; });
  f.fail(true); assert.throws(() => f.p.buySupplyBundle('dispatch', 'order-1'), /disk full/);
  assert.equal(f.p.wallet().coins, 300); assert.equal(f.p.snapshot().toolInventory.lamp ?? 0, 0);
  f.fail(false); assert.equal(f.p.buySupplyBundle('dispatch', 'order-1'), 'bought'); f.reload();
  assert.equal(f.p.buySupplyBundle('dispatch', 'order-1'), 'duplicate');
  assert.throws(() => f.p.buySupplyBundle('restock', 'order-1'), /其他礼包/);
  assert.equal(f.p.buySupplyBundle('restock', 'order-2'), 'short');
  const s = f.p.snapshot();
  assert.equal(s.coins, 150); assert.deepEqual([s.toolInventory.swap, s.toolInventory.clip, s.toolInventory.lamp], [1, 1, undefined]);
  assert.equal(f.p.buySupplyBundle('start', 'order-3'), 'bought'); assert.equal(f.p.snapshot().toolInventory.trowel, 3);
  assert.equal(f.p.wallet().coins, 30);
  assert.equal(SUPPLY_BUNDLES.length, 5);
  const round = f.p.startRound(1);
  assert.ok(SUPPLY_BUNDLES.filter(bundle => bundle.currency === 'coins').every(bundle => !bundle.bonus));
  assert.throws(() => f.p.consumeStoredTool(round.id, 'swap', false), /目标/);
  f.fail(true); assert.throws(() => f.p.consumeStoredTool(round.id, 'swap', true), /disk full/);
  assert.equal(f.p.snapshot().toolInventory.swap, 1);
  f.fail(false); assert.equal(f.p.consumeStoredTool(round.id, 'swap', true), true);
  f.reload(); assert.equal(f.p.consumeStoredTool(round.id, 'swap', true), false);
  assert.throws(() => f.p.consumeStoredTool(round.id, 'clip', true));
});

test('daily gem claims roll at Beijing midnight, gift gems spend first, and v6 stock and starter status survive migration', () => {
  const f = fixture(at('2027-02-19', '23:59:59'));
  assert.equal(f.p.snapshot().bundleShop.legacyOffer, false);
  f.seed(s => { delete (s as Partial<PlayerProgressSnapshot>).bundleShop; s.diamonds = 40; s.toolInventory.trowel = 2; });
  assert.equal(f.p.snapshot().bundleShop.legacyOffer, true);
  assert.equal(f.p.buySupplyBundle('mobile', 'mobile-1'), 'short');
  assert.equal(f.p.claimDailyDiamonds('2027-02-19'), true);
  assert.equal(f.p.wallet().diamonds, 70);
  assert.equal(f.p.claimDailyDiamonds('2027-02-19'), false);
  f.setTime(at('2027-02-20', '00:00:00'));
  assert.throws(() => f.p.claimDailyDiamonds('2027-02-19'), /跨日/);
  assert.equal(f.p.claimDailyDiamonds('2027-02-20'), true);
  assert.equal(f.p.buySupplyBundle('mobile', 'mobile-1'), 'bought'); f.reload();
  const s = f.p.snapshot();
  assert.equal(s.diamonds, 0); assert.equal(s.bundleShop.giftDiamonds, 0);
  assert.equal(s.bundleShop.receipts['mobile-1'].giftSpent, 60);
  assert.equal(s.bundleShop.receipts['mobile-1'].price, 100);
  assert.equal(s.toolInventory.trowel, 4); assert.equal(s.toolInventory.recall, 2);
  f.p.claimStarterDiamonds(); assert.equal(f.p.wallet().diamonds, 30);
  assert.throws(() => f.p.claimStarterDiamonds());
});

test('queens unlock at the matching theme, accept one currency, and rounds retain their assigned queen', () => {
  const f = fixture();
  assert.deepEqual(f.p.queenRoster(), { owned: ['harbor'], selected: 'harbor' });
  assert.equal(f.p.queenUnlocked(), false);
  const initial = f.p.startRound(1);
  f.levels(11); assert.equal(f.p.queenUnlocked(), false);
  f.p.settleRound(f.p.startRound(12).id, 'SUCCESS', 1);
  assert.equal(f.p.queenUnlocked(), true); assert.equal(f.p.queenUnlocked('greenhouse'), false);
  f.levels(24); assert.equal(f.p.queenUnlocked('greenhouse'), true); assert.equal(f.p.queenUnlocked('orchard'), false);
  f.seed(s => { s.coins = 1200; s.diamonds = 180; s.bundleShop.giftDiamonds = 150; });
  assert.throws(() => f.p.buyQueen('orchard', 'diamonds'), /先完成四季果园/);
  assert.throws(() => f.p.buyQueen('greenhouse', 'diamonds'), /币种/);
  f.fail(true); assert.throws(() => f.p.buyQueen('greenhouse', 'coins'), /disk full/);
  assert.equal(f.p.wallet().coins, 1200); assert.equal(f.p.queenRoster().owned.length, 1);
  f.fail(false); assert.equal(f.p.buyQueen('greenhouse', 'coins'), true);
  assert.equal(f.p.buyQueen('greenhouse', 'coins'), false);
  assert.deepEqual(f.p.wallet(), { coins: 300, diamonds: 180 });
  assert.throws(() => f.p.selectQueen('orchard'), /主题|拥有/);
  f.p.selectQueen('greenhouse'); f.reload();
  assert.equal(f.p.snapshot().rounds[initial.id].queenId, 'harbor');
  assert.equal(f.p.startRound(1).queenId, 'greenhouse');
  f.levels(36);
  assert.throws(() => f.p.buyQueen('orchard', 'coins'), /币种/);
  assert.equal(f.p.buyQueen('orchard', 'diamonds'), true); f.reload();
  assert.equal(f.p.wallet().diamonds, 30); assert.equal(f.p.snapshot().bundleShop.giftDiamonds, 0);
});

test('legacy ownership is retained without letting an early old selection bypass the theme gate', () => {
  const f = fixture();
  f.seed(s => { s.queens = { owned: ['harbor', 'orchard'], selected: 'orchard' }; });
  assert.ok(f.p.queenRoster().owned.includes('orchard'));
  assert.equal(f.p.startRound(1).queenId, 'harbor');
  f.levels(36);
  assert.equal(f.p.startRound(1).queenId, 'orchard');
  assert.equal(f.p.buyQueen('orchard', 'diamonds'), false);
});

test('GM weekend preview works out of hours in isolated storage and cannot reward or use a formal save', () => {
  const thursday = at('2027-02-18', '15:00:00');
  const formal = fixture(thursday), f = fixture(thursday, true);
  assert.throws(() => formal.p.startWeekendOrder(1, WEEKEND_ORDER_PREVIEW), /隔离档/);
  assert.throws(() => f.p.startWeekendOrder(2, WEEKEND_ORDER_PREVIEW), /未开放/);
  const w = f.p.wallet(), round = f.p.startWeekendOrder(1, WEEKEND_ORDER_PREVIEW);
  f.reload();
  assert.equal(f.p.snapshot().rounds[round.id].activityDay, WEEKEND_ORDER_PREVIEW);
  const receipt = f.p.settleRound(round.id, 'SUCCESS', 20, []);
  assert.equal(receipt.coins, 0);
  assert.deepEqual(f.p.wallet(), w);
  assert.deepEqual(f.p.snapshot().clearedLevels, []);
  assert.deepEqual(f.p.snapshot().rewardLedger, []);
});

test('weekend orders allow free retry, pay two distinct successes, keep a dated seal, and do not advance main/daily/old events', () => {
  const day = '2027-02-19', f = fixture(at('2027-02-18', '22:00:00'));
  f.levels(20);
  assert.throws(() => f.p.startWeekendOrder(1, day), /未开放/);
  f.setTime(at(day, '00:00:00'));
  assert.throws(() => f.p.startWeekendOrder(2, day), /未开放/);
  f.reload(); // Bring the ordinary day rollover forward independent of any order.
  const before = f.p.snapshot();
  const run = (n: number, result: 'SUCCESS' | 'FAIL', assisted = false) => f.p.settleRound(f.p.startWeekendOrder(n, day).id, result, 100, [], 250, assisted);
  assert.equal(run(1, 'FAIL').coins, 0); assert.equal(run(1, 'SUCCESS', true).coins, 0);
  assert.equal(run(1, 'SUCCESS').coins, 25); assert.equal(run(1, 'SUCCESS').coins, 0);
  const next = f.p.startWeekendOrder(14, day);
  f.p.recordDailyTool(next.id, 'trowel');
  assert.deepEqual(f.p.snapshot().daily, before.daily);
  assert.deepEqual(f.p.snapshot().rounds[next.id].toolsUsed, ['trowel']);
  f.fail(true); assert.throws(() => f.p.settleRound(next.id, 'SUCCESS', 1), /disk full/);
  f.fail(false); assert.equal(f.p.settleRound(next.id, 'SUCCESS', 1).coins, 25);
  const unchanged = ['clearedLevels', 'dailyCompleted', 'totals', 'weekends', 'seasons', 'leaderboard'] as const;
  for (const key of unchanged) assert.deepEqual(f.p.snapshot()[key], before[key]);
  f.setTime(at('2027-02-20', '12:00:00'));
  f.reload(); const saturdayBefore = f.p.snapshot();
  const saturday = f.p.startWeekendOrder(19, day);
  f.reload(); assert.equal(f.p.snapshot().rounds[saturday.id].activityDay, day);
  assert.equal(f.p.settleRound(saturday.id, 'SUCCESS', 1).coins, 0);
  f.reload(); const after = f.p.snapshot();
  assert.ok(after.rewardLedger.includes(`honor:weekend-orders:${day}`));
  for (const key of unchanged) assert.deepEqual(after[key], saturdayBefore[key]);
  const close = f.p.startWeekendOrder(1, day);
  f.setTime(at('2027-02-22', '00:00:00'));
  assert.equal(f.p.settleRound(close.id, 'SUCCESS', 1).activityExpired, true);
  assert.throws(() => f.p.startWeekendOrder(1, day), /未开放/);
  f.setTime(at('2027-02-26', '00:00:00'));
  assert.equal(f.p.settleRound(f.p.startWeekendOrder(1, '2027-02-26').id, 'SUCCESS', 1).coins, 25);
});
