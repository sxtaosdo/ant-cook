import { director, Director, game, Game } from 'cc';
import { SpeedBoostSession, type SpeedMultiplier } from '../application/speedBoost';
import { DISPATCH_RUSH_MULTIPLIER, type DispatchComboManager, type DispatchComboStatus } from '../application/dispatchCombo';
import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import { ProgressPresentation } from './progressPresentation';
import type { TransportPresentation } from './transportPresentation';

export type EffectiveSpeedMultiplier = SpeedMultiplier | typeof DISPATCH_RUSH_MULTIPLIER;

/** Round-local rate and lifecycle; the durable time balance belongs to progress. */
export class SpeedBoostPresentation {
  private readonly boost: SpeedBoostSession;
  private suspended = false;
  private fractionMs = 0;
  private shownBalanceMs = 0;
  private skipResumeFrame = false;
  private lastComboTick = this.now();
  private disposed = false;
  private finished = false;
  private queuedExhaustion = false;
  private popupAttempt = false;
  private popupEpoch = 0;
  private readonly ownsRound: () => boolean;
  public constructor(private readonly context: ColonySceneBootstrap, private readonly transport: TransportPresentation,
    private readonly combo?: DispatchComboManager,
    private readonly renderCombo?: (status: DispatchComboStatus, shownRate: EffectiveSpeedMultiplier, visualDeltaMs: number) => void,
    private readonly onBoostStart?: () => void,
    private readonly onInterruptRushSound?: () => void,
    private readonly onFreeFinish?: () => void) {
    this.boost = new SpeedBoostSession(context.progress!);
    const generation = context.generation, page = context.StateMachine.current, roundId = context.round?.id;
    this.ownsRound = () => !this.disposed && !context.destroyed && !context.navigating
      && context.generation === generation && context.StateMachine.current === page && context.round?.id === roundId
      && context.play?.snapshot().result === 'PLAYING';
    context.hudView!.bind(
      this.cycle,
      () => { void ProgressPresentation.open(context, 'settings'); },
      () => { void ProgressPresentation.open(context, 'leaderboard'); },
    );
    director.on(Director.EVENT_BEFORE_UPDATE, this.update, this);
    game.on(Game.EVENT_HIDE, this.hide, this);
    game.on(Game.EVENT_SHOW, this.show, this);
    this.render();
  }
  public dispose(): void {
    this.disposed = true;
    this.cancelExhaustion();
    director.off(Director.EVENT_BEFORE_UPDATE, this.update, this);
    game.off(Game.EVENT_HIDE, this.hide, this);
    game.off(Game.EVENT_SHOW, this.show, this);
    try { this.boost.stop(); } catch { this.context.hudView?.setFeedback('加速时间保存未完成'); }
    this.transport.setSpeedMultiplier(1);
  }
  public startFreeFinish(): void {
    this.cancelExhaustion();
    this.fractionMs = 0;
    const sourceBefore = this.boost.source, wasAtFullSpeed = this.boost.multiplier === 3;
    try { this.boost.startFreeFinish(); } catch { this.context.hudView?.setFeedback('未用加速时间待保存，将自动重试'); }
    this.render();
    if (sourceBefore !== 'freeFinish' && !this.finished && this.boost.source === 'freeFinish' && this.ownsRound()) this.onFreeFinish?.();
    if (!wasAtFullSpeed && this.boost.multiplier === 3) this.cueBoostStart();
  }
  public get evidence(): { multiplier: number; source: string; remainingMs: number } {
    return { multiplier: this.boost.multiplier, source: this.boost.source, remainingMs: this.boost.read().remainingMs };
  }
  public recordDispatch(cellId: string): void {
    if (this.suspended || this.disposed || !this.combo) return;
    // Check the deadline before accepting a launch, even if no frame arrived during the gap.
    const hadStreak = this.combo.snapshot().count > 0;
    const active = this.combo.active;
    this.tickCombo();
    if (active !== this.combo.active || (hadStreak && this.combo.snapshot().count === 0)) this.syncCombo();
    // Earned feedback belongs to the bolt landing, not the shared manual/finish cue.
    if (this.combo.recordDispatch(cellId, this.boost.multiplier)) this.syncCombo();
  }
  public stopForNavigation(): void {
    this.onInterruptRushSound?.();
    this.combo?.breakStreak();
    this.combo?.endRush();
    this.resetLegacy();
  }
  /** Render a hundred immediately, including a refresh while already at 1.5×. */
  public syncCombo(): void { if (!this.disposed) this.renderTransportRate(); }
  public finishRound(failed = false): void {
    this.finished = true;
    if (failed) { this.combo?.fail(); this.onInterruptRushSound?.(); }
    else this.combo?.endRush();
    this.syncCombo();
  }
  private resetLegacy(): void {
    this.cancelExhaustion();
    this.boost.stop();
    this.fractionMs = 0;
    this.render();
  }
  public refreshBalance(): void {
    if (this.boost.source === 'freeFinish') this.startFreeFinish();
    else this.resetLegacy();
  }
  private readonly cycle = (): void => {
    if (this.context.inputLocked || !this.ownsRound()) return;
    try {
      const previous = this.boost.multiplier;
      const exhausted = this.boost.cycle();
      this.suspended = false;
      this.fractionMs = 0;
      this.render();
      if (this.boost.multiplier > previous) this.cueBoostStart();
      if (exhausted) this.queuedExhaustion = true;
      else this.cancelExhaustion();
      this.tryShowExhaustion();
    } catch { this.fail(); }
  };
  private readonly update = (): void => {
    if (this.suspended || this.disposed) return;
    try {
      if (this.skipResumeFrame) { this.skipResumeFrame = false; this.render(); this.tryShowExhaustion(); return; }
      const elapsedMs = director.getDeltaTime() * 1000;
      const timed = this.boost.multiplier !== 1 && this.boost.source === 'manual';
      const consuming = timed && this.transport.evidence.activeWorkers > 0;
      this.fractionMs = consuming ? this.fractionMs + elapsedMs : 0;
      const ms = Math.floor(this.fractionMs);
      this.fractionMs -= ms;
      this.tickCombo();
      this.boost.advance(ms, consumed => this.context.dailyActivity?.boost(consumed));
      this.render(elapsedMs);
      if (timed && this.boost.multiplier === 1 && this.boost.read().remainingMs === 0) this.queuedExhaustion = true;
      this.tryShowExhaustion();
    } catch { this.fail(); }
  };
  private now(): number { return globalThis.performance?.now() ?? Date.now(); }
  private tickCombo(): void {
    if (!this.combo) return;
    const now = this.now();
    this.combo.advance(now - this.lastComboTick);
    this.lastComboTick = now;
  }
  private stillExhausted(): boolean {
    return this.boost.source === 'manual' && this.boost.multiplier === 1 && this.boost.read().remainingMs === 0;
  }
  private cancelExhaustion(): void {
    this.queuedExhaustion = false;
    this.popupAttempt = false;
    this.popupEpoch++;
  }
  private tryShowExhaustion(): void {
    if (!this.queuedExhaustion || this.popupAttempt) return;
    if (!this.ownsRound() || !this.stillExhausted()) { this.cancelExhaustion(); return; }
    if (this.suspended || this.context.inputLocked || this.context.progressPopup) return;
    const epoch = this.popupEpoch;
    this.popupAttempt = true;
    void ProgressPresentation.open(this.context, 'speed', () => {
      if (epoch !== this.popupEpoch || !this.ownsRound()) return;
      try { this.render(); } catch { this.fail(); }
    }, () => epoch === this.popupEpoch && this.ownsRound() && this.stillExhausted()
      && !this.suspended && !this.context.inputLocked && !this.context.progressPopup)
      .then(accepted => { if (epoch === this.popupEpoch && accepted) this.queuedExhaustion = false; })
      .catch(() => { if (epoch === this.popupEpoch && this.ownsRound()) this.fail(); })
      .finally(() => { if (epoch === this.popupEpoch) this.popupAttempt = false; });
  }
  private cueBoostStart(): void {
    if (!this.finished && !this.suspended && this.ownsRound()) this.onBoostStart?.();
  }
  private renderTransportRate(visualDeltaMs = 0): void {
    if (this.boost.multiplier !== 1) this.combo?.endRush();
    const status = this.combo?.snapshot();
    const rate = this.combo?.active ? DISPATCH_RUSH_MULTIPLIER : this.boost.multiplier;
    this.transport.setSpeedMultiplier(rate);
    const visible = !this.finished && !this.suspended;
    if (visible && rate === DISPATCH_RUSH_MULTIPLIER && status) {
      this.context.hudView!.setSpeedBoost(rate, status.remainingMs, 'rush');
    } else this.context.hudView!.setSpeedBoost(this.boost.multiplier, this.shownBalanceMs, this.boost.source);
    if (status) this.renderCombo?.(status, visible ? rate : 1, visualDeltaMs);
  }
  private render(visualDeltaMs = 0): void {
    this.shownBalanceMs = this.boost.read().remainingMs;
    this.renderTransportRate(visualDeltaMs);
  }
  private fail(): void {
    this.cancelExhaustion();
    this.shownBalanceMs = 0;
    if (this.boost.source === 'freeFinish') {
      this.renderTransportRate();
      return;
    }
    try { this.boost.stop(); } catch { /* The already reserved second remains spent. */ }
    this.combo?.endRush();
    this.renderTransportRate();
    this.context.hudView!.setFeedback('加速时间保存失败，请稍后重试');
    this.suspended = true;
  }
  private readonly hide = (): void => {
    this.suspended = true;
    this.fractionMs = 0;
    this.onInterruptRushSound?.();
    this.combo?.breakStreak();
    this.combo?.endRush();
    this.syncCombo();
  };
  private readonly show = (): void => {
    this.suspended = false;
    this.fractionMs = 0;
    this.lastComboTick = this.now();
    this.skipResumeFrame = true;
  };
}
