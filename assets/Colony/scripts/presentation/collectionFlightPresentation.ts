import { Color, Node, SpriteFrame, Vec3 } from 'cc';
import { SLOT_ORB_DIAMETER, SLOT_ORB_FLIGHT_MS, SLOT_ORB_TAKEOFF_SCALE, SLOT_TOKEN_DIAMETER, SLOT_ZERO_BLEND,
  SLOT_ZERO_ORB_S, SLOT_ZERO_SWAP, slotContraction } from '../application/transportCadence';
import type { ObservableEvent } from '../gameModel';
import type { ColonyHudView } from '../views/hudView';
import { colonyColor } from './colonyColors';
import { CollectionFlightLedger } from './collectionFlightLedger';
import { IconFlight } from './iconFlight';

/** Takeoff opens the slot; the progress rail still waits for pickups and landing. */
export class CollectionFlightPresentation {
  private readonly ledger = new CollectionFlightLedger();
  private readonly groupColors = new Map<string, Color>();
  private readonly flight: IconFlight;
  private readonly inProgress = new Map<string, Promise<void>>();
  private readonly pending = new Set<Promise<void>>();
  private displayed = 0;
  private disposed = false;
  constructor(private readonly hud: ColonyHudView, private readonly frames: { orb: SpriteFrame }, private readonly total: number,
    private readonly slotOrigin: (index: number) => Readonly<Vec3>, private readonly stockColor = colonyColor) {
    this.flight = new IconFlight(hud.node);
  }
  public get releaseOrb(): SpriteFrame | null { return this.hud.progressTarget() ? this.frames.orb : null; }

  public accept(events: readonly ObservableEvent[], handoffs?: ReadonlyMap<string, Promise<Vec3 | null>>,
    onDeparted?: (slotIndex: number, stackId: string) => void): void {
    if (this.disposed) return;
    for (const event of events) if (event.stackId && event.color && (event.phase === 'MOVE' || event.phase === 'COUNT')) {
      this.groupColors.set(event.stackId, this.stockColor(event.color));
    }
    const changes = this.ledger.consume(events);
    if (changes.direct) this.advance(changes.direct);
    const end = this.hud.progressTarget();
    if (handoffs) for (const [stackId, origin] of handoffs) {
      if (this.inProgress.has(stackId)) continue;
      const zero = events.find(event => event.phase === 'COUNT' && event.remaining === 0 && event.stackId === stackId);
      const slotIndex = zero?.slotIndex;
      const flight = this.land(origin, end, this.groupColors.get(stackId),
        slotIndex !== undefined && onDeparted ? () => onDeparted(slotIndex, stackId) : undefined, true);
      this.inProgress.set(stackId, flight);
      this.track(flight);
    }
    for (const { stackId, slotIndex } of changes.released) {
      if (!this.inProgress.has(stackId) && end) {
        this.inProgress.set(stackId, this.land(this.slotOrigin(slotIndex).clone(), end, this.groupColors.get(stackId)));
      }
      this.groupColors.delete(stackId);
    }
    for (const { stackId, count } of changes.ready) {
      const landed = this.inProgress.get(stackId);
      if (!landed) this.advance(count);
      else this.track(landed.then(() => { if (!this.disposed) this.advance(count); }));
    }
  }
  private track(task: Promise<void>): void {
    this.pending.add(task); void task.finally(() => this.pending.delete(task));
  }
  private async land(origin: Vec3 | Promise<Vec3 | null>, end: Node | null, color: Color | undefined, depart?: () => void, morph = false): Promise<void> {
    const world = await origin;
    if (this.disposed) return;
    const diameter = SLOT_TOKEN_DIAMETER * SLOT_ORB_TAKEOFF_SCALE;
    const style = morph ? { size: diameter, endScale: SLOT_ORB_DIAMETER / diameter, scaleTiming: {
      durationMs: SLOT_ZERO_ORB_S * 1000,
      easing: (t: number) => (slotContraction(SLOT_ZERO_SWAP + t * (1 - SLOT_ZERO_SWAP)) - SLOT_ZERO_BLEND) / (1 - SLOT_ZERO_BLEND),
    } } : undefined;
    const handle = world && end?.isValid ? this.flight.fly(world, end, this.frames.orb, 1, SLOT_ORB_FLIGHT_MS, color, style) : null;
    depart?.();
    if (handle) await handle.finished;
  }

  private advance(count: number): void {
    this.displayed = Math.min(this.total, this.displayed + count);
    this.hud.updateLevelRail(this.total - this.displayed);
  }
  public async drain(): Promise<void> { while (this.pending.size) await Promise.all([...this.pending]); await this.hud.waitForProgress(); }
  public dispose(): void { this.disposed = true; this.flight.dispose(); this.inProgress.clear(); this.groupColors.clear(); }
}
