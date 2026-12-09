import { readThemeCollections, type PlayerProgressSnapshot, type ThemeCollectionItem } from '../application/playerProgress';
import { themeForLevel } from '../application/operationalLevels';
import { LEGACY_COLLECTION_TARGETS, readCollectionObject } from '../application/collectionObject';
import { PRESENTATION_THEMES, presentationStallPath, resolveLevelPresentation, type LevelPresentationConfig } from '../application/levelPresentationConfig';

export interface ConstructionButton { action: string; label: string; enabled: boolean }
export interface ConstructionItem extends ThemeCollectionItem { index: number; selected: boolean; nextLevel: number | null }
export interface CollectionFeedback {
  readonly itemId: string; readonly name: string; readonly iconPath: string;
  readonly count: number; readonly target: number; readonly collected: number; readonly total: number;
  readonly milestone?: 'open' | 'light' | 'complete';
  /** False when the receipt shows the board target rather than a new collection reward. */
  readonly earned?: boolean;
}
export interface ConstructionModel {
  themeIndex: number; title: string; unlocked: boolean; completed: boolean; stallCollected: boolean;
  items: ConstructionItem[]; selected: number; detail: string; primary: ConstructionButton;
  previous: ConstructionButton; next: ConstructionButton; feedback: string;
  socialAvailable: boolean; socialUnread: number;
  targetIconPath?: string;
  stallPath?: string;
}
const button = (action: string, label: string, enabled = true): ConstructionButton => ({ action, label, enabled });

/** Main receipts show the same board target even on replay, without inventing a reward. */
export function readReceiptItem(progress: PlayerProgressSnapshot, level: number, firstClear: boolean, daily: boolean, config?: LevelPresentationConfig,
  legacy = false, replacement = false): CollectionFeedback | undefined {
  if (daily) return undefined;
  const target = themeForLevel(level);
  if (!target) return undefined;
  const theme = readThemeCollections(progress)[target.themeIndex]!;
  const item = theme.items.find(entry => entry.id === (legacy ? LEGACY_COLLECTION_TARGETS[level] : target.item.id));
  if (!item) return undefined;
  const collected = theme.items.filter(entry => entry.count >= entry.target).length;
  const earned = firstClear || replacement;
  // This award adds one item. Reaching its exact target now means this shelf was incomplete before the award.
  const completedNow = earned && !legacy && item.count === item.target && collected === theme.items.length;
  const milestone = completedNow ? 'complete' : !firstClear ? undefined : level === 2 ? 'open' : level === 6 ? 'light' : undefined;
  const art = resolveLevelPresentation(config, level, target.theme.id);
  return { itemId: item.id, name: item.name, iconPath: art.collectibleArt === 'board' ? item.boardPath : item.iconPath, count: item.count, target: item.target,
    collected, total: theme.items.reduce((sum, entry) => sum + entry.target, 0), ...(milestone ? { milestone } : {}), ...(!earned ? { earned: false } : {}) };
}

