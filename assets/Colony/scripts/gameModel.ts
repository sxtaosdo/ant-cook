import { smoothBoardRoute, type BoardBounds } from './application/boardRoute';
import type { DevelopmentLevelCatalog, DevelopmentLevelConfig } from './application/levelCatalog';
import { GAME_COLORS, isValidatedDevelopmentLevel, validateDevelopmentLevel, type QueueColumns, type BoardShape, type GameColor } from './application/levelCatalog';

export { GAME_COLORS, type BoardShape, type GameColor } from './application/levelCatalog';
/** 对局结果：进行中 / 成功 / 失败。 */
export type GameResult = "PLAYING" | "SUCCESS" | "FAIL";
/** 指南针仍保留为旧库存／指令；新试用道具独立计次。 */
export type TrialTool = 'swap' | 'recall' | 'clip' | 'lamp' | 'rake' | 'tray';
export type ColonyTool = 'trowel' | 'slot' | 'compass' | TrialTool;
export type HardSupplyTool = 'trowel' | TrialTool;

export type BoardCellState = { id: string; row: number; column: number; color: GameColor; cleared: boolean; keyId?: string };
export type StackState = { id: string; color: GameColor; count: number; pile: number; depth: number; selected: boolean; accessible: boolean; mystery?: true; revealed?: boolean; linkId?: string; lockId?: string; locked?: boolean };
export type SlotStackState = { stackId: string; color: GameColor; remaining: number };
export type RoutePoint = { row: number; column: number };
/** 玩法只读快照，供 UI 投影。 */
export type GameSnapshot = {
  level: number;
  shape: BoardShape;
  result: GameResult;
  board: BoardCellState[];
  remainingCells: number;
  exposedCellIds: string[];
  slots: Array<SlotStackState | null>;
  stacks: StackState[];
  transported: number;
  queueColumns?: QueueColumns;
  acquiredKeys?: string[];
  parked?: SlotStackState;
};

export type SelectionFeedback = Readonly<{
  reason: 'finished' | 'missing' | 'selected' | 'locked' | 'covered' | 'slots' | null;
  requiredSlots?: number;
}>;
/** Detached facts for feedback; never exposes queue contents or a suggested choice. */
export type GameplayFeedback = Readonly<{
  totalSlots: number;
  emptySlots: number;
  transportColors: readonly GameColor[];
  pendingDeliveries: number;
  failureReason: 'slots' | 'blocked' | null;
  selection?: SelectionFeedback;
}>;
export const EMPTY_GAME_SNAPSHOT: GameSnapshot = {
  level: 0,
  shape: 'PROVISIONAL_ORANGE_POP',
  result: 'PLAYING',
  board: [],
  remainingCells: 0,
  exposedCellIds: [],
  slots: [],
  stacks: [],
  transported: 0,
};

/** 可观察玩法事件，供表现层驱动动画与反馈。 */
export type ObservableEvent = {
  phase: "INPUT" | "SLOT" | "SPAWN" | "MOVE" | "INTERACT" | "COUNT" | "RELEASE" | "REVEAL" | "GROUP_REVEAL" | "UNLOCK" | "SUCCESS" | "FAIL";
  color?: GameColor;
  stackId?: string;
  cellId?: string;
  slotIndex?: number;
  remaining?: number;
  route?: RoutePoint[];
  message: string;
};

type StackDefinition = Readonly<Omit<StackState, "selected" | "accessible" | "revealed" | "locked">>;
type LevelDefinition = {
  readonly level: number;
  readonly shape: BoardShape;
  readonly board: readonly Readonly<BoardCellState>[];
  readonly stacks: readonly StackDefinition[];
  readonly initialSlots: 5 | 6;
  readonly queueColumns: QueueColumns;
};
export const TRANSPORT_DISPATCH_INTERVAL_MS = 180;
const compiledLevels = new WeakMap<DevelopmentLevelConfig, LevelDefinition>();

/** Share boot-validated definitions, never round state or mutable editor input. */
function createDevelopmentLevel(config: DevelopmentLevelConfig): LevelDefinition {
  const trusted = isValidatedDevelopmentLevel(config);
  const cached = trusted && compiledLevels.get(config);
  if (cached) return cached;
  if (!trusted) config = validateDevelopmentLevel(config, config.level);
  const initialSlots = config.initialSlots ?? 5;
  if (initialSlots !== 5 && initialSlots !== 6) throw new Error(`Level ${config.level} initialSlots must be 5 or 6`);
  const cells = config.cells.map((cell) => Object.freeze({
    id: cell.id,
    row: cell.row,
    column: cell.column,
    color: cell.color as GameColor,
    cleared: false,
    ...(cell.keyId ? { keyId: cell.keyId } : {}),
  }));
  const definition = Object.freeze({
    level: config.level,
    shape: config.shape,
    initialSlots,
    queueColumns: config.queueColumns ?? 5,
    board: Object.freeze(cells),
    stacks: Object.freeze(config.groups.map((group) => Object.freeze({
      id: group.id,
      color: group.color as GameColor,
      count: group.count,
      pile: group.pile,
      depth: group.depth,
      ...(group.mystery ? { mystery: true as const } : {}),
      ...(group.linkId ? { linkId: group.linkId } : {}),
      ...(group.lockId ? { lockId: group.lockId } : {}),
    }))),
  });
  if (trusted) compiledLevels.set(config, definition);
  return definition;
}

