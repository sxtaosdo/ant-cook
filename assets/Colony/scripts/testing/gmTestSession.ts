import { DEBUG, PREVIEW } from 'cc/env';
import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import type { PlayerProgress, ProgressRound } from '../application/playerProgress';
import { RewardedAds } from '../application/rewardedAds';
import { GmPreferences } from '../application/userSettings';
import { PlayState } from '../presentation/pageStates/playState';
import { GmTestProfile } from './gmTestProfile';

/** Developer commands use the chosen save owner; only the checkbox preferences survive a reload. */
export class GmTestSession {
  private original: PlayerProgress | null = null;
  private originalAds: RewardedAds | null = null;
  private transitioning = false;
  private preferences: GmPreferences;
  private autoPausedForReset = false;
  private ownsWeekendProfile = false;
  public constructor(private readonly context: ColonySceneBootstrap) {
    this.preferences = new GmPreferences(this.available ? context.developerStorage : undefined);
  }
  public get available(): boolean { return DEBUG || PREVIEW; }
  public get active(): boolean { return this.original !== null; }
  public get isolated(): boolean { return this.active || this.preferences.isolated; }
  public get levelInfoVisible(): boolean { return this.available && this.preferences.levelInfoVisible; }
  public get autoEnabled(): boolean { return this.available && !this.autoPausedForReset && this.preferences.autoEnabled; }
  public get autoNeedsIsolation(): boolean { return this.autoEnabled && this.isolated && !this.active; }
  public get weekendPreview(): boolean { return this.available && this.preferences.weekendPreview; }
  public toggleWeekendPreview(): void {
    this.guard();
    this.preferences.update({ weekendPreview: !this.preferences.weekendPreview });
  }
  public toggleAuto(): void {
    this.guard();
    this.preferences.update({ autoEnabled: !this.preferences.autoEnabled });
    this.context.syncGmShortcut();
    if (!this.autoEnabled) PlayState.current(this.context)?.stopGmAutoSelection();
  }

  /** Weekend automation is only for a test profile, never a real dated order on the formal save. */
  public canAutoSelect(round: ProgressRound): boolean {
    return this.autoEnabled && (round.mode !== 'weekend-order' || this.active);
  }

  /** Both the overlay shortcut and the sheet start through the same save-owner check. */
  public async startEnabledAuto(): Promise<void> {
    const ctx = this.context, page = PlayState.current(ctx), round = ctx.round;
    if (!this.autoEnabled || !page || !round || ctx.destroyed || ctx.navigating || ctx.progressPopup
      || ctx.play?.snapshot().result !== 'PLAYING') return;
    if (!this.canAutoSelect(round)) {
      ctx.toast.show('限时活动请在隔离试玩中使用自动消除', 'gm-auto-activity'); return;
    }
    if (!this.autoNeedsIsolation) { page.resumeArmedGmAuto(); return; }
    // Legacy collection replay is bound to its owning archive. Arm the next entry instead of restarting it on the live save.
    if (round.legacyCollection || ctx.ads?.hasPendingReward()) {
      ctx.toast.show('自动消除已开启，将在下一局启用', 'gm-auto-armed'); return;
    }
    if (round.mode === 'daily') await PlayState.enterDaily(ctx);
    else await PlayState.enterLevel(ctx, round.levelId);
  }

