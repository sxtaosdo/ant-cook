const HOUR = 3600000;
const DAY = 24 * HOUR;
export const ACTIVITY_PREVIEW_MS = 2 * HOUR;
export const PROGRESS_CALENDAR_START = Date.UTC(2026, 8, 20, 16); // Beijing 2026-09-21 00:00
export const MEAL_AIDS = [
  { id: 'lunch', title: '午餐补助', hour: 12, coins: 10 },
  { id: 'dinner', title: '晚餐补助', hour: 18, coins: 10 },
  { id: 'supper', title: '夜宵补助', hour: 21, coins: 10 },
] as const;
export type MealId = typeof MEAL_AIDS[number]['id'];
export type ActivityKind = MealId | 'weekend' | 'season';
export type ActivityWindow = { id: ActivityKind; day: string; start: number; end: number; phase: 'preview' | 'open' };
export const beijingDay = (at: number): string => new Date(at + 8 * HOUR).toISOString().slice(0, 10);
export const beijingMidnight = (day: string): number => Date.parse(`${day}T00:00:00+08:00`);

/** All timed content uses this one half-open projection; hidden windows are not returned. */
export function visibleActivityWindows(at: number): ActivityWindow[] {
  const day = beijingDay(at), midnight = beijingMidnight(day);
  const items: ActivityWindow[] = [];
  const add = (id: ActivityKind, start: number, end: number): void => {
    if (start - ACTIVITY_PREVIEW_MS <= at && at < end)
      items.push({ id, day: beijingDay(start), start, end, phase: at < start ? 'preview' : 'open' });
  };
  for (const meal of MEAL_AIDS) add(meal.id, midnight + meal.hour * HOUR, midnight + (meal.hour + 2) * HOUR);
  const weekday = (new Date(midnight + 8 * HOUR).getUTCDay() + 6) % 7;
  const monday = midnight - weekday * DAY;
  add('weekend', monday + 4 * DAY, monday + 7 * DAY);
  const length = 28 * DAY;
  const season = PROGRESS_CALENDAR_START + Math.floor((at - PROGRESS_CALENDAR_START) / length) * length;
  if (season >= PROGRESS_CALENDAR_START) add('season', season, season + length);
  if (season + length >= PROGRESS_CALENDAR_START) add('season', season + length, season + 2 * length);
  return items;
}

export const mealReceipt = (meal: string, day: string): string => `meal:${meal}:${day}`;
export const eventVisit = (kind: 'weekend' | 'season', period: string, day: string): string => `event-day:${kind}:${period}:${day}`;
export const eventHonor = (kind: 'weekend' | 'season', period: string): string => `honor:${kind}:${period}`;
export const EVENT_HONOR_DAYS = { weekend: 2, season: 12 } as const;

/** Reuse certified boards but settle these attempts in a separate ledger. */
export const WEEKEND_ORDERS = [
  { level: 1, title: '港口小单', description: '入门 · 热带果港' },
  { level: 14, title: '菜棚拼单', description: '调度 · 带双联块的夏日菜棚' },
  { level: 19, title: '夜市大单', description: '困难 · 夜市加急委托' },
] as const;
export const WEEKEND_ORDER_COINS = 25;
/** A dev-only order marker, never a calendar period or a reward source. */
export const WEEKEND_ORDER_PREVIEW = 'gm-preview';
export const weekendOrderReceipt = (period: string, level: number): string => `weekend-order:${period}:${level}`;
export const weekendOrderHonor = (period: string): string => `honor:weekend-orders:${period}`;
export const CLEAN_DELIVERY_LEVELS = [7, 19, 31] as const;
export const DELIVERY_COMBO_GOAL = 200;

export function signInRun(dates: readonly string[], today: string): { current: number; longest: number; firstWeek?: string; firstMonth?: string } {
  let end = -Infinity, run = 0, longest = 0;
  let firstWeek: string | undefined, firstMonth: string | undefined;
  const todayAt = beijingMidnight(today);
  for (const date of [...new Set(dates)].sort()) {
    const at = beijingMidnight(date);
    if (!Number.isFinite(at) || at > todayAt || beijingDay(at) !== date) continue;
    run = at - end === DAY ? run + 1 : 1;
    end = at; longest = Math.max(longest, run);
    if (run === 7) firstWeek ??= date;
    if (run === 30) firstMonth ??= date;
  }
  return { current: todayAt - end <= DAY ? run : 0, longest, ...(firstWeek ? { firstWeek } : {}), ...(firstMonth ? { firstMonth } : {}) };
}