/** 从关卡目录构建全部关卡定义。 */
function levelDefinitions(catalog: DevelopmentLevelCatalog): readonly LevelDefinition[] {
  return Object.freeze(catalog.levels.map(createDevelopmentLevel));
}

/** 纯玩法状态 Owner：棋盘、暂存槽、数字组、道具与胜负。 */
export class ColonyFlowModel {
  private level = 1;
  private shape: BoardShape = "PROVISIONAL_ORANGE_POP";
  private result: GameResult = "PLAYING";
  private board: BoardCellState[] = [];
  private activeCoordinates = new Set<string>();
  private exposedCache: BoardCellState[] | null = null;
  private bounds!: BoardBounds;
  private slots: Array<SlotStackState | null> = [];
  private stacks: StackState[] = [];
  private parked: SlotStackState | null = null;
  private transported = 0;
  private queueColumns: QueueColumns = 5;
  private readonly acquiredKeys = new Set<string>();
  private readonly inFlight = new Map<string, number>();
  /** 已派出蚂蚁、尚未清除的棋盘格预约。 */
  private reservations = new Map<string, { slotIndex: number; color: GameColor; stackId: string }>();
  private readonly usedTools = new Set<ColonyTool>();
  private hardSupply: HardSupplyTool | null = null;
  private hardSupplyRemaining = 0;
  private extraSupplyUsed = false;
  private lastEvents: ObservableEvent[] = [];
  private lastDispatchRound: ObservableEvent[][] = [];
  private suggestedStackId: string | null = null;
  private planning = false;

  private readonly definitions: readonly LevelDefinition[];

  public constructor(private readonly catalog: DevelopmentLevelCatalog, private readonly slotRelease: 'pickup' | 'animation' = 'pickup', initialLevel = 1) {
    this.definitions = levelDefinitions(catalog);
    this.reset(initialLevel);
  }

  /** 关卡总数。 */
  public get levelCount(): number {
    return this.definitions.length;
  }

  /** 当前关卡号（1-based）。 */
  public get currentLevel(): number {
    return this.level;
  }

  /** 加载指定关卡并清空瞬时对局状态。 */
  public reset(level = 1) {
    const next = Math.max(1, Math.min(level, this.definitions.length));
    const definition = this.definitions[next - 1];
    if (!definition) throw new Error(`尚未加载第 ${next} 关`);
    this.level = next;
    this.result = "PLAYING";
    this.shape = definition.shape;
    this.queueColumns = definition.queueColumns;
    this.acquiredKeys.clear();
    this.inFlight.clear();
    this.board = definition.board.map((cell) => ({ ...cell, cleared: false }));
    this.activeCoordinates = new Set(this.board.map(cell => `${cell.row}:${cell.column}`));
    this.exposedCache = null;
    this.bounds = { minRow: Math.min(...this.board.map(cell => cell.row)), maxRow: Math.max(...this.board.map(cell => cell.row)), minColumn: Math.min(...this.board.map(cell => cell.column)), maxColumn: Math.max(...this.board.map(cell => cell.column)) };
    this.slots = Array.from({ length: definition.initialSlots }, () => null);
    this.stacks = definition.stacks.map((stack) => ({ ...stack, selected: false, accessible: stack.depth === 0 }));
    this.transported = 0;
    this.parked = null;
    this.reservations.clear();
    this.usedTools.clear();
    this.hardSupply = null;
    this.hardSupplyRemaining = 0;
    this.extraSupplyUsed = false;
    this.clearTransient();
    this.refreshQueue([]);
    this.finalize([]);
    return this.snapshot();
  }

  /** 供 UI / Presenter 消费的不可变只读投影。 */
  snapshot(): GameSnapshot {
    return {
      level: this.level,
      shape: this.shape,
      result: this.result,
      board: this.board.map((cell) => ({ ...cell })),
      remainingCells: this.board.length - this.transported,
      exposedCellIds: this.exposedCells().map((cell) => cell.id),
      slots: this.slots.map((slot) => slot ? { ...slot } : null),
      stacks: this.stacks.map((stack) => ({ ...stack })),
      transported: this.transported,
      queueColumns: this.queueColumns,
      acquiredKeys: [...this.acquiredKeys],
      ...(this.parked ? { parked: { ...this.parked } } : {}),
    };
  }

  /** A stable checkpoint, useful for reusing or replacing a GM certificate. */
  public get selectionWaveSettled(): boolean {
    return this.reservations.size === 0 && !this.hasSettlingSlots && !this.findDispatch();
  }

  public planningKey(): string {
    return `${this.board.map(cell => cell.cleared ? 1 : 0).join('')}:${this.stacks.map(group => group.selected ? '-' : group.count).join(',')}:${this.slots.map(slot => slot ? `${slot.stackId}/${slot.remaining}` : '-').join(',')}${this.usedTools.has('swap') ? `:${this.stacks.map(group => group.pile).join(',')}` : ''}${this.parked ? `:tray:${this.parked.stackId}/${this.parked.remaining}` : ''}`;
  }

  public planningChoices(): string[] {
    const free = this.slots.filter(slot => !slot).length;
    const links = new Set<string>();
    return this.stacks.flatMap(group => {
      if (!group.accessible || !group.count || group.selected || this.members(group).length > free) return [];
      if (group.linkId) { if (links.has(group.linkId)) return []; links.add(group.linkId); }
      return [group.id];
    });
  }

