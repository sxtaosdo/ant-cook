import { DAILY_TASKS } from '../application/dailyTasks';
import { ANT } from '../application/antParameters';
import type { PlayerProgressSnapshot } from '../application/playerProgress';
import { beijingDay, CLEAN_DELIVERY_LEVELS, DELIVERY_COMBO_GOAL, EVENT_HONOR_DAYS, MEAL_AIDS, mealReceipt, signInRun, type ActivityKind, type ActivityWindow } from '../application/timedActivities';
import type { ProgressRow } from '../../popups/progress/script/progressModel';

export type HandbookEmblem = ActivityKind | 'calendar' | 'honor' | 'skill';

export function dailyGoalRows(s: PlayerProgressSnapshot, available = true): ProgressRow[] {
  const tasks = s.daily.tasks;
  return DAILY_TASKS.map(t => {
    const divisor = t.kind === 'onlineMs' ? 60000 : t.kind === 'boostMs' ? 1000 : 1;
    const unit = t.kind === 'onlineMs' ? '分钟' : t.kind === 'boostMs' ? '秒' : t.kind === 'tools' ? '次' : '关';
    const done = tasks[t.kind] >= t.target, paid = tasks.claimed.includes(t.id);
    return { title: t.name, detail: `${Math.floor(Math.min(tasks[t.kind], t.target) / divisor)}/${t.target / divisor}${unit}`,
      action: `daily-task:${t.id}`, button: paid ? '已领取' : done ? '领取' : '进行中', enabled: available && !s.clockRolledBack && done && !paid,
      rewardCoins: t.coins, completion: Math.min(1, tasks[t.kind] / t.target) };
  });
}

const hhmm = (at: number): string => new Date(at + 8 * 3600000).toISOString().slice(11, 16);
const shortDay = (day: string): string => day.slice(5).replace('-', '.');

export function timedEventRows(s: PlayerProgressSnapshot, windows: readonly ActivityWindow[]): ProgressRow[] {
  const ledger = new Set(s.rewardLedger);
  return windows.map(({ id, day, start, end, phase }) => {
    const meal = MEAL_AIDS.find(item => item.id === id);
    const preview = phase === 'preview';
    if (meal) {
      const claimed = ledger.has(mealReceipt(id, day));
      return { title: meal.title, detail: `${hhmm(start)}–${hhmm(end)}\n每日一次`, action: `meal:${id}:${day}`,
        button: preview ? '待开放' : claimed ? '已领取' : '领取', enabled: !preview && !claimed && !s.clockRolledBack, emblem: id, rewardCoins: meal.coins };
    }
    const weekend = id === 'weekend';
    const progress = s.rewardLedger.filter(key => key.startsWith(`event-day:${id}:${day}:`)).length;
    const threshold = EVENT_HONOR_DAYS[weekend ? 'weekend' : 'season'];
    const range = `${shortDay(day)}–${shortDay(beijingDay(end - 1))}`;
    return { title: weekend ? '周末补助' : `${ANT.activities.season.days} 日补给季`, detail: `${range} · ${weekend ? `${ANT.activities.weekend.days} 日` : `${ANT.activities.season.days} 日`}${preview ? '\n00:00 开放' : `\n纪念章 ${Math.min(progress, threshold)}/${threshold} 日`}`,
      action: `section:${id}:${day}`, button: preview ? '待开放' : '查看', enabled: !preview, emblem: id, completion: preview ? undefined : progress / threshold };
  });
}

