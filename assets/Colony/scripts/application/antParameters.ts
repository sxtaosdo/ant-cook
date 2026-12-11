import { PRESENTATION_THEMES } from './levelCatalog';

type Check<T> = (value: unknown, path: string) => T;
const invalid = (path: string): never => { throw new Error(`Ant 参数错误：${path}`); };
const num = (min: number, max: number): Check<number> => (v, p) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max ? v : invalid(p);
const text = (pattern: RegExp): Check<string> => (v, p) => typeof v === 'string' && pattern.test(v) ? v : invalid(p);
const word = text(/^\S[^\r\n]{0,59}$/u), desc = text(/^\S[^\r\n]{0,119}$/u), id = text(/^[a-z][a-z0-9-]{0,39}$/);
const choice = <T extends string | number>(...options: readonly T[]): Check<T> => (v, p) => options.includes(v as T) ? v as T : invalid(p);
function obj<T>(fields: { [K in keyof T]: Check<T[K]> }): Check<Readonly<T>> {
  return (v, p) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return invalid(p);
    const raw = v as Record<string, unknown>;
    if (Object.keys(raw).some(k => !Object.hasOwn(fields, k))) return invalid(`${p}（含未知字段）`);
    return Object.freeze(Object.fromEntries(Object.entries<Check<unknown>>(fields).map(([k, read]) =>
      [k, read(Object.hasOwn(raw, k) ? raw[k] : undefined, `${p}.${k}`)])) as T);
  };
}
const list = <T>(read: Check<T>, min: number, max = min): Check<readonly T[]> => (v, p) =>
  Array.isArray(v) && v.length >= min && v.length <= max ? Object.freeze(v.map((x, i) => read(x, `${p}[${i}]`))) : invalid(p);
