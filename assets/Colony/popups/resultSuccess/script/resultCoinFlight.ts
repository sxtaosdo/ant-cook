import { Color, Game, game, Graphics, Node, tween, UITransform, Vec3 } from 'cc';
import { marketCurrency } from '../../../scripts/presentation/marketSymbols';

export type ReceiptCurrency = 'coins' | 'diamonds';

const BURST = 0.128;
const FAST_TRIP = 0.53;
const MIN_LAND_SPAN = 0.27;
const PULSE_SECONDS = 0.074;
const BODY = new Color('#9D4819');
const RIM = new Color('#E79A25');
const GOLD = new Color('#FFCD58');
const LIGHT = new Color('#FFF3AC');
const clamp = (value: number): number => Math.max(0, Math.min(value, 1));

/** Coins are visual tokens, not denominations. Keep even small rewards visibly plural. */
export function receiptCoinCount(amount: number): number {
  return amount > 0 ? Math.min(16, Math.max(3, Math.round(amount / 5))) : 0;
}

/** Use the same coin face on the reward affordance and in the flight. */
export function drawReceiptCoin(art: Graphics): void {
  for (const [r, fill, y] of [[16, BODY, -1], [14.4, GOLD, 0.5], [10.4, RIM, 0.5], [8.7, GOLD, 0.5]] as const) {
    art.fillColor = fill; art.circle(0, y, r); art.fill();
  }
  art.fillColor = LIGHT; art.moveTo(0, 6.2); art.lineTo(4.3, 0.5); art.lineTo(0, -5.2); art.lineTo(-4.3, 0.5); art.close(); art.fill();
  art.strokeColor = LIGHT; art.lineWidth = 1.6; art.arc(0, 0.5, 12.3, 1.32, 2.58, true); art.stroke();
}

function currencyToken(parent: Node, currency: ReceiptCurrency): Node {
  const node = new Node(currency === 'coins' ? 'ReceiptFlyingCoin' : 'ReceiptFlyingDiamond');
  node.layer = parent.layer; node.parent = parent;
  node.addComponent(UITransform).setContentSize(34, 34);
  const art = node.addComponent(Graphics);
  if (currency === 'coins') drawReceiptCoin(art); else marketCurrency(art, 'diamonds', 15);
  return node;
}

/** One tween owns the burst, moving wallet target, individual arrivals, sound, and cleanup. */
export class ResultCoinFlight {
  private cancelRun: (() => void) | null = null;