export function honorRows(s: PlayerProgressSnapshot, eventsAvailable: boolean): ProgressRow[] {
  const ledger = new Set(s.rewardLedger);
  const mealDates = [...new Set(s.rewardLedger.filter(key => /^meal:(?:lunch|dinner|supper):\d{4}-\d{2}-\d{2}$/.test(key)).map(key => key.slice(-10)))].sort();
  const mealDays = mealDates.length;
  const earnedOn = (id: string): string => s.rewardLedger.find(key => key.startsWith(`${id}:earned:`))?.slice(-10) ?? '';
  const run = signInRun(s.signInDays, s.daily.day);
  const periodKeys = (kind: 'weekend' | 'season'): string[] => s.rewardLedger.filter(key => key.startsWith(`honor:${kind}:`)).map(key => key.slice(-10)).sort().reverse();
  const weekend = periodKeys('weekend'), orders = s.rewardLedger.filter(key => key.startsWith('honor:weekend-orders:')).map(key => key.slice(-10)).sort().reverse(), seasons = periodKeys('season');
  const clean = CLEAN_DELIVERY_LEVELS.filter(level => ledger.has(`honor:clean:${level}`));
  const rows: ProgressRow[] = [];
  const honor = (title: string, detail: string, emblem: HandbookEmblem, progress: number, goal: number, action: string, label: string, available: boolean): void => {
    const earned = progress >= goal;
    rows.push({ title, detail, emblem, completion: earned ? undefined : progress / goal, action,
      button: earned ? '已获得' : available ? label : '未开放', enabled: !earned && available });
  };
  const mealGoal = ANT.activities.honors.mealDays;
  honor('餐桌常客', mealDates[mealGoal - 1] ? `累计 ${mealGoal} 天 · ${mealDates[mealGoal - 1]} 获得` : `任领一餐记一天 · 累计 ${mealDays}/${mealGoal} 天`, 'lunch', mealDays, mealGoal, 'honor-link:meals', '去活动', eventsAvailable);
  honor('周末快递章', weekend.length ? `周末补助 · ${weekend[0]} 届\n累计达成 ${weekend.length} 届` : `周末补助开放期间 · 任意 ${EVENT_HONOR_DAYS.weekend} 天完成配送`, 'weekend', weekend.length, 1, 'honor-link:weekend', '去活动', eventsAvailable);
  for (const days of [7, 30]) {
    const date = days === 7 ? run.firstWeek : run.firstMonth;
    honor(days === 7 ? '一周不缺席' : '夜市全勤员', date ? `连续签到 ${days} 天 · ${date} 获得` : `连续签到 ${days} 天 · 当前 ${run.current} 天\n最长 ${run.longest} 天`,
      'calendar', run.longest, days, 'section:daily', '去签到', s.clearedLevels.length >= ANT.unlock.daily);
  }
  const next = CLEAN_DELIVERY_LEVELS.find(level => !clean.includes(level)) ?? CLEAN_DELIVERY_LEVELS[0]!;
  const cleanDate = clean.map(level => earnedOn(`honor:clean:${level}`)).sort().at(-1);
  honor('无道具配送专家', clean.length === 3 ? `指定难关 3/3${cleanDate ? ` · ${cleanDate} 获得` : ''}`
    : `指定难关 ${clean.length}/3 · 第 ${CLEAN_DELIVERY_LEVELS.join('、')} 关\n不可使用道具或额外补给`, 'skill', clean.length, 3, `level:${next}`, '去挑战', s.clearedLevels.length >= next - 1);
  const comboDate = earnedOn('honor:dispatch-200');
  honor('百连进阶', `单局 ${DELIVERY_COMBO_GOAL} 连并通关${comboDate ? `\n${comboDate} 获得` : ''}`, 'skill', Number(ledger.has('honor:dispatch-200')), 1, 'level:2', '去挑战', s.clearedLevels.length >= 1);
  honor('三个赛季的信使', `集齐 3 个不同补给季的章 · ${Math.min(seasons.length, 3)}/3`, 'honor', seasons.length, 3, 'honor-link:season', '去活动', eventsAvailable);
  for (const day of orders) honor('周末三单纪念章', `${day} 开始的一届 · 三单全部送达`, 'weekend', 1, 1, 'noop', '', false);
  for (const day of seasons) honor('补给季纪念章', `${day} 开始的一季 · ${EVENT_HONOR_DAYS.season} 个有效活动日`, 'season', 1, 1, 'noop', '', false);
  return rows;
}
