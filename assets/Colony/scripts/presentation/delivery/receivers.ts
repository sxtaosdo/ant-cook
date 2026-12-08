import { Color, Graphics, isValid, Node, Tween, tween, UIOpacity, UITransform, Vec3, view } from 'cc';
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

const CART_LAYER_CAPACITY = 8;
export const CART_CAPACITY = 3 * CART_LAYER_CAPACITY;
const CART_STAGING_X = -176;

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
  private readonly moves = new Map<Node, () => void>();
  protected offscreen(): number { return view.getVisibleSize().width / (2 * Math.max(0.01, Math.abs(this.visual.worldScale.x))) + 160; }
  protected move(x: number, seconds: number, exiting: boolean): Promise<void> {
    return this.slide(this.visual, x, seconds, exiting ? 'quadIn' : 'cubicOut');
  }
  protected slide(node: Node, x: number, seconds: number, easing: 'quadIn' | 'quadOut' | 'cubicOut'): Promise<void> {
    this.moves.get(node)?.();
    if (this.dead) return Promise.resolve();
    return new Promise(resolve => {
      const finish = (): void => { if (this.moves.get(node) === cancel) this.moves.delete(node); resolve(); };
      const motion = tween(node).to(seconds, { position: new Vec3(x, 0, 0) }, { easing }).call(finish);
      const cancel = (): void => { motion.stop(); finish(); };
      this.moves.set(node, cancel); motion.start();
    });
  }
  public override dispose(): void { super.dispose(); for (const cancel of this.moves.values()) cancel(); }
}

interface CartLoad {
  readonly node: Node;
  readonly art: Graphics;
  readonly crates: GameColor[];
  claimed: number;
}

export class CartReceiver extends SideReceiver {
  private loading: CartLoad | null = null;
  private standby: CartLoad | null = null;
  private parked = false;
  private closing = false;
  private lane: Promise<void> = Promise.resolve();
  private finishing: Promise<void> | null = null;
  private readonly carts = new Set<CartLoad>();
  private readonly departing = new Set<Promise<void>>();
  private readonly waiting = new Set<() => void>();
  private wake(): void { for (const fn of this.waiting) fn(); this.waiting.clear(); }

  public override enter(): Promise<void> {
    if (this.dead || this.closing || this.loading) return this.lane;
    this.opacity.opacity = 255;
    this.loading = this.assemble(this.visual, this.art);
    return this.lane = this.move(0, 0.56, false).then(() => this.openMouth());
  }

  public override async admit(): Promise<boolean> {
    while (!this.dead && !this.closing) {
      const cart = this.loading;
      if (this.parked && cart && cart.crates.length + cart.claimed < CART_CAPACITY) {
        cart.claimed++;
        // Book the next vehicle once all 24 spaces are accounted for, not after all 24 land.
        if (cart.crates.length + cart.claimed === CART_CAPACITY) this.stageNext();
        return true;
      }
      await new Promise<void>(resolve => this.waiting.add(resolve));
    }
    return false;
  }

  public override received(color: GameColor): void {
    const cart = this.loading;
    if (this.dead || !this.parked || !cart?.claimed) return;
    cart.claimed--; cart.crates.push(color); this.draw(cart);
    if (cart.crates.length === CART_CAPACITY) this.handoff(cart, this.standby!);
  }

  public override finish(): Promise<void> {
    if (this.finishing) return this.finishing;
    if (this.dead) return Promise.resolve();
    this.closing = true; this.wake();
    return this.finishing = this.finishLane();
  }

  private async finishLane(): Promise<void> {
    await this.lane;
    if (this.dead) return;
    this.parked = false;
    if (this.loading) this.depart(this.loading, 0.58);
    this.loading = null;
    await Promise.all(this.departing);
  }

  public override dispose(): void {
    if (this.dead) return;
    super.dispose(); this.wake();
    for (const cart of this.carts) this.retire(cart);
    this.loading = this.standby = null;
  }

  private assemble(node: Node, art: Graphics): CartLoad {
    node.active = true;
    node.setPosition(-this.offscreen(), 0, 0);
    const cart = { node, art, crates: [], claimed: 0 };
    this.carts.add(cart); this.draw(cart);
    return cart;
  }

  private stageNext(): void {
    const node = new Node('ReplacementCart');
    node.layer = this.visual.layer; node.parent = this.visual.parent;
    node.addComponent(UITransform).setContentSize(176, 92);
    this.standby = this.assemble(node, node.addComponent(Graphics));
    void this.slide(node, CART_STAGING_X, 0.42, 'cubicOut');
  }

  private handoff(full: CartLoad, next: CartLoad): void {
    this.parked = false;
    this.loading = next; this.standby = null;
    const from = next.node.position.x;
    const seconds = Math.min(0.38, 0.22 + Math.max(0, CART_STAGING_X - from) / 1700);
    // Both move in the same direction with the same easing, maintaining at least the staging gap.
    // Unlock reservations as soon as the replacement docks; the old vehicle can still be exiting.
    this.lane = Promise.all([
      this.slide(full.node, -CART_STAGING_X, seconds, 'quadOut'),
      this.slide(next.node, 0, seconds, 'quadOut'),
    ]).then(() => {
      if (this.dead) return;
      this.depart(full, 0.28);
      this.openMouth();
    });
  }

  private openMouth(): void { if (!this.dead && !this.closing) { this.parked = true; this.wake(); } }

  private depart(cart: CartLoad, seconds: number): void {
    const trip = this.slide(cart.node, this.offscreen(), seconds, 'quadIn').then(() => { if (!this.dead) this.retire(cart); });
    this.departing.add(trip);
    void trip.then(() => this.departing.delete(trip));
  }

  private retire(cart: CartLoad): void {
    this.carts.delete(cart);
    if (!isValid(cart.node, true)) return;
    cart.node.active = false;
    if (cart.node !== this.visual) cart.node.destroy();
  }

  private draw(cart: CartLoad): void {
    const g = cart.art; g.clear();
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
    // Paint the rear stacks first, so the front stacks naturally overlap them.
    for (let row = 0; row < 2; row++) for (let tier = 0; tier < 3; tier++) for (let column = 0; column < 4; column++) {
      const color = cart.crates[tier * CART_LAYER_CAPACITY + row * 4 + column];
      if (!color) continue;
      const x = -39 + column * 20 - row * 7, y = (row ? -2 : 10) + tier * 10;
      box('#704937', x, y - 3, 18, 14, 3);
      g.fillColor = colonyColor(color); g.roundRect(x + 1, y, 16, 11, 3); g.fill();
      box('#FFFFFF6B', x + 3, y + 7, 9, 2, 1);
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
