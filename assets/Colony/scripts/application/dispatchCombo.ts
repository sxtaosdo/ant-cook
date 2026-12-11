import { DISPATCH_COMBO_TARGET, DISPATCH_COMBO_STEP, DISPATCH_COMBO_WINDOW_MS, DISPATCH_RUSH_MS } from './antParameters';
export { DISPATCH_COMBO_TARGET, DISPATCH_COMBO_WINDOW_MS, DISPATCH_RUSH_MS } from './antParameters';
export const DISPATCH_RUSH_MULTIPLIER = 1.5 as const;

export interface DispatchComboStatus {
  readonly count: number;
  /** Absolute count of the next milestone within this streak. */
  readonly target: number;
  readonly milestone?: number;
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
  private interval = DISPATCH_COMBO_TARGET;
  private target = DISPATCH_COMBO_TARGET;
  private milestone = 0;
  private failed = false;

  public constructor(private readonly rushDurationMs = DISPATCH_RUSH_MS) {}

  /** Streak milestones are 50, 110, 180, 260… even when legacy speed wins priority. */
  public recordDispatch(cellId: string, legacyMultiplier: 1 | 2 | 3): boolean {
    if (this.failed || !cellId || this.dispatched.has(cellId)) return false;
    this.dispatched.add(cellId);
    this.continuityMs = DISPATCH_COMBO_WINDOW_MS;
    this.peak = Math.max(this.peak, ++this.count);
    if (this.count !== this.target) return false;
    this.milestone = this.count;
    this.interval += DISPATCH_COMBO_STEP;
    this.target += this.interval;
    if (legacyMultiplier === 1) { this.rushMs = this.rushDurationMs; this.awards++; }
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

  public breakStreak(): void {
    this.count = 0; this.continuityMs = 0; this.awards = 0; this.milestone = 0;
    this.interval = this.target = DISPATCH_COMBO_TARGET;
  }

  /** Existing manual speed or auto-finish takes over immediately; never suspend and resume a rush. */
  public endRush(): void { this.rushMs = 0; }
  public get active(): boolean { return this.rushMs > 0; }
  public snapshot(): DispatchComboStatus {
    return { count: this.count, target: this.target, continuityMs: this.continuityMs, windowMs: DISPATCH_COMBO_WINDOW_MS,
      remainingMs: this.rushMs, durationMs: this.rushDurationMs, ...(this.milestone ? { milestone: this.milestone } : {}),
      ...(this.awards ? { awards: this.awards } : {}) };
  }
}