const optional = <T>(read: Check<T>): Check<T | undefined> => (v, p) => v === undefined ? undefined : read(v, p);
const nullable = <T>(read: Check<T>): Check<T | null> => (v, p) => v === null ? null : read(v, p);
const main = num(1, 60), amount = num(0, 100000), price = num(1, 100000);
const currency = choice('coins', 'diamonds');
const queenId = choice('harbor', 'greenhouse', 'orchard');
const mealId = choice('lunch', 'dinner', 'supper');
const orderId = choice(1, 14, 19);
const buyTool = choice('trowel', 'compass');
const bundleId = choice('mobile', 'start', 'dispatch', 'rescue', 'restock');
const taskId = choice('win-1', 'win-3', 'win-5', 'online-5', 'online-15', 'tool-1', 'boost-60', 'boost-120');
const taskKind = choice('wins', 'onlineMs', 'tools', 'boostMs');
const item = obj({ tool: choice('trowel', 'swap', 'recall', 'clip', 'lamp', 'rake', 'tray'), count: num(1, 99) });
const read = obj({
  schema: choice('ant-game-parameters-v1'),
  queens: list(obj({ id: queenId, title: word, theme: choice(...PRESENTATION_THEMES), habitat: word, unlockLevel: num(12, 60),
    carriage: word, cartTrim: choice('wood', 'basket', 'orchard'), portrait: text(/^[a-z0-9][a-z0-9-]{0,60}\.png$/),
    portraitImport: choice('frame', 'texture'), hardSupply: choice(1, 2), rushMs: num(100, 60000), price: nullable(obj({ currency, amount: price })) }), 3),
  activities: obj({ minClears: main, previewMinutes: num(0, 720),
    meals: list(obj({ id: mealId, title: word, hour: num(0, 23), durationHours: num(1, 24), coins: price }), 3),
    weekend: obj({ startWeekday: num(1, 7), days: num(1, 7), honorDays: num(1, 7), mainPoints: amount, dailyPoints: amount,
      tiers: list(obj({ target: price, coins: optional(amount), stamps: optional(amount), vouchers: optional(amount) }), 3) }),
    orders: obj({ coinCount: num(0, 3), coins: amount, entries: list(obj({ level: orderId, boardId: id, title: word, description: desc }), 3) }),
    season: obj({ startDay: text(/^\d{4}-\d{2}-\d{2}$/), days: num(1, 60), honorDays: num(1, 60), mainXp: amount, dailyXp: amount,
      allTasksXp: amount, xpPerTier: price, ordinaryCoins: amount, stampEvery: num(1, 30), intervalStamps: amount, finalStamps: amount }),
    honors: obj({ mealDays: num(1, 365), cleanLevels: list(main, 3), comboGoal: price }),
  }),
  shop: obj({ dailyGiftDiamonds: price, starterDiamonds: amount, extraSupplyDiamonds: price,
    tools: list(obj({ tool: buyTool, name: word, coins: price }), 2), bundles: list(obj({ id: bundleId, title: word, currency, price,
      contents: list(item, 1, 8), bonus: optional(item) }), 5) }),
  unlock: obj({ construction: main, daily: main, orders: main, challenge: main, collection: main }),
  rewards: obj({ firstClear: obj({ mainCoins: amount, dailyCoins: amount, streakFromLevel: main,
    streak: list(obj({ wins: main, coins: amount }), 0, 12), stampEveryLevels: main, stampCount: amount }),
    signIn: obj({ coins: list(price, 7), lastDayVouchers: amount }), growth: obj({ coins: price, orderGoalStamps: amount }),
    returnVisit: obj({ afterDays: num(1, 365), tiers: list(obj({ wins: price, coins: price, supplyTokens: amount }), 3) }),
    clearAdCoins: price, clearAdsPerDay: num(0, 5), supplyAdsPerDay: num(0, 3) }),
  dailyTasks: list(obj({ id: taskId, name: word, kind: taskKind, target: num(1, 3600000), coins: price }), 8),
  gameplay: obj({ combo: obj({ first: num(1, 10000), step: num(0, 1000), windowMs: num(100, 15000), rushMs: num(100, 60000) }),
    boost: obj({ freeMs: num(0, 3600000), adMs: num(1000, 3600000) }) }),
});
export type AntParameters = ReturnType<typeof read>;
export type QueenId = ReturnType<typeof queenId>;
export type MealId = ReturnType<typeof mealId>;
export type QueenCart = AntParameters['queens'][number]['cartTrim'];
const unique = (ids: readonly (string | number)[], p: string): void => { if (new Set(ids).size !== ids.length) invalid(p); };
const dayStart = (day: string): number => Date.parse(`${day}T00:00:00+08:00`);
export function parseAntParameters(raw: unknown): AntParameters {
  const data = read(raw, 'game-parameters.json');
  const { meals, weekend, orders, season, honors } = data.activities;
  unique(data.queens.map(q => q.id), 'queens.id'); unique(meals.map(m => m.id), 'activities.meals.id');
  unique(orders.entries.map(o => o.level), 'activities.orders.entries.level');
  unique(honors.cleanLevels, 'activities.honors.cleanLevels');
  unique(data.shop.tools.map(t => t.tool), 'shop.tools.tool'); unique(data.shop.bundles.map(b => b.id), 'shop.bundles.id');
  unique(data.dailyTasks.map(t => t.id), 'dailyTasks.id');
  unique(data.rewards.firstClear.streak.map(t => t.wins), 'rewards.firstClear.streak.wins');
  if (data.rewards.returnVisit.tiers.some((t, i, tiers) => i > 0 && t.wins <= tiers[i - 1]!.wins)) invalid('rewards.returnVisit.tiers');
  if (data.queens.some(q => (q.id === 'harbor') !== (q.price === null) || q.unlockLevel % 12 !== 0)) invalid('queens.price / unlockLevel');
  if (meals.some(m => m.hour + m.durationHours > 24)) invalid('activities.meals（不得跨午夜）');
  if (weekend.startWeekday + weekend.days > 8 || weekend.honorDays > weekend.days
    || weekend.tiers.some((t, i) => i > 0 && t.target <= weekend.tiers[i - 1]!.target)) invalid('activities.weekend');
  const start = dayStart(season.startDay);
  if (!Number.isFinite(start) || new Date(start + 28800000).toISOString().slice(0, 10) !== season.startDay || season.honorDays > season.days) invalid('activities.season');
  const caps = { wins: 5, onlineMs: 900000, tools: 1, boostMs: 120000 };
  if (data.dailyTasks.some(t => t.target > caps[t.kind] || t.kind !== (t.id.startsWith('win-') ? 'wins' : t.id.startsWith('online-') ? 'onlineMs' : t.id.startsWith('boost-') ? 'boostMs' : 'tools'))) invalid('dailyTasks.kind / target');
  return data;
}

