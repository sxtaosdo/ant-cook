export const DISPATCH_COMBO_TARGET = 100;
export const DISPATCH_COMBO_WINDOW_MS = 2500;
export const DISPATCH_RUSH_MS = 8000;
export const DISPATCH_RUSH_MULTIPLIER = 1.5 as const;

export interface DispatchComboStatus {
  readonly count: number;
  readonly target: number;
  readonly continuityMs: number;
  readonly windowMs: number;
  readonly remainingMs: number;
  readonly durationMs: number;
  readonly awards?: number;
}

/** One attempt only. Receives worker launches, not taps, colour batches or pickups. */
export class DispatchComboManager {
  private readonly dispatched = new Set<string>();
  private count = 0;
  private peak = 0;
  public get peakDispatch(): number { return this.peak; }
  private continuityMs = 0;
  private rushMs = 0;
  private awards = 0;
  private failed = false;

  /** True on each new hundred; legacy boosts can own the speed for that milestone. */
  public recordDispatch(cellId: string, legacyMultiplier: 1 | 2 | 3): boolean {
    if (this.failed || !cellId || this.dispatched.has(cellId)) return false;
    this.dispatched.add(cellId);
    this.continuityMs = DISPATCH_COMBO_WINDOW_MS;
    this.peak = Math.max(this.peak, ++this.count);
    if (this.count % DISPATCH_COMBO_TARGET !== 0) return false;
    if (legacyMultiplier === 1) { this.rushMs = DISPATCH_RUSH_MS; this.awards++; }
    return true;
  }

  public fail(): void {
    this.failed = true;
    this.dispatched.clear();
    this.breakStreak();
    this.endRush();
  }

  /** Independent foreground clocks: the streak goes cold, while an earned rush expires even when idle. */
  public advance(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.continuityMs = Math.max(0, this.continuityMs - ms);
    if (this.continuityMs === 0) this.breakStreak();
    this.rushMs = Math.max(0, this.rushMs - ms);
  }

  public breakStreak(): void { this.count = 0; this.continuityMs = 0; this.awards = 0; }

  /** Existing manual speed or auto-finish takes over immediately; never suspend and resume a rush. */
  public endRush(): void { this.rushMs = 0; }
  public get active(): boolean { return this.rushMs > 0; }
  public snapshot(): DispatchComboStatus {
    return { count: this.count, target: DISPATCH_COMBO_TARGET, continuityMs: this.continuityMs, windowMs: DISPATCH_COMBO_WINDOW_MS,
      remainingMs: this.rushMs, durationMs: DISPATCH_RUSH_MS, ...(this.awards ? { awards: this.awards } : {}) };
  }
}