  public get planningResult(): GameResult { return this.result; }

  public copyForPlanning(): ColonyFlowModel {
    return Object.assign(Object.create(ColonyFlowModel.prototype), this, {
      planning: true, board: this.board.map(cell => ({ ...cell })), activeCoordinates: new Set(this.activeCoordinates), exposedCache: null,
      stacks: this.stacks.map(group => ({ ...group })), slots: this.slots.map(slot => slot ? { ...slot } : null), parked: this.parked ? { ...this.parked } : null,
      acquiredKeys: new Set(this.acquiredKeys), inFlight: new Map(this.inFlight), reservations: new Map(this.reservations), usedTools: new Set(this.usedTools),
    });
  }

  /** Forks the real rules: add one legal selection now, then drain the outstanding pickup wave. */
  public projectSettledSelection(id: string, reversePickup = false): ColonyFlowModel {
    const copy = this.copyForPlanning();
    copy.selectStack(id);
    const finishZeroSlots = (): void => {
      if (copy.slotRelease !== 'animation') return;
      copy.slots.forEach((slot, index) => { if (slot?.remaining === 0) copy.finishSlotExit(index, slot.stackId); });
    };
    const carried = [...copy.reservations.keys()];
    for (const cellId of reversePickup ? carried.reverse() : carried) copy.completeTransport(cellId);
    finishZeroSlots();
    while (copy.result === 'PLAYING') {
      const batch = copy.dispatchReady();
      if (!batch.length) break;
      for (const dispatch of reversePickup ? batch.reverse() : batch) {
        const count = dispatch.find(event => event.phase === 'COUNT')!;
        copy.completeTransport(count.cellId!);
      }
      finishZeroSlots();
    }
    return copy;
  }

  /** Read existing rules without selecting, reserving, revealing or consuming anything. */
  public feedback(stackId?: string): GameplayFeedback {
    const emptySlots = this.slots.filter(slot => slot === null).length;
    const transportColors = [...new Set(this.slots.flatMap((slot, index) =>
      slot && this.findDispatchForSlot(index) ? [slot.color] : []))];
    const hasFront = this.result === 'FAIL' && this.stacks.some(stack => this.frontAvailable(this.members(stack)));
    return {
      totalSlots: this.slots.length, emptySlots, transportColors,
      pendingDeliveries: this.reservations.size,
      failureReason: this.result === 'FAIL' ? (hasFront ? 'slots' : 'blocked') : null,
      ...(stackId === undefined ? {} : { selection: this.selectionFeedback(stackId, emptySlots) }),
    };
  }

  private selectionFeedback(stackId: string, emptySlots: number): SelectionFeedback {
    if (this.result !== 'PLAYING') return { reason: 'finished' };
    const stack = this.stacks.find(candidate => candidate.id === stackId);
    if (!stack) return { reason: 'missing' };
    if (stack.selected || stack.count === 0) return { reason: 'selected' };
    if (stack.locked) return { reason: 'locked' };
    const members = this.members(stack);
    if (!this.frontAvailable(members)) return { reason: 'covered' };
    // Linked groups can include a still-hidden member; do not disclose its size.
    const visible = members.every(member => !member.locked && (!member.mystery || member.revealed));
    return { reason: emptySlots < members.length ? 'slots' : null,
      ...(visible ? { requiredSlots: members.length } : {}) };
  }

  /** 本关已使用的道具列表。 */
  usedToolList(): readonly ColonyTool[] {
    return [...this.usedTools];
  }

  /** Includes hidden rows and groups removed by the trowel; no board snapshot allocation. */
  public get selectableQueueExhausted(): boolean {
    return this.result === 'PLAYING' && !this.parked && this.stacks.every(stack => stack.selected || stack.count === 0);
  }

  /** 最近一次指令产生的事件副本。 */
  lastEventList(): ObservableEvent[] {
    return this.cloneEvents(this.lastEvents);
  }

  /** 最近一轮派发的事件分组副本。 */
  lastDispatchRoundList(): ObservableEvent[][] {
    return this.lastDispatchRound.map((events) => this.cloneEvents(events));
  }

  /** 指南针建议的数字组 id。 */
  suggestedStack(): string | null {
    return this.suggestedStackId;
  }

  /** 连体先完成整组预检，再按配置顺序原子入槽；失败不改变状态。 */
  selectStack(stackId: string): ObservableEvent[] {
    if (this.result !== "PLAYING") throw new Error(`Cannot select a Stack after ${this.result}`);
    const stack = this.stacks.find(candidate => candidate.id === stackId);
    if (!stack) throw new Error(`Unknown Stack: ${stackId}`);
    if (stack.selected) throw new Error(`Stack was already selected: ${stackId}`);
    const members = this.members(stack);
    if (!this.frontAvailable(members)) throw new Error(`Stack is covered, selected or locked: ${stackId}`);
    return this.enterSlots(members);
  }

