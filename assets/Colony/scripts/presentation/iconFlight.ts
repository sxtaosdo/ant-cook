import { Color, Node, SpriteFrame, tween, Tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { NodeFactory } from './nodeFactory';

export interface IconFlightHandle { finished: Promise<'completed' | 'cancelled'>; cancel(): void }
/** Visual effects only. All animated values are driven by Cocos tween. */
export class IconFlight {
  private readonly factory = new NodeFactory();
  private readonly pool = this.factory.pool('icon-flight');
  private readonly handles = new Set<IconFlightHandle>();
  constructor(private readonly layer: Node) {}
  public fly(start: Node | Readonly<Vec3>, end: Node, icon: SpriteFrame, quantity: number, durationMs: number, color = Color.WHITE,
    style: { size?: number | { width: number; height: number }; endScale?: number; windup?: { durationMs: number; scale: number };
      scaleTiming?: { durationMs: number; easing: (t: number) => number };
      onWindupStart?: () => void; onTravelStart?: () => void } = {}): IconFlightHandle {
    if (!Number.isSafeInteger(quantity) || quantity < 0 || !Number.isFinite(durationMs) || durationMs <= 0) throw new Error('Invalid icon flight parameters');
    const transform = this.layer.getComponent(UITransform)!;
    const origin = transform.convertToNodeSpaceAR('worldPosition' in start ? start.worldPosition : start);
    const nodes: { node: Node; state: { t: number } }[] = [];
    let resolve!: (status: 'completed' | 'cancelled') => void;
    let settled = false, arrived = 0;
    const finish = (status: 'completed' | 'cancelled'): void => {
      if (settled) return;
      settled = true;
      for (const entry of nodes) { Tween.stopAllByTarget(entry.state); this.pool.put(entry.node); }
      this.handles.delete(handle); resolve(status);
    };
    const handle: IconFlightHandle = { finished: new Promise(r => { resolve = r; }), cancel: () => finish('cancelled') };
    this.handles.add(handle);
    if (!quantity) { finish('completed'); return handle; }
    const total = durationMs / 1000, single = quantity === 1;
    const burst = single ? 0 : Math.min(0.08, total / 4);
    for (let index = 0; index < quantity; index++) {
      const angle = index * Math.PI * 2 / quantity;
      const spread = quantity > 1 ? new Vec3(origin.x + Math.cos(angle) * 30, origin.y + Math.sin(angle) * 30) : origin.clone();
      const size = style.size ?? 30;
      const { width, height } = typeof size === 'number' ? { width: size, height: size } : size;
      const node = this.factory.acquire(this.pool, 'flying-icon', origin.x, origin.y, width, height, this.layer);
      this.factory.token(node, color, icon);
      const opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
      const fade = (): void => { tween(opacity).to(total, { opacity: 180 }, { easing: 'cubicIn' }).start(); };
      const state = { t: 0 }; nodes.push({ node, state });
      let travelStarted = false, windupStarted = false;
      const travel = (): void => {
        tween(state).to(total - burst, { t: 1 }, { easing: single ? 'linear' : 'cubicOut', onUpdate: () => {
          if (!end.isValid || !this.layer.isValid) { handle.cancel(); return; }
          const target = transform.convertToNodeSpaceAR(end.worldPosition), t = state.t, u = 1 - t;
          const cx = spread.x + (target.x - spread.x) * 0.2;
          // A single slot orb should spend its travel time crossing the board, not overshooting the rail.
          const cy = single ? spread.y + (target.y - spread.y) * 0.58 : Math.max(spread.y, target.y) + 70 + index % 3 * 12;
          node.setPosition(u*u*spread.x + 2*u*t*cx + t*t*target.x, u*u*spread.y + 2*u*t*cy + t*t*target.y);
          if (index === 0 && t > 0 && !travelStarted) { travelStarted = true; style.onTravelStart?.(); }
        } }).call(() => { if (++arrived === quantity) finish('completed'); }).start();
        const endScale = style.endScale ?? 0.8;
        const timing = style.scaleTiming;
        tween(node).to(timing ? timing.durationMs / 1000 : total - burst, { scale: new Vec3(endScale, endScale, 1) },
          { easing: timing?.easing ?? (single ? 'quadIn' : 'cubicOut') }).start();
      };
      const launch = (): void => {
        fade();
        if (burst) tween(node).to(burst, { position: spread }, { easing: 'quadOut' }).call(travel).start();
        else travel();
      };
      const windup = style.windup;
      if (windup) tween(node).to(windup.durationMs / 1000, { scale: new Vec3(windup.scale, windup.scale, 1) }, {
        easing: 'cubicOut', onUpdate: (_node, ratio) => {
          if (index === 0 && ratio && !windupStarted) { windupStarted = true; style.onWindupStart?.(); }
        },
      })
        .call(launch).start();
      else launch();
    }
    return handle;
  }
  public dispose(): void { for (const handle of [...this.handles]) handle.cancel(); this.pool.clear(); }
}
