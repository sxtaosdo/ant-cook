export const GAME_COLORS = [
  'berry', 'citrus', 'leaf', 'plum', 'blue', 'cocoa',
  'gold', 'orange', 'yellow', 'white', 'cream', 'charcoal',
] as const;

export type GameColor = typeof GAME_COLORS[number];
export type BoardShape = 'PROVISIONAL_ORANGE_POP' | 'PROVISIONAL_FOX' | 'NIGHT_MARKET';
export const MAX_BOARD_SIDE = 80;
export const MAX_GROUP_COUNT = MAX_BOARD_SIDE * MAX_BOARD_SIDE;
export const MAX_DELIVERY_COUNT = 99;
export type QueueColumns = 3 | 4 | 5;
export const MAIN_SUPPLY_LEVELS = [8, 14, 20] as const;

export function queueColumns(value: unknown = 5): QueueColumns {
  if (value !== 3 && value !== 4 && value !== 5) throw new Error('queueColumns must be 3, 4 or 5');
  return value;
}

/** 单关开发配置。 */
export interface DevelopmentLevelConfig {
  readonly level: number;
  readonly sourceId: string;
  readonly shape: BoardShape;
  readonly themeId?: string;
  readonly targetItemId?: string;
  readonly columns: number;
  readonly rows: number;
  readonly cells: readonly DevelopmentLevelCell[];
  readonly groups: readonly DevelopmentLevelGroup[];
  readonly initialSlots?: 5 | 6;
  readonly queueColumns?: QueueColumns;
  readonly mosaic?: BoardMosaic;
}

export const MOSAIC_ATLAS_SIDE = 8;
export interface BoardMosaic {
  readonly grid: readonly string[];
  readonly tiles: Readonly<Record<string, { readonly index: number; readonly color: GameColor }>>;
  readonly stockColors: Readonly<Partial<Record<GameColor, string>>>;
}

/** 棋盘单元格配置。 */
export interface DevelopmentLevelCell {
  readonly id: string;
  readonly row: number;
  readonly column: number;
  readonly color: GameColor;
  readonly keyId?: string;
}

/** 可选取数字组配置。 */
export interface DevelopmentLevelGroup {
  readonly id: string;
  readonly color: GameColor;
  readonly count: number;
  readonly pile: number;
  readonly depth: number;
  readonly mystery?: true;
  readonly linkId?: string;
  readonly lockId?: string;
}

/** 开发关卡目录。 */
export interface DevelopmentLevelCatalog {
  readonly levels: readonly DevelopmentLevelConfig[];
  readonly presentation?: LevelPresentationConfig;
  readonly weekendMango?: DevelopmentLevelConfig;
}

export const PRESENTATION_SCHEMA = 'ant-level-presentation-v1';
export const PRESENTATION_THEMES = ['tropical-fruit', 'tropical-vegetable', 'orchard-fruit', 'root-vegetable', 'leafy-vegetable'] as const;
const ENTRANCE_MODES = ['ripple', 'rows-top-down', 'restock'] as const;
const TRANSPORT_MODES = ['slot-origin', 'grid-origin'] as const;
export const DELIVERY_KINDS = ['hole', 'cart', 'belt'] as const;
const GAME_BACKGROUNDS = ['night-market', ...PRESENTATION_THEMES] as const;
const STALL_ART = ['fruit-booth', 'market-booth'] as const;
const COLLECTIBLE_ART = ['icon', 'board'] as const;
export type ThemeId = typeof PRESENTATION_THEMES[number];
export type EntranceMode = typeof ENTRANCE_MODES[number];
export type TransportMode = typeof TRANSPORT_MODES[number];
export type DeliveryKind = typeof DELIVERY_KINDS[number];
export interface LevelPresentationOptions {
  entrance?: EntranceMode; nextEntrance?: EntranceMode; transport?: TransportMode; delivery?: DeliveryKind;
  gameBackground?: typeof GAME_BACKGROUNDS[number]; railBackground?: ThemeId;
  stallArt?: typeof STALL_ART[number]; collectibleArt?: typeof COLLECTIBLE_ART[number];
}
export interface RailLook { themeGap: number; returnDelayMs: number; returnDurationMs: number }
export interface LevelPresentationConfig {
  schema: typeof PRESENTATION_SCHEMA;
  themes: Partial<Record<ThemeId, LevelPresentationOptions>>;
  levels: Record<string, LevelPresentationOptions>;
  rail: Partial<RailLook>;
}
export const DEFAULT_RAIL_LOOK: Readonly<RailLook> = { themeGap: 82, returnDelayMs: 2000, returnDurationMs: 450 };
export const RAIL_LOOK_RANGES = { themeGap: [40, 120], returnDelayMs: [500, 5000], returnDurationMs: [200, 1000] } as const;
export const DEFAULT_PRESENTATION: LevelPresentationConfig = { schema: PRESENTATION_SCHEMA, themes: {}, levels: {}, rail: {} };
export const PRESENTATION_OPTIONS = {
  entrance: ENTRANCE_MODES, nextEntrance: ENTRANCE_MODES, transport: TRANSPORT_MODES, delivery: DELIVERY_KINDS,
  gameBackground: GAME_BACKGROUNDS, railBackground: PRESENTATION_THEMES, stallArt: STALL_ART, collectibleArt: COLLECTIBLE_ART,
} satisfies { [K in keyof LevelPresentationOptions]-?: ReadonlyArray<NonNullable<LevelPresentationOptions[K]>> };