  private enterSlots(members: readonly StackState[]): ObservableEvent[] {
    const empty = this.slots.flatMap((slot, index) => slot === null ? [index] : []);
    if (empty.length < members.length) throw new Error('Not enough empty holding slots for the whole linked group');
    this.clearTransient();
    const events: ObservableEvent[] = [];
    for (const [index, member] of members.entries()) {
      const slotIndex = empty[index]!;
      member.selected = true;
      member.accessible = false;
      if (member.mystery && !member.revealed) {
        member.revealed = true;
        events.push({ phase: 'GROUP_REVEAL', stackId: member.id, message: `${member.id} revealed its configured contents` });
      }
      this.slots[slotIndex] = { stackId: member.id, color: member.color, remaining: member.count };
      events.push({ phase: 'INPUT', color: member.color, stackId: member.id, message: `${member.id} selected` },
        { phase: 'SLOT', color: member.color, stackId: member.id, slotIndex, remaining: member.count, message: `${member.id} entered holding slot ${slotIndex + 1}` });
    }
    this.refreshQueue(events);
    this.finalize(events);
    this.lastEvents = events;
    return this.lastEventList();
  }

  private members(stack: StackState): StackState[] {
    return stack.linkId ? this.stacks.filter(candidate => candidate.linkId === stack.linkId && !candidate.selected && candidate.count > 0) : [stack];
  }
  private frontAvailable(members: readonly StackState[]): boolean {
    const ids = new Set(members.map(member => member.id));
    return members.length > 0 && members.every(member => !member.selected && member.count > 0
      && (!member.lockId || this.acquiredKeys.has(member.lockId))
      && !this.stacks.some(predecessor => predecessor.pile === member.pile && predecessor.depth < member.depth
        && !predecessor.selected && predecessor.count > 0 && !ids.has(predecessor.id)));
  }
  private refreshQueue(events: ObservableEvent[]): void {
    for (const stack of this.stacks) {
      stack.locked = Boolean(stack.lockId && !this.acquiredKeys.has(stack.lockId));
      const head = !this.stacks.some(previous => previous.pile === stack.pile && previous.depth < stack.depth && !previous.selected && previous.count > 0);
      if (!stack.revealed && (!stack.mystery || stack.selected || head)) {
        stack.revealed = true;
        if (stack.mystery) events.push({ phase: 'GROUP_REVEAL', stackId: stack.id, message: `${stack.id} reached the queue head` });
      }
      stack.accessible = !stack.selected && this.frontAvailable(this.members(stack));
    }
  }
  private acquireKey(cell: BoardCellState, events: ObservableEvent[]): void {
    if (!cell.keyId || this.acquiredKeys.has(cell.keyId)) return;
    this.acquiredKeys.add(cell.keyId);
    events.push({ phase: 'UNLOCK', cellId: cell.id, message: `Key ${cell.keyId} unlocked its configured groups` });
    this.refreshQueue(events);
  }
  public get hasSettlingSlots(): boolean {
    return this.slotRelease === 'animation' && this.slots.some(slot => slot?.remaining === 0);
  }

  private releaseCompleted(slotIndex: number, stackId: string, events: ObservableEvent[]): void {
    if (this.slotRelease === 'animation' || (this.inFlight.get(stackId) ?? 0) !== 0) return;
    this.releaseZeroSlot(slotIndex, stackId, events);
  }

  /** The slot owns dispatch capacity, not the ants already carrying out its order. */
  public finishSlotExit(slotIndex: number, stackId: string): ObservableEvent[] {
    if (this.slotRelease !== 'animation' || this.result !== 'PLAYING') return [];
    const events: ObservableEvent[] = [];
    if (!this.releaseZeroSlot(slotIndex, stackId, events)) return events;
    this.clearTransient();
    this.finalize(events);
    this.lastEvents = events;
    return this.lastEventList();
  }

  private releaseZeroSlot(slotIndex: number, stackId: string, events: ObservableEvent[]): boolean {
    const slot = this.slots[slotIndex];
    if (slot?.stackId !== stackId || slot.remaining !== 0) return false;
    this.slots[slotIndex] = null;
    events.push({ phase: 'RELEASE', color: slot.color, stackId, slotIndex, remaining: 0, message: `${stackId} freed its slot` });
    return true;
  }

  /** 若存在匹配，派发一次「槽位 → 暴露格」搬运。 */
  dispatchOne(): ObservableEvent[] {
    if (this.result !== "PLAYING") return [];
    const dispatch = this.findDispatch();
    return dispatch ? this.dispatch(dispatch.slotIndex, dispatch.cell) : [];
  }

  /** 每个就绪槽位派发一次；可选颜色过滤以配合表现节奏。 */
  dispatchReady(allowedColors?: ReadonlySet<GameColor>, blockedStackIds?: ReadonlySet<string>): ObservableEvent[][] {
    this.clearTransient();
    if (this.result !== "PLAYING") return [];
    const events: ObservableEvent[][] = [];
    for (let slotIndex = 0; slotIndex < this.slots.length; slotIndex += 1) {
      const slot = this.slots[slotIndex];
      if (slot && blockedStackIds?.has(slot.stackId)) continue;
      if (slot && allowedColors && !allowedColors.has(slot.color)) continue;
      const cell = this.findDispatchForSlot(slotIndex);
      if (cell) events.push(this.dispatch(slotIndex, cell));
    }
    this.lastDispatchRound = events;
    this.lastEvents = events.flat();
    return this.lastDispatchRoundList().map((round) => [...round]);
  }

