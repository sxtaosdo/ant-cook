import { parseRuntimeLevels, validateDevelopmentLevel, type DevelopmentLevelCatalog } from './levelCatalog';
import { LEGACY_COLLECTION_TARGETS } from './collectionObject';
import type { AntParameters } from './antParameters';

/** Shared JSON boundary for the editor and game. Invalid data never falls back to old levels. */
export class RuntimeLevelCatalog {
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
    return { ...base, levels: base.levels.map(entry => entry.level === level ? board : entry) };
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