function presentationFields(value: unknown, label: string): LevelPresentationOptions {
  const checked: Record<string, string> = {};
  for (const [key, selected] of Object.entries(record(value, label))) {
    const choices = Object.hasOwn(PRESENTATION_OPTIONS, key) ? PRESENTATION_OPTIONS[key as keyof LevelPresentationOptions] as readonly string[] : [];
    if (typeof selected !== 'string' || !choices.includes(selected)) throw new Error(`${label}.${key}：未知表现选项`);
    checked[key] = selected;
  }
  return checked;
}
export function parseLevelPresentation(raw: unknown): LevelPresentationConfig {
  const doc = record(raw, '表现配置');
  if (doc.schema !== PRESENTATION_SCHEMA || Object.keys(doc).some(key => !['schema', 'themes', 'levels', 'rail'].includes(key))) throw new Error('不支持的表现配置版本或字段');
  const themes: LevelPresentationConfig['themes'] = {}, levels: LevelPresentationConfig['levels'] = {};
  for (const [id, entry] of Object.entries(record(doc.themes === undefined ? {} : doc.themes, 'themes'))) {
    if (!(PRESENTATION_THEMES as readonly string[]).includes(id)) throw new Error(`未知主题 ${id}`);
    themes[id as ThemeId] = presentationFields(entry, id);
  }
  for (const [id, entry] of Object.entries(record(doc.levels === undefined ? {} : doc.levels, 'levels'))) {
    if (!/^(?:[1-9]|[1-5]\d|60)$/.test(id)) throw new Error(`关卡 ${id} 不在主线 1–60 内`);
    levels[id] = presentationFields(entry, `第 ${id} 关`);
  }
  const rail: Partial<RailLook> = {};
  for (const [key, rawValue] of Object.entries(record(doc.rail === undefined ? {} : doc.rail, 'rail'))) {
    const range = Object.hasOwn(RAIL_LOOK_RANGES, key) ? RAIL_LOOK_RANGES[key as keyof RailLook] : undefined;
    if (typeof rawValue !== 'number' || !Number.isInteger(rawValue) || !range || rawValue < range[0] || rawValue > range[1]) throw new Error(`进度条字段 ${key} 超出范围`);
    rail[key as keyof RailLook] = rawValue;
  }
  return { schema: PRESENTATION_SCHEMA, themes, levels, rail };
}
export function resolveLevelPresentation(config: LevelPresentationConfig | undefined, level: number, theme?: ThemeId, themeOnly = false) {
  return {
    entrance: 'ripple' as EntranceMode, nextEntrance: 'restock' as EntranceMode, transport: 'slot-origin' as TransportMode,
    delivery: (theme === 'orchard-fruit' ? 'cart' : 'hole') as DeliveryKind,
    gameBackground: 'night-market' as NonNullable<LevelPresentationOptions['gameBackground']>,
    ...theme && config?.themes[theme], ...theme && !themeOnly && config?.levels[String(level)],
  };
}

const COLORS = new Set<string>(GAME_COLORS);
const SHAPES = new Set<string>(['PROVISIONAL_ORANGE_POP', 'PROVISIONAL_FOX', 'NIGHT_MARKET']);
const validatedImmutableLevels = new WeakSet<DevelopmentLevelConfig>();