  /** 蚂蚁到达：按原订单清除预约格；槽位可能已经分给下一个订单。 */
  completeTransport(cellId: string): ObservableEvent[] {
    this.clearTransient();
    const reservation = this.reservations.get(cellId);
    const cell = this.board.find((candidate) => candidate.id === cellId);
    if (!reservation || !cell || cell.cleared) return [];
    const exposedBefore = this.planning ? null : new Set(this.exposedCells().map((candidate) => candidate.id));
    this.reservations.delete(cellId);
    const pending = (this.inFlight.get(reservation.stackId) ?? 1) - 1;
    if (pending > 0) this.inFlight.set(reservation.stackId, pending);
    else this.inFlight.delete(reservation.stackId);
    cell.cleared = true;
    this.activeCoordinates.delete(`${cell.row}:${cell.column}`);
    this.exposedCache = null;
    this.transported += 1;
    const events: ObservableEvent[] = [{
      phase: "INTERACT",
      color: reservation.color,
      stackId: reservation.stackId,
      cellId,
      slotIndex: reservation.slotIndex,
      message: `${cellId} cleared after its ant arrived`,
    }];
    this.acquireKey(cell, events);
    this.releaseCompleted(reservation.slotIndex, reservation.stackId, events);
    if (exposedBefore) {
      const newlyExposed = this.exposedCells().filter((candidate) => !exposedBefore.has(candidate.id));
      if (newlyExposed.length > 0) events.push({ phase: "REVEAL", cellId: newlyExposed[0]!.id, message: `${newlyExposed.length} covered board cells became reachable` });
    }
    this.finalize(events);
    this.lastEvents = events;
    return this.lastEventList();
  }

  /** 不消耗道具，将暂存槽扩展至最多 6 个。 */
  addExtraSlot(): boolean {
    if (this.result !== "PLAYING" || this.slots.length >= 6) return false;
    this.slots.push(null);
    return true;
  }

  /** 消耗扩槽道具并新增一个暂存槽。 */
  useExtraSlot(): void {
    this.clearTransient();
    if (!this.canUseTool('slot')) throw new Error('Extra slot is not available');
    this.consumeTool('slot');
    this.addExtraSlot();
  }

  /** One ad slot above the authored starting capacity, never persisted between attempts. */
  unlockRewardedSlot(): boolean {
    if (this.result !== 'PLAYING' || this.usedTools.has('slot')) return false;
    this.clearTransient();
    this.consumeTool('slot');
    this.slots.push(null);
    return true;
  }

  /** 清除首个暴露格（小铲子效果本体）。 */
  clearOneExposedCell(): ObservableEvent[] {
    if (this.result !== "PLAYING") return [];
    const cell = this.exposedCells()[0];
    if (!cell) return [];
    const events: ObservableEvent[] = [];
    this.removeCargo(cell, events, 'trowel');
    this.refreshQueue(events);
    this.finalize(events);
    return events;
  }

  private removeCargo(cell: BoardCellState, events: ObservableEvent[], tool: 'trowel' | 'rake'): void {
    cell.cleared = true;
    this.activeCoordinates.delete(`${cell.row}:${cell.column}`);
    this.exposedCache = null;
    this.transported += 1;
    events.push({ phase: 'INTERACT', color: cell.color, cellId: cell.id, message: `${cell.id} cleared by ${tool}` });
    const slotIndex = this.slots.findIndex((slot) => slot?.color === cell.color && slot.remaining > 0);
    if (slotIndex >= 0) {
      const slot = this.slots[slotIndex]!;
      slot.remaining -= 1;
      events.push({ phase: "COUNT", color: slot.color, stackId: slot.stackId, slotIndex, remaining: slot.remaining, message: `${slot.stackId} has ${slot.remaining} units left` });
      this.releaseCompleted(slotIndex, slot.stackId, events);
    } else if (this.parked?.color === cell.color) {
      if (--this.parked.remaining === 0) this.parked = null;
    } else {
      const stack = this.stacks.find((candidate) => !candidate.selected && candidate.color === cell.color && candidate.count > 0);
      if (stack) {
        stack.count -= 1;
        if (stack.count === 0) {
          stack.selected = true;
          stack.accessible = false;

        }
      }
    }
    this.acquireKey(cell, events);
  }

  /** 消耗小铲子并清除一个暴露格。 */
  useTrowel(): ObservableEvent[] {
    this.clearTransient();
    if (!this.canUseTool('trowel')) throw new Error('No exposed cargo can be cleared');
    this.consumeTool('trowel');
    const events = this.clearOneExposedCell();
    this.lastEvents = events;
    return this.lastEventList();
  }

  /** 在有空槽时，优先选出颜色匹配暴露格的可取数字组。 */
  autoSelectableStackId(): string | null {
    if (this.result !== "PLAYING" || !this.slots.some((slot) => slot === null)) return null;
    const exposedColors = new Set(this.exposedCells().map((cell) => cell.color));
    const empty = this.slots.filter(slot => slot === null).length;
    return this.stacks.find(stack => stack.accessible && this.members(stack).length <= empty && exposedColors.has(stack.color))?.id ?? null;
  }

  /** 消耗指南针，并向 Presenter 写入建议选取的数字组 id。 */
  useCompass(): string | null {
    this.clearTransient();
    if (!this.canUseTool('compass')) throw new Error('No selectable stack can be suggested');
    this.consumeTool('compass');
    this.suggestedStackId = this.autoSelectableStackId();
    return this.suggestedStackId;
  }

  /** Only independently accessible, known heads may move between columns. */
  public swapTargets(stored = false): string[] {
    if (this.result !== 'PLAYING' || !this.toolReady('swap', stored)) return [];
    return this.stacks.filter(stack => stack.accessible && !stack.selected && stack.count > 0
      && !stack.linkId && !stack.locked && (!stack.mystery || stack.revealed)).map(stack => stack.id);
  }

