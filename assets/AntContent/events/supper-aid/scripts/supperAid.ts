import { registerAntContent } from '../../../../Colony/scripts/application/contentRegistry';

const hhmm = (at: number): string => new Date(at + 8 * 3600000).toISOString().slice(11, 16);
registerAntContent({ kind: 'event', id: 'supper-aid', entry({ window }) {
  if (window.id !== 'supper') throw new Error('餐补活动入口不匹配');
  return { path: 'art/entry/emblem.png', detail: `${hhmm(window.start)}–${hhmm(window.end)}\n每日一次` };
} });
