import { THEME_BASKETS, themeForLevel } from './operationalLevels';
import { collectionObject, LEGACY_COLLECTION_TARGETS, ownsCurrentCollection, readCollectionObject, type CollectionHistory } from './collectionObject';
import type { PartnerDialogue } from './partnerDialogue';
import type { GuideProgress } from './guideProgress';
import { markPlayDayClear, projectDailyBoard, touchPlayDay, type PlayDay } from './leaderboard/dailyLeaderboard';
import { advanceLeaderboard, readLeaderboard, recordLeaderboardFirstClear, type LeaderboardConfig, type LeaderboardEntry, type LeaderboardState } from './leaderboard/leaderboard';
import { fresh, ordersFor, parseSave } from './progressSave';
import { claimDailyTask, completeDailyTasks, freshDailyTasks, recordDailyTime, recordDailyTool, type DailyTasksState, type DailyTimeReceipt } from './dailyTasks';
import { AD_BOOST_MS, FREE_BOOST_MS, type SpeedBudget, type SpeedLease } from './speedBoost';
import { advanceSocial, claimPartnerHelp, followPartner, helpPartner, interactPartner, markSocialRead, readSocial, requestPartnerHelp, socialNeedsAdvance, type SocialConfig, type SocialReadModel, type SocialState } from './social/social';
import { BUNDLE_REQUEST, DAILY_GIFT_DIAMONDS, dailyGiftId, DEFAULT_QUEEN, freshBundleSave, queenFor, spendDiamonds, STORED_TOOLS, SUPPLY_BUNDLES, type BundleSave, type QueenId, type StoredTool } from './supplyCatalog';
import { ANT, EXTRA_SUPPLY_DIAMOND_PRICE, STARTER_DIAMONDS, TOOL_PRODUCTS, WEEKEND_THRESHOLDS, SEASON_XP_PER_TIER } from './antParameters';
export { EXTRA_SUPPLY_DIAMOND_PRICE, STARTER_DIAMONDS, TOOL_PRODUCTS, WEEKEND_THRESHOLDS, SEASON_XP_PER_TIER } from './antParameters';
import { activityPeriods, beijingDay, CLEAN_DELIVERY_LEVELS, DELIVERY_COMBO_GOAL, EVENT_HONOR_DAYS, eventHonor, eventVisit, MEAL_AIDS, mealReceipt, PROGRESS_CALENDAR_START, visibleActivityWindows, WEEKEND_ORDERS, WEEKEND_ORDER_COINS, WEEKEND_ORDER_PREVIEW, weekendOrderHonor, weekendOrderReceipt } from './timedActivities';
export { PROGRESS_CALENDAR_START } from './timedActivities';

/** Product progression is independent of Cocos and the current puzzle board. */
export interface ProgressSavePort { readonly testOnly?: true; readonly allowDeveloperWrites?: boolean; read(key: string): string | null; write(key: string, value: string): void }
export interface ProgressClock { now(): number }
export type ProgressMode = 'main' | 'daily' | 'weekend-order';
export type SupplyTool = 'trowel' | 'compass';
export interface ToolTransaction { kind: 'buy' | 'use'; tool: StoredTool; coins: number; quantity: 1; roundId: string | null }
export interface ProgressRound {
  id: string; levelId: number; mode: ProgressMode; contentVersion: string;
  day: string; weekend: string; season: string; startedAt: number; completedAt?: number;
  settled: boolean; result?: 'SUCCESS' | 'FAIL'; firstClear: boolean;
  extraSupply: boolean; toolsUsed: string[]; rankingDayEligible?: true; legacyCollection?: true;
  queenId?: QueenId; activityDay?: string;
}
export interface DailyOrder { kind: 'wins' | 'transport' | 'challenge' | 'build'; target: number; progress: number }
export interface ProgressReward { coins?: number; diamonds?: number; stamps?: number; vouchers?: number; supplyTokens?: number; decoration?: string }
export interface ProgressPeriod { points: number; claimed: number[] }
export interface PlayerProgressSnapshot {
  version: 6; coins: number; diamonds: number; starterDiamondsClaimed: boolean; stars: number; stamps: number; vouchers: number; supplyTokens: number;
  clearedLevels: number[]; stalls: number[]; districts: number[]; decorations: string[]; collections: string[];
  legacyCollectionLevels?: number[]; replacementCollectionLevels?: number[];
  signInCount: number; signInDays: string[]; newcomer: number[]; achievements: string[];
  equippedDecorations: string[]; adDays: Record<string, { clears: number; supplies: number }>;
  createdAt: number; activeDays: string[]; sessionCount: number; firstBuildAt: number | null;
  streak: number; totals: { wins: number; validWins: number; failures: number; transported: number; challenges: number; builds: number; orders: number; events: number };
  daily: { day: string; orders: DailyOrder[]; rerolled: boolean; claimed: boolean; adClears: number; adSupplies: number; boostRemainingMs: number; boostAds: number; tasks: DailyTasksState };
  dailyCompleted: string[]; weekends: Record<string, ProgressPeriod>; seasons: Record<string, ProgressPeriod>;
  returnVisit: { id: string; baseline: number; claimed: number[] } | null;
  rounds: Record<string, ProgressRound>; rewardLedger: string[]; nextRound: number;
  lastSeen: number; maxTime: number; clockRolledBack: boolean; tutorialDays: Record<string, string>;
  pendingMessages: string[];
  trackedObjectId: string | null;
  partnerDialogue: PartnerDialogue | null;
  guide: GuideProgress;
  toolInventory: Record<SupplyTool, number> & Partial<Record<StoredTool, number>>;
  bundleShop: BundleSave;
  queens?: { owned: QueenId[]; selected: QueenId };
  toolTransactions: Record<string, ToolTransaction>;
  leaderboard: LeaderboardState;
  playDays: PlayDay[];
  social: SocialState;
}
export interface Settlement { duplicate: boolean; firstClear: boolean; coins: number; stars: number; collectedReplacement?: true; activityExpired?: true }
export interface ProgressAvailability { construction: boolean; daily: boolean; orders: boolean; challenge: boolean; collection: boolean; events: boolean }
export interface ThemeCollectionItem { id: string; name: string; kind: 'stall' | 'produce' | 'decoration'; count: number; target: number; iconPath: string; boardPath: string }
export interface ThemeBasketProgress { themeIndex: number; themeId: string; name: string; unlocked: boolean; cleared: number; items: ThemeCollectionItem[] }
export const PROGRESS_SAVE_KEY = 'colony.player.v1';
export const PROGRESS_BACKUP_KEY = `${PROGRESS_SAVE_KEY}.backup`;
export const PROGRESS_CONTENT_VERSION = 'night-market-1';
export const MAIN_LEVEL_COUNT = 60;
const PARTNER_UNLOCK_FACT = 'notice:partner-unlock';
const PARTNER_UNLOCK_MESSAGE = '伙伴已解锁，可从排行榜的伙伴页签查看';
export const DAILY_CHALLENGE_COUNT = 30;
/** Permanent campaign milestones; daily tasks, replays and elapsed time do not advance them. */
export const STAGE_GOALS = [
  { id: '6', name: '搬运起步', target: 6, coins: 20 },
  { id: '18', name: '配送进阶', target: 18, coins: 30 },
  { id: '30', name: '路线熟练', target: 30, coins: 40 },
  { id: '42', name: '节奏掌握', target: 42, coins: 50 },
  { id: '54', name: '夜市远行', target: 54, coins: 60 },
  { id: '60', name: '本期完成', target: 60, coins: 80 },
] as const;
export interface StageGoalProgress { id: string; name: string; target: number; coins: number; progress: number; claimed: boolean }
const DAY = 86400000;
const integer = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const validTime = (value: unknown): value is number => integer(value) && value <= Date.UTC(9999, 11, 31, 15, 59, 59, 999);
export const COLLECTIONS = [
  { id: 'lantern', name: '灯笼印记', cost: 3 }, { id: 'snack', name: '补给印记', cost: 5 },
  { id: 'street', name: '街区印记', cost: 8 }, { id: 'night', name: '夜市印记', cost: 12 },
] as const;
export const ACHIEVEMENTS = [
  { id: 'clear-1', name: '首次配送', kind: 'wins', target: 1, coins: 20 },
  { id: 'clear-20', name: '街区配送员', kind: 'wins', target: 20, coins: 100 },
  { id: 'clear-60', name: '夜市配送员', kind: 'wins', target: 60, coins: 200 },
  { id: 'build-3', name: '收集起步', kind: 'wins', target: 3, coins: 60 },
  { id: 'build-12', name: '首摊集齐', kind: 'wins', target: 12, coins: 120 },
  { id: 'cargo-1000', name: '千次搬运', kind: 'transported', target: 1000, coins: 100 },
  { id: 'daily-7', name: '挑战常客', kind: 'challenges', target: 7, coins: 100 },
] as const;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const dayOf = (time: number): string => new Date(time + 8 * 3600000).toISOString().slice(0, 10);
const dayStart = (day: string): number => Date.parse(`${day}T00:00:00+08:00`);
const challengeIndex = (day: string): number => ((Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY) % DAILY_CHALLENGE_COUNT) + DAILY_CHALLENGE_COUNT) % DAILY_CHALLENGE_COUNT;
function periods(time: number): { day: string; weekend: string; season: string; weekendEnd: number; seasonEnd: number } {
  const { day, weekendStart, weekendEnd, seasonStart, seasonEnd } = activityPeriods(time);
  return { day, weekend: time >= weekendStart && time < weekendEnd ? beijingDay(weekendStart) : '',
    season: seasonStart >= PROGRESS_CALENDAR_START ? beijingDay(seasonStart) : '', weekendEnd, seasonEnd };
}
/** Historical quantities and distinct current shelf slots are different measures. */
export function readThemeCollections(input: CollectionHistory | readonly number[]): ThemeBasketProgress[] {
  const history = Array.isArray(input) ? { clearedLevels: input } : input as CollectionHistory;
  return THEME_BASKETS.map((theme, themeIndex) => ({ themeIndex, themeId: theme.id, name: theme.name,
    unlocked: history.clearedLevels.length >= themeIndex * 12,
    cleared: history.clearedLevels.filter(level => themeForLevel(level)?.themeIndex === themeIndex).length,
    items: theme.items.map(item => ({ ...item, count: readCollectionObject(history, item.id)!.count })) }));
}