  public swapHeads(firstId: string, secondId: string): boolean {
    const targets = this.swapTargets();
    if (firstId === secondId || !targets.includes(firstId) || !targets.includes(secondId)) return false;
    const first = this.stacks.find(stack => stack.id === firstId)!;
    const second = this.stacks.find(stack => stack.id === secondId)!;
    if (first.pile === second.pile) return false;
    this.clearTransient();
    this.consumeTool('swap');
    [first.pile, second.pile] = [second.pile, first.pile];
    [first.depth, second.depth] = [second.depth, first.depth];
    this.refreshQueue(this.lastEvents);
    return true;
  }

  /** Outstanding pickup reservations or a dispatchable slot make it ineligible. */
  public canRecallSlot(index: number, stored = false): boolean {
    return this.toolReady('recall', stored) && this.canMoveIdleSlot(index);
  }

  private canMoveIdleSlot(index: number): boolean {
    const slot = this.slots[index];
    if (this.result !== 'PLAYING' || !slot || slot.remaining <= 0
      || this.inFlight.has(slot.stackId) || this.findDispatchForSlot(index)) return false;
    const group = this.stacks.find(stack => stack.id === slot.stackId);
    return Boolean(group?.selected && !group.linkId);
  }

  public recallTargets(isBusy: (stackId: string) => boolean = () => false, stored = false): number[] {
    return this.slots.flatMap((slot, index) => slot && !isBusy(slot.stackId) && this.canRecallSlot(index, stored) ? [index] : []);
  }

  public recallSlot(index: number): boolean {
    if (!this.canRecallSlot(index)) return false;
    const slot = this.slots[index]!;
    const group = this.stacks.find(stack => stack.id === slot.stackId)!;
    this.clearTransient();
    this.consumeTool('recall');
    // Put this remainder back at its original queue position; pickups already completed stay cleared.
    group.count = slot.remaining;
    group.selected = false;
    this.slots[index] = null;
    this.refreshQueue(this.lastEvents);
    return true;
  }

  public clipTargets(stored = false): string[] {
    if (this.result !== 'PLAYING' || !this.toolReady('clip', stored) || !this.slots.includes(null)) return [];
    const byPile = new Map<number, StackState[]>();
    for (const group of this.stacks) if (!group.selected && group.count > 0) {
      const pile = byPile.get(group.pile) ?? [];
      pile.push(group); byPile.set(group.pile, pile);
    }
    const knownSingle = (group: StackState): boolean => !group.locked && !group.linkId && (!group.mystery || group.revealed === true);
    return [...byPile.values()].flatMap(pile => {
      const [head, next] = pile.sort((a, b) => a.depth - b.depth);
      return head && next && knownSingle(head) && knownSingle(next) ? [next.id] : [];
    });
  }

  public clipStack(id: string): boolean {
    if (!this.clipTargets().includes(id)) return false;
    this.consumeTool('clip');
    this.enterSlots([this.stacks.find(group => group.id === id)!]);
    return true;
  }

  public lampHint(stored = false): { stackId: string; cells: string[] } | null {
    if (this.result !== 'PLAYING' || !this.toolReady('lamp', stored)) return null;
    const exposed = this.exposedCells(), free = this.slots.filter(slot => !slot).length;
    for (const group of this.stacks) if (group.accessible && (!group.mystery || group.revealed) && this.members(group).length <= free) {
      const cells = exposed.filter(cell => cell.color === group.color).map(cell => cell.id);
      if (cells.length) return { stackId: group.id, cells };
    }
    return null;
  }

  public useLamp(): ReturnType<ColonyFlowModel['lampHint']> {
    const hint = this.lampHint();
    if (hint) this.consumeTool('lamp');
    return hint;
  }

  public rakeTargets(stored = false): string[] {
    return this.result === 'PLAYING' && this.toolReady('rake', stored) ? this.exposedCells().filter(cell => !cell.keyId).map(cell => cell.id) : [];
  }

  public rakeCargo(id: string): boolean {
    if (!this.rakeTargets().includes(id)) return false;
    const cells = this.exposedCells().filter(cell => !cell.keyId);
    const first = cells.find(cell => cell.id === id)!;
    const batch = [first], seen = new Set([id]);
    for (let i = 0; i < batch.length && batch.length < 3; i++) {
      const pivot = batch[i]!;
      for (const cell of cells) if (!seen.has(cell.id) && cell.color === first.color
        && Math.abs(cell.row - pivot.row) + Math.abs(cell.column - pivot.column) === 1) {
        seen.add(cell.id); batch.push(cell); if (batch.length === 3) break;
      }
    }
    this.clearTransient(); this.consumeTool('rake');
    for (const cell of batch) this.removeCargo(cell, this.lastEvents, 'rake');
    this.refreshQueue(this.lastEvents); this.finalize(this.lastEvents);
    return true;
  }

  public trayTargets(isBusy: (stackId: string) => boolean = () => false, stored = false): number[] {
    return this.parked || !this.toolReady('tray', stored) ? [] : this.slots.flatMap((slot, index) => slot && !isBusy(slot.stackId) && this.canMoveIdleSlot(index) ? [index] : []);
  }