// One immutable bundled snapshot per app run; installed before PlayerProgress reads or writes saves.
export let ANT: AntParameters;
export let QUEENS: AntParameters['queens'], SUPPLY_BUNDLES: AntParameters['shop']['bundles'];
export let DAILY_TASKS: AntParameters['dailyTasks'], TOOL_PRODUCTS: AntParameters['shop']['tools'];
export let DAILY_GIFT_DIAMONDS: number, STARTER_DIAMONDS: number, EXTRA_SUPPLY_DIAMOND_PRICE: number;
export let MEAL_AIDS: AntParameters['activities']['meals'], WEEKEND_ORDERS: AntParameters['activities']['orders']['entries'];
export let EVENT_HONOR_DAYS: Readonly<{ weekend: number; season: number }>;
export let CLEAN_DELIVERY_LEVELS: readonly number[], WEEKEND_THRESHOLDS: readonly number[];
export let ACTIVITY_PREVIEW_MS: number, PROGRESS_CALENDAR_START: number, WEEKEND_ORDER_COINS: number, DELIVERY_COMBO_GOAL: number, SEASON_XP_PER_TIER: number;
export let FREE_BOOST_MS: number, AD_BOOST_MS: number, DISPATCH_COMBO_TARGET: number, DISPATCH_COMBO_STEP: number, DISPATCH_COMBO_WINDOW_MS: number, DISPATCH_RUSH_MS: number;
export function installAntParameters(data: AntParameters): void {
  if (ANT && JSON.stringify(ANT) !== JSON.stringify(data)) throw new Error('Ant 参数已加载；更换配置后需重启游戏');
  ANT = data;
  QUEENS = data.queens; SUPPLY_BUNDLES = data.shop.bundles; DAILY_TASKS = data.dailyTasks; TOOL_PRODUCTS = data.shop.tools;
  DAILY_GIFT_DIAMONDS = data.shop.dailyGiftDiamonds; STARTER_DIAMONDS = data.shop.starterDiamonds; EXTRA_SUPPLY_DIAMOND_PRICE = data.shop.extraSupplyDiamonds;
  const a = data.activities;
  MEAL_AIDS = a.meals; WEEKEND_ORDERS = a.orders.entries; WEEKEND_ORDER_COINS = a.orders.coins;
  ACTIVITY_PREVIEW_MS = a.previewMinutes * 60000; PROGRESS_CALENDAR_START = dayStart(a.season.startDay);
  EVENT_HONOR_DAYS = Object.freeze({ weekend: a.weekend.honorDays, season: a.season.honorDays });
  CLEAN_DELIVERY_LEVELS = a.honors.cleanLevels; DELIVERY_COMBO_GOAL = a.honors.comboGoal;
  WEEKEND_THRESHOLDS = Object.freeze(a.weekend.tiers.map(t => t.target)); SEASON_XP_PER_TIER = a.season.xpPerTier;
  FREE_BOOST_MS = data.gameplay.boost.freeMs; AD_BOOST_MS = data.gameplay.boost.adMs;
  DISPATCH_COMBO_TARGET = data.gameplay.combo.first; DISPATCH_COMBO_STEP = data.gameplay.combo.step;
  DISPATCH_COMBO_WINDOW_MS = data.gameplay.combo.windowMs; DISPATCH_RUSH_MS = data.gameplay.combo.rushMs;
}
