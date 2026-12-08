import { Color, Graphics, Node, Sprite, Tween, tween, UIOpacity, UITransform, Vec3, view } from 'cc';
import type { GameColor } from '../../gameModel';
import { colonyColor } from '../colonyColors';

export interface DeliveryReceiver {
  readonly mouth: Readonly<Vec3> | null;
  readonly approach: Readonly<Vec3> | null;
  readonly workerExit: Readonly<Vec3> | null;
  readonly hasExit: boolean;
  enter(): Promise<void>;
  admit(): Promise<boolean>;
  received(color: GameColor): void;
  finish(): Promise<void>;
  dispose(): void;
}

export const CART_CAPACITY = 8;

/** The authored stationary anchor is shared by hit feedback and the final delivery leg. */
export class HoleReceiver implements DeliveryReceiver {
  public readonly hasExit: boolean = false;
  protected readonly art: Graphics;
  protected readonly opacity: UIOpacity;
  protected dead = false;
  private lastBump = -Infinity;
  public constructor(root: Node, protected readonly mouthNode: Node, protected readonly visual: Node,
    private readonly approachNode?: Node, private readonly exitNode?: Node) {
    // Do not use a hidden station's endpoints if the owning board has been torn down.
    this.root = root;
    this.art = visual.getComponent(Graphics) ?? visual.addComponent(Graphics);
    this.opacity = visual.getComponent(UIOpacity) ?? visual.addComponent(UIOpacity);
    this.opacity.opacity = 0;
  }
  private readonly root: Node;
  private anchor(node?: Node): Readonly<Vec3> | null {
    return !this.dead && this.root.activeInHierarchy && node?.isValid && node.activeInHierarchy ? node.worldPosition : null;
  }
  public get mouth(): Readonly<Vec3> | null { return this.anchor(this.mouthNode); }
  public get approach(): Readonly<Vec3> | null { return this.anchor(this.approachNode); }
  public get workerExit(): Readonly<Vec3> | null { return this.anchor(this.exitNode); }
  public async enter(): Promise<void> {}
  public async admit(): Promise<boolean> { return !this.dead; }
  public received(_color: GameColor): void {
    if (this.dead || Date.now() - this.lastBump < 95) return;
    this.lastBump = Date.now();
    const g = this.art;
    g.clear(); g.strokeColor = new Color('#FFDC8B'); g.lineWidth = 3;
    g.ellipse(0, 2, 57, 19); g.stroke();
    Tween.stopAllByTarget(this.opacity);
    this.opacity.opacity = 184; tween(this.opacity).to(0.18, { opacity: 0 }).start();
  }
  public async finish(): Promise<void> {}
  public dispose(): void {
    if (this.dead) return;
    this.dead = true;
    Tween.stopAllByTarget(this.visual); Tween.stopAllByTarget(this.opacity);
  }
}

/** Moving visuals travel through the same stationed mouth, from left to right only. */
abstract class SideReceiver extends HoleReceiver {
  public override readonly hasExit = true;
  private stopMove: (() => void) | null = null;
  protected offscreen(): number { return view.getVisibleSize().width / (2 * Math.max(0.01, Math.abs(this.visual.worldScale.x))) + 160; }
  protected move(x: number, seconds: number, exiting: boolean): Promise<void> {
    this.stopMove?.();
    if (this.dead) return Promise.resolve();
    return new Promise(resolve => {
      const finish = (): void => { if (this.stopMove === cancel) this.stopMove = null; resolve(); };
      const motion = tween(this.visual).to(seconds, { position: new Vec3(x, 0, 0) }, { easing: exiting ? 'quadIn' : 'cubicOut' }).call(finish);
      const cancel = (): void => { motion.stop(); finish(); };
      this.stopMove = cancel; motion.start();
    });
  }
  public override dispose(): void { super.dispose(); this.stopMove?.(); }
}

export class CartReceiver extends SideReceiver {
  private readonly crates: GameColor[] = [];
  private claimed = 0;
  private parked = false;
  private closing = false;
  private travel: Promise<void> = Promise.resolve();
  private readonly waiting = new Set<() => void>();
  private wake(): void { for (const fn of this.waiting) fn(); this.waiting.clear(); }
  public override enter(): Promise<void> {
    this.visual.active = true;
    this.opacity.opacity = 255;
    this.visual.setPosition(-this.offscreen(), 0, 0);
    this.draw();
    return this.travel = this.move(0, 0.56, false).then(() => { if (!this.dead) { this.parked = true; this.wake(); } });
  }
  public override async admit(): Promise<boolean> {
    while (!this.dead && !this.closing) {
      // Parallel workers reserve a visible crate space before they approach the mouth.
      if (this.parked && this.crates.length + this.claimed < CART_CAPACITY) { this.claimed++; return true; }
      await new Promise<void>(resolve => this.waiting.add(resolve));
    }
    return false;
  }
  public override received(color: GameColor): void {
    if (this.dead || !this.parked || !this.claimed) return;
    this.claimed--; this.crates.push(color); this.draw();
    if (this.crates.length < CART_CAPACITY) return;
    this.parked = false;
    this.travel = this.move(this.offscreen(), 0.48, true).then(async () => {
      if (this.dead || this.closing) { if (!this.dead) this.visual.active = false; return; }
      this.crates.length = 0;
      // Do not replace a loaded vehicle in place: the next empty one starts offscreen left.
      this.visual.setPosition(-this.offscreen(), 0, 0);
      this.draw();
      await this.move(0, 0.52, false);
      if (!this.dead) { this.parked = true; this.wake(); }
    });
  }
  public override async finish(): Promise<void> {
    if (this.dead || this.closing) return;
    this.closing = true; this.wake(); await this.travel;
    if (this.dead || !this.parked) return;
    this.parked = false;
    await this.move(this.offscreen(), 0.58, true);
    if (!this.dead) this.visual.active = false;
  }
  public override dispose(): void { super.dispose(); this.wake(); }