  public parkSlot(index: number): boolean {
    if (this.parked || !this.freeToolCount('tray') || !this.canMoveIdleSlot(index)) return false;
    this.clearTransient(); this.consumeTool('tray');
    this.parked = this.slots[index]!;
    this.slots[index] = null;
    return true;
  }

  public returnParkedSlot(): boolean {
    const index = this.slots.indexOf(null);
    if (this.result !== 'PLAYING' || !this.parked || index < 0) return false;
    this.clearTransient();
    this.slots[index] = this.parked;
    this.parked = null;
    this.finalize(this.lastEvents);
    return true;
  }

  public freeToolCount(tool: ColonyTool): number {
    return Number(!this.usedTools.has(tool)) + (this.hardSupply === tool ? this.hardSupplyRemaining : 0);
  }

  /** Candidates come from the fresh board, not spin frames or the tool inventory. */
  public hardSupplyPool(): HardSupplyTool[] {
    const pool: HardSupplyTool[] = ['trowel', 'swap', 'clip', 'lamp', 'rake'];
    const ready = pool.filter(tool => this.canUseTool(tool));
    // Recall and tray apply later, only if this board has independent groups that can park.
    if (this.result === 'PLAYING' && this.stacks.some(group => !group.linkId && !group.locked && group.count > 1)) ready.push('recall', 'tray');
    return ready;
  }

  public grantHardSupply(tool: HardSupplyTool, amount: 1 | 2 = 1): boolean {
    if ((amount !== 1 && amount !== 2) || this.hardSupply !== null || this.usedTools.size || !this.hardSupplyPool().includes(tool)) return false;
    this.hardSupply = tool; this.hardSupplyRemaining = amount;
    return true;
  }

  public canUseTool(tool: ColonyTool): boolean {
    if (this.result !== 'PLAYING' || !this.freeToolCount(tool)) return false;
    if (tool === 'slot') return this.slots.length < 6;
    if (tool === 'trowel') return this.exposedCells().length > 0;
    if (tool === 'swap') return this.swapTargets().length >= 2;
    if (tool === 'recall') return this.slots.some((_, index) => this.canRecallSlot(index));
    if (tool === 'clip') return this.clipTargets().length > 0;
    if (tool === 'lamp') return this.lampHint() !== null;
    if (tool === 'rake') return this.rakeTargets().length > 0;
    if (tool === 'tray') return this.trayTargets().length > 0;
    return this.autoSelectableStackId() !== null;
  }

  private toolReady(tool: TrialTool, stored: boolean): boolean {
    return this.freeToolCount(tool) > 0 || (stored && !this.extraSupplyUsed);
  }

  /** Called only after the current target was validated and the shared inventory receipt saved. */
  public applyStoredTrialTool(tool: TrialTool, apply: () => boolean): boolean {
    if (this.result !== 'PLAYING' || this.extraSupplyUsed || this.freeToolCount(tool) !== 0) throw new Error('本局无法使用库存');
    this.usedTools.delete(tool);
    this.extraSupplyUsed = true;
    try {
      if (!apply()) throw new Error('已验证的道具目标发生变化');
      return true;
    } finally { this.usedTools.add(tool); }
  }

  /** 额外补给只补充已用的非扩槽道具；资产由长期进度先完成事务。 */
  canUseExtraSupply(tool: 'trowel' | 'compass'): boolean {
    return this.result === 'PLAYING' && !this.extraSupplyUsed && this.freeToolCount(tool) === 0
      && (tool === 'trowel' ? this.exposedCells().length > 0 : this.autoSelectableStackId() !== null);
  }

  useExtraSupply(tool: 'trowel' | 'compass'): void {
    if (!this.canUseExtraSupply(tool)) throw new Error('本局无法使用此额外补给');
    this.usedTools.delete(tool);
    this.extraSupplyUsed = true;
    if (tool === 'trowel') this.useTrowel();
    else this.useCompass();
  }

  /** 消耗指定道具；重复使用或非 PLAYING 时抛错。 */
  private consumeTool(tool: ColonyTool): void {
    if (this.result !== "PLAYING") throw new Error('Gameplay requires PLAYING result');
    if (!this.usedTools.has(tool)) this.usedTools.add(tool);
    else if (this.hardSupply === tool && this.hardSupplyRemaining > 0) this.hardSupplyRemaining--;
    else throw new Error(`${tool} was already used`);
  }

  /** 清除不得跨输入残留的上一指令投影。 */
  private clearTransient(): void {
    this.lastEvents = [];
    this.lastDispatchRound = [];
    this.suggestedStackId = null;
  }

  /** 深拷贝事件列表（含路线点）。 */
  private cloneEvents(events: readonly ObservableEvent[]): ObservableEvent[] {
    return events.map((event) => ({
      ...event,
      route: event.route?.map((point) => ({ ...point })),
    }));
  }

  /** 预约格子并产出一只蚂蚁的 SPAWN/MOVE/COUNT 事件。 */
  private dispatch(slotIndex: number, cell: BoardCellState): ObservableEvent[] {
    const slot = this.slots[slotIndex]!;
    const route = this.planning ? [] : this.routeTo(cell, slotIndex);
    this.reservations.set(cell.id, { slotIndex, color: slot.color, stackId: slot.stackId });
    this.inFlight.set(slot.stackId, (this.inFlight.get(slot.stackId) ?? 0) + 1);
    const events: ObservableEvent[] = [
      { phase: "SPAWN", color: slot.color, stackId: slot.stackId, cellId: cell.id, slotIndex, remaining: slot.remaining, message: `${slot.color} unit spawned from ${slot.stackId}` },
      { phase: "MOVE", color: slot.color, stackId: slot.stackId, cellId: cell.id, slotIndex, remaining: slot.remaining, route, message: `${slot.color} unit crawled through blank space` },
    ];
    slot.remaining -= 1;
    events.push({ phase: "COUNT", color: slot.color, stackId: slot.stackId, cellId: cell.id, slotIndex, remaining: slot.remaining, message: `${slot.stackId} has ${slot.remaining} units left` });
    return events;
  }