export class PlayerProgress {
  private data: PlayerProgressSnapshot;
  private persisted: string;
  private activitySeenAt = 0;
  public readonly recoveredBackup: boolean;
  public constructor(private readonly save: ProgressSavePort, private readonly clock: ProgressClock, private readonly leaderboardConfig: LeaderboardConfig, private readonly socialConfig: SocialConfig) {
    const primary = save.read(PROGRESS_SAVE_KEY);
    const backup = save.read(PROGRESS_BACKUP_KEY);
    const now = this.now();
    const current = parseSave(primary, leaderboardConfig, socialConfig, now);
    const recovered = current ? null : parseSave(backup, leaderboardConfig, socialConfig, now);
    if (!current && !recovered && (primary !== null || backup !== null)) throw new Error('存档损坏，备份也无法恢复。已保留原始数据，请勿清除存储。');
    this.recoveredBackup = recovered !== null;
    this.data = current ?? recovered ?? fresh(now, leaderboardConfig);
    this.persisted = current ? primary! : recovered ? backup! : JSON.stringify(this.data);
    this.change(s => {
      const now = this.now();
      s.sessionCount++;
      if (!s.clockRolledBack) advanceLeaderboard(s.leaderboard, s.clearedLevels.length, Math.max(now, s.maxTime), this.leaderboardConfig, s.social.follows.map(bot => bot.name));
      if (now >= s.lastSeen + ANT.rewards.returnVisit.afterDays * DAY && (!s.returnVisit || s.returnVisit.claimed.length === 3)) {
        s.returnVisit = { id: dayOf(now), baseline: s.totals.validWins, claimed: [] };
      }
      if (this.recoveredBackup) s.pendingMessages.push('已从备份恢复进度');
    });
  }
  private now(): number {
    const value = this.clock.now();
    if (!validTime(value)) throw new Error('无效时间');
    return value;
  }
  private change<T>(action: (s: PlayerProgressSnapshot, now: number) => T): T {
    const next = clone(this.data);
    const now = this.now();
    next.clockRolledBack = now + 60000 < next.maxTime;
    next.maxTime = Math.max(next.maxTime, now);
    const effective = Math.max(now, next.maxTime);
    const day = dayOf(effective);
    if (!next.activeDays.includes(day)) next.activeDays.push(day);
    if (day !== next.daily.day) next.daily = { day, orders: ordersFor(day, next.clearedLevels.length >= ANT.unlock.challenge), rerolled: false, claimed: false, adClears: 0, adSupplies: 0, boostRemainingMs: FREE_BOOST_MS, boostAds: 0, tasks: freshDailyTasks() };
    this.collectExpired(next, effective);
    if (!next.clockRolledBack && this.hasSocialUnlock(next)) advanceSocial(next.social, next.leaderboard, effective, this.socialConfig);
    const result = action(next, now);
    // Quietly retain an already available feature; old archives receive no upgrade toast.
    if (this.hasSocialUnlock(next) && !next.rewardLedger.includes(PARTNER_UNLOCK_FACT)) next.rewardLedger.push(PARTNER_UNLOCK_FACT);
    if (!next.clockRolledBack && this.hasSocialUnlock(next)) advanceSocial(next.social, next.leaderboard, effective, this.socialConfig);
    next.lastSeen = Math.max(next.lastSeen, now);
    const encoded = JSON.stringify(next);
    // A failed primary write leaves the in-memory transaction uncommitted and the prior save recoverable.
    this.save.write(PROGRESS_BACKUP_KEY, this.persisted);
    this.save.write(PROGRESS_SAVE_KEY, encoded);
    this.data = next;
    this.persisted = encoded;
    return result;
  }
  public flushCurrent(): void { this.change(() => undefined); }
  public snapshot(): PlayerProgressSnapshot {
    const now = this.now();
    if (dayOf(Math.max(now, this.data.maxTime)) !== this.data.daily.day || (now + 60000 < this.data.maxTime) !== this.data.clockRolledBack) this.change(() => undefined);
    return clone(this.data);
  }

