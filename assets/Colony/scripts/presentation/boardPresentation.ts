import { type BitmapFont, Button, Color, director, Director, EventTouch, Graphics, Label, Node, Sprite, SpriteFrame, type Texture2D, tween, Tween, UIOpacity, UITransform, Vec3 } from 'cc';
import type { ColonyReadModel } from '../application/contracts';
import { SLOT_ORB_TAKEOFF_SCALE, SLOT_TOKEN_DIAMETER, SLOT_TOKEN_SEAT_Y, SLOT_ZERO_BLEND, SLOT_ZERO_FOLD_S, SLOT_ZERO_GROW_S,
  SLOT_ZERO_ORB_S, SLOT_ZERO_PEAK, SLOT_ZERO_SWAP, slotContraction } from '../application/transportCadence';
import type { BoardCellState, GameColor, ObservableEvent, SlotStackState } from '../gameModel';
import { colonyColor } from './colonyColors';
import { deriveBoardGeometry, stackPileHeads, stackPilePosition, type BoardGeometry } from './boardGeometry';
import { NodeFactory } from './nodeFactory';
import { PuzzleFrames } from './puzzleFrames';
import { RollingNumber } from './rollingNumber';
import { RowCargoEntrance } from './entrances/rowCargoEntrance';
import { RippleCargoEntrance } from './entrances/rippleCargoEntrance';
import { RestockCargoEntrance } from './entrances/restockCargoEntrance';
import { QueenCargoEntrance } from './entrances/queenCargoEntrance';
import { MOSAIC_ATLAS_SIDE, type BoardMosaic } from '../application/levelCatalog';
import type { EntranceMode } from '../application/levelPresentationConfig';

export const MOSAIC_ASPECT = 48 / 42;
const MOSAIC_GUTTER = 2;
const BUILD_CELLS_PER_FRAME = 160;
const BUILD_BUDGET_MS = 4;
const CARGO_ENTRANCES = { ripple: () => new RippleCargoEntrance(), 'rows-top-down': () => new RowCargoEntrance(), restock: () => new RestockCargoEntrance() };