  /** 棋盘清空或死锁时追加 SUCCESS/FAIL。 */
  private finalize(events: ObservableEvent[]) {
    const remainingCells = this.board.length - this.transported;
    if (this.hasSettlingSlots) return;
    if (remainingCells === 0) {
      this.result = "SUCCESS";
      events.push({ phase: "SUCCESS", message: "Every board cell was transported" });
    } else if (this.reservations.size === 0 && !(this.parked && this.slots.includes(null)) && !(this.canUseTool('trowel') && this.exposedCells()[0]?.keyId && !this.acquiredKeys.has(this.exposedCells()[0]!.keyId!)) && !this.findDispatch() && !this.stacks.some(stack => this.frontAvailable(this.members(stack)) && this.members(stack).length <= this.slots.filter(slot => slot === null).length)) {
      this.result = "FAIL";
      events.push({ phase: "FAIL", message: "No legal queue selection, transport or pending delivery remains" });
    }
  }

  /** 查找任意可派发的槽位与目标格。 */
  private findDispatch(): { slotIndex: number; cell: BoardCellState } | null {
    for (let slotIndex = 0; slotIndex < this.slots.length; slotIndex += 1) {
      const cell = this.findDispatchForSlot(slotIndex);
      if (cell) return { slotIndex, cell };
    }
    return null;
  }

  /** 为指定槽位查找颜色匹配的暴露格。 */
  private findDispatchForSlot(slotIndex: number): BoardCellState | null {
    const slot = this.slots[slotIndex];
    if (!slot || slot.remaining <= 0) return null;
    let target: BoardCellState | null = null;
    for (const candidate of this.exposedCells()) {
      if (candidate.color === slot.color && (!target || candidate.row > target.row)) target = candidate;
    }
    return target;
  }

  /** 至少有一条正交空边且未被预约的格子。 */
  private exposedCells(): BoardCellState[] {
    this.exposedCache ??= this.externalCells();
    return this.exposedCache.filter(cell => !this.reservations.has(cell.id));
  }

  /** Flood only exterior empty space; a sealed inner hole cannot admit an ant. */
  private externalCells(): BoardCellState[] {
    const { minRow, maxRow, minColumn, maxColumn } = this.bounds;
    // Use a padded rectangular grid with a solid outer rim. This avoids creating
    // coordinate strings and four neighbor arrays for every visited square on each pickup.
    const width = maxColumn - minColumn + 5, height = maxRow - minRow + 5;
    const index = (cell: BoardCellState): number => (cell.row - minRow + 2) * width + cell.column - minColumn + 2;
    const marks = new Uint8Array(width * height); // 0: empty, 1: wall/cargo, 2: reachable
    marks.fill(1, 0, width);
    marks.fill(1, marks.length - width);
    for (let row = 1; row < height - 1; row++) {
      marks[row * width] = marks[(row + 1) * width - 1] = 1;
    }
    for (const cell of this.board) if (!cell.cleared) marks[index(cell)] = 1;
    const queue = new Int32Array(marks.length);
    const start = (height - 2) * width + 1;
    let tail = 1;
    queue[0] = start;
    marks[start] = 2;
    const visit = (neighbor: number): void => {
      if (marks[neighbor] !== 0) return;
      marks[neighbor] = 2;
      queue[tail++] = neighbor;
    };
    for (let head = 0; head < tail; head++) {
      const at = queue[head]!;
      visit(at - width); visit(at + width); visit(at - 1); visit(at + 1);
    }
    // Preserve the authored board order for same-row ties, tools and REVEAL events.
    return this.board.filter(cell => {
      if (cell.cleared) return false;
      const at = index(cell);
      return marks[at - width] === 2 || marks[at + width] === 2 || marks[at - 1] === 2 || marks[at + 1] === 2;
    });
  }

  /** 从刚清空的格子重新寻路，朝棋盘下缘中央的收货口走。 */
  returnRouteFrom(from: RoutePoint): RoutePoint[] {
    const { minColumn, maxColumn, maxRow } = this.bounds;
    return smoothBoardRoute(from, { row: maxRow + 1, column: Math.round((minColumn + maxColumn) / 2) }, this.bounds, this.activeCoordinates);
  }

  /** 在不跨越货格的前提下，少拐弯比少走一两格更重要。 */
  private routeTo(target: BoardCellState, slotIndex: number): RoutePoint[] {
    const { minColumn, maxColumn, maxRow } = this.bounds;
    const start = { row: maxRow + 1, column: Math.round(minColumn + (maxColumn - minColumn) * slotIndex / Math.max(1, this.slots.length - 1)) };
    const route = smoothBoardRoute(start, target, this.bounds, this.activeCoordinates);
    // 保留旧无路标记；异步难度验证会拒绝该内洞，不新增穿格路径。
    return route.length ? route : [{ row: target.row, column: target.column }];
  }
}