  public wallet(): { readonly coins: number; readonly diamonds: number } {
    return { coins: this.data.coins, diamonds: this.data.diamonds };
  }
  /** Reads only committed main first-clear facts; unlike snapshot, never rolls a daily save. */
  public promotionMilestoneReached(): boolean { return this.data.clearedLevels.length >= 18; }
  public readToolSupply(roundId?: string): { inventory: Readonly<PlayerProgressSnapshot['toolInventory']>; extraAvailable: boolean } {
    const round = roundId ? this.data.rounds[roundId] : null;
    return { inventory: { ...this.data.toolInventory }, extraAvailable: Boolean(round && !round.settled && !round.extraSupply) };
  }
  public hasToolPurchase(txnId: string, tool: SupplyTool): boolean {
    const receipt = this.data.toolTransactions[`buy:${txnId}`];
    return receipt?.kind === 'buy' && receipt.tool === tool;
  }
  /** One synchronous save publishes the debit, stock and idempotency receipt together. */
  public buyStoredTool(tool: SupplyTool, txnId: string): boolean {
    if (!/^[a-z0-9-]{1,80}$/.test(txnId)) throw new Error('无效购买编号');
    return this.change(s => {
      const key = `buy:${txnId}`, receipt = s.toolTransactions[key];
      if (receipt) { if (receipt.kind !== 'buy' || receipt.tool !== tool) throw new Error('购买编号已用于其他商品'); return false; }
      const product = TOOL_PRODUCTS.find(item => item.tool === tool);
      if (!product) throw new Error('此道具不出售');
      if (s.coins < product.coins) throw new Error('金币不足，未扣费');
      if (!Number.isSafeInteger(s.toolInventory[tool] + 1)) throw new Error('库存已达上限');
      s.coins -= product.coins; s.toolInventory[tool]++;
      s.toolTransactions[key] = { kind: 'buy', tool, coins: product.coins, quantity: 1, roundId: null };
      return true;
    });
  }
  public claimDailyDiamonds(expectedDay: string): boolean {
    return this.change(s => {
      this.timeAllowed(s);
      if (s.daily.day !== expectedDay) throw new Error('已跨日，请重新领取');
      if (!Number.isSafeInteger(s.diamonds + DAILY_GIFT_DIAMONDS)) throw new Error('钻石数量超出范围');
      if (!this.reward(s, dailyGiftId(expectedDay), { diamonds: DAILY_GIFT_DIAMONDS })) return false;
      s.bundleShop.giftDiamonds += DAILY_GIFT_DIAMONDS;
      return true;
    });
  }
  public buySupplyBundle(bundleId: string, request: string): 'bought' | 'duplicate' | 'short' {
    const bundle = SUPPLY_BUNDLES.find(item => item.id === bundleId);
    if (!bundle || !BUNDLE_REQUEST.test(request)) throw new Error('礼包订单无效');
    // A shortfall is read-only; the outer UI may open a recharge sheet instead.
    if (!this.data.bundleShop.receipts[request] && this.data[bundle.currency] < bundle.price) return 'short';
    return this.change(s => {
      const previous = s.bundleShop.receipts[request];
      if (previous) {
        if (previous.bundleId !== bundle.id) throw new Error('购买编号已用于其他礼包');
        return 'duplicate';
      }
      if (s[bundle.currency] < bundle.price) return 'short';
      for (const { tool, count } of bundle.bonus ? [...bundle.contents, bundle.bonus] : bundle.contents) {
        const total = (s.toolInventory[tool] ?? 0) + count;
        if (!Number.isSafeInteger(total)) throw new Error('库存已达上限，未扣款');
        s.toolInventory[tool] = total;
      }
      const giftSpent = bundle.currency === 'diamonds' ? spendDiamonds(s, bundle.price) : 0;
      if (bundle.currency === 'coins') s.coins -= bundle.price;
      s.bundleShop.receipts[request] = { bundleId, currency: bundle.currency, price: bundle.price, giftSpent };
      return 'bought';
    });
  }
  public queenRoster(): { owned: readonly QueenId[]; selected: QueenId } {
    const roster = this.data.queens;
    return roster ? { owned: [...roster.owned], selected: roster.selected } : { owned: [DEFAULT_QUEEN], selected: DEFAULT_QUEEN };
  }
  public queenUnlocked(id: string = DEFAULT_QUEEN): boolean {
    const queen = queenFor(id);
    return Boolean(queen && this.themeCompleted(this.data.clearedLevels, queen.unlockLevel));
  }
  private themeCompleted(cleared: readonly number[], end: number): boolean {
    for (let level = end - 11; level <= end; level++) if (!cleared.includes(level)) return false;
    return true;
  }
  public buyQueen(id: string, currency: 'coins' | 'diamonds'): boolean {
    const queen = queenFor(id), price = queen?.price;
    if (!queen || !price || currency !== price.currency) throw new Error('此蚁后只接受标价币种');
    if (!this.queenUnlocked(id)) throw new Error(`先完成${queen.habitat}`);
    if (this.queenRoster().owned.includes(queen.id)) return false;
    return this.change(s => {
      const roster = s.queens ??= { owned: [DEFAULT_QUEEN], selected: DEFAULT_QUEEN };
      if (roster.owned.includes(queen.id)) return false;
      if (s[currency] < price.amount) throw new Error(`${currency === 'coins' ? '金币' : '钻石'}不足，未扣费`);
      if (currency === 'coins') s.coins -= price.amount;
      else spendDiamonds(s, price.amount);
      roster.owned.push(queen.id);
      return true;
    });
  }
  public selectQueen(id: string): boolean {
    const queen = queenFor(id), roster = this.queenRoster();
    if (!queen || !roster.owned.includes(queen.id)) throw new Error('尚未拥有该蚁后');
    if (!this.queenUnlocked(id)) throw new Error(`先完成${queen.habitat}`);
    if (queen.id === roster.selected) return false;
    return this.change(s => { s.queens = { owned: [...roster.owned], selected: queen.id }; return true; });
  }
  public consumeStoredTool(roundId: string, tool: StoredTool, validTarget: boolean): boolean {
    return this.change(s => {
      const key = `use:${roundId}`, receipt = s.toolTransactions[key];
      if (receipt) { if (receipt.kind !== 'use' || receipt.tool !== tool) throw new Error('本局额外补给已用完'); return false; }
      if (!validTarget) throw new Error('当前没有可生效的目标，未消耗库存');
      const round = this.supplyRound(s, roundId, tool, true);
      const stock = s.toolInventory[tool] ?? 0;
      if (stock < 1) throw new Error('库存不足');
      s.toolInventory[tool] = stock - 1; round.extraSupply = true;
      s.toolTransactions[key] = { kind: 'use', tool, coins: 0, quantity: 1, roundId };
      return true;
    });
  }
  public applyTestResources(kind: 'coins' | 'diamonds' | 'speed'): void {
    if (this.save.testOnly !== true) throw new Error('GM requires an isolated test profile');
    this.grantGmResources(kind);
  }
  /** Only a development save port may apply an explicitly requested GM grant to the real profile. */
  public applyDeveloperResources(kind: 'coins' | 'diamonds' | 'speed'): void {
    this.requireDeveloperWrites();
    this.grantGmResources(kind);
  }
  private requireDeveloperWrites(): void {
    if (!this.save.allowDeveloperWrites) throw new Error('正式档GM仅在开发与Preview可用');
  }
  private grantGmResources(kind: 'coins' | 'diamonds' | 'speed'): void {
    this.change(s => {
      if (kind === 'coins') s.coins += 1000;
      else if (kind === 'diamonds') s.diamonds += 100;
      else if (kind === 'speed') s.daily.boostRemainingMs = Math.max(s.daily.boostRemainingMs, FREE_BOOST_MS);
      else throw new Error('Invalid GM resource');
    });
  }
  public availability(): ProgressAvailability {
    const n = this.data.clearedLevels.length;
    const { construction, daily, orders, challenge, collection } = ANT.unlock;
    return { construction: n >= construction, daily: n >= daily, orders: n >= orders, challenge: n >= challenge, collection: n >= collection, events: n >= ANT.activities.minClears };
  }
  public nextLevel(): number { return Math.min(MAIN_LEVEL_COUNT, this.data.clearedLevels.length + 1); }
  public readSpeedBoost(): SpeedBudget {
    const now = this.now();
    if (dayOf(Math.max(now, this.data.maxTime)) !== this.data.daily.day || (now + 60000 < this.data.maxTime) !== this.data.clockRolledBack) this.change(() => undefined);
    return { day: this.data.daily.day, remainingMs: this.data.daily.boostRemainingMs };
  }
  public reserveSpeedBoost(ms: number): SpeedLease {
    if (!integer(ms) || ms < 1 || ms > 1000) throw new Error('无效加速预留时长');
    return this.change(s => {
      const reserved = Math.min(ms, s.daily.boostRemainingMs);
      s.daily.boostRemainingMs -= reserved;
      return { day: s.daily.day, ms: reserved };
    });
  }
  public refundSpeedBoost(day: string, ms: number): void {
    if (!integer(ms) || ms > 1000) throw new Error('无效加速返还时长');
    if (!ms || this.readSpeedBoost().day !== day) return;
    this.change(s => { if (s.daily.day === day) s.daily.boostRemainingMs += ms; });
  }
  /** Only the completed rewarded-video callback may call this transaction. */
  public grantSpeedBoostReward(rewardId: string): boolean {
    return this.change(s => {
      if (!rewardId) throw new Error('广告领取无效');
      const id = `ad-speed:${rewardId}`;
      if (s.rewardLedger.includes(id)) return false;
      if (s.clockRolledBack || !Number.isSafeInteger(s.daily.boostRemainingMs + AD_BOOST_MS)) throw new Error('当前无法领取加速时间');
      s.daily.boostRemainingMs += AD_BOOST_MS;
      s.daily.boostAds++;
      s.rewardLedger.push(id);
      return true;
    });
  }
  public readLeaderboard(): LeaderboardEntry[] { return readLeaderboard(this.data.leaderboard, this.data.clearedLevels.length, this.leaderboardConfig); }
  public readDailyLeaderboard(selected: number, self = this.readLeaderboard().find(entry => entry.isSelf)!) {
    return projectDailyBoard(this.data.playDays, selected, self, () => Math.max(this.now(), this.data.maxTime));
  }
  private touchRankingDay(s: PlayerProgressSnapshot, at: number): PlayDay | null {
    if (s.clockRolledBack) return null;
    const day = s.playDays.at(-1);
    if (day && at >= day.openedAt && at < day.closesAt) return day;
    return touchPlayDay(s.playDays, at, readLeaderboard(s.leaderboard, s.clearedLevels.length, this.leaderboardConfig));
  }
  /** Completed level IDs are authoritative; entering/unlocking a level never opens partners. */
  private hasSocialUnlock(state: PlayerProgressSnapshot): boolean {
    return state.rewardLedger.some(id => id === PARTNER_UNLOCK_FACT || /^notice:partner-unlock:\d+$/.test(id))
      || state.clearedLevels.some(level => level >= this.socialConfig.unlockClears);
  }
  /** Claim the durable notification before presentation; a failed write keeps it pending. */
  public takePartnerUnlockNotice(): string | null {
    if (!this.data.pendingMessages.includes(PARTNER_UNLOCK_MESSAGE)) return null;
    return this.change(s => { s.pendingMessages = s.pendingMessages.filter(message => message !== PARTNER_UNLOCK_MESSAGE); return PARTNER_UNLOCK_MESSAGE; });
  }
  public socialAvailable(): boolean { return this.hasSocialUnlock(this.data); }
  public socialUnlockHint(): string { return `通关第${this.socialConfig.unlockClears}关后解锁伙伴`; }
  public socialCanInteract(): boolean { return this.socialAvailable() && this.now() + 60000 >= this.data.maxTime; }
  public readSocial(): SocialReadModel { return readSocial(this.data.social, this.data.leaderboard); }
  public advanceSocial(): boolean {
    const now = this.now();
    if (!this.socialAvailable() || now + 60000 < this.data.maxTime || !socialNeedsAdvance(this.data.social, now)) return false;
    this.change(() => undefined); return true;
  }
  private socialAllowed(s: PlayerProgressSnapshot): void {
    this.timeAllowed(s);
    if (!this.hasSocialUnlock(s)) throw new Error(this.socialUnlockHint());
  }
  public followPartner(id: string, followed: boolean): void {
    this.change(s => { this.socialAllowed(s); followPartner(s.social, s.leaderboard, id, followed, this.socialConfig); });
  }
  public interactPartner(id: string, kind: 'visit' | 'like' | 'comment', messageIndex = 0): boolean {
    return this.change(s => { this.socialAllowed(s); return interactPartner(s.social, s.leaderboard, id, kind, this.now(), this.socialConfig, messageIndex); });
  }
  public helpPartner(requestId: number): boolean {
    return this.change(s => {
      this.socialAllowed(s); const id = helpPartner(s.social, requestId, s.maxTime, this.socialConfig);
      return id !== null && this.reward(s, `social-help:${id}`, { coins: this.socialConfig.helpCoins });
    });
  }
  public requestPartnerHelp(id: string): void {
    this.change(s => { this.socialAllowed(s); requestPartnerHelp(s.social, s.leaderboard, id, this.now(), this.socialConfig); });
  }
  public claimPartnerHelp(): void {
    this.change(s => { this.socialAllowed(s); const id = claimPartnerHelp(s.social, s.maxTime, this.socialConfig); this.reward(s, `social-aid:${id}`, { supplyTokens: 1 }); });
  }
  public markSocialRead(): void {
    if (this.socialCanInteract() && this.readSocial().unread) this.change(s => { this.socialAllowed(s); markSocialRead(s.social); });
  }
  /** Derived from permanent first clears, so legacy saves and replayed rounds share one source of truth. */
  public themeBasketProgress(): ThemeBasketProgress[] { return readThemeCollections(this.data); }
  public trackedObject() {
    const state = this.snapshot();
    return state.trackedObjectId ? readCollectionObject(state, state.trackedObjectId) : null;
  }
  public readPartnerDialogue(): PartnerDialogue | null { return clone(this.data.partnerDialogue); }
  public readGuide(): GuideProgress { return clone(this.data.guide); }
  /** Play calls this only after the observed block leaves its slot. Keep the legacy save shape. */
  public finishPlayGuide(roundId: string): boolean {
    const round = this.data.rounds[roundId];
    if (this.data.guide.status !== 'pending' || this.data.clearedLevels.length || round?.mode !== 'main' || round.levelId !== 1 || round.settled) return false;
    return this.change(s => { s.guide = { status: 'done', segment: 4 }; return true; });
  }
  public skipGuide(): boolean {
    if (this.data.guide.status !== 'pending') return false;
    return this.change(s => { s.guide.status = 'skipped'; return true; });
  }
  public beginPartnerDialogue(partnerId: string): void {
    if (!this.socialAvailable()) throw new Error(this.socialUnlockHint());
    if (this.data.partnerDialogue) {
      if (this.data.partnerDialogue.partner.id !== partnerId) throw new Error('固定对话已绑定另一位伙伴，请继续原对话');
      return;
    }
    const partner = this.readSocial().partners.find(value => value.id === partnerId);
    if (!partner) throw new Error('这位伙伴已离榜，请选择当前伙伴');
    this.change(s => {
      const objectId = s.trackedObjectId ?? themeForLevel(Math.min(60, s.clearedLevels.length + 1))!.item.id;
      s.partnerDialogue = { partner: { id: partner.id, name: partner.name, avatar: partner.avatar }, objectId, step: 0 };
    });
  }
  public advancePartnerDialogue(action: 'ask' | 'source' | 'track' | 'complete'): boolean {
    const expected = { ask: 0, source: 1, track: 2, complete: 3 }[action];
    if (expected === undefined) throw new Error('固定对话操作不存在');
    if (!this.hasSocialUnlock(this.data)) throw new Error(this.socialUnlockHint());
    const current = this.data.partnerDialogue;
    if (!current) throw new Error('请先选择一起收集的伙伴');
    if (current.step > expected) return false;
    if (current.step !== expected) throw new Error('请按对话顺序查看来源和关注目标');
    return this.change(s => {
      const dialogue = s.partnerDialogue!;
      if (action === 'track') this.trackObjectIn(s, dialogue.objectId);
      if (action === 'complete' && (s.trackedObjectId !== dialogue.objectId || !readCollectionObject(s, dialogue.objectId)?.complete)) throw new Error('共同关注的目标尚未完成');
      dialogue.step = (expected + 1) as PartnerDialogue['step'];
      return true;
    });
  }
  private trackObjectIn(s: PlayerProgressSnapshot, itemId: string | null): void {
    s.trackedObjectId = itemId;
    const detail = itemId ? readCollectionObject(s, itemId) : null;
    const notice = `notice:tracked-object:${itemId}`;
    if (detail?.complete && !s.rewardLedger.includes(notice)) s.rewardLedger.push(notice);
  }
  public trackObject(itemId: string | null): boolean {
    if (itemId !== null && !collectionObject(itemId)) throw new Error('收集对象不存在');
    if (this.data.trackedObjectId === itemId) return false;
    return this.change(s => {
      // Selecting an already complete object is quiet and never awards anything.
      this.trackObjectIn(s, itemId);
      return true;
    });
  }
  public takeTrackedObjectNotice(): string | null {
    const message = this.data.pendingMessages.find(value => value.startsWith('收集目标已完成：'));
    if (!message) return null;
    return this.change(s => { s.pendingMessages.splice(s.pendingMessages.indexOf(message), 1); return message; });
  }
  private activityTime(now: number, savedAt: number): number {
    // Reading an open activity page must not write the save every second.
    this.activitySeenAt = Math.max(now, savedAt, this.activitySeenAt);
    return this.activitySeenAt;
  }
  public eventWindows(now = this.now()) {
    return this.data.clearedLevels.length >= ANT.activities.minClears ? visibleActivityWindows(this.activityTime(now, this.data.maxTime)) : [];
  }
  public timedKey(): string {
    const now = this.now();
    return `${dayOf(now)}:${now + 60000 < this.data.maxTime}:${this.eventWindows(now).map(v => `${v.id}:${v.day}:${v.phase}`).join(',')}`;
  }
  public claimMeal(id: string, expectedDay: string): boolean {
    const meal = MEAL_AIDS.find(item => item.id === id);
    return this.change((s, now) => {
      this.timeAllowed(s);
      // Minor clock corrections must not reopen a window already observed as closed.
      const window = visibleActivityWindows(this.activityTime(now, s.maxTime))
        .find(item => item.id === id && item.day === expectedDay && item.phase === 'open' && now >= item.start);
      if (!meal || !window || s.clearedLevels.length < ANT.activities.minClears) throw new Error('当前不在该补助的领取时段');
      if (!Number.isSafeInteger(s.coins + meal.coins)) throw new Error('金币数量超出范围');
      const claimed = this.reward(s, mealReceipt(id, window.day), { coins: meal.coins });
      if (claimed) s.totals.events++;
      return claimed;
    });
  }
  private settleWeekendOrder(s: PlayerProgressSnapshot, round: ProgressRound, automated: boolean): Settlement {
    const none = { duplicate: false, firstClear: false, coins: 0, stars: 0 };
    if (!round.activityDay || round.activityDay === WEEKEND_ORDER_PREVIEW || round.result !== 'SUCCESS' || automated || this.save.testOnly === true) return none;
    const day = round.activityDay, at = round.completedAt ?? round.startedAt;
    const active = visibleActivityWindows(this.activityTime(at, s.maxTime)).some(w => w.id === 'weekend' && w.day === day && w.phase === 'open' && at >= w.start);
    if (!active || s.clockRolledBack) return { ...none, activityExpired: true };
    const receipt = weekendOrderReceipt(day, round.levelId);
    if (s.rewardLedger.includes(receipt)) return none;
    const completed = WEEKEND_ORDERS.filter(order => s.rewardLedger.includes(weekendOrderReceipt(day, order.level))).length;
    const coins = completed < ANT.activities.orders.coinCount ? WEEKEND_ORDER_COINS : 0;
    this.reward(s, receipt, { coins });
    if (completed === WEEKEND_ORDERS.length - 1) this.reward(s, weekendOrderHonor(day), {});
    return { ...none, coins };
  }
  private recordDeliveryHonors(s: PlayerProgressSnapshot, round: ProgressRound, peak: number, automated: boolean): void {
    if (this.save.testOnly === true || !round.rankingDayEligible || round.legacyCollection || s.clockRolledBack || automated) return;
    const at = round.completedAt!, today = dayOf(at);
    if (at < this.activityTime(at, s.maxTime)) return;
    const mark = (id: string): void => { if (this.reward(s, id, {})) this.reward(s, `${id}:earned:${today}`, {}); };
    if (!round.extraSupply && !round.toolsUsed.length && round.mode === 'main' && CLEAN_DELIVERY_LEVELS.some(level => level === round.levelId)) {
      mark(`honor:clean:${round.levelId}`);
    }
    if (Number.isSafeInteger(peak) && peak >= DELIVERY_COMBO_GOAL) mark('honor:dispatch-200');
    if (s.clearedLevels.length < ANT.activities.minClears) return;
    for (const { id, day, phase } of visibleActivityWindows(at)) {
      if (phase !== 'open' || (id !== 'weekend' && id !== 'season')) continue;
      if (!this.reward(s, eventVisit(id, day, today), {})) continue;
      if (s.rewardLedger.filter(entry => entry.startsWith(`event-day:${id}:${day}:`)).length >= EVENT_HONOR_DAYS[id])
        this.reward(s, eventHonor(id, day), {});
    }
  }
  public dailyChallengeIndex(): number { return challengeIndex(this.snapshot().daily.day); }
  public calendar(): { day: string; weekend: string; season: string; weekendEnd: number; seasonEnd: number } { return periods(Math.max(this.now(), this.data.maxTime)); }
  public startRound(levelId: number, mode: Exclude<ProgressMode, 'weekend-order'> = 'main', legacyCollection = false, queen?: QueenId): ProgressRound {
    return this.createRound(levelId, mode, this.save.testOnly === true, true, legacyCollection, undefined, queen);
  }
  public startWeekendOrder(level: number, day: string, queen?: QueenId): ProgressRound {
    return this.createRound(level, 'weekend-order', false, false, false, day, queen);
  }
  public startDeveloperRound(levelId: number): ProgressRound {
    this.requireDeveloperWrites();
    return this.createRound(levelId, 'main', true, false);
  }
  private createRound(levelId: number, mode: ProgressMode, allowJump: boolean, countsPlayDay: boolean, legacyCollection = false, activityDay?: string, queen?: QueenId): ProgressRound {
    return this.change((s, now) => {
      if (mode === 'weekend-order') {
        if (!WEEKEND_ORDERS.some(item => item.level === levelId)) throw new Error('该届周末三单未开放');
        if (activityDay === WEEKEND_ORDER_PREVIEW) {
          if (this.save.testOnly !== true) throw new Error('周末三单预览只能使用隔离档');
        } else {
          this.timeAllowed(s);
          const active = visibleActivityWindows(this.activityTime(now, s.maxTime)).find(w => w.id === 'weekend' && w.phase === 'open' && now >= w.start);
          if (!active || active.day !== activityDay || s.clearedLevels.length < ANT.activities.minClears) throw new Error('该届周末三单未开放');
        }
      }
      if (!integer(levelId) || levelId < 1 || levelId > (mode === 'main' ? MAIN_LEVEL_COUNT : DAILY_CHALLENGE_COUNT)) throw new Error('关卡不存在');
      if (legacyCollection && (mode !== 'main' || !s.legacyCollectionLevels?.includes(levelId))) throw new Error('没有此关的旧版收货记录');
      if (mode === 'main' && levelId > s.clearedLevels.length + 1 && !allowJump) throw new Error('请先完成前一关');
      if (mode === 'daily' && s.clearedLevels.length < ANT.unlock.challenge) throw new Error(`第${ANT.unlock.challenge}关后开放每日挑战`);
      const p = periods(Math.max(this.now(), s.maxTime));
      if (mode === 'daily' && levelId !== challengeIndex(p.day) + 1) throw new Error('请使用今日挑战棋盘');
      const id = `round-${s.nextRound++}`;
      const bound = queenFor(queen && (queen === DEFAULT_QUEEN || s.queens?.owned.includes(queen)) ? queen : s.queens?.selected);
      const round: ProgressRound = { id, levelId, mode, contentVersion: PROGRESS_CONTENT_VERSION, day: p.day,
        weekend: mode !== 'weekend-order' && s.clearedLevels.length >= ANT.activities.minClears && !s.clockRolledBack ? p.weekend : '', season: mode !== 'weekend-order' && s.clearedLevels.length >= ANT.activities.minClears && !s.clockRolledBack ? p.season : '',
        startedAt: now, settled: false, firstClear: false, extraSupply: false, toolsUsed: [], ...(legacyCollection ? { legacyCollection: true } : {}),
        ...(activityDay ? { activityDay } : {}), queenId: bound && this.themeCompleted(s.clearedLevels, bound.unlockLevel) ? bound.id : DEFAULT_QUEEN };
      s.rounds[id] = round;
      if (countsPlayDay && this.save.testOnly !== true) {
        round.rankingDayEligible = true;
        this.touchRankingDay(s, Math.max(round.startedAt, s.maxTime));
      }
      return clone(round);
    });
  }
  /** Count saved starts, including abandoned rounds, on the round's Beijing day. */
  public isFirstChallengeToday(roundId: string): boolean {
    const round = this.data.rounds[roundId];
    if (!round) return false;
    const sequence = Number(round.id.slice(6));
    return !Object.values(this.data.rounds).some(other => other.day === round.day && other.mode === round.mode
      && other.levelId === round.levelId && other.activityDay === round.activityDay && Number(other.id.slice(6)) < sequence);
  }
  public settleRound(roundId: string, result: 'SUCCESS' | 'FAIL', transported: number, toolsUsed: string[] = [], peakDispatch = 0, assisted = false): Settlement {
    return this.change(s => {
      const round = s.rounds[roundId];
      if (!round) throw new Error('对局不存在');
      if (round.settled) return { duplicate: true, firstClear: false, coins: 0, stars: 0 };
      if (round.contentVersion !== PROGRESS_CONTENT_VERSION) throw new Error('对局内容版本不匹配，已保留待结算记录');
      if (!integer(transported) || !['SUCCESS', 'FAIL'].includes(result)) throw new Error('无效结算');
      round.settled = true; round.result = result; round.toolsUsed = [...new Set([...round.toolsUsed, ...toolsUsed])]; round.completedAt = Math.max(this.now(), round.startedAt);
      if (round.mode === 'weekend-order') return this.settleWeekendOrder(s, round, assisted);
      // A developer jump can open a locked board, but real saves must keep a contiguous clear history.
      if (round.mode === 'main' && round.levelId > s.clearedLevels.length + 1 && this.save.testOnly !== true) {
        return { duplicate: false, firstClear: false, coins: 0, stars: 0 };
      }
      s.totals.transported += transported;
      if (round.day === s.daily.day && !s.clockRolledBack) this.orderProgress(s, 'transport', transported);
      if (result === 'FAIL') { s.totals.failures++; if (round.mode === 'main') s.streak = 0; return { duplicate: false, firstClear: false, coins: 0, stars: 0 }; }
      s.totals.validWins++;
      this.recordDeliveryHonors(s, round, peakDispatch, assisted);
      if (!s.clockRolledBack) {
        s.daily.tasks.wins = Math.min(5, s.daily.tasks.wins + 1); completeDailyTasks(s, periods(s.maxTime).season);
      }
      // Replays can fulfill ordinary orders even when all main content is complete.
      if (round.day === s.daily.day && !s.clockRolledBack) this.orderProgress(s, 'wins', 1);
      const eligible = round.mode === 'main' ? !s.clearedLevels.includes(round.levelId) : !s.dailyCompleted.includes(round.day) && !s.clockRolledBack;
      if (!eligible) {
        const replacement = round.mode === 'main' && !round.legacyCollection && Boolean(LEGACY_COLLECTION_TARGETS[round.levelId])
          && !ownsCurrentCollection(s, round.levelId);
        if (replacement) {
          (s.replacementCollectionLevels ??= []).push(round.levelId);
          s.replacementCollectionLevels.sort((a, b) => a - b);
          this.notifyTrackedCollection(s);
        }
        return { duplicate: false, firstClear: false, coins: 0, stars: 0, ...(replacement ? { collectedReplacement: true } : {}) };
      }
      round.firstClear = true;
      const firstClear = ANT.rewards.firstClear;
      let coins = round.mode === 'main' ? firstClear.mainCoins : firstClear.dailyCoins;
      const stars = 0;
      if (round.mode === 'main') {
        const wasUnlocked = this.hasSocialUnlock(s);
        recordLeaderboardFirstClear(s.leaderboard, s.clearedLevels.length, Math.max(round.completedAt!, s.maxTime), this.leaderboardConfig);
        if (round.rankingDayEligible && this.save.testOnly !== true) {
          const at = Math.max(round.completedAt!, s.maxTime);
          markPlayDayClear(this.touchRankingDay(s, at), round.levelId, at);
        }
        s.clearedLevels.push(round.levelId); s.clearedLevels.sort((a, b) => a - b); s.totals.wins++;
        this.notifyTrackedCollection(s);
        if (!wasUnlocked && this.hasSocialUnlock(s) && !s.rewardLedger.includes(PARTNER_UNLOCK_FACT)) {
          s.rewardLedger.push(PARTNER_UNLOCK_FACT);
          s.pendingMessages.push(PARTNER_UNLOCK_MESSAGE);
        }
        completeDailyTasks(s, periods(s.maxTime).season);
        if (round.levelId >= firstClear.streakFromLevel) { s.streak++; coins += firstClear.streak.find(t => t.wins === s.streak)?.coins ?? 0; }
        if (round.levelId % firstClear.stampEveryLevels === 0) s.stamps += firstClear.stampCount;
      } else { s.dailyCompleted.push(round.day); s.totals.challenges++; }
      this.reward(s, `clear:${round.mode}:${round.mode === 'main' ? round.levelId : round.day}`, { coins }); s.stars += stars;
      if (round.day === s.daily.day && !s.clockRolledBack) {
        if (round.mode === 'daily') this.orderProgress(s, 'challenge', 1);
      }
      const { weekend, season } = ANT.activities;
      if (round.weekend) this.period(s.weekends, round.weekend).points += round.mode === 'daily' ? weekend.dailyPoints : weekend.mainPoints;
      if (round.season) this.period(s.seasons, round.season).points += round.mode === 'daily' ? season.dailyXp : season.mainXp;
      this.collectExpired(s, Math.max(this.now(), s.maxTime));
      return { duplicate: false, firstClear: true, coins, stars };
    });
  }
  private notifyTrackedCollection(s: PlayerProgressSnapshot): void {
    const tracked = s.trackedObjectId ? readCollectionObject(s, s.trackedObjectId) : null;
    const notice = `notice:tracked-object:${s.trackedObjectId}`;
    if (tracked?.complete && !s.rewardLedger.includes(notice)) {
      s.rewardLedger.push(notice);
      s.pendingMessages.push(`收集目标已完成：${tracked.theme.name}·${tracked.item.name}`);
    }
  }
  private orderProgress(s: PlayerProgressSnapshot, kind: DailyOrder['kind'], amount: number): void {
    if (s.clearedLevels.length < ANT.unlock.orders) return;
    for (const o of s.daily.orders) if (o.kind === kind) o.progress = Math.min(o.target, o.progress + amount);
  }
  private reward(s: PlayerProgressSnapshot, id: string, reward: ProgressReward): boolean {
    if (s.rewardLedger.includes(id)) return false;
    s.rewardLedger.push(id); s.coins += reward.coins ?? 0; s.diamonds += reward.diamonds ?? 0; s.stamps += reward.stamps ?? 0; s.vouchers += reward.vouchers ?? 0; s.supplyTokens += reward.supplyTokens ?? 0;
    if (reward.decoration && !s.decorations.includes(reward.decoration)) s.decorations.push(reward.decoration);
    return true;
  }
  private timeAllowed(s: PlayerProgressSnapshot): void { if (s.clockRolledBack) throw new Error('检测到时间回退，请恢复正确时间后领取每日奖励'); }
  public build(_stallIndex: number): void { throw new Error('摊位与装饰改为关卡收集，不再消耗建设星'); }
  public finishDistrict(_district: number): void { throw new Error('主题集齐后自动完成，不再消耗建设星'); }
  public claimSignIn(): ProgressReward {
    return this.change(s => {
      this.timeAllowed(s);
      if (s.clearedLevels.length < ANT.unlock.daily) throw new Error(`第${ANT.unlock.daily}关后开放签到`);
      if (s.signInDays.includes(s.daily.day)) throw new Error('今日已签到');
      const table = ANT.rewards.signIn;
      const tier = s.signInCount % table.coins.length;
      const reward = { coins: table.coins[tier]!, vouchers: tier === table.coins.length - 1 ? table.lastDayVouchers : 0 };
      this.reward(s, `signin:${s.daily.day}`, reward); s.signInDays.push(s.daily.day); s.signInCount++;
      return reward;
    });
  }
  public recordDailyTool(roundId: string, tool: string, occurredAt = this.now()): void {
    this.change(s => {
      recordDailyTool(s, roundId, tool, occurredAt);
      const round = s.rounds[roundId]!;
      if (!round.settled && occurredAt >= round.startedAt && !round.toolsUsed.includes(tool)) round.toolsUsed.push(tool);
      if (round.mode !== 'weekend-order') completeDailyTasks(s, periods(s.maxTime).season);
    });
  }
  public recordDailyTime(receipt: DailyTimeReceipt): void { this.change(s => { recordDailyTime(s, receipt); completeDailyTasks(s, periods(s.maxTime).season); }); }
  public claimDailyTask(id: string): void { this.change(s => claimDailyTask(s, id, periods(s.maxTime).season)); }
  public readStageGoals(): StageGoalProgress[] {
    return STAGE_GOALS.map(goal => ({ ...goal, progress: Math.min(this.data.clearedLevels.length, goal.target),
      claimed: this.data.rewardLedger.includes(`stage-goal:${goal.id}`) }));
  }
  public claimStageGoal(id: string): void {
    this.change(s => {
      const goal = STAGE_GOALS.find(item => item.id === id);
      if (!goal || s.clearedLevels.length < goal.target || s.rewardLedger.includes(`stage-goal:${id}`)) throw new Error('阶段目标未完成或奖励已领取');
      if (!Number.isSafeInteger(s.coins + goal.coins)) throw new Error('金币数量超出范围');
      this.reward(s, `stage-goal:${id}`, { coins: goal.coins });
    });
  }
  public newcomerProgress(index: number): { name: string; progress: number; target: number } {
    const s = this.data;
    const entries = [
      { name: '完成3次主线配送', progress: s.totals.wins, target: 3 },
      { name: '收集3件摊位物品', progress: s.clearedLevels.length, target: 3 },
      { name: '完成1组每日订单', progress: s.totals.orders, target: 1 },
      { name: '兑换1件收藏', progress: s.collections.length, target: 1 },
      { name: '完成1次每日挑战', progress: s.totals.challenges, target: 1 },
      { name: '领取1次活动奖励', progress: s.totals.events, target: 1 },
      { name: '集齐首个主题摊位', progress: s.clearedLevels.length >= 12 ? 1 : 0, target: 1 },
    ];
    if (!integer(index) || !entries[index]) throw new Error('目标不存在');
    return entries[index];
  }
  public claimNewcomer(index: number): void {
    const goal = this.newcomerProgress(index);
    this.change(s => {
      if (s.clearedLevels.length < ANT.unlock.daily || s.newcomer.includes(index) || goal.progress < goal.target) throw new Error('目标尚未完成或已领取');
      this.reward(s, `newcomer:${index}`, { coins: ANT.rewards.growth.coins, stamps: index === 2 ? ANT.rewards.growth.orderGoalStamps : 0 }); s.newcomer.push(index);
    });
  }
  public claimAchievement(id: string): void {
    this.change(s => {
      const goal = ACHIEVEMENTS.find(item => item.id === id);
      if (!goal || s.totals[goal.kind] < goal.target || s.achievements.includes(id)) throw new Error('成就尚未完成或已领取');
      this.reward(s, `achievement:${id}`, { coins: goal.coins }); s.achievements.push(id);
    });
  }
  public redeemCollection(id: string): void {
    this.change(s => {
      const item = COLLECTIONS.find(item => item.id === id);
      if (s.clearedLevels.length < ANT.unlock.collection || !item || s.collections.includes(id) || s.stamps < item.cost) throw new Error('无法兑换此收藏');
      s.stamps -= item.cost; s.collections.push(id);
    });
  }
  public redeemDecoration(_stallIndex: number): void { throw new Error('装饰改为关卡收集，不再兑换'); }
  public equipDecoration(_stallIndex: number, _variant: 'base' | 'lantern' | 'season'): void { throw new Error('收集物自动展示，无需更换装饰'); }
  private period(table: Record<string, ProgressPeriod>, key: string): ProgressPeriod { return table[key] ?? (table[key] = { points: 0, claimed: [] }); }
  private weekendReward(tier: number): ProgressReward { return ANT.activities.weekend.tiers[tier]!; }
  private seasonReward(tier: number): ProgressReward {
    const s = ANT.activities.season;
    return tier === 30 ? { decoration: 'season-lantern', stamps: s.finalStamps } : tier % s.stampEvery === 0 ? { stamps: s.intervalStamps } : { coins: s.ordinaryCoins };
  }
  public claimWeekend(tier: number, expectedDay?: string): void {
    this.change((s, now) => {
      this.timeAllowed(s); const key = periods(this.activityTime(now, s.maxTime)).weekend;
      if (periods(now).weekend !== key || (expectedDay !== undefined && key !== expectedDay)) throw new Error('本期未开放或已结束');
      if (!key || !integer(tier) || tier > 2 || !s.weekends[key] || s.weekends[key].points < WEEKEND_THRESHOLDS[tier] || s.weekends[key].claimed.includes(tier)) throw new Error('活动奖励尚不可领取');
      this.reward(s, `weekend:${key}:${tier}`, this.weekendReward(tier)); s.weekends[key].claimed.push(tier); s.totals.events++;
    });
  }
  public claimSeason(tier: number, expectedDay?: string): void {
    this.change((s, now) => {
      this.timeAllowed(s); const key = periods(this.activityTime(now, s.maxTime)).season;
      if (periods(now).season !== key || (expectedDay !== undefined && key !== expectedDay)) throw new Error('本期未开放或已结束');
      if (!key || !integer(tier) || tier < 1 || tier > 30 || !s.seasons[key] || s.seasons[key].points < tier * SEASON_XP_PER_TIER || s.seasons[key].claimed.includes(tier)) throw new Error('赛季奖励尚不可领取');
      this.reward(s, `season:${key}:${tier}`, this.seasonReward(tier)); s.seasons[key].claimed.push(tier); s.totals.events++;
    });
  }
  private collectExpired(s: PlayerProgressSnapshot, now: number): void {
    for (const [key, p] of Object.entries(s.weekends)) if (now >= dayStart(key) + ANT.activities.weekend.days * DAY) {
      for (let tier = 0; tier < 3; tier++) if (p.points >= WEEKEND_THRESHOLDS[tier] && !p.claimed.includes(tier)) {
        this.reward(s, `weekend:${key}:${tier}`, this.weekendReward(tier)); p.claimed.push(tier); s.totals.events++; s.pendingMessages.push('已补发周末补给节奖励');
      }
    }
    for (const [key, p] of Object.entries(s.seasons)) if (now >= dayStart(key) + ANT.activities.season.days * DAY) {
      for (let tier = 1; tier <= Math.min(30, Math.floor(p.points / SEASON_XP_PER_TIER)); tier++) if (!p.claimed.includes(tier)) {
        this.reward(s, `season:${key}:${tier}`, this.seasonReward(tier)); p.claimed.push(tier); s.totals.events++; s.pendingMessages.push('已补发夜市季奖励');
      }
    }
  }
  public claimReturn(index: number): void {
    this.change(s => {
      const visit = s.returnVisit, tier = ANT.rewards.returnVisit.tiers[index];
      if (!visit || !integer(index) || !tier || visit.claimed.includes(index) || s.totals.validWins - visit.baseline < tier.wins) throw new Error('回归任务尚未完成或已领取');
      this.reward(s, `return:${visit.id}:${index}`, tier); visit.claimed.push(index);
    });
  }
  public buyExtraSupply(roundId: string, tool: SupplyTool, payment: 'token' | 'diamond'): void {
    this.change(s => {
      const round = this.supplyRound(s, roundId, tool);
      if (payment === 'token') {
        if (s.supplyTokens < 1) throw new Error('补给券不足');
        s.supplyTokens--;
      } else {
        spendDiamonds(s, EXTRA_SUPPLY_DIAMOND_PRICE);
      }
      round.extraSupply = true;
    });
  }
  public claimStarterDiamonds(): void {
    this.change(s => {
      if (s.starterDiamondsClaimed || s.rewardLedger.includes('starter-diamonds')) throw new Error('新老玩家钻石礼包已领取');
      this.reward(s, 'starter-diamonds', { diamonds: STARTER_DIAMONDS });
      s.starterDiamondsClaimed = true;
    });
  }
  private supplyRound(s: PlayerProgressSnapshot, roundId: string, tool: StoredTool, stored = false): ProgressRound {
    const round = s.rounds[roundId];
    if (!round || round.settled || round.extraSupply || !(stored ? STORED_TOOLS.includes(tool) : tool === 'trowel' || tool === 'compass')) throw new Error('本局无法领取额外补给');
    return round;
  }
  public adQuota(roundId: string): { day: string; clears: number; supplies: number } | null {
    const s = this.snapshot(); const round = s.rounds[roundId];
    return round ? { day: round.day, ...(s.adDays[round.day] ?? { clears: 0, supplies: 0 }) } : null;
  }
  public isAdEligible(roundId: string, placement: 'clear' | 'supply'): boolean {
    const s = this.snapshot(); const round = s.rounds[roundId];
    if (!round || round.mode === 'weekend-order' || s.clockRolledBack || round.contentVersion !== PROGRESS_CONTENT_VERSION) return false;
    const quota = s.adDays[round.day] ?? { clears: 0, supplies: 0 };
    return placement === 'clear'
      ? round.settled && round.firstClear && round.result === 'SUCCESS' && quota.clears < ANT.rewards.clearAdsPerDay && !s.rewardLedger.includes(`ad-clear:${roundId}`)
      : !round.settled && !round.extraSupply && quota.supplies < ANT.rewards.supplyAdsPerDay;
  }
  /** Invoke only after the platform confirms the complete rewarded video. */
  public grantAdReward(rewardId: string, roundId: string, placement: 'clear' | 'supply', tool?: SupplyTool): boolean {
    return this.change(s => {
      const id = `ad:${rewardId}`;
      if (s.rewardLedger.includes(id)) return false;
      const round = s.rounds[roundId];
      if (!round || round.mode === 'weekend-order' || !rewardId) throw new Error('广告领取无效');
      const quota = s.adDays[round.day] ?? (s.adDays[round.day] = { clears: 0, supplies: 0 });
      if (placement === 'clear') {
        if (!round.settled || !round.firstClear || round.result !== 'SUCCESS' || quota.clears >= ANT.rewards.clearAdsPerDay || s.rewardLedger.includes(`ad-clear:${roundId}`)) throw new Error('无法领取通关广告奖励');
        this.reward(s, id, { coins: ANT.rewards.clearAdCoins }); s.rewardLedger.push(`ad-clear:${roundId}`); quota.clears++;
      } else {
        if (quota.supplies >= ANT.rewards.supplyAdsPerDay || !tool) throw new Error('今日补给次数已用完');
        this.supplyRound(s, roundId, tool).extraSupply = true; quota.supplies++; this.reward(s, id, {});
      }
      if (round.day === s.daily.day) { s.daily.adClears = quota.clears; s.daily.adSupplies = quota.supplies; }
      return true;
    });
  }
  /** Returns one eligible tutorial at most per Beijing day; UI can present it without popup chains. */
  public takeTutorial(): string | null {
    return this.change(s => {
      const day = s.daily.day;
      if (Object.values(s.tutorialDays).includes(day)) return null;
      const choices: [string, number][] = [...Object.entries(ANT.unlock), ['events', ANT.activities.minClears]];
      const choice = choices.find(([key, level]) => s.clearedLevels.length >= level && !s.tutorialDays[key]);
      if (!choice) return null;
      s.tutorialDays[choice[0]] = day; return choice[0];
    });
  }
  public acknowledgeMessages(): void { this.change(s => { s.pendingMessages = []; }); }
}
