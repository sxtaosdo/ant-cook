import { Color, Graphics, Node, Prefab, tween, Tween, UIOpacity, UITransform, Vec3 } from 'cc';
import type { GameColor } from '../gameModel';
import type { DeliveryKind } from '../application/levelPresentationConfig';
import type { QueenCart } from '../application/supplyCatalog';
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

  public constructor(board: Node, anchor: Node, kind: DeliveryKind, prefab?: Prefab, trim: QueenCart = 'wood', private readonly stockColor = colonyColor) {
    this.spark = new Node('PickupSpark'); this.spark.layer = board.layer; this.spark.parent = board;
    this.spark.addComponent(UITransform).setContentSize(100, 100);
    this.sparkArt = this.spark.addComponent(Graphics);
    this.sparkOpacity = this.spark.addComponent(UIOpacity); this.sparkOpacity.opacity = 0;
    const station = mountDeliveryStation(anchor, prefab, kind);
    this.receiver = station.receiver; this.release = station.release;
    const cart = trim !== 'wood' && kind === 'cart' ? anchor.getChildByName('DeliveryStation')?.getChildByName('Visual') : null;
    if (cart) {
      const basket = trim === 'basket';
      const canopy = new Node(basket ? 'GreenhouseCarriage' : 'OrchardCarriage'); canopy.layer = cart.layer; canopy.parent = cart;
      canopy.addComponent(UITransform).setContentSize(120, 64);
      const g = canopy.addComponent(Graphics);
      // Open-sided produce frame: keep the freight and its existing anchors visible.
      g.strokeColor = new Color(basket ? '#9A653F' : '#466341'); g.lineWidth = 5;
      g.moveTo(-55, -14); g.lineTo(-55, 28); g.moveTo(55, -14); g.lineTo(55, 28); g.stroke();
      g.fillColor = new Color(basket ? '#995D39' : '#364E37'); g.roundRect(-68, 23, 136, 15, 7); g.fill();
      g.fillColor = new Color(basket ? '#E7BA79' : '#92AE62'); g.roundRect(-65, 26, 130, 11, 5); g.fill();
      if (basket) {
        g.strokeColor = new Color('#B38150'); g.lineWidth = 2;
        for (let x = -54; x <= 54; x += 12) { g.moveTo(x, 26); g.lineTo(x + 5, 37); }
        g.stroke();
      }
    }
  }
  public get hasExit(): boolean { return this.receiver.hasExit; }
  public get mouth(): Readonly<Vec3> | null { return this.receiver.mouth; }
  public get approach(): Readonly<Vec3> | null { return this.receiver.approach; }
  public get workerExit(): Readonly<Vec3> | null { return this.receiver.workerExit; }
  public enter(): Promise<void> { return this.receiver.enter(); }
  public admit(): Promise<boolean> { return this.receiver.admit(); }
  public received(color: GameColor): void { this.receiver.received(color); }
  public finish(): Promise<void> { return this.receiver.finish(); }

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
    g.fillColor = this.stockColor(color);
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
