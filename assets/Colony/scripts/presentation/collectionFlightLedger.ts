import type { ObservableEvent } from '../gameModel';

/** Slot reuse and pickup accounting are independent; a landed order credits only actual pickups. */
export class CollectionFlightLedger {
  private readonly counts = new Map<string, number>();
  private readonly dispatched = new Set<string>();
  private readonly released = new Set<string>();
  private readonly arrivals = new Set<string>();
  private readonly picked = new Map<string, number>();
  private readonly credited = new Set<string>();
  public consume(events: readonly ObservableEvent[]) {
    const released: { stackId: string; slotIndex: number; count: number }[] = [];
    const ready: { stackId: string; count: number }[] = [];
    const touched = new Set<string>();
    let direct = 0;
    for (const event of events) if (event.phase === 'MOVE' && event.stackId && event.cellId && !this.dispatched.has(event.cellId)) {
      this.dispatched.add(event.cellId); this.counts.set(event.stackId, (this.counts.get(event.stackId) ?? 0) + 1);
    }
    for (const event of events) {
      if (event.phase === 'RELEASE' && event.stackId && event.slotIndex !== undefined && !this.released.has(event.stackId)) {
        this.released.add(event.stackId);
        touched.add(event.stackId);
        released.push({ stackId: event.stackId, slotIndex: event.slotIndex, count: this.counts.get(event.stackId) ?? 0 });
      }
      if (event.phase === 'INTERACT' && event.cellId && !this.arrivals.has(event.cellId)) {
        this.arrivals.add(event.cellId);
        if (!event.stackId) { direct++; continue; }
        this.picked.set(event.stackId, (this.picked.get(event.stackId) ?? 0) + 1);
        touched.add(event.stackId);
      }
    }
    for (const stackId of touched) {
      const count = this.counts.get(stackId) ?? 0;
      if (!this.released.has(stackId) || this.credited.has(stackId) || (this.picked.get(stackId) ?? 0) < count) continue;
      this.credited.add(stackId);
      if (count) ready.push({ stackId, count });
    }
    return { released, ready, direct };
  }
}
