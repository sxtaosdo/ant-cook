import { ANT, ACTIVITY_PREVIEW_MS, MEAL_AIDS, PROGRESS_CALENDAR_START, type MealId } from './antParameters';
export { ACTIVITY_PREVIEW_MS, PROGRESS_CALENDAR_START, MEAL_AIDS, EVENT_HONOR_DAYS, WEEKEND_ORDERS, WEEKEND_ORDER_COINS,
  CLEAN_DELIVERY_LEVELS, DELIVERY_COMBO_GOAL, type MealId } from './antParameters';

const HOUR = 3600000;
const DAY = 24 * HOUR;
export type ActivityKind = MealId | 'weekend' | 'season';
export type ActivityWindow = { id: ActivityKind; day: string; start: number; end: number; phase: 'preview' | 'open' };
export const beijingDay = (at: number): string => new Date(at + 8 * HOUR).toISOString().slice(0, 10);
export const beijingMidnight = (day: string): number => Date.parse(`${day}T00:00:00+08:00`);

export function activityPeriods(at: number) {
  const day = beijingDay(at), midnight = beijingMidnight(day);
  const weekday = (new Date(midnight + 8 * HOUR).getUTCDay() + 6) % 7;
  const weekendStart = midnight + (ANT.activities.weekend.startWeekday - 1 - weekday) * DAY;
  const weekendEnd = weekendStart + ANT.activities.weekend.days * DAY;
  const seasonLength = ANT.activities.season.days * DAY;
  const seasonStart = PROGRESS_CALENDAR_START + Math.floor((at - PROGRESS_CALENDAR_START) / seasonLength) * seasonLength;
  return { day, weekendStart, weekendEnd, seasonStart, seasonEnd: seasonStart + seasonLength };
}

/** All timed content uses this one half-open projection; hidden windows are not returned. */
export function visibleActivityWindows(at: number): ActivityWindow[] {
  const day = beijingDay(at), midnight = beijingMidnight(day);
  const items: ActivityWindow[] = [];
  const add = (id: ActivityKind, start: number, end: number): void => {
    if (start - ACTIVITY_PREVIEW_MS <= at && at < end)
      items.push({ id, day: beijingDay(start), start, end, phase: at < start ? 'preview' : 'open' });
  };
  for (const meal of MEAL_AIDS) {
    const start = midnight + meal.hour * HOUR, duration = meal.durationHours * HOUR;
    add(meal.id, start, start + duration);
    add(meal.id, start + DAY, start + DAY + duration);
  }
  const { weekendStart, weekendEnd, seasonStart, seasonEnd } = activityPeriods(at);
  add('weekend', weekendStart, weekendEnd);
  add('weekend', weekendStart + 7 * DAY, weekendEnd + 7 * DAY);
  if (seasonStart >= PROGRESS_CALENDAR_START) add('season', seasonStart, seasonEnd);
  if (seasonEnd >= PROGRESS_CALENDAR_START) add('season', seasonEnd, seasonEnd + (seasonEnd - seasonStart));
  return items;
}

export const mealReceipt = (meal: string, day: string): string => `meal:${meal}:${day}`;
export const eventVisit = (kind: 'weekend' | 'season', period: string, day: string): string => `event-day:${kind}:${period}:${day}`;
export const eventHonor = (kind: 'weekend' | 'season', period: string): string => `honor:${kind}:${period}`;
/** A dev-only order marker, never a calendar period or a reward source. */
export const WEEKEND_ORDER_PREVIEW = 'gm-preview';
export const weekendOrderReceipt = (period: string, level: number): string => `weekend-order:${period}:${level}`;
export const weekendOrderHonor = (period: string): string => `honor:weekend-orders:${period}`;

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
