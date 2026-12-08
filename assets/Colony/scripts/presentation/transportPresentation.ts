import { Color, Node, Sprite, SpriteFrame, tween, Tween, UIOpacity, UITransform, Vec3 } from 'cc';
import type { GameColor, RoutePoint } from '../gameModel';
import { transportWaypoints } from '../application/boardRoute';
import { SLOT_ANT_MOUTH_Y } from '../application/transportCadence';
import { colonyColor } from './colonyColors';
import type { BoardGeometry } from './boardGeometry';
import { NodeFactory } from './nodeFactory';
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
    this.factory.dispose();
  }
  private readonly factory = new NodeFactory();
  private readonly workerPool = this.factory.pool('ant-worker');
  private readonly cargoPool = this.factory.pool('carried-food');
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
  public setPuzzle(resolveCellFrame: ((cellId: string) => SpriteFrame | null) | null): void {
    this.resolveCargoFrame = resolveCellFrame;
    this.squareTile = null;
  }

  public setSquareTile(frame: SpriteFrame): void {
    this.resolveCargoFrame = null;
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
    for (const child of [...this.root.children]) {
      Tween.stopAllByTarget(child);
      for (const cargo of [...child.children]) this.cargoPool.put(cargo);
      this.workerPool.put(child);
    }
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
    const worker = this.factory.acquire(this.workerPool, `ant-${color}`, journey.start.x, journey.start.y,
      this.headings[0] ? 53 : 34, 51, this.root);
    const sprite = worker.getComponent(Sprite) ?? worker.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.color = colonyColor(color);
    sprite.trim = !this.headings[0];
    sprite.spriteFrame = this.headings[2] ?? this.antFrame;
    worker.setRotationFromEuler(0, 0, 0);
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
    const cargo = this.addCargo(worker, color, cellId);
    // Trim the empty margin at the first exit. Never send the ant along it to the departure waypoint.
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
    for (const child of [...worker.children]) this.cargoPool.put(child);
    const opacity = worker.getComponent(UIOpacity);
    if (opacity) opacity.opacity = 255;
    this.workerPool.put(worker);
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
    return this.root.children.length;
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

  /** 在蚂蚁身上挂载携带食物节点。 */
  private addCargo(worker: Node, color: GameColor, cellId: string): Node {
    const size = this.geometry?.cellSize ?? 28;
    const cargo = this.factory.acquire(this.cargoPool, 'carried-food', 0, size * 0.65, size, size, worker);
    const picture = this.resolveCargoFrame?.(cellId);
    this.factory.token(cargo, picture ? Color.WHITE : colonyColor(color), this.squareTile ?? picture ?? this.cellFrame);
    if (this.headings[0]) { cargo.setPosition(0, size * 0.36, 0); cargo.setScale(0.78, 0.78, 1); }
    else cargo.setScale(Vec3.ONE);
    return cargo;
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
