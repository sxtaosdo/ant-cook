import { MAIN_SUPPLY_LEVELS, PRESENTATION_SCHEMA, PRESENTATION_THEMES, parseLevelPresentation, parseRuntimeLevels,
  validateDevelopmentLevel, type DevelopmentLevelCatalog, type LevelPresentationConfig, type ThemeId } from './levelCatalog';
import { OPERATIONAL_THEME_INDEX } from './operationalThemeIndex';
import { LEGACY_COLLECTION_TARGETS } from './collectionObject';
import type { AntParameters } from './antParameters';

export const LEVEL_INDEX_PATH = 'assets/Colony/config/level-index.json';
export const MAIN_LEVEL_COUNT = OPERATIONAL_THEME_INDEX.levels.length;
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));

/** Shared JSON boundary for the editor and game. Invalid data never falls back to old levels. */
export class RuntimeLevelCatalog {
  public static parseIndex(raw: unknown): DevelopmentLevelCatalog {
    if (!isObject(raw) || raw.schema !== 'ant-level-index-v1' || Object.keys(raw).some(key => key !== 'schema' && key !== 'rail'))
      throw new Error('关卡JSON索引版本或字段无效');
    return { levels: new Array(MAIN_LEVEL_COUNT), presentation: parseLevelPresentation({ schema: PRESENTATION_SCHEMA, rail: raw.rail }) };
  }

  public static appendTheme(base: DevelopmentLevelCatalog, raw: unknown, id: ThemeId): DevelopmentLevelCatalog {
    const start = PRESENTATION_THEMES.indexOf(id) * 12;
    if (!isObject(raw) || raw.schema !== 'ant-theme-levels-v1' || raw.themeId !== id || start < 0
      || Object.keys(raw).some(key => !['schema', 'themeId', 'levels', 'presentation'].includes(key)) || !Array.isArray(raw.levels) || raw.levels.length !== 12)
      throw new Error(`关卡JSON主题分片无效：${id}`);
    const levels = base.levels.slice();
    raw.levels.forEach((value, i) => {
      const identity = OPERATIONAL_THEME_INDEX.levels[start + i]!;
      const level = validateDevelopmentLevel(value, identity.level);
      if (level.themeId !== id || identity.themeId !== id || identity.targetItemId !== level.targetItemId || identity.sourceId !== level.sourceId)
        throw new Error(`第${level.level}关身份与索引不符`);
      const slots = (MAIN_SUPPLY_LEVELS as readonly number[]).includes(level.level) ? 6 : 5;
      if ((level.initialSlots ?? 5) !== slots) throw new Error(`第${level.level}关工作槽数量应为${slots}`);
      levels[start + i] = level;
    });
    const custom = raw.presentation;
    if (custom !== undefined && (!isObject(custom) || Object.keys(custom).some(key => key !== 'theme' && key !== 'levels'))) throw new Error(`主题表现配置字段无效：${id}`);
    const style = parseLevelPresentation({ schema: PRESENTATION_SCHEMA, themes: custom?.theme === undefined ? {} : { [id]: custom.theme }, levels: custom?.levels });
    if (Object.keys(style.levels).some(key => Number(key) <= start || Number(key) > start + 12)) throw new Error(`表现配置关卡不属于主题：${id}`);
    const presentation: LevelPresentationConfig = { schema: PRESENTATION_SCHEMA, rail: base.presentation?.rail ?? {},
      themes: { ...base.presentation?.themes, ...style.themes }, levels: { ...base.presentation?.levels, ...style.levels } };
    return { levels, presentation };
  }

  public static parseActivityBoards(raw: unknown, orders: AntParameters['activities']['orders']['entries']): ReadonlyMap<number, DevelopmentLevelCatalog['levels'][number]> {
    const doc = raw as { schema?: unknown; boards?: Record<string, unknown> } | null;
    if (!doc || doc.schema !== 'ant-activity-boards-v1' || !doc.boards || typeof doc.boards !== 'object' || Array.isArray(doc.boards)
      || Object.keys(doc).some(key => key !== 'schema' && key !== 'boards')) throw new Error('活动棋盘JSON版本或字段无效');
    const boards = new Map<number, DevelopmentLevelCatalog['levels'][number]>();
    if (new Set(orders.map(order => order.boardId)).size !== orders.length || Object.keys(doc.boards).length !== orders.length)
      throw new Error('活动棋盘须和订单一对一匹配');
    for (const { level, boardId } of orders) {
      if (!Object.hasOwn(doc.boards, boardId)) throw new Error(`缺少活动棋盘 ${boardId}`);
      boards.set(level, validateDevelopmentLevel(doc.boards[boardId], level));
    }
    return boards;
  }

  public static forWeekendOrder(base: DevelopmentLevelCatalog, level: number, boards: ReadonlyMap<number, DevelopmentLevelCatalog['levels'][number]>): DevelopmentLevelCatalog {
    const board = boards.get(level);
    if (!board) throw new Error(`无对应活动棋盘：${level}`);
    const levels = base.levels.slice();
    levels[level - 1] = board;
    return { ...base, levels };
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
