import type { LeaderboardEntry } from './leaderboard';

export const PLAY_DAY_LIMIT = 7;
interface SimulatedDayEntry { id: string; name: string; avatarColor: string; cleared: number; interval: number }
export interface PlayDay {
  key: string; openedAt: number; closesAt: number; levelIds: number[]; reachedAt: number;
  partners: SimulatedDayEntry[];
}
export interface DailyBoard {
  readonly count: number; readonly day: number; readonly closesAt: number | null;
  readonly entries: readonly LeaderboardEntry[]; readonly self: LeaderboardEntry;
  readonly readClock: () => number;
}
const localKey = (d: Date): string => `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const integer = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

/** An accepted round entry or first clear is activity; opening the board never writes. */
export function touchPlayDay(days: PlayDay[], at: number, roster: readonly LeaderboardEntry[]): PlayDay | null {
  const date = new Date(at), key = localKey(date), previous = days.at(-1);
  if (previous && key === previous.key) return at < previous.closesAt && at >= previous.openedAt ? previous : null;
  if (days.length >= PLAY_DAY_LIMIT || (previous && (key <= previous.key || at < previous.closesAt))) return null;
  date.setHours(24, 0, 0, 0);
  const closesAt = date.getTime();
  if (!Number.isFinite(closesAt) || closesAt <= at) return null;
  // Snapshot a small roster per day so cumulative turnover cannot rewrite sealed standings.
  const bots = roster.filter(entry => !entry.isSelf);
  const partners = Array.from({ length: Math.min(16, bots.length) }, (_, index) => {
    const bot = bots[(index + days.length * 7) % bots.length]!;
    return { id: bot.id, name: bot.name, avatarColor: bot.avatarColor,
      cleared: 1 + (bot.cleared + index + days.length) % 7, interval: 60_000 + (index % 8) * 22_000 };
  });
  const day: PlayDay = { key, openedAt: at, closesAt, reachedAt: at, levelIds: [], partners };
  days.push(day);
  return day;
}

export function markPlayDayClear(day: PlayDay | null, levelId: number, at: number): void {
  if (!day || at < day.openedAt || at >= day.closesAt || day.levelIds.includes(levelId)) return;
  day.levelIds.push(levelId); day.reachedAt = at;
}

export function projectDailyBoard(days: readonly PlayDay[], selected: number, self: LeaderboardEntry, readClock: () => number): DailyBoard {
  const day = Math.max(1, Math.min(days.length, selected || days.length));
  const data = days[day - 1], at = Math.min(readClock(), data?.closesAt ?? Infinity);
  const player = { ...self, cleared: data?.levelIds.length ?? 0, reachedAt: data?.reachedAt ?? 0, rank: 0, change: 0, isNew: false };
  const entries = !data ? [] : [...data.partners.flatMap(bot => {
    const cleared = Math.max(0, Math.min(bot.cleared, Math.floor((at - data.openedAt) / bot.interval)));
    return cleared ? [{ ...bot, cleared, reachedAt: data.openedAt + bot.interval * cleared, rank: 0, change: 0, isNew: false, isSelf: false }] : [];
  }), ...(player.cleared ? [player] : [])].sort((a, b) => b.cleared - a.cleared || a.reachedAt - b.reachedAt || a.id.localeCompare(b.id));
  entries.forEach((entry, index) => { entry.rank = index + 1; });
  return { count: days.length, day, closesAt: data?.closesAt ?? null, entries, self: player, readClock };
}

export function isPlayDays(value: unknown, maxTime: number): value is PlayDay[] {
  if (!Array.isArray(value) || value.length > PLAY_DAY_LIMIT) return false;
  const levels = new Set<number>();
  return value.every((day, index) => {
    const prev = value[index - 1];
    if (!day || typeof day.key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.key)
      || !integer(day.openedAt) || day.openedAt > maxTime || !integer(day.closesAt) || day.closesAt <= day.openedAt || day.closesAt - day.openedAt > 26 * 3600_000
      || !integer(day.reachedAt) || day.reachedAt < day.openedAt || day.reachedAt >= day.closesAt || day.reachedAt > maxTime
      || (prev && (prev.key >= day.key || prev.closesAt > day.openedAt))
      || !Array.isArray(day.levelIds) || !Array.isArray(day.partners) || day.partners.length > 16) return false;
    const ids = new Set<string>();
    return day.levelIds.every((id: unknown) => {
      if (!integer(id) || id < 1 || id > 60 || levels.has(id)) return false;
      levels.add(id); return true;
    }) && day.partners.every((bot: SimulatedDayEntry) => {
      if (!bot || typeof bot.id !== 'string' || !/^bot-\d+$/.test(bot.id) || ids.has(bot.id)
        || typeof bot.name !== 'string' || !bot.name || bot.name.length > 12 || typeof bot.avatarColor !== 'string' || !/^#[a-f0-9]{6}$/i.test(bot.avatarColor)
        || !integer(bot.cleared) || bot.cleared < 1 || bot.cleared > 7 || !integer(bot.interval) || bot.interval < 60_000 || bot.interval > 214_000) return false;
      ids.add(bot.id); return true;
    });
  });
}