/** Only this boundary can certify that a definition and its nested data cannot change. */
export function isValidatedDevelopmentLevel(level: DevelopmentLevelConfig): boolean {
  return validatedImmutableLevels.has(level);
}

/** 解析并校验开发关卡 JSON 目录。 */
export function parseDevelopmentLevelCatalog(raw: unknown): DevelopmentLevelCatalog {
  const document = record(raw, 'level catalog');
  if (document.schema !== 'food-hunt-development-level-catalog-v1') {
    throw new Error('Unsupported development level catalog schema');
  }
  if (!Array.isArray(document.levels) || document.levels.length === 0) {
    throw new Error('Development level catalog must contain levels');
  }
  const levels = document.levels.map((value, index) => validateDevelopmentLevel(value, index + 1));
  const presentation = document.presentation === undefined ? undefined : parseLevelPresentation(document.presentation);
  const weekendMango = document.weekendMango === undefined ? undefined : validateDevelopmentLevel(document.weekendMango, 1);
  if (weekendMango && (weekendMango.mosaic || weekendMango.sourceId !== levels[0]!.sourceId
    || weekendMango.themeId !== levels[0]!.themeId || weekendMango.targetItemId !== levels[0]!.targetItemId)) {
    throw new Error('周末芒果盘必须保留原关卡身份，不使用主线拼豆外观');
  }
  return Object.freeze({ levels: Object.freeze(levels), ...(presentation ? { presentation } : {}), ...(weekendMango ? { weekendMango } : {}) });
}

export function parseRuntimeLevels(raw: unknown): DevelopmentLevelCatalog {
  const catalog = parseDevelopmentLevelCatalog(raw);
  if (catalog.levels.length !== 60) throw new Error('必须包含完整的60关');
  if (catalog.levels[0]?.mosaic && !catalog.weekendMango) throw new Error('缺少独立的周末芒果盘');
  if (catalog.weekendMango && (catalog.weekendMango.initialSlots ?? 5) !== 5) throw new Error('周末芒果盘须保留五个基础槽');
  for (const level of catalog.levels) {
    const slots = (MAIN_SUPPLY_LEVELS as readonly number[]).includes(level.level) ? 6 : 5;
    if ((level.initialSlots ?? 5) !== slots) throw new Error(`第${level.level}关工作槽数量应为${slots}`);
  }
  return catalog;
}