/** One theme stall displays its permanent first-clear collection; legacy construction assets stay in the save. */
export function readConstruction(progress: PlayerProgressSnapshot, themeIndex = -1, selected = -1, config?: LevelPresentationConfig): ConstructionModel {
  const themes = readThemeCollections(progress);
  if (!Number.isInteger(themeIndex) || themeIndex < 0 || themeIndex >= themes.length) {
    themeIndex = themes.findIndex(theme => theme.items.some(item => item.count < item.target));
    if (themeIndex < 0) themeIndex = themes.length - 1;
  }
  const theme = themes[themeIndex]!;
  const themeId = PRESENTATION_THEMES[themeIndex];
  const items = theme.items.map((item, index) => {
    const detail = readCollectionObject(progress, item.id)!;
    const nextLevel = detail.nextSource;
    const chosen = resolveLevelPresentation(config, nextLevel ?? detail.currentSources[0] ?? 0, themeId);
    return { ...item, iconPath: chosen.collectibleArt === 'board' ? item.boardPath : item.iconPath, index, selected: false, nextLevel };
  });
  const booth = items.find(item => item.kind === 'stall');
  const stallLevel = booth?.nextLevel ?? Array.from({ length: 12 }, (_, i) => themeIndex * 12 + i + 1)
    .find(level => themeForLevel(level)?.item.kind === 'stall') ?? 0;
  const stall = resolveLevelPresentation(config, stallLevel, themeId).stallArt;
  if (!Number.isInteger(selected) || selected < 0 || selected >= items.length) {
    const next = items.filter(item => item.nextLevel !== null).sort((a, b) => a.nextLevel! - b.nextLevel!)[0];
    selected = next?.index ?? 0;
  }
  items[selected]!.selected = true;
  const completed = items.every(item => item.count >= item.target);
  const stallCollected = items.some(entry => entry.kind === 'stall' && entry.count >= entry.target);
  const item = items[selected]!;
  const unlockedNext = progress.clearedLevels.length + 1;
  const targetLevel = item.nextLevel !== null && item.nextLevel <= unlockedNext
    ? item.nextLevel : items.find(entry => entry.nextLevel !== null && entry.nextLevel <= unlockedNext)?.nextLevel;
  let primary = button('noop', '本期收集已完成', false);
  let detail = `${item.name} · ${item.count >= item.target ? `已收集 ${item.count} 件` : '等待收集'}`;
  if (!theme.unlocked) {
    detail += '\n集齐前一主题后开放，摊位和装饰都来自关卡收集';
    primary = button(`level:${unlockedNext}`, `继续收集${themeForLevel(unlockedNext)?.item.name ?? '物品'}`);
  } else if (completed) {
    detail = '摊位已摆满 · 成果永久展示';
    if (themeIndex < themes.length - 1) {
      detail += `\n下一站：${themes[themeIndex + 1]!.name}`;
      primary = button(`theme:${themeIndex + 1}`, '前往下一主题');
    }
  } else if (targetLevel !== undefined && targetLevel !== null) {
    const target = themeForLevel(targetLevel)!.item;
    if (themeIndex === 0 && item.count > 0) {
      if (item.kind === 'stall') detail = '摊位已开张 · 搬回的芒果已摆上';
      else if (item.id === 'tropical-fruit-lantern') detail = '灯笼已挂上 · 摊位点亮了';
    }
    detail += `\n下一件：${target.name} · 第 ${targetLevel} 关`;
    primary = button(`level:${targetLevel}`, `去收集${target.name}`);
  }
  if (!stallCollected) {
    const collectedProduce = items.filter(entry => entry.kind === 'produce' && entry.count > 0);
    if (collectedProduce.length) detail += `\n${collectedProduce.map(entry => entry.name).join('、')}已收集并保留，收集摊位后会自动摆上`;
  }
  const primaryLevel = /^level:(\d+)$/.exec(primary.action)?.[1];
  const primaryTarget = primaryLevel ? themeForLevel(Number(primaryLevel)) : null;
  const primaryArt = primaryTarget && resolveLevelPresentation(config, Number(primaryLevel), primaryTarget.theme.id).collectibleArt;
  return { ...(stall ? { stallPath: presentationStallPath(stall) } : {}),
    ...(primaryTarget && primaryArt === 'board' ? { targetIconPath: primaryTarget.item.boardPath } : {}),
    themeIndex, title: `${theme.name} · 收集摊位`, unlocked: theme.unlocked, completed,
    stallCollected, items, selected, detail, primary, socialAvailable: progress.clearedLevels.length >= 3,
    socialUnread: progress.social.history.filter(event => event.incoming && event.id > progress.social.readThrough).length,
    previous: button(`theme:${themeIndex - 1}`, '上一主题', themeIndex > 0),
    next: button(`theme:${themeIndex + 1}`, '下一主题', themeIndex < themes.length - 1), feedback: '' };
}
