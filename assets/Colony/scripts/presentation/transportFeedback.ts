import { Color, Graphics, Node, Prefab, tween, Tween, UIOpacity, UITransform, Vec3 } from 'cc';
import type { GameColor } from '../gameModel';
import type { DeliveryKind } from '../application/levelPresentationConfig';
import { colonyColor } from './colonyColors';
import { mountDeliveryStation } from './delivery/deliveryStationView';
import type { DeliveryReceiver } from './delivery/receivers';

/** Board-local pickup effects and an independently mounted, presentation-only receiver. */
export class TransportFeedback {
  private readonly spark: Node;
  private readonly sparkArt: Graphics;
  private readonly sparkOpacity: UIOpacity;
  private readonly receiver: DeliveryReceiver;
  private readonly release: () => void;
  private lastPick = -Infinity;
  private disposed = false;

  public constructor(board: Node, private readonly anchor: Node, kind: DeliveryKind, prefab?: Prefab) {
    this.spark = new Node('PickupSpark'); this.spark.layer = board.layer; this.spark.parent = board;
    this.spark.addComponent(UITransform).setContentSize(100, 100);
    this.sparkArt = this.spark.addComponent(Graphics);
    this.sparkOpacity = this.spark.addComponent(UIOpacity); this.sparkOpacity.opacity = 0;
    const station = mountDeliveryStation(anchor, prefab, kind);
    this.receiver = station.receiver; this.release = station.release;
  }
  public get hasExit(): boolean { return this.receiver.hasExit; }
  public get mouth(): Readonly<Vec3> | null { return this.receiver.mouth; }
  public get approach(): Readonly<Vec3> | null { return this.receiver.approach; }
  public get workerExit(): Readonly<Vec3> | null { return this.receiver.workerExit; }
  public enter(): Promise<void> { return this.receiver.enter(); }
  public admit(): Promise<boolean> { return this.receiver.admit(); }
  public received(color: GameColor): void { this.receiver.received(color); }
  public finish(): Promise<void> { return this.receiver.finish(); }

  /** Fit the visual anchor and the actual return point together when the middle slot is close. */
  public fitAboveSlot(slot: Node, frame: Node | null): void {
    const space = this.anchor.parent?.getComponent(UITransform);
    const slotBox = slot.getComponent(UITransform), boardBox = frame?.getComponent(UITransform);
    if (!space || !slotBox || !boardBox) return;
    const slotTop = slotBox.convertToWorldSpaceAR(new Vec3(0, Math.max(40, slotBox.height / 2), 0));
    const frameBottom = boardBox.convertToWorldSpaceAR(new Vec3(0, -boardBox.height / 2, 0));
    const lower = space.convertToNodeSpaceAR(slotTop).y + 31;
    const upper = space.convertToNodeSpaceAR(frameBottom).y - 32;
    if (upper >= lower) this.anchor.setPosition(0, Math.min(upper, Math.max(lower, this.anchor.position.y)), 0);
    else if (upper + 22 >= lower) {
      this.anchor.setPosition(0, (upper + lower) / 2, 0);
      this.anchor.setScale(0.85, 0.68, 1);
    }
  }
  public pickup(world: Vec3, color: GameColor, cellSize: number): void {
    const now = Date.now();
    if (now - this.lastPick < 105 || !this.spark.isValid) return;
    this.lastPick = now;
    this.spark.setWorldPosition(world);
    this.spark.setScale(0.78, 0.78, 1);
    const radius = Math.max(8, cellSize * 0.55);
    const g = this.sparkArt;
    g.clear(); g.lineWidth = 2; g.strokeColor = new Color('#FFEFBA');
    g.circle(0, 0, radius); g.stroke();
    g.fillColor = colonyColor(color);
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2 + Math.PI / 4;
      g.circle(Math.cos(angle) * (radius + 4), Math.sin(angle) * (radius + 4), 2.4);
    }
    g.fill();
    Tween.stopAllByTarget(this.spark); Tween.stopAllByTarget(this.sparkOpacity);
    this.sparkOpacity.opacity = 248;
    tween(this.spark).to(0.18, { scale: new Vec3(1.35, 1.35, 1) }, { easing: 'quadOut' }).start();
    tween(this.sparkOpacity).to(0.19, { opacity: 0 }).start();
  }
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.release();
    for (const target of [this.spark, this.sparkOpacity]) Tween.stopAllByTarget(target);
    if (this.spark.isValid) this.spark.destroy();
  }
}
