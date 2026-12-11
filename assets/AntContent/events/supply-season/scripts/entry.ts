import { registerAntContent } from '../../../../Colony/scripts/application/contentRegistry';
import { beijingDay } from '../../../../Colony/scripts/application/timedActivities';

const shortDay = (day: string): string => day.slice(5).replace('-', '.');
registerAntContent({ kind: 'event', id: 'supply-season', entry({ window, days, fulfilledDays, honorDays }) {
  if (window.id !== 'season') throw new Error('活动入口与档期不匹配');
  const range = `${shortDay(window.day)}–${shortDay(beijingDay(window.end - 1))}`;
  const status = window.phase === 'preview' ? '00:00 开放' : `纪念章 ${Math.min(fulfilledDays, honorDays)}/${honorDays} 日`;
  return { path: 'art/entry/emblem.png', detail: `${range} · ${days} 日\n${status}` };
} });
