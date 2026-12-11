import { Color, Node, Sprite, SpriteFrame, tween, Tween, UIOpacity, UITransform, Vec3 } from 'cc';
import type { GameColor, RoutePoint } from '../gameModel';
import { transportWaypoints } from '../application/boardRoute';
import { MAX_VISIBLE_WORKERS, SLOT_ANT_MOUTH_Y } from '../application/transportCadence';
import { colonyColor } from './colonyColors';
import type { BoardGeometry } from './boardGeometry';
import type { TransportFeedback } from './transportFeedback';
import type { TransportMode } from '../application/levelPresentationConfig';
import { transportOrigin } from './delivery/transportOrigins';

const BACKGROUND_HOLE_Y = -218;

/** 蚂蚁搬运过程的可观测计数。 */
export interface TransportEvidence {
  movementScale: number;
  boostMultiplier: number;
  movingWorkers: number;
  outboundCrawls: number;
  returnsToHole: number;
  activeWorkers: number;
  maxConcurrentColors: number;
  spawnedByColor: Partial<Record<GameColor, number>>;
}

/** 蚂蚁搬运动画：沿路线爬行、清除格子、携货返回洞口。 */
export class TransportPresentation {
  private disposed = false;
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.reset();
    this.parking?.destroy();
    this.parking = null;
    this.idle.length = 0;
  }
  private parking: Node | null = null;
  private readonly idle: Node[] = [];
  private readonly active = new Set<Node>();
  private readonly activeByColor: Partial<Record<GameColor, number>> = {};
  private evidenceValue: TransportEvidence = this.emptyEvidence();
  private geometry: BoardGeometry | null = null;
  private resolveCargoFrame: ((cellId: string) => SpriteFrame | null) | null = null;
  private squareTile: SpriteFrame | null = null;
  private movementScale = 1;
  private boostMultiplier: 1 | 1.5 | 2 | 3 = 1;
  private feedback: TransportFeedback | null = null;
  private readonly movementTweens = new Set<Tween<Node>>();
  private readonly waits = new Set<() => void>();
  private outbound = 0;
  private epoch = 0;

  public constructor(
    private readonly root: Node,
    private readonly boardRoot: Node,
    private readonly antFrame: SpriteFrame | null,
    private readonly cellFrame: SpriteFrame,
    private readonly headings: readonly (SpriteFrame | null)[] = [],
    private readonly originMode: TransportMode = 'slot-origin',
  ) {}

  /** Allocate the bounded transport run before the board consumes the shared UI buffers. */
  public prepareWorkers(): void {
    if (this.disposed || this.parking) return;
    this.makeParking();
    for (let i = 0; i < MAX_VISIBLE_WORKERS; i++) this.idle.push(this.makeWorker());
  }

  public configureMovement(mode: 'main' | 'daily', level: number): void {
    this.movementScale = mode === 'main' && level === 1 ? 1 : 1.6;
  }
  public setSpeedMultiplier(multiplier: 1 | 1.5 | 2 | 3): void {
    if (this.boostMultiplier === multiplier) return;
    this.boostMultiplier = multiplier;
    for (const movement of this.movementTweens) movement.timeScale(multiplier);
  }
  public get pendingPickups(): number { return this.outbound; }
  public setFeedback(feedback: TransportFeedback): void { this.feedback?.dispose(); this.feedback = feedback; }
  public get hasDeliveryExit(): boolean { return this.feedback?.hasExit ?? false; }
  public finishDelivery(): Promise<void> { return this.feedback?.finish() ?? Promise.resolve(); }

  /** Use the board's cached slice for each MOVE cellId; null keeps the plain cargo token. */
  private stockColor = colonyColor;
  public setPuzzle(resolveCellFrame: ((cellId: string) => SpriteFrame | null) | null, stockColor = colonyColor): void {
    this.resolveCargoFrame = resolveCellFrame;
    this.stockColor = stockColor;
  }

  public setSquareTile(frame: SpriteFrame): void {
    this.resolveCargoFrame = null;
    this.stockColor = colonyColor;
    this.squareTile = frame;
  }

  /** 停止动画并回收全部 worker/cargo。 */
  public reset(): void {
    this.epoch++;
    this.feedback?.dispose(); this.feedback = null;
    this.movementTweens.clear();
    this.outbound = 0;
    this.boostMultiplier = 1;
    this.evidenceValue = this.emptyEvidence();
    for (const color of Object.keys(this.activeByColor) as GameColor[]) delete this.activeByColor[color];
    for (const worker of this.active) this.recycleWorker(worker);
    this.geometry = null;
    for (const finish of [...this.waits]) finish();
  }

  /** 绑定棋盘几何，用于路线坐标换算。 */
  public setBoardGeometry(geometry: BoardGeometry): void {
    this.geometry = geometry;
  }

  /** 记录本轮派发的出生颜色（证据用）。 */
  public recordSpawn(colors: ReadonlySet<GameColor>): void {
    for (const color of colors) {
      this.evidenceValue.spawnedByColor[color] = (this.evidenceValue.spawnedByColor[color] ?? 0) + 1;
    }
  }

  /** 播放单只蚂蚁：出洞→目标格→回洞，并回调清除/完成。 */
  public async animate(
    color: GameColor,
    cellId: string,
    slotWorldPosition: Readonly<Vec3>,
    route: readonly RoutePoint[],
    generationCurrent: () => boolean,
    clearCell: (cellId: string) => Promise<void>,
    complete: (cellId: string) => readonly RoutePoint[] | void,
    onDispatch?: (cellId: string) => void,
  ): Promise<void> {
    const geometry = this.geometry;
    if (this.disposed || !geometry || !route.length || !generationCurrent()) return;
    const slotPosition = this.root.getComponent(UITransform)?.convertToNodeSpaceAR(slotWorldPosition) ?? Vec3.ZERO;
    const positionOnBoard = (point: RoutePoint): Vec3 => {
      const position = geometry.toPosition(point.row, point.column);
      return this.boardToTransport(new Vec3(position.x, position.y, 0));
    };
    const positions = transportWaypoints(route, geometry.maxRow, false).map(positionOnBoard);
    const targetPosition = positions.at(-1)!;
    const journey = transportOrigin(this.originMode).plan(new Vec3(slotPosition.x, slotPosition.y + SLOT_ANT_MOUTH_Y, 0), targetPosition, positions);
    const worker = this.idle.pop() ?? this.makeWorker();
    worker.name = `ant-${color}`;
    worker.setPosition(journey.start);
    worker.setRotationFromEuler(0, 0, 0);
    worker.getComponent(UIOpacity)!.opacity = 255;
    const sprite = worker.getComponent(Sprite)!;
    sprite.color = this.stockColor(color);
    sprite.spriteFrame = this.headings[2] ?? this.antFrame;
    worker.parent = this.root;
    this.active.add(worker);
    const cargo = worker.getChildByName('carried-food')!;
    this.workerStarted(color);
    this.outbound++;
    onDispatch?.(cellId);

    const epoch = this.epoch;
    const current = (): boolean => epoch === this.epoch && generationCurrent() && worker.isValid;
    await this.move(worker, journey.route.slice(0, 1), 280);
    if (!current()) return;
    await this.move(worker, journey.route.slice(1), 360);
    if (!current()) return;
    this.evidenceValue.outboundCrawls += 1;
    if (this.feedback) {
      const target = this.root.getComponent(UITransform)?.convertToWorldSpaceAR(positions.at(-1)!) ?? positions.at(-1)!;
      this.feedback.pickup(target, color, geometry.cellSize);
    }
    await clearCell(cellId);
    if (!current()) return;
    this.outbound--;
    const returnRoute = complete(cellId);
    if (!current()) return;
    this.showCargo(cargo, color, cellId);
    // Keep the first legal exit column even on padded boards; the next leg goes straight to the receiver.
    const inbound = transportWaypoints(returnRoute?.length ? returnRoute : [...route].reverse(), geometry.maxRow, true);
    await this.move(worker, inbound.slice(1).map(positionOnBoard), 330);
    if (!current()) return;
    if (this.feedback && !await this.feedback.admit()) return;
    if (!current()) return;
    const mouth = this.feedback?.mouth;
    const space = this.root.getComponent(UITransform);
    const drop = mouth ? space?.convertToNodeSpaceAR(mouth) : null;
    const approach = this.feedback?.approach;
    const exit = this.feedback?.workerExit;
    const stop = (approach && space?.convertToNodeSpaceAR(approach)) || (drop ? new Vec3(drop.x, drop.y + 20, 0) : new Vec3(0, BACKGROUND_HOLE_Y, 0));
    await this.move(worker, [stop], 330);
    if (!current()) return;
    if (mouth) {
      const target = worker.getComponent(UITransform)?.convertToNodeSpaceAR(mouth);
      if (target) tween(cargo).to(0.10, { position: target, scale: new Vec3(0.22, 0.22, 1) }, { easing: 'quadIn' }).start();
    }
    if (exit && space) {
      const final = space.convertToNodeSpaceAR(exit);
      // Fade and retire at the same time; the cargo's authored endpoint stays on the receiver.
      await Promise.all([this.move(worker, [final], 310), this.fade(worker, Boolean(mouth))]);
    } else await this.fade(worker, Boolean(mouth));
    if (!current()) return;
    if (mouth) this.feedback?.received(color);
    this.evidenceValue.returnsToHole += 1;
    this.workerFinished(color);
    this.recycleWorker(worker);
  }

  /** 当前搬运证据快照。 */
  public get evidence(): Readonly<TransportEvidence> {
    return {
      ...this.evidenceValue,
      movementScale: this.movementScale,
      boostMultiplier: this.boostMultiplier,
      movingWorkers: this.movementTweens.size,
      spawnedByColor: { ...this.evidenceValue.spawnedByColor },
    };
  }

  /** 运输根下活跃节点数。 */
  public get pooledCount(): number {
    return this.active.size;
  }

  /** 工人开始：更新并发颜色证据。 */
  private workerStarted(color: GameColor): void {
    this.evidenceValue.activeWorkers += 1;
    this.activeByColor[color] = (this.activeByColor[color] ?? 0) + 1;
    const activeColors = Object.values(this.activeByColor).filter((count) => (count ?? 0) > 0).length;
    this.evidenceValue.maxConcurrentColors = Math.max(this.evidenceValue.maxConcurrentColors, activeColors);
  }

  /** 工人结束：回退活跃计数。 */
  private workerFinished(color: GameColor): void {
    this.evidenceValue.activeWorkers = Math.max(0, this.evidenceValue.activeWorkers - 1);
    this.activeByColor[color] = Math.max(0, (this.activeByColor[color] ?? 1) - 1);
  }

  private makeParking(): Node {
    if (this.parking) return this.parking;
    const node = new Node('TransportParking');
    node.layer = this.root.layer;
    node.addComponent(UITransform);
    node.addComponent(UIOpacity).opacity = 0;
    node.parent = this.root;
    return this.parking = node;
  }

  /** Keep both renderers enabled during reuse. Disabling a Sprite would release its
   * vertex range; the zero-opacity parking branch instead skips draw submission. */
  private makeWorker(): Node {
    const worker = new Node('ant-worker');
    worker.layer = this.root.layer;
    worker.addComponent(UITransform).setContentSize(this.headings[0] ? 53 : 34, 51);
    worker.addComponent(UIOpacity);
    const sprite = worker.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.trim = !this.headings[0];
    sprite.spriteFrame = this.headings[2] ?? this.antFrame;
    worker.parent = this.makeParking();
    const cargo = new Node('carried-food');
    cargo.layer = worker.layer;
    cargo.addComponent(UITransform);
    cargo.addComponent(UIOpacity).opacity = 0;
    const carried = cargo.addComponent(Sprite);
    carried.sizeMode = Sprite.SizeMode.CUSTOM;
    carried.spriteFrame = this.squareTile ?? this.cellFrame;
    cargo.parent = worker;
    return worker;
  }

  private showCargo(cargo: Node, color: GameColor, cellId: string): void {
    const size = this.geometry?.cellSize ?? 28;
    cargo.getComponent(UITransform)!.setContentSize(this.geometry?.cellWidth ?? size, size);
    const picture = this.resolveCargoFrame?.(cellId);
    const hasHeadings = Boolean(this.headings[0]);
    cargo.setPosition(0, size * (hasHeadings ? 0.36 : 0.65), 0);
    cargo.setScale(hasHeadings ? 0.78 : 1, hasHeadings ? 0.78 : 1, 1);
    const sprite = cargo.getComponent(Sprite)!;
    sprite.color = picture ? Color.WHITE : this.stockColor(color);
    sprite.spriteFrame = picture ?? this.squareTile ?? this.cellFrame;
    cargo.getComponent(UIOpacity)!.opacity = 255;
  }

  private recycleWorker(worker: Node): void {
    this.active.delete(worker);
    Tween.stopAllByTarget(worker);
    const opacity = worker.getComponent(UIOpacity)!;
    Tween.stopAllByTarget(opacity);
    const cargo = worker.getChildByName('carried-food')!;
    Tween.stopAllByTarget(cargo);
    cargo.getComponent(UIOpacity)!.opacity = 0;
    worker.parent = this.parking;
    this.idle.push(worker);
  }

  /** 棋盘本地坐标转换到运输根本地坐标。 */
  private boardToTransport(position: Vec3): Vec3 {
    const world = this.boardRoot.getComponent(UITransform)?.convertToWorldSpaceAR(position) ?? position;
    return this.root.getComponent(UITransform)?.convertToNodeSpaceAR(world) ?? position;
  }

  /** 按速度沿点列移动并朝向目标。 */
  private async move(worker: Node, points: readonly Readonly<Vec3>[], speed: number): Promise<void> {
    const epoch = this.epoch;
    for (const point of points) {
      if (epoch !== this.epoch) return;
      const distance = Vec3.distance(worker.position, point);
      if (distance < 1) continue;
      const angle = Math.atan2(point.y - worker.position.y, point.x - worker.position.x) * 180 / Math.PI;
      const heading = this.headings[(Math.round(angle / 45) + 8) % 8];
      if (heading) {
        const sprite = worker.getComponent(Sprite);
        if (sprite) sprite.spriteFrame = heading;
      } else worker.setRotationFromEuler(0, 0, angle - 90);
      await new Promise<void>((resolve) => {
        const finish = (): void => { this.waits.delete(finish); this.movementTweens.delete(movement); resolve(); };
        const movement = tween(worker).to(Math.max(0.07, distance / speed) / this.movementScale, { position: point }).call(() => {
          finish();
        });
        this.waits.add(finish);
        this.movementTweens.add(movement);
        movement.timeScale(this.boostMultiplier).start();
      });
    }
  }

  /** 回洞后淡出蚂蚁。 */
  private async fade(worker: Node, unloading: boolean): Promise<void> {
    const opacity = worker.getComponent(UIOpacity) ?? worker.addComponent(UIOpacity);
    await new Promise<void>((resolve) => {
      const finish = (): void => { this.waits.delete(finish); resolve(); };
      this.waits.add(finish);
      const fade = tween(opacity);
      if (unloading) fade.delay(0.045);
      fade.to(unloading ? 0.075 : 0.12, { opacity: 0 }).call(finish).start();
    });
  }

  /** 空证据初值。 */
  private emptyEvidence(): TransportEvidence {
    return {
      movementScale: 1,
      boostMultiplier: 1,
      movingWorkers: 0,
      outboundCrawls: 0,
      returnsToHole: 0,
      activeWorkers: 0,
      maxConcurrentColors: 0,
      spawnedByColor: {},
    };
  }
}