  private draw(): void {
    const g = this.art; g.clear();
    const fill = (c: string): void => { g.fillColor = new Color(c); };
    const box = (c: string, x: number, y: number, w: number, h: number, r: number): void => { fill(c); g.roundRect(x, y, w, h, r); g.fill(); };
    const oval = (c: string, x: number, y: number, rx: number, ry: number): void => { fill(c); g.ellipse(x, y, rx, ry); g.fill(); };
    const poly = (c: string, pts: readonly [number, number][]): void => { fill(c); pts.forEach(([x,y],i) => i ? g.lineTo(x,y) : g.moveTo(x,y)); g.close(); g.fill(); };
    // Three-quarter toy wood silhouette: wheels below the rail, open bed above it.
    oval('#56342051', 0, -29, 73, 10);
    for (const x of [-46, 39]) { oval('#49332C', x + 8, -17, 12, 13); oval('#7C543D', x, -23, 14, 15); oval('#D5A679', x, -23, 8, 9); oval('#77503D', x, -23, 3, 3); }
    box('#704633', -64, -20, 128, 14, 6);
    poly('#8F5635', [[-68,-7],[-49,28],[68,28],[51,-7]]);
    poly('#D49157', [[-60,-6],[-44,21],[57,21],[46,-6]]);
    poly('#794B36', [[-50,-3],[-38,17],[50,17],[40,-3]]);
    poly('#E4AE71', [[-69,-7],[-48,30],[69,30],[64,22],[-45,22],[-62,-7]]);
    for (let i = 0; i < this.crates.length; i++) {
      const x = -39 + i % 4 * 19 - (i >= 4 ? 7 : 0), y = i < 4 ? 10 : -1;
      box('#704937', x, y - 3, 17, 14, 3);
      g.fillColor = colonyColor(this.crates[i]!); g.roundRect(x + 1, y, 15, 12, 3); g.fill();
      box('#FFFFFF6B', x + 3, y + 8, 9, 2, 1);
    }
    poly('#B66F40', [[-69,-7],[51,-7],[51,-18],[-67,-18]]);
    poly('#985732', [[51,-7],[68,28],[68,14],[51,-18]]);
    box('#F0B881', -67, -9, 119, 4, 2);
    box('#815036', 59, -9, 23, 5, 2); oval('#EED2A3', -58, -13, 2, 2); oval('#EED2A3', 43, -13, 2, 2);
  }
}

/** The belt receives at the left end, and each crate travels independently towards the right. */
export class BeltReceiver extends SideReceiver {
  private readonly cargo = new Map<Node, () => void>();
  private readonly deliveries = new Set<Promise<void>>();
  public override async enter(): Promise<void> {
    this.opacity.opacity = 255; this.visual.setPosition(-this.offscreen(), 0, 0);
    const a = this.art; a.fillColor = new Color('#604031'); a.roundRect(-91, -20, 182, 36, 13); a.fill();
    a.fillColor = new Color('#527463'); a.roundRect(-86, -10, 172, 23, 7); a.fill();
    for (let x = -71; x < 78; x += 27) {
      a.strokeColor = new Color('#C6D8AB'); a.lineWidth = 3;
      a.moveTo(x - 5, 8); a.lineTo(x + 3, 1); a.lineTo(x - 5, -6);
    }
    a.stroke(); await this.move(0, 0.50, false);
  }
  public override received(color: GameColor): void {
    if (this.dead) return;
    const crate = new Node('BeltCrate'); crate.layer = this.visual.layer; crate.parent = this.visual;
    crate.addComponent(UITransform).setContentSize(22, 22); crate.setPosition(-72, 6, 0);
    const a = crate.addComponent(Graphics); a.fillColor = new Color('#674431'); a.roundRect(-10,-9,20,18,4); a.fill();
    a.fillColor = colonyColor(color); a.roundRect(-9,-6,18,15,4); a.fill();
    const trip = new Promise<void>(resolve => {
      const completed = (): void => { this.cargo.delete(crate); if (crate.isValid) crate.destroy(); resolve(); };
      const motion = tween(crate).to(0.58, { position: new Vec3(103, 6, 0) }).call(completed);
      this.cargo.set(crate, () => { motion.stop(); completed(); }); motion.start();
    });
    this.deliveries.add(trip); void trip.then(() => this.deliveries.delete(trip));
  }
  public override async finish(): Promise<void> {
    await Promise.all(this.deliveries);
    if (!this.dead) await this.move(this.offscreen(), 0.55, true);
    if (!this.dead) this.visual.active = false;
  }
  public override dispose(): void { super.dispose(); for (const cancel of this.cargo.values()) cancel(); }
}
