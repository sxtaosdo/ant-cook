import { parseRuntimeLevels, type DevelopmentLevelCatalog } from './levelCatalog';

/** Shared JSON boundary for the editor and game. Invalid data never falls back to old levels. */
export class RuntimeLevelCatalog {
  public static parse(raw: unknown): DevelopmentLevelCatalog {
    try { return parseRuntimeLevels(raw); }
    catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`关卡JSON无效：${detail}`);
    }
  }
}