  public play(root: Node, originWorld: Readonly<Vec3>, wallet: Node, amount: number,
    current: () => boolean, startSound?: () => (() => void) | undefined, onAllLanded?: () => void, currency: ReceiptCurrency = 'coins'): Promise<boolean> {
    this.dispose();
    const count = receiptCoinCount(amount);
    if (!count || !wallet.activeInHierarchy || !current()) return Promise.resolve(false);
    const overlay = new Node('ReceiptCoinOverlay');
    overlay.layer = wallet.layer;
    overlay.parent = root;
    const space = overlay.addComponent(UITransform);
    const origin = space.convertToNodeSpaceAR(originWorld);
    const target = new Vec3(), rest = wallet.scale.clone();
    // Even a large receipt leaves time to reset between individual impacts.
    const landSpan = Math.max(MIN_LAND_SPAN, PULSE_SECONDS * (count - 1));
    const pieces = Array.from({ length: count }, (_, i) => {
      // Alternate high and low in the fan so the stream doesn't read as a single spinning pile.
      const x = (i / (count - 1) * 2 - 1) * Math.min(115, 30 * (count - 1));
      const y = (i % 2 ? -27 : 25) + (1 - Math.abs(x) / 120) * 17;
      const trip = FAST_TRIP + landSpan * i / (count - 1);
      const node = currencyToken(overlay, currency);
      node.setPosition(origin);
      node.active = i === 0;
      return { node, x, y, trip, landed: false };
    });
    const clock = { t: 0 }, end = BURST + FAST_TRIP + landSpan + PULSE_SECONDS;
    let stopSound: (() => void) | undefined, sounded = false, remaining = count, hidden = false, lastImpact = -Infinity;
    const hush = (): void => { stopSound?.(); stopSound = undefined; };
    const restore = (): void => { if (wallet.isValid) wallet.setScale(rest); };
    const hide = (): void => { hidden = true; hush(); restore(); };
    return new Promise(resolve => {
      const finish = (complete: boolean): void => {
        if (this.cancelRun !== cancel) return;
        this.cancelRun = null;
        game.off(Game.EVENT_HIDE, hide);
        hide();
        motion.stop();
        if (overlay.isValid) { overlay.active = false; overlay.destroy(); }
        resolve(complete);
      };
      const draw = (): void => {
        if (this.cancelRun !== cancel) return;
        if (!current() || !overlay.isValid || !wallet.isValid || !wallet.activeInHierarchy) { finish(false); return; }
        const last = root.children.length - 1;
        if (overlay.getSiblingIndex() !== last) overlay.setSiblingIndex(last);
        space.convertToNodeSpaceAR(wallet.worldPosition, target);
        const before = remaining;
        for (const piece of pieces) {
          if (piece.landed) continue;
          const { node, x, y, trip } = piece;
          const burst = clamp(clock.t / BURST), spread = 1 - (1 - burst) ** 3;
          const t = clamp((clock.t - BURST) / trip), q = t ** 1.12, u = 1 - q;
          const px = origin.x + x * spread, py = origin.y + y * spread;
          const cx = px + (target.x - px) * 0.42 + x * 0.36, cy = py + (target.y - py) * 0.54;
          node.setPosition(u*u*px + 2*u*q*cx + q*q*target.x, u*u*py + 2*u*q*cy + q*q*target.y, 0);
          const scale = (1 + 0.17 * Math.sin(Math.PI * burst)) * (1 - 0.52 * t ** 3);
          node.setScale(scale * (0.72 + 0.28 * Math.abs(Math.cos(t * 7.2 + x / 56))), scale, 1);
          node.angle = (-x / 5 + t * x / 3) * spread;
          node.active = clock.t > 0 && t < 1;
          if (t >= 1) { piece.landed = true; remaining--; }
        }
        if (before !== remaining) {
          lastImpact = clock.t;
          if (!remaining) { hush(); onAllLanded?.(); }
          else if (!sounded && !hidden) { sounded = true; stopSound = startSound?.(); }
        }
        if (!hidden && lastImpact > -Infinity) {
          const settle = clamp(1 - (clock.t - lastImpact) / PULSE_SECONDS);
          const punch = 1 + .23 * settle ** 2;
          wallet.setScale(rest.x * punch, rest.y * punch, rest.z);
        }
        if (!remaining && clock.t >= lastImpact + PULSE_SECONDS) finish(true);
      };
      const motion = tween(clock).to(end, { t: end }, { onUpdate: draw }).call(() => finish(true));
      const cancel = (): void => finish(false);
      this.cancelRun = cancel;
      game.on(Game.EVENT_HIDE, hide);
      motion.start();
    });
  }

  public dispose(): void { this.cancelRun?.(); }
}

type ReceiptBatch = { origin: Readonly<Vec3>; amount: number; release: () => void };

/** Serialize wallet impacts. Each saved receipt retains its own icon origin, even when buttons are recycled. */
export class QueuedReceiptCoinFlight {
  private readonly flight = new ResultCoinFlight();
  private active: ReceiptBatch | null = null;
  private readonly pending: ReceiptBatch[] = [];
  private readonly onHide = (): void => this.dispose();

  public constructor(private readonly root: Node, private readonly wallet: Node,
    private readonly current: () => boolean, private readonly startSound: () => (() => void) | undefined,
    private readonly currency: ReceiptCurrency = 'coins') {}

  public enqueue(amount: number, origin: Readonly<Vec3> | undefined, release: () => void): void {
    if (!this.available()) { release(); return; }
    const batch = { origin: origin?.clone() ?? this.root.worldPosition.clone(), amount, release };
    if (this.active) { this.pending.push(batch); return; }
    game.on(Game.EVENT_HIDE, this.onHide);
    this.play(batch);
  }

  private available(): boolean { return this.current() && this.root.isValid && this.wallet.isValid && this.wallet.activeInHierarchy; }

  private play(batch: ReceiptBatch): void {
    const release = (): void => { const done = batch.release; batch.release = () => {}; done(); };
    this.active = batch;
    void (async () => {
      const arrived = await this.flight.play(this.root, batch.origin, this.wallet, batch.amount, () => this.available(), this.startSound, release, this.currency);
      if (this.active !== batch) return;
      if (!arrived || !this.available()) { this.dispose(); return; }
      release();
      const next = this.pending.shift(); this.active = null;
      if (next) this.play(next);
      else game.off(Game.EVENT_HIDE, this.onHide);
    })().catch(cause => {
      if (this.active === batch) this.dispose();
      console.warn('Queued coin receipt failed', cause);
    });
  }

  public dispose(): void {
    game.off(Game.EVENT_HIDE, this.onHide);
    const active = this.active, pending = this.pending.splice(0); this.active = null;
    this.flight.dispose();
    for (const batch of [active, ...pending]) batch?.release();
  }
}