/** 解析单关并校验颜色计数一致性。 */
export function validateDevelopmentLevel(raw: unknown, expectedLevel: number): DevelopmentLevelConfig {
  const value = record(raw, `level ${expectedLevel}`);
  const level = integer(value.level, `level ${expectedLevel}.level`, 1);
  if (level !== expectedLevel) throw new Error(`Level index ${level} must equal ${expectedLevel}`);
  const sourceId = text(value.sourceId, `level ${level}.sourceId`);
  const shape = text(value.shape, `level ${level}.shape`);
  if (!SHAPES.has(shape)) throw new Error(`Level ${level} has unsupported shape ${shape}`);
  if ((value.themeId === undefined) !== (value.targetItemId === undefined)) throw new Error(`Level ${level} theme and target must be paired`);
  const themeId = value.themeId === undefined ? undefined : text(value.themeId, `level ${level}.themeId`);
  const targetItemId = value.targetItemId === undefined ? undefined : text(value.targetItemId, `level ${level}.targetItemId`);
  const initialSlots = value.initialSlots;
  if (initialSlots !== undefined && initialSlots !== 5 && initialSlots !== 6) throw new Error(`Level ${level} initialSlots must be 5 or 6`);
  const columns = integer(value.columns, `level ${level}.columns`, 1);
  const rows = integer(value.rows, `level ${level}.rows`, 1);
  if (rows > MAX_BOARD_SIDE || columns > MAX_BOARD_SIDE) throw new Error(`Level ${level} board exceeds ${MAX_BOARD_SIDE}`);
  const queues = queueColumns(value.queueColumns);
  const cells = array(value.cells, `level ${level}.cells`).map((cell) => parseCell(cell, level, columns, rows));
  const groups = parseInitialGroups(value.groups, level, queues);
  if (cells.length === 0 || groups.length === 0) throw new Error(`Level ${level} must contain cells and groups`);
  unique(cells.map((cell) => cell.id), `Level ${level} cell ids`);
  unique(cells.map((cell) => `${cell.row}:${cell.column}`), `Level ${level} cell coordinates`);
  unique(groups.map((group) => group.id), `Level ${level} group ids`);
  if (groups.length > MAX_GROUP_COUNT) throw new Error(`Level ${level} has too many groups`);
  for (let pile = 0; pile < queues; pile++) {
    const depths = groups.filter(group => group.pile === pile).map(group => group.depth).sort((a, b) => a - b);
    if (depths.some((depth, index) => depth !== index)) throw new Error(`Level ${level} queue depths must be unique and contiguous`);
  }
  if (groups.some(group => group.pile >= queues)) throw new Error(`Level ${level} group pile exceeds queueColumns`);
  const links = new Map<string, DevelopmentLevelGroup[]>();
  for (const group of groups) if (group.linkId) links.set(group.linkId, [...(links.get(group.linkId) ?? []), group]);
  for (const members of links.values()) {
    if (members.length < 2 || members.length > (initialSlots ?? 5)) throw new Error('Linked groups require 2 through initialSlots members');
    for (let pile = 0; pile < queues; pile++) {
      const depths = members.filter(group => group.pile === pile).map(group => group.depth).sort((a, b) => a - b);
      if (depths.some((depth, index) => depth !== depths[0]! + index)) throw new Error('Same-column linked members must be consecutive');
    }
  }
  unique(cells.flatMap(cell => cell.keyId ? [cell.keyId] : []), 'Key anchors');
  const locks = new Set(groups.flatMap(group => group.lockId ? [group.lockId] : []));
  const keys = new Set(cells.flatMap(cell => cell.keyId ? [cell.keyId] : []));
  if ([...locks].some(id => !keys.has(id)) || [...keys].some(id => !locks.has(id))) throw new Error('Keys and locks must explicitly reference each other');
  const cellCounts = countColors(cells);
  const groupCounts = countColors(groups);
  for (const color of GAME_COLORS) {
    if ((cellCounts.get(color) ?? 0) !== (groupCounts.get(color) ?? 0)) {
      throw new Error(`Level ${level} group count does not match cells for ${color}`);
    }
  }
  const mosaic = value.mosaic === undefined ? undefined : parseBoardMosaic(value.mosaic, rows, columns, cells);
  const definition = Object.freeze({
    ...(mosaic ? { mosaic } : {}),
    level,
    sourceId,
    shape: shape as BoardShape,
    ...(themeId ? { themeId, targetItemId } : {}),
    ...(initialSlots === undefined ? {} : { initialSlots }),
    ...(queues === 5 ? {} : { queueColumns: queues }),
    columns,
    rows,
    cells: Object.freeze(cells),
    groups: Object.freeze(groups),
  });
  validatedImmutableLevels.add(definition);
  return definition;
}

function parseBoardMosaic(raw: unknown, rows: number, columns: number, cells: readonly DevelopmentLevelCell[]): BoardMosaic {
  const doc = record(raw, 'mosaic');
  const grid = array(doc.grid, 'mosaic.grid');
  if (grid.length !== rows || !grid.every((row): row is string => typeof row === 'string' && row.length === columns && /^[.a-zA-Z0-9]+$/.test(row))) {
    throw new Error('拼豆网格尺寸或字符无效');
  }
  const tiles: Record<string, { index: number; color: GameColor }> = {};
  for (const [key, raw] of Object.entries(record(doc.tiles, 'mosaic.tiles'))) {
    const tile = record(raw, 'mosaic tile'), index = integer(tile.index, 'mosaic tile index', 0);
    if (!/^[a-zA-Z0-9]$/.test(key) || index >= MOSAIC_ATLAS_SIDE ** 2) throw new Error('拼豆图块索引无效');
    tiles[key] = Object.freeze({ index, color: color(tile.color, 'mosaic tile color') });
  }
  let occupied = 0;
  for (const row of grid) for (const key of row) if (key !== '.') occupied++;
  if (occupied !== cells.length || cells.some(cell => tiles[grid[cell.row]![cell.column]!]?.color !== cell.color)) {
    throw new Error('拼豆格必须与货物位置和货色一一对应');
  }
  const stockColors: Partial<Record<GameColor, string>> = {};
  const colors = new Set(cells.map(cell => cell.color));
  for (const [key, hex] of Object.entries(record(doc.stockColors, 'mosaic.stockColors'))) {
    const family = color(key, 'mosaic stock color');
    if (!colors.has(family) || typeof hex !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(hex)) throw new Error('拼豆货色样本无效');
    stockColors[family] = hex;
  }
  if (Object.keys(stockColors).length !== colors.size) throw new Error('拼豆货色样本不完整');
  return Object.freeze({ grid: Object.freeze(grid), tiles: Object.freeze(tiles), stockColors: Object.freeze(stockColors) });
}

