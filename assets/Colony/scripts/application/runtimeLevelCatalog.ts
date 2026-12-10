import { parseRuntimeLevels, validateDevelopmentLevel, type DevelopmentLevelCatalog } from './levelCatalog';
import { LEGACY_COLLECTION_TARGETS } from './collectionObject';

/** Shared JSON boundary for the editor and game. Invalid data never falls back to old levels. */
export class RuntimeLevelCatalog {
  public static forWeekendOrder(base: DevelopmentLevelCatalog, level: number): DevelopmentLevelCatalog {
    const original = base.weekendMango;
    return level === 1 && original ? { ...base, levels: [original, ...base.levels.slice(1)] } : base;
  }

  public static legacyReplay(raw: unknown, base: DevelopmentLevelCatalog, level: number): DevelopmentLevelCatalog {
    const archive = raw as { schema?: unknown; levels?: unknown[] } | null;
    if (archive?.schema !== 'ant-collection-archive-v1' || !Array.isArray(archive.levels)) throw new Error('旧版关卡档案不可用');
    const targets = archive.levels.filter((entry): entry is { level: number } =>
      !!entry && typeof entry === 'object' && 'level' in entry && entry.level === level);
    if (targets.length !== 1 || !LEGACY_COLLECTION_TARGETS[level]) throw new Error('旧版关卡档案不完整');
    const target = validateDevelopmentLevel(targets[0], level), current = base.levels[level - 1];
    if (!current || target.sourceId !== current.sourceId || target.themeId !== current.themeId
      || target.targetItemId !== LEGACY_COLLECTION_TARGETS[level]) throw new Error('旧版关卡身份不匹配');
    return { ...base, levels: base.levels.map(item => item.level === level ? target : item) };
  }

  public static parse(raw: unknown): DevelopmentLevelCatalog {
    try { return parseRuntimeLevels(raw); }
    catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`关卡JSON无效：${detail}`);
    }
  }
}