/** 棋盘/暂存槽/数字组表现：节点池、入槽动画与暴露高亮。 */
export class BoardPresentation {
  private disposed = false;
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.recycle();
    this.factory.dispose();
    this.puzzle?.dispose(); this.puzzle = null;
    this.produce?.dispose(); this.produce = null;
    this.clearMosaic();
  }
  private readonly factory = new NodeFactory();
  private readonly cellPool = this.factory.pool('board-cell');
  private readonly stackPool = this.factory.pool('number-group');
  private readonly slotTokenPool = this.factory.pool('slot-token');
  private readonly cellNodes = new Map<string, Node>();
  private toolCargo: Graphics | null = null;
  private readonly clearingCells = new Set<string>();
  private colorFlash: { art: Graphics; fade: { alpha: number }; drawnAlpha: number; cells: Set<string> } | null = null;
  private readonly stackNodes = new Map<string, Node>();
  private readonly linkedStacks = new Map<string, string[]>();
  private linkArt: Graphics | null = null;
  private swapArt: Graphics | null = null;
  private swapTargets: readonly string[] = [];
  private swapFirst: string | null = null;
  private readonly moving = new Set<string>();
  private stackRootOriginalSiblingIndex: number | null = null;
  private movingStackAnimations = 0;
  private slotNodes: Node[] = [];
  private displaySlots: Array<SlotStackState | null> = [];
  private slotTokens: Array<{ node: Node; label: Label; stackId: string; color: SlotStackState['color']; remaining: number; frame: SpriteFrame } | null> = [];
  private parkedStack: { root: Node; token: Node; label: Label; color: GameColor | null; remaining: number } | null = null;
  private readonly zeroExits = new Map<Node, number>();
  private readonly dispatchPulses = new Set<Node>();
  private visualGeneration = 0;
  private geometryValue: BoardGeometry | null = null;
  private queueOffset = 0;
  private queueMaxOffset = 0;
  private queueTouchY = 0;
  private queueDragged = false;
  private suppressQueueClickUntil = 0;
  private latestReadModel: ColonyReadModel | null = null;
  private puzzle: PuzzleFrames | null = null;
  private produce: PuzzleFrames | null = null;
  private mosaic: BoardMosaic | null = null;
  private mosaicFrames: PuzzleFrames | null = null;
  private readonly mosaicPieces = new Map<string, SpriteFrame>();
  private squareTile: SpriteFrame | null = null;
  private squareSpan = 560;
  private squarePixel = 1;
  private stackTile: SpriteFrame | null = null;
  private stackChain: SpriteFrame | null = null;
  private countFont: BitmapFont | null = null;
  private cancelBoardBuild: (() => void) | null = null;
  private readonly animationWaits = new Set<() => void>();
  private readonly originalSlotX: number[];
  private readonly puzzleCells = new Map<string, Readonly<{ row: number; column: number }>>();
  private queueInputAllowed: () => boolean = () => true;
  private cancelBottomEntrance: (() => void) | null = null;
  private queueReflow: { time: number } | null = null;
  public setQueueInputAllowed(allowed: () => boolean): void { this.queueInputAllowed = allowed; }

  private cancelEntrance: (() => void) | null = null;

  public constructor(
    private readonly boardRoot: Node,
    private readonly slotRoot: Node,
    private readonly fixedSlots: readonly Node[],
    private readonly stackFrame: SpriteFrame,
    private readonly cellFrame: SpriteFrame,
    private readonly stackRoot: Node,
    private readonly selectStack: (stackId: string) => void,
  ) { this.originalSlotX = fixedSlots.map(slot => slot.position.x); }
  private slotLayoutCount = 0;

  public setStackTile(frame: SpriteFrame | null): void { this.stackTile = frame; }
  public setStackChain(frame: SpriteFrame | null): void { this.stackChain = frame; }
  public setCountFont(font: BitmapFont | null): void { this.countFont = font; }

  /** Set the theme image and the full CSV grid before reset; null restores plain cells. */
  public setPuzzle(
    frame: SpriteFrame | null,
    rows: number,
    columns: number,
    cells: readonly Readonly<{ id: string; row: number; column: number }>[],
    produceFrame: SpriteFrame | null = null,
  ): void {
    this.puzzle?.dispose(); this.produce?.dispose(); this.clearMosaic();
    this.squareTile = null;
    this.puzzle = frame ? new PuzzleFrames(frame, rows, columns) : null;
    this.produce = produceFrame ? new PuzzleFrames(produceFrame, rows, columns) : null;
    this.puzzleCells.clear();
    if (!this.puzzle) return;
    for (const cell of cells) {
      if (this.puzzleCells.has(cell.id)) throw new Error(`Duplicate puzzle cell ${cell.id}`);
      this.puzzle.piece(cell.row, cell.column);
      this.puzzleCells.set(cell.id, { row: cell.row, column: cell.column });
    }
  }

  public setSquareTile(frame: SpriteFrame, span = 560, pixelSize = 1): void {
    this.puzzle?.dispose(); this.produce?.dispose(); this.clearMosaic();
    this.puzzle = null;
    this.produce = null;
    this.puzzleCells.clear();
    this.squareTile = frame;
    this.squareSpan = span;
    this.squarePixel = pixelSize;
  }

  /** Plain fallback still uses the same authored grid and stock colors. */
  public setMosaic(config: BoardMosaic, atlas: Texture2D | null): void {
    this.clearMosaic();
    this.mosaic = config;
    if (!atlas) return;
    if (atlas.width !== MOSAIC_ATLAS_SIDE * (48 + 2 * MOSAIC_GUTTER)
      || atlas.height !== MOSAIC_ATLAS_SIDE * (42 + 2 * MOSAIC_GUTTER)) throw new Error('Unsupported bead atlas size');
    this.mosaicFrames = new PuzzleFrames(atlas, MOSAIC_ATLAS_SIDE, MOSAIC_ATLAS_SIDE, MOSAIC_GUTTER);
  }

  private clearMosaic(): void {
    this.mosaic = null;
    this.mosaicFrames?.dispose(); this.mosaicFrames = null;
    this.mosaicPieces.clear();
  }

  public stockColor(color: GameColor): Color {
    const hex = this.mosaic?.stockColors[color];
    return hex ? Color.fromHEX(new Color(), hex) : colonyColor(color);
  }

  /** Return the exact cell image even after its board node has been cleared. */
  public pieceForCell(cellId: string): SpriteFrame | null {
    if (this.mosaic) return this.mosaicPieces.get(cellId) ?? null;
    const cell = this.puzzleCells.get(cellId);
    return cell ? (this.produce ?? this.puzzle)?.piece(cell.row, cell.column) ?? null : null;
  }

  /** 按 ReadModel 重建棋盘、槽位与数字组。 */
  public reset(readModel: ColonyReadModel): void {
    this.recycle();
    this.displaySlots = readModel.snapshot.slots.map(() => null);
    for (const _ of this.buildCells(readModel)) { /* Immediate projection for non-animated callers. */ }
    this.finishBoard(readModel);
  }

  public async resetForEntrance(read: ColonyReadModel, current: () => boolean): Promise<void> {
    if (this.disposed || !current()) return;
    if (read.snapshot.board.length <= BUILD_CELLS_PER_FRAME) { this.reset(read); return; }
    this.recycle();
    this.displaySlots = read.snapshot.slots.map(() => null);
    const epoch = this.visualGeneration, live = (): boolean => !this.disposed && current() && this.visualGeneration === epoch;
    const curtain = this.boardRoot.getComponent(UIOpacity) ?? this.boardRoot.addComponent(UIOpacity);
    const opacity = curtain.opacity;
    const cursor = this.buildCells(read);
    let wake: (() => void) | null = null;
    const cancel = (): void => {
      if (this.cancelBoardBuild !== cancel) return;
      this.cancelBoardBuild = null;
      if (curtain.isValid) curtain.opacity = opacity;
      if (wake) { director.off(Director.EVENT_AFTER_DRAW, wake); wake(); }
    };
    this.cancelBoardBuild = cancel;
    curtain.opacity = 0;
    try {
      while (live()) {
        const deadline = performance.now() + BUILD_BUDGET_MS;
        for (let i = 0; i < BUILD_CELLS_PER_FRAME; i++) {
          if (cursor.next().done) { this.finishBoard(read); return; }
          if ((i & 15) === 15 && performance.now() >= deadline) break;
        }
        await new Promise<void>(resolve => {
          wake = () => { wake = null; resolve(); };
          director.once(Director.EVENT_AFTER_DRAW, wake);
        });
      }
    } finally { cancel(); }
  }

  private finishBoard(read: ColonyReadModel): void {
    this.renderExposure(read);
    this.createSlots(read.snapshot.slots.length);
    this.renderParkedStack(read.snapshot.parked);
    this.createStacks(read);
  }

  /** Opening-only visual projection; never dispatches gameplay or transport commands. */
  public playBottomBlockEntrance(levelNumber: number, antFrame: SpriteFrame | null = null, startDelay = 0): Promise<void> {
    this.cancelBottomEntrance?.();
    if (this.disposed) return Promise.resolve();
    const nodes = [...this.stackNodes.values()].filter(node => node.isValid && node.active);
    if (!nodes.length) return Promise.resolve();
    const carry = levelNumber % 2 === 0 && antFrame !== null;
    const columns = [...new Set(nodes.map(node => node.position.x))].sort((a, b) => a - b);
    // Restocking starts the same motions late, then plays them a little quicker than a fresh arrival.
    const pace = startDelay > 0 ? 0.72 : 1;
    const lead = startDelay / pace;
    const step = Math.min(carry ? 0.05 : 0.04, (carry ? 0.24 : 0.25) / Math.max(1, columns.length - 1));
    const entries = nodes.map(node => {
      const opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
      return { node, position: node.position.clone(), scale: node.scale.clone(), opacity,
        alpha: opacity.opacity, delay: lead + columns.indexOf(node.position.x) * step };
    });
    const ants: Array<{ node: Node; opacity: UIOpacity; entry: typeof entries[number] }> = [];
    if (carry) for (const entry of entries) {
      const ant = new Node('BottomArrivalAnt');
      ant.layer = this.stackRoot.layer; ant.parent = this.stackRoot;
      ant.addComponent(UITransform).setContentSize(30, 38);
      const sprite = ant.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM; sprite.spriteFrame = antFrame;
      ants.push({ node: ant, opacity: ant.addComponent(UIOpacity), entry });
    }
    const clock = { time: 0 }, generation = this.visualGeneration;
    const duration = lead + (columns.length - 1) * step + (carry ? 0.46 : 0.20);
    return new Promise(resolve => {
      let finished = false;
      const finish = (): void => {
        if (finished) return;
        finished = true; Tween.stopAllByTarget(clock);
        for (const entry of entries) if (entry.node.isValid) {
          entry.node.setPosition(entry.position); entry.node.setScale(entry.scale);
          if (entry.opacity.isValid) entry.opacity.opacity = entry.alpha;
        }
        for (const ant of ants) if (ant.node.isValid) ant.node.destroy();
        if (this.cancelBottomEntrance === finish) this.cancelBottomEntrance = null;
        this.drawLinks();
        resolve();
      };
      this.cancelBottomEntrance = finish;
      const update = (): void => {
        if (this.disposed || generation !== this.visualGeneration) { finish(); return; }
        for (const entry of entries) {
          if (!entry.node.isValid) continue;
          const age = Math.max(0, clock.time - entry.delay);
          const travel = carry ? 0.28 : 0.14;
          const progress = Math.min(1, age / travel);
          const ease = 1 - Math.pow(1 - progress, 3);
          const bounce = age > travel && age < travel + 0.06 ? 2 * Math.sin((age - travel) / 0.06 * Math.PI) : 0;
          const lift = carry ? Math.sin(progress * Math.PI * 4) * 2 * Math.sin(progress * Math.PI) : 0;
          entry.node.setPosition(entry.position.x, entry.position.y - (carry ? 70 : 30) * (1 - ease) + bounce + lift, entry.position.z);
          const scale = carry ? 1 : 0.94 + 0.06 * ease;
          entry.node.setScale(entry.scale.x * scale, entry.scale.y * scale, entry.scale.z);
          entry.opacity.opacity = Math.round(entry.alpha * (startDelay && clock.time < entry.delay ? 0 : (carry ? 0 : 180 / 255) + (carry ? 1 : 75 / 255) * ease));
        }
        for (const ant of ants) if (ant.node.isValid) {
          const age = clock.time - ant.entry.delay;
          const exit = Math.max(0, Math.min(1, (age - 0.34) / 0.12));
          ant.node.setPosition(ant.entry.node.position.x + 32, ant.entry.node.position.y - 40 - exit * 20, 0);
          ant.opacity.opacity = age < 0 ? 0 : Math.round(255 * Math.min(1, age / 0.05) * (1 - exit));
        }
        this.drawLinks();
      };
      update();
      tween(clock).to(duration * pace, { time: duration }, { onUpdate: update }).call(finish).start();
    });
  }

  /** Each entrance owns one visual clock; page cancellation restores its projection before reuse. */
  public animateEntrance(mode: EntranceMode = 'ripple', queenLanding?: Promise<boolean>): Promise<void> {
    this.cancelEntrance?.();
    if (this.disposed || !this.boardRoot.isValid || !this.cellNodes.size || !this.geometryValue) return Promise.resolve();
    const generation = this.visualGeneration;
    const entrance = queenLanding ? new QueenCargoEntrance(queenLanding) : CARGO_ENTRANCES[mode]();
    const { done, cancel } = entrance.start({
      cells: this.cellNodes.values(), geometry: this.geometryValue, boardRoot: this.boardRoot, slotRoot: this.slotRoot,
      current: () => !this.disposed && generation === this.visualGeneration && this.boardRoot.isValid,
    });
    this.cancelEntrance = cancel;
    return done.finally(() => { if (this.cancelEntrance === cancel) this.cancelEntrance = null; });
  }

  /** 回收全部表现节点并重置瞬态。 */
  public recycle(): void {
    this.cancelBoardBuild?.();
    this.cancelBottomEntrance?.();
    this.cancelEntrance?.();
    this.stopQueueReflow();
    ++this.visualGeneration;
    this.renderParkedStack();
    for (const token of this.zeroExits.keys()) this.slotTokenPool.put(token);
    this.zeroExits.clear();
    this.dispatchPulses.clear();
    this.clearingCells.clear();
    if (this.colorFlash) {
      Tween.stopAllByTarget(this.colorFlash.fade);
      this.colorFlash.art.node.destroy();
      this.colorFlash = null;
    }
    for (const node of this.cellNodes.values()) this.cellPool.put(node);
    for (const node of this.stackNodes.values()) this.stackPool.put(node);
    for (const [index, node] of this.fixedSlots.entries()) {
      Tween.stopAllByTarget(node);
      node.active = false;
      node.setScale(Vec3.ONE);
      node.setPosition(this.originalSlotX[index]!, node.position.y, 0);
      for (const child of [...node.children]) this.slotTokenPool.put(child);
      const sprite = node.getComponent(Sprite);
      if (sprite) sprite.enabled = false;
    }
    this.cellNodes.clear();
    if (this.toolCargo?.isValid) this.toolCargo.node.destroy();
    this.toolCargo = null;
    this.stackNodes.clear();
    this.linkedStacks.clear();
    if (this.linkArt?.isValid) this.linkArt.node.destroy();
    this.linkArt = null;
    if (this.swapArt?.isValid) this.swapArt.node.destroy();
    this.swapArt = null;
    this.swapTargets = [];
    this.swapFirst = null;
    this.slotNodes = [];
    this.slotLayoutCount = 0;
    this.displaySlots = [];
    this.slotTokens = [];
    this.moving.clear();
    this.movingStackAnimations = 0;
    if (this.stackRootOriginalSiblingIndex !== null && this.stackRoot.parent) {
      this.stackRoot.setSiblingIndex(Math.min(this.stackRootOriginalSiblingIndex, this.stackRoot.parent.children.length - 1));
      this.stackRootOriginalSiblingIndex = null;
    }
    this.geometryValue = null;
    this.latestReadModel = null;
    this.stackRoot.targetOff(this);
    for (const finish of [...this.animationWaits]) finish();
  }

  private wait(animation: Tween<Node>, complete?: () => void, flash?: Node): Promise<void> {
    return new Promise(resolve => {
      const afterDraw = (): void => {
        if (!this.animationWaits.has(finish)) return;
        if (flash?.isValid) flash.active = false;
        director.off(Director.EVENT_AFTER_DRAW, afterDraw);
        animation.start();
      };
      const finish = (): void => {
        if (flash) {
          director.off(Director.EVENT_AFTER_DRAW, afterDraw);
          if (flash.isValid) flash.active = false;
        }
        this.animationWaits.delete(finish);
        resolve();
      };
      this.animationWaits.add(finish);
      animation.call(() => { try { complete?.(); } finally { finish(); } });
      // One rendered white frame. Cocos samples a new tween at t=0 on its first tick,
      // giving one normal frame at the original size before the scale moves.
      if (flash) director.on(Director.EVENT_AFTER_DRAW, afterDraw);
      else animation.start();
    });
  }

  public isVisibleQueueStack(id: string): boolean { return Boolean(this.stackNodes.get(id)?.activeInHierarchy && !this.moving.has(id)); }

  /** 应用入槽选择事件，刷新槽位与数字组。 */
  public applySelection(events: readonly ObservableEvent[], readModel: ColonyReadModel): void {
    for (const slot of events.filter(event => event.phase === 'SLOT')) {
    if (slot.slotIndex !== undefined && slot.color && slot.remaining !== undefined && slot.stackId) {
      this.displaySlots[slot.slotIndex] = {
        stackId: slot.stackId,
        color: slot.color,
        remaining: slot.remaining,
      };
      this.renderSlots();
    }
    }
    this.renderStacks(readModel, true);
  }

  /** A recalled group goes back to its queue, not through the normal zero-token / receipt flight. */
  public applyQueueTool(read: ColonyReadModel, recalledIndex?: number): void {
    if (recalledIndex !== undefined) {
      const occupant = this.displaySlots[recalledIndex];
      const returned = read.snapshot.stacks.find(stack => stack.id === occupant?.stackId && !stack.selected);
      if (returned) {
        const anchor = this.getSlotWorldPosition(recalledIndex);
        const origin = this.stackRoot.getComponent(UITransform)!.convertToNodeSpaceAR(anchor);
        const node = this.stackNodes.get(returned.id) ?? this.mountStack(returned, origin.x, origin.y);
        node.setPosition(origin);
      }
      this.displaySlots[recalledIndex] = null;
      this.renderSlots();
    }
    this.renderParkedStack(read.snapshot.parked);
    this.renderStacks(read, true);
  }

  public restoreParkedSlot(read: ColonyReadModel, index: number): void {
    this.displaySlots[index] = read.snapshot.slots[index] ?? null;
    this.renderSlots();
    this.renderParkedStack(read.snapshot.parked);
  }

  public setCargoTargets(ids: readonly string[], onPick?: (id: string) => void): void {
    if (!ids.length && !this.toolCargo) return;
    if (!this.toolCargo) {
      const node = new Node('ToolCargoTargets'); node.layer = this.boardRoot.layer; node.parent = this.boardRoot;
      node.addComponent(UITransform);
      this.toolCargo = node.addComponent(Graphics);
    }
    const art = this.toolCargo, layer = art.node, bounds = this.boardRoot.getComponent(UITransform)!;
    layer.getComponent(UITransform)!.setContentSize(bounds.width, bounds.height);
    layer.active = ids.length > 0; layer.targetOff(this); art.clear();
    const targets = ids.flatMap(id => {
      const node = this.cellNodes.get(id);
      return node?.active && !this.clearingCells.has(id) ? [{ id, node }] : [];
    });
    for (const { node } of targets) {
      const { x, y } = node.position, t = node.getComponent(UITransform)!;
      art.strokeColor = new Color('#AFFFE0'); art.lineWidth = 2;
      art.roundRect(x - t.width / 2 + 1, y - t.height / 2 + 1, t.width - 2, t.height - 2, 3); art.stroke();
    }
    if (onPick) layer.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      const start = event.getUIStartLocation(), end = event.getUILocation();
      if (Math.hypot(start.x - end.x, start.y - end.y) > 18) return;
      const p = bounds.convertToNodeSpaceAR(new Vec3(end.x, end.y, 0));
      const hit = targets.find(({ node }) => {
        if (!node.isValid) return false;
        const t = node.getComponent(UITransform)!;
        return Math.abs(p.x - node.position.x) <= t.width / 2 && Math.abs(p.y - node.position.y) <= t.height / 2;
      });
      if (hit) onPick(hit.id);
    }, this);
  }

  public setSwapTargets(ids: readonly string[], first: string | null = null): void {
    this.swapTargets = ids;
    this.swapFirst = first;
    if (ids.length && !this.swapArt) {
      const layer = new Node('SwapQueueTargets');
      layer.layer = this.stackRoot.layer; layer.parent = this.stackRoot;
      layer.addComponent(UITransform);
      this.swapArt = layer.addComponent(Graphics);
    }
    this.drawSwapTargets();
  }

  private drawSwapTargets(): void {
    const art = this.swapArt;
    if (!art?.isValid) return;
    art.clear();
    for (const id of this.swapTargets) {
      const node = this.stackNodes.get(id);
      if (!node?.activeInHierarchy || this.moving.has(id)) continue;
      const { x, y } = node.position;
      const width = node.getComponent(UITransform)!.width - 4;
      const height = node.getComponent(UITransform)!.height - 4;
      art.strokeColor = new Color('#21493F'); art.lineWidth = 8;
      art.roundRect(x - width / 2, y - height / 2, width, height, 15); art.stroke();
      art.strokeColor = new Color(id === this.swapFirst ? '#FFE299' : '#ACFFE3'); art.lineWidth = 4;
      art.roundRect(x - width / 2, y - height / 2, width, height, 15); art.stroke();
    }
  }

  /** Start the cosmetic morph on COUNT=0. RELEASE opens the slot as the orb departs. */
  public applyCounts(events: readonly ObservableEvent[], readModel: ColonyReadModel, orb: SpriteFrame | null = null): ReadonlyMap<string, Promise<Vec3 | null>> {
    const handoffs = new Map<string, Promise<Vec3 | null>>();
    for (const event of events) {
      if (event.phase === 'COUNT' && event.slotIndex !== undefined && event.remaining !== undefined) {
        const occupant = this.displaySlots[event.slotIndex];
        if (occupant && occupant.stackId === event.stackId) {
          const old = occupant.remaining;
          occupant.remaining = Math.min(old, event.remaining);
          if (old > 0 && occupant.remaining === 0) {
            const handoff = this.exitZeroToken(event.slotIndex, occupant.stackId, orb);
            handoffs.set(occupant.stackId, handoff ?? Promise.resolve(null));
          }
        }
      }
      if (event.phase === 'RELEASE' && event.slotIndex !== undefined) {
        const occupant = this.displaySlots[event.slotIndex];
        if (!occupant || occupant.stackId !== event.stackId) continue;
        this.displaySlots[event.slotIndex] = null;
      }
    }
    this.renderSlots();
    if (this.parkedStack) this.renderParkedStack(readModel.snapshot.parked);
    this.renderStacks(readModel);
    this.renderExposure(readModel);
    return handoffs;
  }

  /** The slot block squeezes the ant out; the ant remains at natural size. */
  public playDispatchPulse(index: number, stackId: string): void {
    const occupant = this.displaySlots[index], cached = this.slotTokens[index];
    if (!occupant || occupant.remaining <= 0 || occupant.stackId !== stackId || cached?.stackId !== stackId || !cached.node.isValid) return;
    const token = cached.node;
    if (this.dispatchPulses.has(token)) return;
    this.dispatchPulses.add(token);
    tween(token).to(0.035, { scale: new Vec3(1.13, 0.84, 1) }, { easing: 'quadOut' })
      .to(0.055, { scale: new Vec3(0.96, 1.12, 1) }, { easing: 'quadOut' })
      .to(0.075, { scale: Vec3.ONE }, { easing: 'quadOut' })
      .call(() => this.dispatchPulses.delete(token)).start();
  }

  /** Hide the exhausted count, then hand the formed orb to the original flight. */
  private exitZeroToken(index: number, stackId: string, orb: SpriteFrame | null): Promise<Vec3 | null> | null {
    const cached = this.slotTokens[index];
    if (!cached?.node.isValid || !cached.label.isValid || cached.stackId !== stackId) return null;
    const { node: token, label } = cached;
    this.slotTokens[index] = null;
    Tween.stopAllByTarget(token);
    this.dispatchPulses.delete(token);
    token.setScale(Vec3.ONE);
    const opacity = token.getComponent(UIOpacity) ?? token.addComponent(UIOpacity);
    Tween.stopAllByTarget(opacity);
    label.node.active = false;
    token.setParent(this.slotRoot, true);
    token.setSiblingIndex(this.slotRoot.children.length - 1);
    const scale = token.scale.clone(), generation = this.visualGeneration;
    this.zeroExits.set(token, index);
    const current = (): boolean => !this.disposed && token.isValid && generation === this.visualGeneration && this.zeroExits.has(token);
    let origin: Vec3 | null = null;
    opacity.opacity = 255;
    let flash = token.getChildByName('ZeroWhiteFrame');
    if (!flash) {
      flash = new Node('ZeroWhiteFrame'); flash.parent = token; flash.layer = token.layer;
      flash.addComponent(UITransform).setContentSize(80, 80);
      const art = flash.addComponent(Graphics);
      art.fillColor = Color.WHITE;
      art.roundRect(-39, -39, 78, 78, 13); art.fill();
    }
    flash.active = true;
    const peak = new Vec3(scale.x * SLOT_ZERO_PEAK, scale.y * SLOT_ZERO_PEAK, scale.z);
    const animation = tween(token).to(SLOT_ZERO_GROW_S, { scale: peak }, { easing: 'cubicOut' });
    if (orb) {
      // The flying orb takes over the rest of this contraction without sitting in the slot.
      const fold = new Vec3(scale.x * SLOT_ORB_TAKEOFF_SCALE, scale.y * SLOT_ORB_TAKEOFF_SCALE, scale.z);
      animation.to(SLOT_ZERO_FOLD_S, { scale: fold }, { easing: t => slotContraction(t * SLOT_ZERO_SWAP) / SLOT_ZERO_BLEND });
    } else animation.to(SLOT_ZERO_FOLD_S + SLOT_ZERO_ORB_S, { scale: new Vec3(0, 0, scale.z) }, { easing: 'sineInOut' });
    return this.wait(animation, undefined, flash).then(() => {
      // Replace the rendered square, show the orb and release capacity between the same two draws.
      if (!current()) return null;
      this.zeroExits.delete(token);
      if (orb) origin = token.worldPosition.clone();
      this.slotTokenPool.put(token);
      return origin;
    });
  }

  /** 扩槽后重建槽位锚点。 */
  public addExtraSlot(readModel: ColonyReadModel): void {
    this.slotNodes = [];
    while (this.displaySlots.length < readModel.snapshot.slots.length) this.displaySlots.push(null);
    this.createSlots(readModel.snapshot.slots.length);
    for (const [token, index] of this.zeroExits) if (this.slotNodes[index]?.isValid) token.setWorldPosition(this.getSlotWorldPosition(index));
    this.renderStacks(readModel);
  }

  /** 标记数字组是否处于入槽移动中。 */
  public markMoving(stackId: string, value: boolean): void {
    if (value) this.moving.add(stackId);
    else this.moving.delete(stackId);
  }

  /** Reuse locked feedback without selecting, moving or changing the model. */
  public shakeStack(stackId: string): void {
    const node = this.stackNodes.get(stackId);
    if (!node?.isValid || this.moving.has(stackId)) return;
    Tween.stopAllByTarget(node); node.angle = 0;
    tween(node).to(0.04, { angle: -6 }).to(0.06, { angle: 6 })
      .to(0.06, { angle: -4 }).to(0.08, { angle: 0 }).start();
  }

  /** 将数字组节点缓动到目标暂存槽并回收。 */
  public async moveStackToSlot(stackId: string, slotIndex: number): Promise<void> {
    const stack = this.stackNodes.get(stackId);
    const slot = this.slotNodes[slotIndex];
    if (!stack || !slot) return;
    Tween.stopAllByTarget(stack);
    stack.angle = 0;
    this.raiseStackFlight(stack);
    const seat = this.getSlotWorldPosition(slotIndex);
    const target = this.stackRoot.getComponent(UITransform)?.convertToNodeSpaceAR(seat) ?? seat;
    try {
      await this.wait(tween(stack)
          .to(0.16, { position: target, scale: new Vec3(0.9, 0.9, 1) })
        , () => { this.stackNodes.delete(stackId); this.stackPool.put(stack); }
      );
    } finally {
      this.finishStackFlight();
    }
  }

  /** 暂存槽入驻缩放反馈。 */
  public async pulseSlot(slotIndex: number): Promise<void> {
    const slot = this.slotNodes[slotIndex];
    if (!slot?.isValid) return;
    await this.wait(tween(slot)
        .to(0.09, { scale: new Vec3(1.16, 1.16, 1) })
        .to(0.11, { scale: Vec3.ONE })
    );
  }

  /** One white layer for the requested cargo color, independent of the original sprite and its tweens. */
  public flashCargoColor(color: GameColor, board: readonly Readonly<BoardCellState>[]): void {
    if (this.disposed || !this.boardRoot.isValid) return;
    const cells = new Set(board.filter(cell => !cell.cleared && cell.color === color
      && this.cellNodes.get(cell.id)?.activeInHierarchy && !this.clearingCells.has(cell.id)).map(cell => cell.id));
    if (cells.size && !this.colorFlash) {
      const node = new Node('CoveredCargoFlash');
      node.layer = this.boardRoot.layer;
      node.setParent(this.boardRoot);
      node.addComponent(UITransform);
      this.colorFlash = { art: node.addComponent(Graphics), fade: { alpha: 0 }, drawnAlpha: 0, cells };
    }
    const flash = this.colorFlash;
    if (!flash) return;
    Tween.stopAllByTarget(flash.fade);
    flash.cells = cells;
    flash.fade.alpha = cells.size ? 247 : 0;
    this.drawCargoFlash();
    if (cells.size) tween(flash.fade).to(0.50, { alpha: 0 }, {
      easing: 'quadOut', onUpdate: () => {
        if (this.colorFlash === flash && flash.cells.size && Math.round(flash.fade.alpha) !== flash.drawnAlpha) this.drawCargoFlash();
      },
    }).start();
  }

  private drawCargoFlash(): void {
    const flash = this.colorFlash;
    if (!flash) return;
    flash.art.clear();
    flash.drawnAlpha = Math.round(flash.fade.alpha);
    if (!flash.cells.size || flash.drawnAlpha <= 0) return;
    // Graphics preview batches keep their vertex color until rebuilt; node opacity alone snaps at zero.
    flash.art.fillColor = new Color(255, 255, 255, flash.drawnAlpha);
    for (const id of flash.cells) {
      const cell = this.cellNodes.get(id);
      const box = cell?.getComponent(UITransform);
      if (!cell?.activeInHierarchy || !box) continue;
      const width = box.width * cell.scale.x, height = box.height * cell.scale.y;
      flash.art.roundRect(cell.position.x - width / 2, cell.position.y - height / 2, width, height, Math.min(4, width / 6, height / 6));
    }
    flash.art.fill();
  }

  /** 棋盘格清除缩放动画后回收节点。 */
  public async clearCell(cellId: string, pickup = false): Promise<void> {
    const cell = this.cellNodes.get(cellId);
    if (!cell?.parent || this.clearingCells.has(cellId)) return;
    this.clearingCells.add(cellId);
    const generation = this.visualGeneration;
    if (this.colorFlash?.cells.delete(cellId) && this.colorFlash.drawnAlpha > 0) this.drawCargoFlash();
    await this.wait(tween(cell)
        .to(0.07, { scale: pickup ? new Vec3(1.16, 0.76, 1) : new Vec3(1.22, 1.22, 1) })
        .to(0.09, { scale: new Vec3(0.35, 0.35, 1) })
      , () => {
        if (generation !== this.visualGeneration || this.cellNodes.get(cellId) !== cell) return;
        this.clearingCells.delete(cellId); this.cellNodes.delete(cellId); this.cellPool.put(cell);
      }
    );
  }

  /** The raised token seat, shared by the incoming block, workers and departing visuals. */
  public getSlotWorldPosition(index: number): Readonly<Vec3> {
    return this.slotNodes[index]?.getComponent(UITransform)?.convertToWorldSpaceAR(new Vec3(0, SLOT_TOKEN_SEAT_Y, 0)) ?? Vec3.ZERO;
  }

  /** 当前棋盘几何；未 reset 时为 null。 */
  public get geometry(): BoardGeometry | null {
    return this.geometryValue;
  }

  /** 活跃棋盘/数字组/槽位节点计数。 */
  public get pooledCount(): number {
    return this.cellNodes.size + this.stackNodes.size + this.slotNodes.length;
  }

  /** 创建棋盘格节点并设置暴露高亮。 */
  private *buildCells(readModel: ColonyReadModel): Generator<void> {
    const grid = this.mosaic?.grid;
    const geometry = deriveBoardGeometry(readModel.snapshot.board, this.squareTile ? this.squareSpan : undefined,
      grid && { rows: grid.length, columns: grid[0]!.length, aspect: MOSAIC_ASPECT });
    this.geometryValue = geometry;
    const cellSize = geometry.cellSize;
    // Leave one display pixel between plain faces, but let the authored bead shape supply its own edge.
    const gap = this.squareTile && !this.mosaicFrames ? Math.min(this.squarePixel, cellSize / 4) : 0;
    const faceSize = cellSize - gap;
    const faceWidth = (geometry.cellWidth ?? cellSize) - gap;
    this.mosaicPieces.clear();
    for (const cell of readModel.snapshot.board) {
      const { x, y } = geometry.toPosition(cell.row, cell.column);
      const node = this.factory.acquire(this.cellPool, cell.id, x, y, faceWidth, faceSize, this.boardRoot);
      if (this.mosaic && this.mosaicFrames) {
        const index = this.mosaic.tiles[this.mosaic.grid[cell.row]![cell.column]!]!.index;
        this.mosaicPieces.set(cell.id, this.mosaicFrames.piece(Math.floor(index / MOSAIC_ATLAS_SIDE), index % MOSAIC_ATLAS_SIDE));
      }
      const puzzleFrame = this.pieceForCell(cell.id);
      if (this.puzzle && !puzzleFrame) throw new Error(`Puzzle image has no cell ${cell.id}`);
      const color = this.mosaic && puzzleFrame ? Color.WHITE : this.stockColor(cell.color);
      this.factory.token(node, this.produce
        ? new Color(Math.round(166 + color.r * 0.35), Math.round(166 + color.g * 0.35), Math.round(166 + color.b * 0.35))
        : color, puzzleFrame ?? this.squareTile ?? this.cellFrame);
      let keyBadge = node.getChildByName('KeyBadge');
      if (cell.keyId && !keyBadge) { keyBadge = this.factory.label('钥', node, cellSize, cellSize, Math.max(12, Math.min(20, cellSize * 0.65)), Color.WHITE).node; keyBadge.name = 'KeyBadge'; }
      if (keyBadge) keyBadge.active = Boolean(cell.keyId);
      let picture = node.getChildByName('ProducePicture');
      if (this.produce) {
        if (!picture) {
          picture = new Node('ProducePicture');
          picture.layer = node.layer;
          picture.setParent(node);
          picture.addComponent(UITransform);
          picture.addComponent(Sprite);
        }
        picture.active = true;
        picture.getComponent(UITransform)!.setContentSize(cellSize, cellSize);
        this.factory.token(picture, Color.WHITE, this.produce.piece(cell.row, cell.column));
      } else if (picture) picture.active = false;
      if (keyBadge) keyBadge.setSiblingIndex(node.children.length - 1);
      this.cellNodes.set(cell.id, node);
      yield;
    }
  }

  /** 激活 Prefab 序列化的固定槽位锚点。 */
  private createSlots(count: number): void {
    // Keep regular and in-flight slot anchors still when the last outline unlocks.
    if (this.fixedSlots.length === 7 && !this.slotLayoutCount) this.slotLayoutCount = count + 1;
    const layout = this.slotLayoutCount;
    this.fixedSlots.forEach((slot, index) => {
      slot.active = index < count;
      if (layout && index < layout) {
        const pitch = layout === 7 ? 100 : 112;
        slot.setPosition((index - (layout - 1) / 2) * pitch, slot.position.y, 0);
      }
    });
    for (let index = 0; index < count; index += 1) {
      const slot = this.fixedSlots[index];
      if (!slot) throw new Error(`Slot Prefab is missing serialized slot ${index + 1}`);
      slot.name = `HoldingSlot${index + 1}`;
      slot.active = true;
      slot.setParent(this.slotRoot);
      if (!layout) {
        const squareX = count === 5 ? [-228, -114, 0, 114, 228] : [-280, -168, -56, 56, 168, 280];
        slot.setPosition(this.stackTile ? squareX[index]! : this.originalSlotX[index]!, slot.position.y, 0);
      }
      slot.setScale(Vec3.ONE);
      this.slotNodes.push(slot);
    }
    this.renderSlots();
  }

  /** 创建可点击数字组并绑定选取回调。 */
  private createStacks(readModel: ColonyReadModel): void {
    const stacks = [...readModel.snapshot.stacks].sort((left, right) => right.depth - left.depth);
    const heads = stackPileHeads(stacks);
    for (const stack of stacks) {
      const position = stackPilePosition(stack, stacks, heads, readModel.snapshot.queueColumns);
      this.mountStack(stack, position.x, position.y);
    }
    for (const stack of [...stacks].sort((a, b) => a.pile - b.pile || a.depth - b.depth)) if (stack.linkId) {
      const group = this.linkedStacks.get(stack.linkId) ?? [];
      group.push(stack.id);
      this.linkedStacks.set(stack.linkId, group);
    }
    if (this.linkedStacks.size) {
      const links = new Node('QueueMetalLinks'); links.parent = this.stackRoot; links.layer = this.stackRoot.layer;
      links.addComponent(UITransform);
      this.linkArt = links.addComponent(Graphics);
    }
    this.bindQueueScroll(stacks);
    this.renderStacks(readModel);
  }

  private mountStack(stack: ColonyReadModel['snapshot']['stacks'][number], x: number, y: number): Node {
    const node = this.factory.acquire(
      this.stackPool, `stack-${stack.id}`, x, y,
      this.stackTile ? 100 : 82, this.stackTile ? 100 : 94, this.stackRoot,
    );
    this.factory.token(node, this.stockColor(stack.color), this.stackTile ?? this.stackFrame);
    this.factory.bindButton(node, this, () => {
      if (!this.queueInputAllowed() || this.cancelBottomEntrance || Date.now() < this.suppressQueueClickUntil || this.moving.has(stack.id)) return;
      const current = this.latestReadModel?.snapshot.stacks.find(value => value.id === stack.id);
      if (!current || current.selected) return;
      // The command boundary explains locked, covered and capacity refusals.
      this.selectStack(stack.id);
    });
    const label = node.getChildByName('StackCountLabel')?.getComponent(Label)
      ?? this.factory.label(String(stack.count), node, 82, 38, 31, Color.WHITE);
    label.node.name = 'StackCountLabel';
    label.node.setPosition(this.stackTile ? -3 : 0, this.stackTile ? 5 : 0);
    label.overflow = Label.Overflow.SHRINK;
    this.styleCount(label, stack.color, 34);
    label.string = stack.mystery && !stack.revealed ? '?' : String(stack.count);
    if (this.stackChain && !node.getChildByName('UnlockHint')) {
      const hint = new Node('UnlockHint'); hint.layer = node.layer; hint.parent = node;
      // Keep the covered-state chain out of the count's central text band.
      hint.setPosition(0, -34, 0);
      hint.addComponent(UITransform).setContentSize(27, 27);
      this.factory.token(hint, Color.WHITE, this.stackChain);
    }
    let lockBadge = node.getChildByName('LockBadge');
    if (!lockBadge && stack.locked) {
      const marker = this.factory.label('锁', node, 24, 24, 17, Color.WHITE);
      marker.enableOutline = true;
      marker.outlineColor = new Color('#3B2A22');
      marker.outlineWidth = 2;
      lockBadge = marker.node; lockBadge.name = 'LockBadge'; lockBadge.setPosition(32, 32, 0);
    }
    if (lockBadge) lockBadge.active = Boolean(stack.locked);
    label.node.setSiblingIndex(node.children.length - 1);
    this.stackNodes.set(stack.id, node);
    return node;
  }

  private bindQueueScroll(stacks: ColonyReadModel['snapshot']['stacks']): void {
    this.queueOffset = 0;
    this.queueMaxOffset = Math.max(0, Math.max(0, ...stacks.map(stack => stack.depth)) * 104 - 100);
    this.stackRoot.targetOff(this);
    this.stackRoot.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
      if (!this.queueInputAllowed() || this.cancelBottomEntrance) return;
      this.queueTouchY = event.getUILocation().y;
      this.queueDragged = false;
    }, this);
    this.stackRoot.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => {
      if (!this.queueInputAllowed() || this.cancelBottomEntrance) return;
      const y = event.getUILocation().y;
      const delta = y - this.queueTouchY;
      this.queueTouchY = y;
      if (Math.abs(delta) > 1) this.queueDragged = true;
      this.queueOffset = Math.max(0, Math.min(this.queueMaxOffset, this.queueOffset + delta));
      const current = this.latestReadModel;
      this.stopQueueReflow();
      if (current) this.renderStacks(current);
    }, this);
    const end = (): void => {
      if (this.queueDragged) this.suppressQueueClickUntil = Date.now() + 180;
      this.queueDragged = false;
    };
    this.stackRoot.on(Node.EventType.TOUCH_END, end, this);
    this.stackRoot.on(Node.EventType.TOUCH_CANCEL, end, this);
  }

  /** 按 displaySlots 绘制槽内色块与剩余计数。 */
  private renderSlots(): void {
    this.slotNodes.forEach((node, index) => {
      const occupant = this.displaySlots[index];
      const cached = this.slotTokens[index];
      const frame = this.stackTile ?? this.stackFrame;
      const hasUnits = occupant && occupant.remaining > 0;
      if (hasUnits && cached?.node.isValid && cached.label.isValid && cached.node.parent === node && cached.node.active
        && cached.stackId === occupant.stackId && cached.color === occupant.color && cached.frame === frame) {
        if (cached.remaining !== occupant.remaining) {
          // The dispatch pulse already animates this block. Update its one label without a stencil clip.
          cached.label.string = String(occupant.remaining);
          cached.remaining = occupant.remaining;
        }
        return;
      }
      for (const child of [...node.children]) { this.dispatchPulses.delete(child); this.slotTokenPool.put(child); }
      this.slotTokens[index] = null;
      if (!hasUnits) return;
      const token = this.factory.acquire(this.slotTokenPool, `slot-token-${index}`, 0, SLOT_TOKEN_SEAT_Y, SLOT_TOKEN_DIAMETER, SLOT_TOKEN_DIAMETER, node);
      this.factory.token(token, this.stockColor(occupant.color), frame);
      const count = String(occupant.remaining);
      const label = token.getChildByName('SlotCountLabel')?.getComponent(Label)
        ?? this.factory.label(count, token, 76, 34, 28, Color.WHITE);
      label.node.name = 'SlotCountLabel';
      label.node.setPosition(this.stackTile ? -2 : 0, this.stackTile ? 4 : 0);
      label.node.active = true;
      this.styleCount(label, occupant.color, 30);
      if (label.string !== count) label.string = count;
      this.slotTokens[index] = { node: token, label, stackId: occupant.stackId, color: occupant.color, remaining: occupant.remaining, frame };
    });
    if (this.parkedStack) this.positionParkedStack(this.parkedStack.root);
  }

  /** A read-only shelf above the rack, never a slot child or a dispatch origin. */
  private renderParkedStack(occupant?: SlotStackState): void {
    if (!occupant || occupant.remaining <= 0) {
      if (this.parkedStack?.root.isValid) {
        this.parkedStack.root.active = false;
        this.parkedStack.root.destroy();
      }
      this.parkedStack = null;
      return;
    }
    if (!this.parkedStack) {
      if (!this.slotNodes.length) return;
      const root = new Node('ReserveTrayStack');
      root.layer = this.slotRoot.layer;
      root.parent = this.slotRoot;
      root.addComponent(UITransform);
      const shelf = root.addComponent(Graphics);
      shelf.fillColor = new Color('#765541'); shelf.roundRect(-33, -33, 66, 16, 6); shelf.fill();
      shelf.fillColor = new Color('#E5B473'); shelf.roundRect(-31, -28, 62, 10, 4); shelf.fill();
      const token = new Node('ParkedToken'); token.layer = root.layer; token.parent = root;
      token.addComponent(UITransform).setContentSize(SLOT_TOKEN_DIAMETER, SLOT_TOKEN_DIAMETER);
      token.setScale(.7, .7, 1);
      const label = this.factory.label('', token, 76, 34, 28, Color.WHITE);
      label.node.name = 'ParkedCount';
      label.node.setPosition(this.stackTile ? -2 : 0, this.stackTile ? 4 : 0);
      this.parkedStack = { root, token, label, color: null, remaining: -1 };
      this.positionParkedStack(root);
    }
    const display = this.parkedStack;
    if (display.color !== occupant.color) {
      this.factory.token(display.token, this.stockColor(occupant.color), this.stackTile ?? this.stackFrame);
      this.styleCount(display.label, occupant.color, 30);
      display.color = occupant.color;
    }
    if (display.remaining !== occupant.remaining) {
      RollingNumber.write(display.label, occupant.remaining, { snap: true });
      display.remaining = occupant.remaining;
    }
  }

  private positionParkedStack(root: Node): void {
    // If the rack is full, keep showing the cargo at its last position until a slot opens.
    const index = this.slotNodes.findIndex((_, i) => this.displaySlots[i] === null);
    const anchor = this.slotNodes[index];
    if (!anchor) return;
    const { x, y, z } = anchor.position;
    if (root.position.x !== x - 26 || root.position.y !== y + 84 || root.position.z !== z) {
      root.setPosition(x - 26, y + 84, z);
    }
  }

  private styleCount(label: Label, color: GameColor | null, size: number): void {
    const font = this.countFont;
    if (font) {
      if (label.font !== font) label.font = font;
      label.fontSize = size;
      label.lineHeight = size * 1.125;
      label.enableWrapText = false;
      label.color = Color.WHITE;
    } else {
      label.color = color && ['white', 'cream', 'yellow', 'gold', 'orange', 'citrus'].includes(color) ? new Color('#493F53') : Color.WHITE;
    }
  }

  private stopQueueReflow(): void {
    if (this.queueReflow) Tween.stopAllByTarget(this.queueReflow);
    this.queueReflow = null;
  }

  /** 按可取状态刷新数字组可交互与外观。 */
  private renderStacks(readModel: ColonyReadModel, animateReflow = false): void {
    if (animateReflow) this.stopQueueReflow();
    const moves: { node: Node; from: Vec3; to: Vec3 }[] = [];
    this.latestReadModel = readModel;
    const stacks = new Map(readModel.snapshot.stacks.map((stack) => [stack.id, stack]));
    const heads = stackPileHeads(readModel.snapshot.stacks);
    for (const [stackId, node] of this.stackNodes) {
      const stack = stacks.get(stackId);
      if (!stack) continue;
      if (this.moving.has(stackId)) {
        const button = node.getComponent(Button);
        if (button) button.interactable = false;
        continue;
      }
      if (stack.selected) {
        if (node.active) node.active = false;
        continue;
      }
      const position = stackPilePosition(stack, readModel.snapshot.stacks, heads, readModel.snapshot.queueColumns);
      const y = position.y + this.queueOffset;
      const visible = this.stackTile ? y >= -260 && y <= 64 : y >= -112 && y <= 112;
      const wasVisible = node.active;
      if (wasVisible !== visible) node.active = visible;
      const target = new Vec3(position.x, y, 0);
      // Newly revealed rows start inside the lane, not at their offscreen position behind the dock.
      if (animateReflow && visible && wasVisible && Vec3.distance(node.position, target) > 1) {
        moves.push({ node, from: new Vec3(node.position.x, node.position.y, node.position.z), to: target });
      } else if (!this.queueReflow) {
        node.setPosition(target);
      }
      const label = node.getChildByName('StackCountLabel')?.getComponent(Label);
      if (label) {
        if (!this.countFont) this.styleCount(label, stack.mystery && !stack.revealed ? null : stack.color, 34);
        const count = stack.mystery && !stack.revealed ? '?' : String(stack.count);
        if (label.string !== count) label.string = count;
      }
      const button = node.getComponent(Button);
      const enabled = stack.accessible && !this.moving.has(stackId);
      if (button) button.interactable = true;
      const sprite = node.getComponent(Sprite);
      const color = stack.mystery && !stack.revealed ? new Color('#6D777A') : this.stockColor(stack.color);
      if (sprite) sprite.color = color;
      const lockBadge = node.getChildByName('LockBadge');
      if (lockBadge) lockBadge.active = Boolean(stack.locked);
      const hint = node.getChildByName('UnlockHint');
      if (hint) hint.active = Boolean(this.stackTile && !enabled);
    }
    this.drawLinks();
    this.drawSwapTargets();
    if (!moves.length) return;
    const clock = this.queueReflow = { time: 0 };
    const update = (): void => {
      if (this.queueReflow !== clock) return;
      for (const { node, from, to } of moves) {
        node.setPosition(from.x + (to.x - from.x) * clock.time, from.y + (to.y - from.y) * clock.time, 0);
      }
      this.drawLinks();
      this.drawSwapTargets();
    };
    tween(clock).to(0.26, { time: 1 }, { easing: 'quadOut', onUpdate: update }).call(() => {
      if (this.queueReflow !== clock) return;
      update();
      this.queueReflow = null;
    }).start();
  }

  /** Join the facing sides on their centerline; keep the numbers and corner lock marks clear. */
  private drawLinks(): void {
    const art = this.linkArt;
    const read = this.latestReadModel;
    if (!art?.isValid || !read) return;
    art.clear();
    for (const group of this.linkedStacks.values()) for (let i = 1; i < group.length; i++) {
      const a = this.stackNodes.get(group[i - 1]!), b = this.stackNodes.get(group[i]!);
      if (!a?.active || !b?.active || this.moving.has(group[i - 1]!) || this.moving.has(group[i]!)) continue;
      if (read.snapshot.stacks.some(stack => (stack.id === group[i - 1] || stack.id === group[i]) && stack.selected)) continue;
      const dx = b.position.x - a.position.x, dy = b.position.y - a.position.y, span = Math.hypot(dx, dy);
      if (span < 45) continue;
      const ux = dx / span, uy = dy / span;
      const inset = Math.min(29, span * 0.37);
      const ax = a.position.x + ux * inset, ay = a.position.y + uy * inset;
      const reach = span - 2 * inset;
      const links = Math.max(2, Math.round(reach / 15));
      for (const distance of [0, reach]) {
        art.fillColor = new Color('#513A32'); art.circle(ax + ux * distance, ay + uy * distance, 7); art.fill();
        art.fillColor = new Color('#E5C48D'); art.circle(ax + ux * distance, ay + uy * distance + 1, 4); art.fill();
      }
      for (const [color, width] of [[new Color('#38291F'), 7.7], [new Color('#FFE2A9'), 4.2]] as const) {
        art.strokeColor = color; art.lineWidth = width;
        for (let j = 0; j < links; j++) {
          const x = ax + ux * reach * (j + 0.5) / links, y = ay + uy * reach * (j + 0.5) / links;
          for (let k = 0; k <= 16; k++) {
            const angle = k * Math.PI / 8, along = (reach / links / 2 + 3) * Math.cos(angle), across = (j % 2 ? 2.5 : 4.7) * Math.sin(angle);
            const px = x + ux * along - uy * across, py = y + uy * along + ux * across;
            if (k === 0) art.moveTo(px, py); else art.lineTo(px, py);
          }
          art.close();
        }
        art.stroke();
      }
    }
  }

  /** 放大高亮当前暴露格。 */
  private renderExposure(readModel: ColonyReadModel): void {
    // Mosaic edges already bleed into their neighbors; don't swell the exposed faces.
    if (this.squareTile) return;
    const exposed = new Set(readModel.snapshot.exposedCellIds);
    for (const [cellId, node] of this.cellNodes) {
      const scale = exposed.has(cellId) ? 1.08 : 1;
      if (node.scale.x !== scale || node.scale.y !== scale) node.setScale(scale, scale, 1);
    }
  }

  /** 抬高槽位飞行动画的整层与选中块，确保它盖在棋盘和蚂蚁上方。 */
  private raiseStackFlight(stack: Node): void {
    const parent = this.stackRoot.parent;
    if (parent) {
      if (this.stackRootOriginalSiblingIndex === null) this.stackRootOriginalSiblingIndex = this.stackRoot.getSiblingIndex();
      this.stackRoot.setSiblingIndex(parent.children.length - 1);
    }
    stack.setSiblingIndex(this.stackRoot.children.length - 1);
    this.movingStackAnimations += 1;
  }

  private finishStackFlight(): void {
    this.movingStackAnimations = Math.max(0, this.movingStackAnimations - 1);
    if (this.movingStackAnimations !== 0 || this.stackRootOriginalSiblingIndex === null) return;
    const parent = this.stackRoot.parent;
    if (parent) this.stackRoot.setSiblingIndex(Math.min(this.stackRootOriginalSiblingIndex, parent.children.length - 1));
    this.stackRootOriginalSiblingIndex = null;
  }
}