  /** Called inside normal round entry, after outgoing-round settlement and ad cancellation. */
  public startArmedIsolatedRound(level: number, mode: Exclude<ProgressRound['mode'], 'weekend-order'>): ProgressRound | undefined {
    if (!this.autoNeedsIsolation) return undefined;
    this.guard();
    const profile = this.makeProfile();
    const round = profile.progress.startRound(level, mode);
    this.swapProfile(profile);
    return round;
  }
  public toggleLevelInfo(): void {
    this.guard();
    this.preferences.update({ levelInfoVisible: !this.preferences.levelInfoVisible });
  }
  public selectSave(isolated: boolean): void {
    this.guard();
    if (this.transitioning || (this.active && !isolated)) throw new Error('请先通过隔离存档开关结束测试');
    this.preferences.update({ isolated });
  }
  public async enter(targetLevel?: number): Promise<void> {
    this.guard();
    if (this.active) return;
    if (this.transitioning || this.context.navigating) throw new Error('正在切换测试档');
    const ctx = this.context;
    if (ctx.ads?.hasPendingReward()) throw new Error('视频奖励待保存，请先重试领取');
    this.transitioning = true;
    try {
      if (targetLevel !== undefined) {
        await PlayState.enterLevel(ctx, targetLevel, { kind: 'isolated', startRound: level => {
          const profile = this.makeProfile();
          const round = profile.progress.startRound(level);
          this.swapProfile(profile);
          return round;
        } });
        if (!this.active || ctx.app.error) throw new Error(ctx.app.error?.message ?? '未能进入目标关卡');
        return;
      }
      const round = ctx.round;
      await PlayState.goHome(ctx);
      if (PlayState.current(ctx) || ctx.app.error) throw new Error('当前对局未能安全结束');
      this.swapProfile(this.makeProfile());
      if (round?.mode === 'daily') await PlayState.enterDaily(ctx);
      else if (round) await PlayState.enterLevel(ctx, round.levelId);
      else await PlayState.goHome(ctx);
    } finally { this.transitioning = false; }
  }
  public async enterWeekendPreview(): Promise<void> {
    this.guard();
    if (!this.weekendPreview) throw new Error('未开启周末三单预览');
    if (this.active) return;
    try { await this.enter(); }
    finally { this.ownsWeekendProfile = this.active; }
  }
  public async exitWeekendPreview(): Promise<boolean> {
    if (!this.ownsWeekendProfile) return false;
    await this.exit();
    return true;
  }
  public async exit(): Promise<void> {
    this.guard();
    if (!this.original) return;
    if (this.transitioning) throw new Error('正在切换测试档');
    this.transitioning = true;
    try {
      await PlayState.goHome(this.context);
      if (PlayState.current(this.context) || this.context.app.error) throw new Error('测试对局未能结束');
      this.context.ads?.dispose();
      this.context.progress = this.original;
      this.context.ads = this.originalAds;
      this.original = null;
      this.originalAds = null;
      this.ownsWeekendProfile = false;
      await PlayState.goHome(this.context);
    } finally { this.transitioning = false; }
  }
  /** Confirmed destructive reset; deliberately targets the Ant local player, not just the test Map. */
  public async clearLocalCache(closeConfirmation: () => Promise<boolean>): Promise<boolean> {
    this.guard();
    const ctx = this.context;
    if (this.transitioning || ctx.navigating) throw new Error('正在切换档案，请稍后重试');
    const adBusy = (): boolean => [ctx.ads, this.originalAds].some(ad => ad?.isShowing() || ad?.hasPendingReward());
    if (adBusy()) throw new Error('请先结束视频或重试领奖');
    this.transitioning = true;
    // Stop the runner before teardown without rewriting the saved switch if the reset is cancelled.
    let cleared = false;
    this.autoPausedForReset = true;
    try {
      ctx.syncGmShortcut();
      PlayState.current(ctx)?.stopGmAutoSelection();
      if (!await closeConfirmation() || ctx.destroyed) return false;
      if (adBusy()) throw new Error('请先结束视频或重试领奖');
      await PlayState.goHome(ctx);
      if (ctx.destroyed) return false;
      if (PlayState.current(ctx) || ctx.app.error) throw new Error('当前对局未能安全结束');
      ctx.resetLocalPlayerCache();
      cleared = true;
      this.originalAds?.dispose();
      this.original = this.originalAds = null;
      this.ownsWeekendProfile = false;
      this.preferences = new GmPreferences(ctx.developerStorage);
      await PlayState.goHome(ctx);
      return true;
    } finally {
      this.transitioning = false;
      this.autoPausedForReset = false;
      if (!ctx.destroyed) {
        ctx.syncGmShortcut();
        if (!cleared && !ctx.progressPopup) PlayState.current(ctx)?.resumeArmedGmAuto();
      }
    }
  }
  public async run(action: string, selectedLevel?: number): Promise<void> {
    this.guard();
    const ctx = this.context;
    if (!ctx.progress || (!ctx.catalog && !ctx.play) || this.transitioning || ctx.navigating) throw new Error('当前无法执行GM命令');
    if (ctx.ads?.hasPendingReward()) throw new Error('视频奖励待保存，请先重试领取');
    const level = selectedLevel ?? ctx.round?.levelId ?? ctx.play?.snapshot().level ?? ctx.progress.nextLevel();
    if (action === 'level' || action === 'next') {
      if (action === 'next' && (ctx.round?.mode === 'daily' || level >= 60)) throw new Error('当前没有下一关');
      const target = action === 'next' ? level + 1 : level;
      if (!Number.isInteger(target) || target < 1 || target > 60) throw new Error('关卡范围为1–60');
      // An isolated first jump opens the destination in the new save without mounting the source again.
      if (this.isolated && !this.active) await this.enter(target);
      else await PlayState.enterLevel(ctx, target, this.active ? undefined : { kind: 'live' });
      if (ctx.app.error) throw new Error(ctx.app.error.message);
      return;
    }
    if (action === 'coins' || action === 'diamonds' || action === 'speed') {
      if (this.isolated && !this.active) await this.enter();
      if (action === 'speed') PlayState.current(ctx)?.refreshBoostBalance();
      if (this.active) ctx.progress.applyTestResources(action);
      else ctx.progress.applyDeveloperResources(action);
      const resources = ctx.progress!.snapshot();
      ctx.hudView?.setResources(resources.coins, resources.diamonds);
      ctx.homeView?.refresh(ctx.progress!);
      return;
    }
    if (action === 'success' || action === 'fail') {
      if (this.isolated && !this.active) await this.enter();
      const page = PlayState.current(ctx);
      if (!page) throw new Error('请先进入一个关卡');
      await page.showResultPreview(action === 'success'); return;
    }
    throw new Error('未知GM操作');
  }
  private makeProfile(): GmTestProfile {
    const { progress, leaderboardConfig, socialConfig } = this.context;
    if (!progress || !leaderboardConfig || !socialConfig) throw new Error('游戏未准备完成');
    return new GmTestProfile(progress.snapshot(), leaderboardConfig, socialConfig, () => Date.now());
  }
  private swapProfile(profile: GmTestProfile): void {
    const ctx = this.context;
    this.original = ctx.progress;
    this.originalAds = ctx.ads;
    ctx.progress = profile.progress;
    ctx.ads = new RewardedAds(null, {}, () => ctx.round?.id ?? '');
  }
  private guard(): void { if (!this.available || this.context.destroyed) throw new Error('GM仅在开发与Preview可用'); }
}
