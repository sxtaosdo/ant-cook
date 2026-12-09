import { THEME_BASKETS, themeForLevel } from './operationalLevels';

/** Frozen v1 target identities for the twenty replaced boards. Never infer old receipts from the current catalog. */
export const LEGACY_COLLECTION_TARGETS: Readonly<Partial<Record<number, string>>> = Object.freeze({
  7: 'mango', 8: 'pineapple', 9: 'banana', 10: 'coconut',
  19: 'okra', 20: 'eggplant', 21: 'pepper', 22: 'corn',
  31: 'apple', 32: 'pear', 33: 'peach', 34: 'grape',
  43: 'carrot', 44: 'potato', 45: 'radish', 46: 'beet',
  55: 'lettuce', 56: 'spinach', 57: 'bok-choy', 58: 'cabbage',
});

export interface CollectionHistory {
  readonly clearedLevels: readonly number[];
  readonly legacyCollectionLevels?: readonly number[];
  readonly replacementCollectionLevels?: readonly number[];
}

export function ownsCurrentCollection(history: CollectionHistory, level: number): boolean {
  return history.clearedLevels.includes(level) && (!history.legacyCollectionLevels?.includes(level)
    || history.replacementCollectionLevels?.includes(level) === true);
}

export function collectionObject(itemId: string) {
  for (const [themeIndex, theme] of THEME_BASKETS.entries()) {
    const item = theme.items.find(candidate => candidate.id === itemId);
    if (item) return { themeIndex, theme, item };
  }
  return null;
}

export function readCollectionObject(input: CollectionHistory | readonly number[], itemId: string) {
  const history: CollectionHistory = Array.isArray(input) ? { clearedLevels: input } : input as CollectionHistory;
  const object = collectionObject(itemId);
  if (!object) return null;
  const levels = Array.from({ length: 12 }, (_, i) => object.themeIndex * 12 + i + 1);
  const currentSources = levels.filter(level => themeForLevel(level)?.item.id === itemId);
  const legacySources = (history.legacyCollectionLevels ?? []).filter(level => LEGACY_COLLECTION_TARGETS[level] === itemId);
  const earnedSources = [...currentSources.filter(level => ownsCurrentCollection(history, level)), ...legacySources].sort((a, b) => a - b);
  const sourceLevels = [...currentSources, ...legacySources].sort((a, b) => a - b);
  const count = earnedSources.length;
  const nextSource = count >= object.item.target ? null : currentSources.find(level => !ownsCurrentCollection(history, level)) ?? null;
  const nextPlayable = Math.min(60, history.clearedLevels.length + 1);
  const nextLevel = nextSource === null ? null : Math.min(nextSource, nextPlayable);
  const purpose = { stall: '作为本主题摊位外观永久展示', produce: '摆在本主题摊位上，展示已收集的果蔬', decoration: '作为本主题摆件永久展示' }[object.item.kind];
  return { ...object, sourceLevels, currentSources, legacySources, earnedSources, count, complete: count >= object.item.target, nextSource, nextLevel, purpose };
}