/** 解析棋盘格并校验边界。 */
function parseCell(raw: unknown, level: number, columns: number, rows: number): DevelopmentLevelCell {
  const value = record(raw, `level ${level} cell`);
  const row = integer(value.row, `level ${level} cell.row`, 0);
  const column = integer(value.column, `level ${level} cell.column`, 0);
  if (row >= rows || column >= columns) throw new Error(`Level ${level} cell is outside board bounds`);
  return Object.freeze({
    id: text(value.id, `level ${level} cell.id`),
    row,
    column,
    color: color(value.color, `level ${level} cell.color`),
    ...(value.keyId === undefined ? {} : { keyId: ruleId(value.keyId, 'keyId') }),
  });
}

/** 解析数字组配置。 */
export function parseInitialGroups(raw: unknown, level = 1, columns: QueueColumns = 5): DevelopmentLevelGroup[] {
  const values = array(raw, `level ${level}.groups`);
  if (values.length > MAX_GROUP_COUNT) throw new Error('Too many initial groups');
  const groups = values.map(group => parseGroup(group, level));
  unique(groups.map(group => group.id), 'Initial group ids');
  if (groups.some(group => group.pile >= queueColumns(columns))) throw new Error('Initial group pile exceeds queueColumns');
  return groups;
}

function parseGroup(raw: unknown, level: number): DevelopmentLevelGroup {
  const value = record(raw, `level ${level} group`);
  if (Object.keys(value).some(key => !['id','color','count','pile','depth','mystery','linkId','lockId'].includes(key))) throw new Error('Unknown group rule or runtime state');
  return Object.freeze({
    id: text(value.id, `level ${level} group.id`),
    color: color(value.color, `level ${level} group.color`),
    count: boundedCount(value.count, `level ${level} group.count`),
    pile: integer(value.pile, `level ${level} group.pile`, 0),
    depth: integer(value.depth, `level ${level} group.depth`, 0),
    ...(value.mystery === undefined ? {} : { mystery: mystery(value.mystery) }),
    ...(value.linkId === undefined ? {} : { linkId: ruleId(value.linkId, 'linkId') }),
    ...(value.lockId === undefined ? {} : { lockId: ruleId(value.lockId, 'lockId') }),
  });
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object`);
  return value as Record<string, unknown>;
}

function array(value: unknown, label: string): readonly unknown[] {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  return value;
}

function text(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${label} must be a non-empty string`);
  return value;
}

function integer(value: unknown, label: string, minimum: number): number {
  if (!Number.isSafeInteger(value) || (value as number) < minimum) throw new Error(`${label} must be a safe integer >= ${minimum}`);
  return value as number;
}

function boundedCount(value: unknown, label: string): number {
  const count = integer(value, label, 1);
  if (count > MAX_DELIVERY_COUNT) throw new Error(`${label} exceeds ${MAX_DELIVERY_COUNT}`);
  return count;
}
function ruleId(value: unknown, label: string): string {
  const id = text(value, label);
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw new Error(`${label} requires a stable ID (1–64 letters, digits, _ or -)`);
  return id;
}
function mystery(value: unknown): true {
  if (value !== true) throw new Error('mystery must be true or omitted');
  return true;
}

function color(value: unknown, label: string): GameColor {
  const candidate = text(value, label);
  if (!COLORS.has(candidate)) throw new Error(`${label} has unsupported color ${candidate}`);
  return candidate as GameColor;
}

function countColors(items: readonly { readonly color: GameColor; readonly count?: number }[]): Map<GameColor, number> {
  const result = new Map<GameColor, number>();
  for (const item of items) result.set(item.color, (result.get(item.color) ?? 0) + (item.count ?? 1));
  return result;
}

function unique(values: readonly string[], label: string): void {
  if (new Set(values).size !== values.length) throw new Error(`${label} must be unique`);
}
