import type { IState } from 'db://shidai3/index';
import mk from 'mk';
import { JsonAsset } from 'cc';
import { LEGACY_COLLECTION_TARGETS } from '../../application/collectionObject';
import { RuntimeLevelCatalog } from '../../application/runtimeLevelCatalog';
import type { ColonyTool, ColonyReadModel } from '../../application/contracts';
import type { ColonySceneBootstrap } from '../../bootstrap/colonySceneBootstrap';
import { ColonyUtil } from '../../colonyUtil';
import { ColonyFlowModel, EMPTY_GAME_SNAPSHOT, type ObservableEvent, type TrialTool } from '../../gameModel';
import { createChallengeCatalog, themeForLevel } from '../../application/operationalLevels';
import type { PlayerProgress, ProgressRound, Settlement, SupplyTool } from '../../application/playerProgress';
import { queenFor, DEFAULT_QUEEN, type QueenId } from '../../application/supplyCatalog';
import { WEEKEND_ORDERS, WEEKEND_ORDER_PREVIEW } from '../../application/timedActivities';
import { ANT } from '../../application/antParameters';
import { ProgressPresentation } from '../progressPresentation';
import { ConstructionState } from './constructionState';
import { readReceiptItem } from '../constructionPresentation';
import { ResultFailControl } from '../../../popups/resultFail/script/resultFailControl';
import { ColonyResultFailView } from '../../../popups/resultFail/script/resultFailView';
import { successReceiptRoute, swallowMkInterrupt, type CollectionSoundPhase, type ResultPopupNav } from '../../../popups/resultPopupNav';
import { ResultSuccessControl } from '../../../popups/resultSuccess/script/resultSuccessControl';
import { ColonyResultSuccessView } from '../../../popups/resultSuccess/script/resultSuccessView';
import { BoardPresentation } from '../boardPresentation';
import type { ColonySoundName, HardSoundName, RushSoundName } from '../colonyViews';
import { CollectionFlightPresentation } from '../collectionFlightPresentation';
import { TransportPresentation } from '../transportPresentation';
import { SpeedBoostPresentation } from '../speedBoostPresentation';
import { prepareThemePresentation, resolveRoundPresentation } from '../themePresentation';
import { contentAsset, contentAssetPath, loadAntContent } from '../contentBundles';
import { loadQueenArtwork } from '../queenBundleArtwork';
import { loadMainLevel } from '../mainContentLoading';
import { HomeState } from './homeState';
import { layoutPlay, mountPage, unmountPlay } from '../pageNodes';
import { keepStallVisible, type RestockBridge } from '../restockBridge';
import { findGmWinningPlan, GM_ATTEMPT_MS, nextGmLaunch, type GmWinningStep } from '../../testing/gmWinningPlan';
import { HardLevelNotice } from '../hardLevelNotice';
import { GameplayFeedbackText } from '../gameplayFeedback';
import { DispatchComboManager, type DispatchComboStatus } from '../../application/dispatchCombo';
import { canDispatchTransport, TRANSPORT_DISPATCH_INTERVAL_MS } from '../../application/transportCadence';
import { DispatchComboPresentation } from '../dispatchComboPresentation';
import { TransportFeedback } from '../transportFeedback';

export type ColonyTransportEvidence = Readonly<import('../transportPresentation').TransportEvidence>;
const EMPTY_TRANSPORT_EVIDENCE: ColonyTransportEvidence = { movementScale: 1, boostMultiplier: 1, movingWorkers: 0,
  outboundCrawls: 0, returnsToHole: 0, activeWorkers: 0, maxConcurrentColors: 0, spawnedByColor: {} };
type ResultControl = ResultSuccessControl | ResultFailControl;
type DeveloperLevelEntry = { readonly kind: 'live' } | { readonly kind: 'isolated'; startRound(level: number): ProgressRound };

/** 对局页：投影 ReadModel、处理输入、驱动棋盘/搬运表现与结算导航。 */
export class PlayState implements IState<ColonySceneBootstrap> {
  public context!: ColonySceneBootstrap;
  private board: BoardPresentation | null = null;
  private transport: TransportPresentation | null = null;
  private collectionFlight: CollectionFlightPresentation | null = null;
  private speedBoost: SpeedBoostPresentation | null = null;
  private combo: DispatchComboManager | null = null;
  private comboView: DispatchComboPresentation | null = null;
  private lastDispatchAt = -Infinity;
  private transportLoop: Promise<void> | null = null;
  private readonly transportTasks = new Set<Promise<void>>();
  private readonly workersByGroup = new Map<string, number>();
  private aimingTool: TrialTool | null = null;
  private assistedSelection = false;
  private toolInputBusy = false;
  private lampShowing = false;
  private firstSwapTarget: string | null = null;
  private resultControl: ResultControl | null = null;
  private ending: Promise<void> | null = null;
  private releaseResultCoins: (() => void) | null = null;
  private pendingSelections = 0;
  private gmAuto: object | null = null;
  private gmAutoStalledAt: string | null = null;
  /** Only current-round selection clues for the retry panel, never persisted. */
  private lastSelectedStackIds: readonly string[] = [];
  // Runtime-only permission: a live GM jump can continue on the same save, not unlock boards in it.
  private static readonly restockBridges = new WeakMap<ColonySceneBootstrap, RestockBridge & { fromLevel: number | null }>();
  private static readonly liveDeveloperRounds = new WeakMap<ProgressRound, PlayerProgress>();
  private readonly waitingStacks = new Set<string>();
  private readonly hardNotice = new HardLevelNotice();
  public static readonly transportDispatchIntervalMs = TRANSPORT_DISPATCH_INTERVAL_MS;
  /** 导航之前先重试当前终局的持久结算，写入失败不得丢弃棋盘。 */
  public static settleCurrent(context: ColonySceneBootstrap): Settlement | null {
    if (context.ads?.hasPendingReward()) throw new Error('视频奖励待保存，请先重试领取');
    const snapshot = context.play?.snapshot();
    if (!snapshot || snapshot.result === 'PLAYING' || !context.progress || !context.round) return null;
    const owner = this.current(context);
    return context.progress.settleRound(context.round.id, snapshot.result, snapshot.transported, [...context.play!.usedToolList()],
      owner?.combo?.peakDispatch ?? 0, owner?.assistedSelection ?? false);
  }
  /** 从 Context 组装只读投影。 */
  public static read(context: ColonySceneBootstrap): ColonyReadModel {
    const snapshot = context.play?.snapshot() ?? { ...EMPTY_GAME_SNAPSHOT, level: context.progress?.nextLevel() ?? 1 };
    return {
      currentLevel: snapshot.level,
      maxLevel: context.catalog?.levels.length ?? 0,
      usedTools: context.play?.usedToolList() ?? [],
      result: snapshot.result,
      snapshot,
      lastEvents: context.play?.lastEventList() ?? [],
      lastDispatchRound: context.play?.lastDispatchRoundList() ?? [],
      suggestedStackId: context.play?.suggestedStack() ?? null,
      error: context.app.error === null ? null : { ...context.app.error },
    };
  }
  /** 重置指定关卡并进入 PlayState。 */
  public static async enterLevel(context: ColonySceneBootstrap, level: number, developer?: DeveloperLevelEntry, restock = false, legacy = false, queen?: QueenId): Promise<void> {
    if (context.destroyed || !context.catalog || context.navigating || (developer && !context.gm?.available)) return;
    context.navigating = true; let entered = false; let boardPrepared = false;
    let bridge: RestockBridge | undefined;
    try {
      if (!context.progress) return;
      const progressAtRequest = context.progress;
      let catalog = await loadMainLevel(context, level);
      if (!catalog || context.destroyed || context.progress !== progressAtRequest) return;
      if (legacy) {
        if (!context.progress.snapshot().legacyCollectionLevels?.includes(level)) throw new Error('没有此关的旧版收货记录');
        const archive = await mk.asset.get('db://assets/Colony/config/collection-archive-v1.json', JsonAsset, context.node);
        if (context.destroyed || !context.progress) return;
        catalog = RuntimeLevelCatalog.legacyReplay(archive?.json, catalog, level);
      }
      if (context.progress !== progressAtRequest) return;
      const next = new ColonyFlowModel(catalog, 'animation', level);
      boardPrepared = true;
      PlayState.settleCurrent(context);
      PlayState.current(context)?.prepareNavigation();
      context.ads?.cancel();
      // Only switch owners after settlement, boost refund and ad cancellation on the outgoing round.
      const fromLevel = context.round?.mode === 'main' && context.round.levelId + 1 === level ? context.round.levelId : null;
      const owner = context.progress;
      context.round = legacy ? owner.startRound(level, 'main', true, queen) : developer?.kind === 'isolated' ? developer.startRound(level)
        : context.gm?.startArmedIsolatedRound?.(level, 'main')
          ?? (developer?.kind === 'live' ? owner.startDeveloperRound(level) : owner.startRound(level, 'main', false, queen));
      if (developer?.kind === 'live' && context.progress === owner) PlayState.liveDeveloperRounds.set(context.round, owner);
      context.play = next;
      if (restock && context.playRoot && context.popupRoot) {
        const board = context.boardView?.node;
        bridge = keepStallVisible(context.node, context.popupRoot, [board?.getChildByName('BackgroundArt'),
          board?.getChildByName('BoardFrame'), board?.getChildByName('AntHole'),
          ...(context.slotView?.restockArt ?? []), ...(context.toolBarView?.restockArt ?? [])]);
        if (fromLevel !== null) context.hudView?.holdCompletedRail(bridge.node, fromLevel);
        PlayState.restockBridges.set(context, { ...bridge, fromLevel });
      }
      context.app.clearError();
      context.generation += 1;
      entered = true; await context.StateMachine.changeState(PlayState);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      context.app.setError({ code: 'INVALID_OPERATION', message });
      const feedback = boardPrepared ? '保存未完成，请释放存储空间后重试' : '关卡加载失败，请重试';
      context.hudView?.setFeedback(feedback);
      if (!entered && !boardPrepared) context.toast.show(feedback, 'content-load', String(level));
      bridge?.release();
      await HomeState.recover(context, message, entered);
    } finally {
      if (bridge) { bridge.release(); PlayState.restockBridges.delete(context); }
      context.navigating = false;
      PlayState.current(context)?.resumeArmedGmAuto();
    }
  }
  public static async enterDaily(context: ColonySceneBootstrap, queen?: QueenId): Promise<void> {
    if (!context.progress || context.destroyed || context.navigating) return;
    context.navigating = true; let entered = false;
    try {
    PlayState.settleCurrent(context);
    PlayState.current(context)?.prepareNavigation();
    context.ads?.cancel();
    const level = context.progress.dailyChallengeIndex() + 1;
    context.round = context.gm?.startArmedIsolatedRound?.(level, 'daily') ?? context.progress.startRound(level, 'daily', false, queen);
    context.play = new ColonyFlowModel(createChallengeCatalog(context.round.day), 'animation');
    context.generation += 1;
    context.app.clearError();
    entered = true; await context.StateMachine.changeState(PlayState);
    } catch (cause) { await HomeState.recover(context, String(cause), entered); throw cause;
    } finally {
      context.navigating = false;
      PlayState.current(context)?.resumeArmedGmAuto();
    }
  }
  public static weekendOrderOpen(context: ColonySceneBootstrap, day: string): boolean {
    if (day === WEEKEND_ORDER_PREVIEW) return Boolean(context.gm?.weekendPreview && context.gm.active);
    return context.progress?.eventWindows().some(w => w.id === 'weekend' && w.day === day && w.phase === 'open') ?? false;
  }
  public static async enterWeekendOrder(context: ColonySceneBootstrap, level: number, day: string, queen?: QueenId): Promise<void> {
    if (!context.progress || !context.catalog || context.destroyed || context.navigating) return;
    if (!PlayState.weekendOrderOpen(context, day)) throw new Error('该届周末三单未开放');
    context.navigating = true; let entered = false;
    try {
      const owner = context.progress;
      const order = WEEKEND_ORDERS.find(entry => entry.level === level);
      const content = await loadAntContent('event', 'weekend-orders');
      if (context.destroyed || context.progress !== owner) return;
      const art = order && content.order(order.level);
      if (!order || !art) throw new Error(`活动内容未配置：${level}`);
      const file = await contentAsset(contentAssetPath(content, art.board), JsonAsset, context.node);
      if (context.destroyed || context.progress !== owner) return;
      if (!file) throw new Error('活动棋盘加载失败，请重试');
      const board = RuntimeLevelCatalog.parseActivityBoards(file.json, [order]);
      if (!PlayState.weekendOrderOpen(context, day)) throw new Error('该届周末三单未开放');
      const next = new ColonyFlowModel(RuntimeLevelCatalog.forWeekendOrder(context.catalog, level, board), 'animation', level);
      PlayState.settleCurrent(context);
      PlayState.current(context)?.prepareNavigation();
      context.ads?.cancel();
      context.round = context.progress.startWeekendOrder(level, day, queen);
      context.play = next;
      context.weekendOrderArt = art;
      context.app.clearError(); context.generation++;
      entered = true; await context.StateMachine.changeState(PlayState);
    } catch (cause) { await HomeState.recover(context, String(cause), entered); throw cause;
    } finally {
      context.navigating = false;
      PlayState.current(context)?.resumeArmedGmAuto();
    }
  }
  public static async returnToWeekendOrders(context: ColonySceneBootstrap, day: string): Promise<void> {
    const returned = day === WEEKEND_ORDER_PREVIEW && await context.gm?.exitWeekendPreview();
    if (!returned) await PlayState.goHome(context);
    if (!context.destroyed && context.round === null) {
      await ProgressPresentation.open(context, 'events');
    }
  }
  /** 重置后返回 HomeState。 */
  public static async goHome(context: ColonySceneBootstrap): Promise<void> {
    if (context.destroyed || !context.catalog || context.navigating) return;
    context.navigating = true;
    try {
      PlayState.settleCurrent(context);
      PlayState.current(context)?.prepareNavigation();
      context.ads?.cancel();
      context.play = null;
      context.round = null;
      context.weekendOrderArt = undefined;
      context.app.clearError();
      context.generation += 1;
      await context.StateMachine.changeState(HomeState);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      context.app.setError({ code: 'INVALID_OPERATION', message });
      context.hudView?.setFeedback('保存未完成，请释放存储空间后重试');
    } finally { context.navigating = false; }
  }
  /** 若当前状态机页为 Play 则返回实例。 */
  public static current(context: ColonySceneBootstrap): PlayState | null {
    return context.StateMachine.current instanceof PlayState ? context.StateMachine.current : null;
  }

  public get transportEvidence(): ColonyTransportEvidence {
    return this.transport?.evidence ?? EMPTY_TRANSPORT_EVIDENCE;
  }
  public get pooledCount(): number {
    return (this.board?.pooledCount ?? 0) + (this.transport?.pooledCount ?? 0);
  }
  public get speedEvidence(): { multiplier: number; source: string; remainingMs: number } | null { return this.speedBoost?.evidence ?? null; }
  public get dispatchComboEvidence(): DispatchComboStatus | null { return this.combo?.snapshot() ?? null; }
  private checkFreeFinish(): void {
    if (!this.context.destroyed && PlayState.current(this.context) === this && this.pendingSelections === 0 && this.context.play?.selectableQueueExhausted) this.speedBoost?.startFreeFinish();
  }
  public prepareNavigation(): void { this.speedBoost?.stopForNavigation(); }
  public refreshBoostBalance(): void { this.speedBoost?.refreshBalance(); }
  public async showResultPreview(success: boolean): Promise<void> {
    if (!this.context.gm?.available) throw new Error('GM Preview required'); await this.showResult(success, true);
  }

  public async enter(): Promise<void> {
    const session = this.context;
    if (!await mountPage(session, 'playRoot', () => session.StateMachine.current === this)) return;
    const bridge = PlayState.restockBridges.get(session);
    // Keep serialized placeholders behind the old stall until the next art and entrance are ready.
    if (bridge?.node.isValid) session.playRoot!.setSiblingIndex(bridge.node.getSiblingIndex());
    const read = PlayState.read(session);
    const activity = session.round?.mode === 'weekend-order';
    const queen = queenFor(session.round?.queenId) ?? queenFor(DEFAULT_QUEEN)!;
    const target = session.round?.mode === 'main' ? themeForLevel(read.currentLevel) : null;
    const legacyItem = target && session.round?.legacyCollection && target.theme.items.find(item => item.id === LEGACY_COLLECTION_TARGETS[read.currentLevel]);
    const themeTarget = legacyItem ? { ...target!, item: legacyItem } : target;
    const presentation = resolveRoundPresentation(session, read.currentLevel, themeTarget?.theme.id);
    const round = session.round;
    const hard = (round?.mode === 'main' || activity) && session.difficultyKinds.get(read.currentLevel) === 'H';
    const queenArt = hard || (presentation.delivery === 'cart' && queen.cartTrim !== 'wood') ? await loadQueenArtwork(session, queen.id) : undefined;
    const portrait = queenArt?.portrait ?? (hard && queen.id !== DEFAULT_QUEEN ? (await loadQueenArtwork(session, DEFAULT_QUEEN))?.portrait : null);
    if (session.destroyed || PlayState.current(session) !== this) return;
    this.lastSelectedStackIds = [];
    this.assistedSelection = false;
    const boardView = session.boardView!;
    const slotView = session.slotView!;
    const hudView = session.hudView!;
    const toolBarView = session.toolBarView!;
    if (!session.cellFrame) throw new Error('Missing serialized board cell SpriteFrame');
    const board = this.board = new BoardPresentation(
      boardView.content,
      slotView.content,
      slotView.slots,
      slotView.stackSpriteFrame,
      session.cellFrame,
      session.stackRoot!,
      (stackId) => { void this.tapStack(stackId); },
    );
    this.transport = new TransportPresentation(
      session.transportRoot!,
      boardView.content,
      session.antCourierFrame,
      session.cellFrame,
      session.antTransportHeadings,
      presentation.transport,
    );
    this.collectionFlight = new CollectionFlightPresentation(hudView, session.collectionFrames!, read.snapshot.board.length,
      index => board.getSlotWorldPosition(index), color => board.stockColor(color));
    this.transport.configureMovement(session.round?.mode === 'daily' ? 'daily' : 'main', read.currentLevel);
    session.homeView!.setVisible(false);
    session.inputLocked = true;
    session.playRoot!.active = true;
    session.setGmShortcutVisible(true);
    layoutPlay(session);
    const ink = session.playHudInk;
    if (ink) { hudView.setPlayInk(ink); toolBarView.setPlayInk(ink); }
    hudView.mountLevelInfo(slotView.node, message => session.toast.show(message, 'round-feedback', message));
    hudView.setLevel(read.currentLevel);
    session.refreshProfile();
    toolBarView.setFirstLevelSkin(false);
    this.refreshToolCounts();
    this.combo = new DispatchComboManager(queen.rushMs);
    this.lastDispatchAt = -Infinity;
    this.speedBoost = new SpeedBoostPresentation(session, this.transport, this.combo,
      (status, rate, delta) => this.comboView?.render(status, rate, delta),
      () => { void this.playSound('speed-start', 0.38).catch(cause => console.warn('Speed sound failed', cause)); },
      () => this.comboView?.hush(),
      () => { this.cancelTrialTool(); toolBarView.stowForFinish(); });
    toolBarView.bind((tool, details) => { void this.tapTool(tool, details); });
    const transport = this.transport;
    const generation = session.generation;
    const current = (): boolean => !session.destroyed && session.generation === generation && this.board === board && this.transport === transport;
    const hardPlay = hard ? session.play : null;
    const firstChallenge = hard && round && session.progress?.isFirstChallengeToday(round.id);
    const pool = hardPlay?.hardSupplyPool() ?? [];
    // Keep the existing player/level selection. Retries only display this icon; they never draw or grant again.
    const seed = `${session.profile?.snapshot().playerId ?? 'local'}:hard:${read.currentLevel}`;
    let roll = 2166136261;
    for (const char of seed) roll = Math.imul(roll ^ char.charCodeAt(0), 16777619);
    const tool = pool[(roll >>> 0) % pool.length];
    let supplyGranted = false;
    const playHardCue = (name: HardSoundName): (() => void) | undefined => {
      const unit = session.audioUnits.get(name);
      if (!unit || !current() || session.settings?.snapshot().soundEnabled === false) return;
      let stopped = false;
      void mk.audio.play(unit, { volumeNum: .50 }).then(playing => {
        if (playing && (stopped || !current())) mk.audio.stop(playing);
      }).catch(cause => console.warn('Hard-level sound unavailable', cause));
      return () => { stopped = true; mk.audio.stop(unit); };
    };
    let revealQueenCargo: ((landed: boolean) => void) | undefined;
    const queenLanding = hard && session.hardLevelNoticePrefab && portrait
      ? new Promise<boolean>(resolve => { revealQueenCargo = resolve; }) : undefined;
    const warning = hard ? this.hardNotice.show(session.hardLevelNoticePrefab, session.popupRoot!, current, tool ? {
      tool, shovel: toolBarView.supplyShovel,
      delivery: firstChallenge ? {
        pool, amount: queen.hardSupply, target: () => toolBarView.supplyTarget(tool),
        onLanding: () => { supplyGranted = current() && session.play === hardPlay && (hardPlay?.grantHardSupply(tool, queen.hardSupply) ?? false); },
      } : undefined,
    } : undefined, portrait ?? null, playHardCue, () => revealQueenCargo?.(true)).then(complete => {
      // If the visual was skipped or cancelled before the queen arrived, do not leave tiles hidden.
      revealQueenCargo?.(false);
      // The old count stays visible while the receiving icon pulses.
      if (complete && supplyGranted && current() && session.play === hardPlay) this.refreshToolCounts();
    }) : undefined;
    await prepareThemePresentation(session, board, transport, read, themeTarget, current, bridge && (() => {
      if (bridge.fromLevel !== null) hudView.playRailAdvance(bridge.fromLevel);
      bridge.release();
    }), () => {
      slotView.showBaseSlots(read.snapshot.slots.length);
      slotView.showRewardedSlot(read.snapshot.slots.length, () => { void this.tapRewardedSlot(); });
      const hole = boardView.node.getChildByName('AntHole');
      if (!hole) return;
      const kind = hole.activeInHierarchy ? presentation.delivery : 'hole';
      const feedback = new TransportFeedback(boardView.node, hole, kind, session.deliveryStations?.get(kind), queen.cartTrim, color => board.stockColor(color), queenArt?.content.decorateCart);
      transport.setFeedback(feedback);
      return feedback.enter();
    }, queenLanding);
    if (!current()) return;
    const scenery = boardView.node.getChildByName('BackgroundArt');
    const started = new Set<mk.Audio_.Unit>();
    let cueGeneration = 0;
    const stopCue = (): void => {
      cueGeneration++;
      for (const unit of started) mk.audio.stop(unit);
      started.clear();
    };
    this.comboView = new DispatchComboPresentation(hudView.comboAnchor, scenery, session.playRoot!, hudView.speedBoltTarget, {
      play: (name: RushSoundName) => {
        if (!current() || session.settings?.snapshot().soundEnabled === false) return;
        const unit = session.audioUnits.get(name);
        if (!unit) return;
        const id = cueGeneration; started.add(unit);
        void mk.audio.play(unit, { volumeNum: .43 }).then(() => {
          if (cueGeneration !== id && !started.has(unit)) mk.audio.stop(unit);
        }).catch(cause => console.warn('Rush sound unavailable', cause));
      }, stop: stopCue,
    }, ink);
    this.speedBoost.syncCombo();
    if (session.gm?.levelInfoVisible) this.refreshLevelInfo();
    if (warning) await warning;
    if (!current()) return;
    session.inputLocked = false;
    ProgressPresentation.notifyPartnerUnlock(session);
    session.guide?.open();
  }

  public resumeArmedGmAuto(): void {
    const session = this.context;
    if (session.gm?.autoEnabled && !session.gm.autoNeedsIsolation && !session.navigating && session.round) this.startGmAutoSelection();
  }

  /** Preview automation uses the regular input path, including real animations and slot checks. */
  public startGmAutoSelection(): void {
    const session = this.context, { play, round, gm, generation } = session, board = this.board;
    if (!round || !gm?.canAutoSelect(round) || !play || !board || this.gmAuto || play.planningResult !== 'PLAYING') return;
    if (this.gmAutoStalledAt !== null && this.gmAutoStalledAt === play.planningKey()) return;
    const run = this.gmAuto = {};
    const ownsRound = (): boolean => this.gmAuto === run && !session.destroyed && !session.navigating
      && session.generation === generation && session.play === play && session.round === round && session.gm === gm
      && gm.canAutoSelect(round) && !gm.autoNeedsIsolation;
    const current = (): boolean => ownsRound() && !this.aimingTool && !this.lampShowing && !session.progressPopup && !session.inputLocked && !session.ads?.hasPendingReward();
    void (async () => {
      await session.guide?.cancel();
      let plan: GmWinningStep[] = [];
      while (ownsRound() && play.planningResult === 'PLAYING') {
        // A popup pauses the same run. Its dismissal does not uncheck the preference or discard the plan.
        if (!current()) { await ColonyUtil.delay(GM_ATTEMPT_MS / 1000); continue; }
        const started = performance.now();
        const visible = (id: string): boolean => board.isVisibleQueueStack(id);
        let next = nextGmLaunch(play, plan, visible);
        // On a changed stable board, find a fresh certificate. While pickups are pending,
        // only retry the short lookahead rather than restarting the full search each frame.
        if (!next && !this.pendingSelections && play.selectionWaveSettled && plan[0]?.before !== play.planningKey()) {
          const key = play.planningKey();
          const searched = await findGmWinningPlan(play,
            () => current() && key === play.planningKey(), () => ColonyUtil.delay(0));
          if (!ownsRound()) return;
          if (!current()) continue;
          if (key !== play.planningKey() || searched.kind === 'cancelled') plan = [];
          else if (searched.kind === 'solved') {
            plan = searched.plan;
            next = nextGmLaunch(play, plan, visible);
          } else {
            this.gmAutoStalledAt = key;
            session.toast.show(searched.kind === 'budget' ? '求解超时，已暂停自动点选' : '当前局面没有找到可继续的通关路线', 'gm-auto-no-solution');
            return;
          }
        }
        if (next && current()) {
          plan = next.rest;
          // Selection itself is synchronous; the normal animation and launch pipeline can overlap.
          void this.tapStack(next.stackId, 'gm-auto').catch(cause => {
            if (this.gmAuto === run) { this.stopGmAutoSelection(); console.warn('GM move stopped', cause); }
          });
        }
        if (current()) await ColonyUtil.delay(Math.max(0, GM_ATTEMPT_MS - (performance.now() - started)) / 1000);
      }
    })().catch(cause => console.warn('GM auto selection stopped', cause)).finally(() => { if (this.gmAuto === run) this.gmAuto = null; });
  }
  public stopGmAutoSelection(): void { this.gmAuto = null; this.gmAutoStalledAt = null; }

  public refreshLevelInfo(): void {
    const session = this.context, round = session.round;
    const target = session.gm?.levelInfoVisible && round?.mode === 'main' ? themeForLevel(round.levelId) : null;
    session.hudView?.setLevelInfo(target?.item.name);
  }

  /** 退出对局：回收表现、关闭结算弹窗。 */
  public async exit(): Promise<void> {
    const session = this.context;
    this.cancelTrialTool();
    await session.guide?.cancel();
    this.pendingStoredPresentation = null;
    this.storedPresentationInFlight = null;
    session.generation++; this.hardNotice.dispose(); this.waitingStacks.clear();
    session.setGmShortcutVisible(false);
    session.toast.clear();
    this.stopGmAutoSelection();
    this.transportLoop = null;
    this.ending = null;
    this.releaseResultCoins?.(); this.releaseResultCoins = null;
    this.collectionFlight?.dispose(); this.collectionFlight = null;
    this.speedBoost?.dispose(); this.speedBoost = null;
    this.comboView?.dispose(); this.comboView = null; this.combo = null;
    this.transportTasks.clear();
    this.workersByGroup.clear();
    this.transport?.dispose();
    this.board?.dispose();
    this.board = null;
    this.transport = null;
    await this.closeResultPopups();
    unmountPlay(session);
  }

  /** 点击数字组：入槽动画后启动搬运循环。 */
  public async tapStack(stackId: string, source: 'player' | 'gm-auto' = 'player'): Promise<void> {
    const manual = source === 'player';
    const session = this.context;
    const board = this.board;
    const play = session.play;
    if (!board || !play || session.destroyed || session.inputLocked) return;
    if (this.aimingTool) {
      if (!manual) return;
      if (this.aimingTool === 'swap') this.chooseSwapHead(stackId);
      else if (this.aimingTool === 'clip' && this.canAimTrialTool()
        && play.clipTargets(this.trialUsesStock('clip')).includes(stackId) && this.applyTrial('clip', () => play.clipStack(stackId))) {
        this.recordTrial('clip'); this.cancelTrialTool(); await this.presentSelection(true);
      } else session.toast.show('请选择亮框目标；再按道具可取消', 'round-feedback', 'trial-target');
      return;
    }
    const beforeSelection = play.feedback(stackId);
    const isMain = session.round?.mode === 'main';
    if (beforeSelection.selection?.reason) {
      // The automatic driver has no player tap to explain. Real taps still get the original feedback.
      if (!manual) return;
      const rejection = GameplayFeedbackText.selection(beforeSelection, isMain && [14, 16].includes(play.currentLevel));
      board.shakeStack(stackId);
      if (beforeSelection.selection.reason === 'covered') {
        const snapshot = play.snapshot();
        const stack = snapshot.stacks.find(group => group.id === stackId);
        if (stack && (!stack.mystery || stack.revealed)) board.flashCargoColor(stack.color, snapshot.board);
      }
      if (rejection) {
        session.toast.show(rejection, 'stack-locked', stackId);
      }
      return;
    }
    try {
      play.selectStack(stackId);
      if (!manual) this.assistedSelection = true;
    } catch {
      if (manual) session.toast.show('数字组状态已变化，请重试', 'stack-locked', stackId);
      return;
    }
    if (this.lampShowing) this.cancelTrialTool();
    await this.presentSelection(manual);
  }

  private async presentSelection(manual: boolean): Promise<void> {
    const session = this.context, board = this.board!;
    const generation = session.generation;
    const read = PlayState.read(session);
    const events = read.lastEvents;
    if (read.result === 'FAIL') this.speedBoost?.finishRound(true);
    const slots = events.filter(event => event.phase === 'SLOT' && event.stackId !== undefined && event.slotIndex !== undefined);
    if (slots.length) this.lastSelectedStackIds = slots.map(slot => slot.stackId!);
    for (const slot of slots) { board.markMoving(slot.stackId!, true); this.waitingStacks.add(slot.stackId!); }
    this.pendingSelections += 1;
    try {
    void this.playSound('click');
    board.applySelection(events, read);
    if (manual) for (const slot of slots) session.guide?.selected(slot.stackId!);
    await Promise.all(slots.map(async slot => {
      await board.moveStackToSlot(slot.stackId!, slot.slotIndex!);
      await board.pulseSlot(slot.slotIndex!);
    }));
    if (generation !== session.generation || session.destroyed) return;
    for (const slot of slots) { board.markMoving(slot.stackId!, false); this.waitingStacks.delete(slot.stackId!); }
    if (events.some((event) => event.phase === 'FAIL')) await this.showResult(false);
    else if (events.some((event) => event.phase === 'SUCCESS')) await this.showResult(true);
    else void this.runTransportLoop();
    } finally {
      this.pendingSelections -= 1;
      if (generation === session.generation) this.checkFreeFinish();
    }
  }

  public canUnlockRewardedSlot(): boolean {
    const session = this.context, play = session.play;
    return Boolean(this.board && session.round && play && !session.destroyed && !session.navigating
      && PlayState.current(session) === this && play.snapshot().result === 'PLAYING' && !play.usedToolList().includes('slot'));
  }

  public unlockRewardedSlot(): boolean {
    if (!this.canUnlockRewardedSlot() || !this.context.play!.unlockRewardedSlot()) return false;
    this.board!.addExtraSlot(PlayState.read(this.context));
    this.context.slotView?.hideRewardedSlot();
    void this.playSound('click');
    return true;
  }

  private async tapRewardedSlot(): Promise<void> {
    const session = this.context, generation = session.generation;
    try {
      await ProgressPresentation.open(session, 'confirm-slot-ad', undefined, () => generation === session.generation
        && !session.inputLocked && !session.progressPopup && this.canUnlockRewardedSlot());
    } catch (cause) {
      if (!session.destroyed && generation === session.generation) {
        session.app.setError({ code: 'INVALID_OPERATION', message: String(cause) });
        session.toast.show('槽位未解锁，请重试', 'round-feedback', 'rewarded-slot');
      }
    }
  }

  public cancelTrialTool(): void {
    if (!this.aimingTool && !this.lampShowing) return;
    this.aimingTool = null; this.lampShowing = false;
    this.firstSwapTarget = null;
    this.context.toolBarView?.setTargeting(null);
    this.board?.setSwapTargets([]);
    this.board?.setCargoTargets([]);
    this.context.slotView?.setRecallTargets([]);
  }

  private trialUsesStock(tool: TrialTool): boolean {
    const { progress, round } = this.context;
    const stock = progress?.readToolSupply(round?.id);
    return this.freeToolCount(tool) === 0 && Boolean(stock?.extraAvailable && (stock.inventory[tool] ?? 0) > 0);
  }

  /** Call only after checking the exact target, with no await between validation, save and effect. */
  private applyTrial(tool: TrialTool, apply: () => boolean): boolean {
    const { progress, round, play, toast, ads } = this.context;
    if (!play || ads?.hasPendingReward()) return false;
    if (this.freeToolCount(tool) > 0) return apply();
    if (!round || !progress || !this.trialUsesStock(tool)) return false;
    try {
      if (!progress.consumeStoredTool(round.id, tool, true)) return false;
    } catch (cause) {
      console.warn('Ant tool stock was not saved', cause);
      toast.show('库存未消耗，请重试', 'round-feedback', `${tool}-save`);
      return false;
    }
    return play.applyStoredTrialTool(tool, apply);
  }

  private beginTrialTool(tool: TrialTool): void {
    const session = this.context, play = session.play;
    if (!this.canAimTrialTool() || !play) return;
    const cancelling = this.aimingTool === tool || (tool === 'lamp' && this.lampShowing);
    this.cancelTrialTool();
    if (cancelling) return;
    if (tool === 'tray' && play.snapshot().parked) {
      const index = play.snapshot().slots.indexOf(null);
      if (!play.returnParkedSlot()) { session.toast.show('请先腾出一个暂存槽', 'round-feedback', 'tray-return'); return; }
      this.board!.restoreParkedSlot(PlayState.read(session), index);
      this.refreshToolCounts(); void this.playSound('click'); void this.runTransportLoop(); return;
    }
    if (!this.toolCount(tool)) {
      session.toast.show('本局已使用，下局恢复 1 次', 'round-feedback', `${tool}-used`);
      return;
    }
    if (!this.canUseToolbarTool(tool)) {
      const copy = { swap: '需要两个已揭晓、可单取的列头', recall: '没有停工且无在途蚂蚁的单组', clip: '需要空槽和列头后方的已知单块', lamp: '当前没有可搬的同色方块', rake: '当前没有可耙的外沿货格', tray: '没有可暂放的停工单组' };
      session.toast.show(copy[tool], 'round-feedback', `${tool}-unavailable`); return;
    }
    if (tool === 'lamp') {
      const hint = play.lampHint(this.trialUsesStock(tool));
      if (!hint || !this.applyTrial(tool, () => play.useLamp() !== null)) return;
      this.lampShowing = true;
      this.board!.setSwapTargets([hint.stackId]); this.board!.setCargoTargets(hint.cells);
      session.toolBarView?.setTargeting(tool);
      void session.guide?.cancel(); this.recordTrial(tool); void this.playSound('click'); return;
    }
    this.aimingTool = tool;
    session.toolBarView?.setTargeting(tool);
    void session.guide?.cancel();
    this.refreshTrialTargets();
  }

  private canAimTrialTool(): boolean {
    const session = this.context;
    return Boolean(this.board && session.play?.planningResult === 'PLAYING'
      && !session.destroyed && !session.navigating && !session.inputLocked && !session.progressPopup);
  }

  private idleTargets(tool: 'recall' | 'tray'): number[] {
    const play = this.context.play;
    if (!play) return [];
    const busy = (id: string): boolean => this.waitingStacks.has(id) || this.workersByGroup.has(id);
    const stock = this.trialUsesStock(tool);
    return tool === 'recall' ? play.recallTargets(busy, stock) : play.trayTargets(busy, stock);
  }

  private refreshTrialTargets(): void {
    const play = this.context.play, tool = this.aimingTool;
    if (!play) return;
    if (tool === 'swap') this.board?.setSwapTargets(play.swapTargets(this.trialUsesStock(tool)), this.firstSwapTarget);
    else if (tool === 'clip') this.board?.setSwapTargets(play.clipTargets(this.trialUsesStock(tool)));
    else if (tool === 'recall' || tool === 'tray') this.context.slotView?.setRecallTargets(this.idleTargets(tool), index => this.chooseIdleSlot(tool, index));
    else if (tool === 'rake') this.board?.setCargoTargets(play.rakeTargets(this.trialUsesStock(tool)), id => { void this.chooseRakeCell(id); });
  }

  private async chooseRakeCell(id: string): Promise<void> {
    const session = this.context;
    const play = session.play;
    if (this.aimingTool !== 'rake' || !this.canAimTrialTool() || !play?.rakeTargets(this.trialUsesStock('rake')).includes(id)
      || !this.applyTrial('rake', () => play.rakeCargo(id))) { this.refreshTrialTargets(); return; }
    const read = PlayState.read(session);
    this.cancelTrialTool(); this.recordTrial('rake'); void this.playSound('click');
    await this.presentTrowel(this.board!, read, session.generation, 'rake');
  }

  private chooseSwapHead(id: string): void {
    const session = this.context, play = session.play;
    if (!this.canAimTrialTool() || !play) return;
    const targets = play.swapTargets(this.trialUsesStock('swap'));
    if (!targets.includes(id)) { session.toast.show('请选择亮框列头', 'round-feedback', 'swap-invalid'); return; }
    const first = this.firstSwapTarget;
    if (!first || !targets.includes(first) || first === id) {
      this.firstSwapTarget = first === id ? null : id;
      this.refreshTrialTargets();
      session.toolBarView?.setTargeting('swap', this.firstSwapTarget !== null);
      return;
    }
    const groups = play.snapshot().stacks;
    if (groups.find(item => item.id === first)?.pile !== groups.find(item => item.id === id)?.pile
      && this.applyTrial('swap', () => play.swapHeads(first, id))) this.finishTrialTool('swap');
  }

  private chooseIdleSlot(tool: 'recall' | 'tray', index: number): void {
    const session = this.context;
    if (this.aimingTool !== tool || !this.canAimTrialTool()) return;
    if (!this.idleTargets(tool).includes(index)) {
      this.refreshTrialTargets();
      session.toast.show('该槽仍在搬运，未消耗道具', 'round-feedback', 'idle-slot-invalid');
      return;
    }
    const play = session.play!;
    if (this.applyTrial(tool, () => tool === 'recall' ? play.recallSlot(index) : play.parkSlot(index))) this.finishTrialTool(tool, index);
  }

  private finishTrialTool(tool: TrialTool, recalledIndex?: number): void {
    const session = this.context;
    this.cancelTrialTool();
    this.board?.applyQueueTool(PlayState.read(session), recalledIndex);
    this.recordTrial(tool);
    void this.playSound('click');
    const text = tool === 'swap' ? '已交换两个列头' : tool === 'tray' ? '已暂放；有空槽时点托盘放回' : '已腾出一槽，剩余货量退回原列';
    session.toast.show(text, 'round-feedback', `${tool}-done`);
  }

  private recordTrial(tool: TrialTool): void {
    const session = this.context;
    this.refreshToolCounts();
    if (session.round) session.dailyActivity?.tool(session.round.id, tool);
  }

  public freeToolCount(tool: SupplyTool | TrialTool | 'slot'): number { return this.context.play?.freeToolCount(tool) ?? 0; }

  public toolCount(tool: SupplyTool | TrialTool): number {
    const session = this.context;
    if (!session.play) return 0;
    const free = this.freeToolCount(tool);
    const supply = session.progress?.readToolSupply(session.round?.id);
    return free + (supply?.extraAvailable && (supply.inventory[tool] ?? 0) > 0 ? 1 : 0);
  }

  /** Target legality also feeds the detail sheet, which may own the input lock. */
  public canUseToolbarTool(tool: SupplyTool | TrialTool): boolean {
    const play = this.context.play;
    if (!play) return false;
    if (tool === 'tray' && play.snapshot().parked) return play.snapshot().slots.includes(null);
    if (tool === 'trowel' || tool === 'compass') return play.canUseTool(tool);
    const stored = this.trialUsesStock(tool);
    if (!this.freeToolCount(tool) && !stored) return false;
    switch (tool) {
      case 'recall': case 'tray': return this.idleTargets(tool).length > 0;
      case 'swap': return play.swapTargets(stored).length >= 2;
      case 'clip': return play.clipTargets(stored).length > 0;
      case 'lamp': return play.lampHint(stored) !== null;
      case 'rake': return play.rakeTargets(stored).length > 0;
    }
  }

  public async useFreeToolbarTool(tool: SupplyTool | TrialTool): Promise<void> {
    const session = this.context;
    if (this.toolInputBusy || !this.canAimTrialTool() || session.ads?.hasPendingReward()) return;
    if (tool !== 'trowel' && tool !== 'compass') { this.beginTrialTool(tool); return; }
    this.cancelTrialTool();
    if (!this.canUseToolbarTool(tool)) { session.toast.show('当前没有可用目标，未扣次数', 'round-feedback', tool); return; }
    this.toolInputBusy = true;
    try { session.dailyActivity?.flush(); await this.usePowerUp(tool); }
    finally { this.toolInputBusy = false; }
  }

  /** Count badges always show the same sheet; the icon is a shortcut only while there are uses left. */
  public async tapTool(tool: SupplyTool | TrialTool, details = false): Promise<void> {
    const session = this.context, play = session.play, generation = session.generation, roundId = session.round?.id;
    if (!play || this.toolInputBusy || !this.canAimTrialTool()) return;
    const open = async (): Promise<void> => {
      await ProgressPresentation.open(session, `tool-${tool}`, undefined, () => !this.toolInputBusy && this.canAimTrialTool()
        && session.generation === generation && session.play === play && session.round?.id === roundId && PlayState.current(session) === this);
    };
    try {
      if (session.ads?.hasPendingReward()) {
        if (session.ads.pendingRequestKey('supply') === tool) await open();
        else session.toast.show('奖励待保存，请先重试原奖励', 'round-feedback', tool);
        return;
      }
      if (details || this.toolCount(tool) === 0) { await open(); return; }
      if ((tool !== 'trowel' && tool !== 'compass') || this.freeToolCount(tool) > 0) {
        await this.useFreeToolbarTool(tool); return;
      }
      this.cancelTrialTool();
      this.toolInputBusy = true;
      let committed = false;
      try { committed = this.commitStoredSupply(tool); await this.finishStoredSupplyPresentation(); }
      catch (cause) {
        this.storedSupplyError = String(cause);
        session.app.setError({ code: 'INVALID_OPERATION', message: String(cause) });
        session.hudView?.setFeedback(committed ? '库存已使用，显示待恢复；请重试关闭道具页' : '库存未消耗，请在道具页重试');
      } finally { this.toolInputBusy = false; }
      if (!committed || this.pendingStoredPresentation) await open();
    } catch (cause) {
      if (!session.destroyed && session.generation === generation && session.play === play) {
        session.app.setError({ code: 'INVALID_OPERATION', message: String(cause) });
        session.hudView?.setFeedback('道具操作未完成，请查看剩余次数后重试');
      }
    }
  }
  public refreshToolCounts(): void {
    const session = this.context, read = PlayState.read(session);
    session.toolBarView?.setUsed(read.usedTools, read.snapshot.slots.length, { trowel: this.toolCount('trowel'),
      swap: this.toolCount('swap'), recall: this.toolCount('recall'), clip: this.toolCount('clip'), lamp: this.toolCount('lamp'),
      rake: this.toolCount('rake'), tray: this.toolCount('tray') }, read.snapshot.parked);
  }
  /** Final target validation, save and Model effect run without an await boundary. */
  public commitStoredSupply(tool: SupplyTool): boolean {
    const session = this.context, round = session.round, play = session.play;
    if (session.destroyed || PlayState.current(session) !== this || !round || !play || !session.progress) throw new Error('对局已变化，库存未消耗');
    const committed = session.progress.consumeStoredTool(round.id, tool, play.canUseExtraSupply(tool));
    if (committed) {
      play.useExtraSupply(tool);
      this.pendingStoredPresentation = { tool, generation: session.generation, read: PlayState.read(session) };
    }
    this.refreshToolCounts();
    return committed;
  }
  private pendingStoredPresentation: { tool: SupplyTool; generation: number; read: ColonyReadModel } | null = null;
  private storedPresentationInFlight: Promise<void> | null = null;
  private storedSupplyError: string | null = null;
  /** Retry presentation after cleanup failure without consuming stock or applying the Model again. */
  public async finishStoredSupplyPresentation(): Promise<void> {
    if (this.storedPresentationInFlight) { await this.storedPresentationInFlight; return; }
    const pending = this.pendingStoredPresentation;
    if (!pending) return;
    const session = this.context;
    if (session.destroyed || session.generation !== pending.generation || PlayState.current(session) !== this || !this.board) {
      this.pendingStoredPresentation = null; return;
    }
    const work = this.presentExtraSupply(pending.tool, pending.read);
    this.storedPresentationInFlight = work;
    try {
      await work;
      if (this.pendingStoredPresentation === pending) this.pendingStoredPresentation = null;
      if (this.storedSupplyError && session.app.error?.message === this.storedSupplyError) {
        session.app.clearError(); session.hudView?.setFeedback(''); this.storedSupplyError = null;
      }
    }
    finally { if (this.storedPresentationInFlight === work) this.storedPresentationInFlight = null; }
  }

  /** 使用一次性道具（扩槽 / 铲子 / 指南针）。 */
  public async usePowerUp(tool: Exclude<ColonyTool, TrialTool>): Promise<void> {
    const session = this.context;
    const board = this.board;
    const play = session.play;
    let read = PlayState.read(session);
    if (!board || !play || session.destroyed || session.inputLocked || !this.freeToolCount(tool)) {
      return;
    }
    try {
      if (tool === 'slot') play.useExtraSlot();
      else if (tool === 'trowel') play.useTrowel();
      else play.useCompass();
    } catch {
      return;
    }
    const generation = session.generation;
    read = PlayState.read(session); if (session.round) session.dailyActivity?.tool(session.round.id, tool);
    this.refreshToolCounts();
    void this.playSound('click');
    if (tool === 'slot') {
      board.addExtraSlot(read);
      return;
    }
    if (tool === 'compass') {
      if (read.suggestedStackId) await this.tapStack(read.suggestedStackId);
      return;
    }
    await this.presentTrowel(board, read, generation);
  }

  public async presentExtraSupply(tool: SupplyTool, capturedRead?: ColonyReadModel): Promise<void> {
    const session = this.context;
    if (!session.play || !this.board) return;
    this.refreshToolCounts();
    const generation = session.generation;
    const read = capturedRead ?? PlayState.read(session); if (session.round) session.dailyActivity?.tool(session.round.id, tool);
    if (tool === 'compass' && read.suggestedStackId) await this.tapStack(read.suggestedStackId);
    else if (tool === 'trowel') await this.presentTrowel(this.board, read, generation);
  }

  private async presentTrowel(board: BoardPresentation, read: ColonyReadModel, generation: number, tool: 'trowel' | 'rake' = 'trowel'): Promise<void> {
    const session = this.context;
    const cells = read.lastEvents.flatMap(item => item.phase === 'INTERACT' && item.cellId ? [item.cellId] : []);
    // Capture the clear and project its count before a newer dispatch can lower the same count.
    const clearing = cells.map(id => board.clearCell(id));
    this.projectCounts(board, read.lastEvents, PlayState.read(session));
    this.refreshToolCounts();
    await Promise.all(clearing);
    if (generation !== session.generation || session.destroyed || PlayState.current(session) !== this) return;
    const latest = PlayState.read(session);
    this.checkFreeFinish();
    if (latest.result !== 'PLAYING') await this.showResult(latest.result === 'SUCCESS');
    else {
      if (cells.length) session.toast.show(`已${tool === 'trowel' ? '铲' : '耙'}除 ${cells.length} 格货物`, 'round-feedback', `${tool}-cleared`);
      // A new route can wake an already parked slot even if no stack was just selected.
      void this.runTransportLoop();
    }
  }

  public showResult(success: boolean, preview = false): Promise<void> {
    if (this.ending) return this.ending;
    if (preview) return this.openResult(success, true);
    const task = this.openResult(success, false).finally(() => {
      if (!this.resultControl && this.ending === task) this.ending = null;
    });
    this.ending = task;
    return task;
  }

  private async openResult(success: boolean, preview: boolean): Promise<void> {
    const session = this.context;
    const generation = session.generation;
    const read = PlayState.read(session);
    if (!preview) {
      this.cancelTrialTool();
      this.speedBoost?.finishRound(read.result === 'FAIL');
      void session.guide?.cancel();
    }
    const activityRound = session.round?.mode === 'weekend-order' ? session.round : null;
    let reward: Settlement | null = null;
    let collection: ReturnType<typeof readReceiptItem>;
    let coinFlight: ResultPopupNav['coinFlight'];
    const makeReceipt = (amount: number): ResultPopupNav['coinFlight'] => {
      const wallet = session.currencyView;
      if (!wallet || amount <= 0) return;
      const held = wallet.holdCoinsUntilArrival(amount);
      return { target: () => wallet.coinFlightTarget(), layer: () => wallet.node.parent, release: () => held(true),
        startSound: () => {
          const unit = session.audioUnits.get('receipt-coin-shower');
          if (!unit || session.generation !== generation || session.destroyed || session.settings?.snapshot().soundEnabled === false) return;
          let stopped = false;
          void mk.audio.play(unit, { volumeNum: 0.42, isLoop: true }).then(playing => {
            if (playing && stopped) mk.audio.stop(playing);
          }).catch(cause => console.warn('Receipt coin sound failed', cause));
          return () => { stopped = true; mk.audio.stop(unit); };
        },
      };
    };
    // Result previews never settle a live puzzle. Only the model's terminal state can award.
    if (!preview && session.progress && session.round && read.result === (success ? 'SUCCESS' : 'FAIL')) {
      try {
        reward = PlayState.settleCurrent(session);
        if (success) {
          if (!activityRound) collection = readReceiptItem(session.progress.snapshot(), read.currentLevel, Boolean(reward?.firstClear), session.round.mode === 'daily', session.catalog?.presentation,
            session.round.legacyCollection, reward?.collectedReplacement);
          this.releaseResultCoins?.();
          coinFlight = makeReceipt(reward?.coins ?? 0);
          this.releaseResultCoins = coinFlight?.release ?? null;
        }
      } catch (cause) {
        session.hudView!.setFeedback('保存失败，请腾出空间后从设置重新开始');
        session.app.setError({ code: 'RUNTIME', message: String(cause) });
        return;
      }
    }
    session.inputLocked = true;
    if (success && !preview) {
      const transport = this.transport;
      const departCart = async (): Promise<void> => {
        if (!transport?.hasDeliveryExit) return;
        // Tool clears can win while ants still have cargo on the way to the cart.
        if (this.transportTasks.size) await Promise.all([...this.transportTasks]);
        if (generation === session.generation && !session.destroyed) await transport.finishDelivery();
      };
      await Promise.all([this.collectionFlight?.drain(), departCart()]);
    }
    if (generation !== session.generation || session.destroyed) return;
    if (session.progressPopup) await session.progressPopup.forceClose();
    await this.closeResultPopups();
    if (generation !== session.generation || session.destroyed) return;
    const theme = session.round?.mode === 'main' ? themeForLevel(read.currentLevel) : null;
    const seed = {
      level: read.currentLevel,
      failureMessage: preview ? '失败结算预览，不结算本局。' : session.round?.mode === 'main'
        ? GameplayFeedbackText.retryAdvice(session.play!.feedback(), read.snapshot.slots, this.lastSelectedStackIds)
        : GameplayFeedbackText.status(session.play!.feedback()),
      transported: read.snapshot.transported,
      hasNextLevel: session.round?.mode !== 'daily' && read.currentLevel < read.maxLevel,
      coins: reward?.coins ?? 0,
      preview: preview || activityRound?.activityDay === WEEKEND_ORDER_PREVIEW,
      activityTitle: activityRound ? WEEKEND_ORDERS.find(order => order.level === activityRound.levelId)?.title ?? '周末三单' : undefined,
      activityExpired: reward?.activityExpired,
      daily: session.round?.mode === 'daily',
      adAvailable: Boolean(session.round && session.clearAdUnitId && session.progress?.isAdEligible(session.round.id, 'clear')),
      themeBoundary: Boolean(theme && themeForLevel(read.currentLevel + 1)?.themeIndex !== theme.themeIndex),
      collection,
    };
    const route = success ? successReceiptRoute(seed) : null;
    const focusedCollectionId = seed.level >= 2 && seed.level <= 12 ? seed.collection?.itemId : undefined;
    const parent = session.popupRoot!;
    const openReceiptStall = async (): Promise<void> => {
      await PlayState.goHome(session);
      if (theme && !session.destroyed && session.round === null) {
        await ConstructionState.open(session, theme.themeIndex, focusedCollectionId, seed.collection?.milestone === 'complete');
      }
    };
    let control: ResultControl | null = null;
    const release = (): void => { if (control !== null && this.resultControl === control) this.resultControl = null; };
    const playResultSound = (name: ColonySoundName, volume?: number): void => {
      if (generation === session.generation && !session.destroyed) {
        void this.playSound(name, volume).catch(cause => console.warn('Result sound failed', cause));
      }
    };
    const nav = {
      coinFlight,
      onVictoryStamp: (): void => playResultSound('victory-sequence', .41),
      onFailureShown: (): void => playResultSound('fail'),
      onCollectionSound: (phase: CollectionSoundPhase): void => {
        const volume = phase === 'lift' ? 0.30 : phase === 'flight' ? 0.27 : 0.42;
        playResultSound(`collection-${phase}`, volume);
      },
      onContinue: async () => {
        release();
        if (activityRound?.activityDay) {
          const day = activityRound.activityDay;
          if (!success && PlayState.weekendOrderOpen(session, day)) {
            await PlayState.enterWeekendOrder(session, activityRound.levelId, day, activityRound.queenId);
          } else await PlayState.returnToWeekendOrders(session, day);
          return;
        }
        if (success && route === 'stall') { await openReceiptStall(); return; }
        if (session.round?.mode === 'daily') {
          await PlayState.enterDaily(session, !success ? session.round.queenId : undefined);
          return;
        }
        const round = session.round;
        const continueGm = round && session.progress && session.gm?.available && PlayState.liveDeveloperRounds.get(round) === session.progress;
        const target = success ? Math.min(seed.level + 1, read.maxLevel) : seed.level;
        await PlayState.enterLevel(session, target, continueGm ? { kind: 'live' } : undefined, success && !preview, !success && session.round?.legacyCollection, !success ? round?.queenId : undefined);
      },
      onHome: async () => {
        release();
        if (success && route === 'next' && !activityRound) await openReceiptStall();
        else await PlayState.goHome(session);
      },
      onAd: async (present?: Parameters<NonNullable<ResultPopupNav['onAd']>>[0]): Promise<string> => {
        const round = session.round, progress = session.progress;
        if (!round || !session.ads || !progress) return '视频暂不可用';
        if (!session.ads.hasPendingReward() && !progress.isAdEligible(round.id, 'clear')) return '本次奖励已领取或今日次数已用完';
        const extra: { amount: number; receipt?: ResultPopupNav['coinFlight'] } = { amount: 0 };
        const status = await session.ads.request('clear', () => {
          if (session.progress !== progress || session.round !== round) throw new Error('对局已变化');
          const before = progress.wallet().coins;
          if (progress.grantAdReward(`${round.id}:clear`, round.id, 'clear')) {
            extra.amount = progress.wallet().coins - before;
            if (present) extra.receipt = makeReceipt(extra.amount);
          }
        });
        if (extra.receipt) {
          try { if (status === 'completed') await present?.(extra.amount, extra.receipt); }
          finally { extra.receipt.release(); }
        }
        return status === 'completed' ? `额外 +${ANT.rewards.clearAdCoins} 金币` : status === 'pending' ? '奖励待保存，请重试领取，无需再看视频' : status === 'failed' ? '视频加载或奖励保存失败，请稍后重试' : '视频未完成，奖励与资源不变';
      },
      canAd: (): boolean => Boolean(session.ads?.hasPendingReward() || (session.round && session.progress?.isAdEligible(session.round.id, 'clear'))),
      isAdPending: (): boolean => Boolean(session.ads?.hasPendingReward()),
      canNavigate: (): boolean => !session.destroyed && generation === session.generation && !session.ads?.hasPendingReward() && !session.ads?.isShowing(),
    };
    control = success
      ? new ResultSuccessControl(seed, parent, nav)
      : new ResultFailControl(seed, parent, nav);
    if (generation !== session.generation || session.destroyed) {
      await swallowMkInterrupt(Promise.resolve(control.close()));
      return;
    }
    this.resultControl = control;
    if (coinFlight) void control.whenOpened().catch(() => coinFlight.release());
    ProgressPresentation.notifyPartnerUnlock(session);
  }

  /** 等待当前搬运循环结束（测试用）。 */
  public async waitForTransportIdle(): Promise<void> {
    while (this.transportLoop || this.pendingSelections > 0) {
      if (this.transportLoop) await this.transportLoop;
      else await ColonyUtil.delay(0.02);
    }
  }

  /** 关闭并清理胜负结算弹窗。 */
  private async closeResultPopups(): Promise<void> {
    const control = this.resultControl;
    if (control) {
      await swallowMkInterrupt(Promise.resolve(control.close()));
      if (this.resultControl === control) this.resultControl = null;
    }
    await Promise.all([
      mk.uiManage.close(ColonyResultSuccessView),
      mk.uiManage.close(ColonyResultFailView),
    ]);
  }

  /** 按间隔派发就绪槽位，并驱动蚂蚁搬运直至空闲或胜负。 */
  private async runTransportLoop(): Promise<void> {
    if (this.transportLoop) return this.transportLoop;
    const session = this.context;
    const board = this.board;
    const transport = this.transport;
    const play = session.play;
    if (!board || !transport || !play) return;
    const generation = session.generation;
    this.transportLoop = (async () => {
      while (generation === session.generation && PlayState.current(session) === this) {
        if (!canDispatchTransport(transport.pendingPickups, this.transportTasks.size)) {
          await ColonyUtil.delay(PlayState.transportDispatchIntervalMs / 1000);
          continue;
        }
        const round = play.dispatchReady(undefined, this.waitingStacks);
        if (round.length === 0) {
          if (this.transportTasks.size === 0 && !play.hasSettlingSlots) break;
          await ColonyUtil.delay(PlayState.transportDispatchIntervalMs / 1000);
          continue;
        }
        // A stalled cadence tick has no presentation changes; don't clone the board for it.
        const read = PlayState.read(session);
        const colors = new Set(round.flatMap((events) => events
          .filter((event) => event.phase === 'SPAWN' && event.color)
          .map((event) => event.color!)));
        transport.recordSpawn(colors);
        this.projectCounts(board, round.flat(), read);
        for (const events of round) this.launchWorker(session, board, transport, events, generation);
        await ColonyUtil.delay(PlayState.transportDispatchIntervalMs / 1000);
      }
      if (this.transportTasks.size > 0) await Promise.all([...this.transportTasks]);
      if (generation !== session.generation) return;
      const settled = PlayState.read(session);
      if (settled.result === 'SUCCESS') await this.showResult(true);
      else if (settled.result === 'FAIL') await this.showResult(false);
    })().finally(() => {
      if (generation === session.generation) {
        session.inputLocked = Boolean(session.progressPopup) || PlayState.read(session).result !== 'PLAYING';
        this.transportLoop = null;
      }
    });
    return this.transportLoop;
  }

  /** 根据 MOVE 事件启动一只蚂蚁的搬运动画任务。 */
  private launchWorker(
    session: ColonySceneBootstrap,
    board: BoardPresentation,
    transport: TransportPresentation,
    events: readonly ObservableEvent[],
    generation: number,
  ): void {
    const move = events.find((event) => event.phase === 'MOVE');
    if (!move?.color || !move.cellId || move.slotIndex === undefined || !move.route?.length) return;
    const { stackId, slotIndex } = move;
    const target = move.route.at(-1)!;
    const isSpawn = events.some(event => event.phase === 'SPAWN' && event.cellId === move.cellId && event.slotIndex === slotIndex);
    const play = session.play;
    if (!play) return;
    if (stackId) this.workersByGroup.set(stackId, (this.workersByGroup.get(stackId) ?? 0) + 1);
    const task = transport.animate(
      move.color,
      move.cellId,
      board.getSlotWorldPosition(move.slotIndex),
      move.route,
      () => generation === session.generation && !session.destroyed,
      (cellId) => board.clearCell(cellId, true),
      (cellId) => {
        play.completeTransport(cellId);
        const read = PlayState.read(session);
        this.projectCounts(board, read.lastEvents, read);
        return play.returnRouteFrom(target);
      },
      isSpawn && stackId ? cellId => {
        board.playDispatchPulse(slotIndex, stackId);
        const now = Date.now();
        const beginsStream = now - this.lastDispatchAt >= 155;
        this.lastDispatchAt = now;
        if (beginsStream) void this.playSound('pickup', 0.09);
        this.speedBoost?.recordDispatch(cellId);
      } : undefined,
    ).finally(() => {
      this.transportTasks.delete(task);
      if (!stackId || generation !== session.generation) return;
      const left = (this.workersByGroup.get(stackId) ?? 1) - 1;
      if (left > 0) this.workersByGroup.set(stackId, left);
      else {
        this.workersByGroup.delete(stackId);
        this.refreshTrialTargets();
      }
    });
    this.transportTasks.add(task);
  }
  private projectCounts(board: BoardPresentation, events: readonly ObservableEvent[], read: ColonyReadModel): void {
    if (read.result === 'FAIL') this.speedBoost?.finishRound(true);
    const handoffs = board.applyCounts(events, read, this.collectionFlight?.releaseOrb);
    this.refreshTrialTargets();
    if (handoffs.size) void this.playSound('slot-clear', 0.23);
    const session = this.context, play = session.play, generation = session.generation;
    this.collectionFlight?.accept(events, handoffs, (index, stackId) => {
      if (!play || play !== session.play || generation !== session.generation || this.board !== board || session.destroyed) return;
      const released = play.finishSlotExit(index, stackId);
      if (!released.length) return;
      this.projectCounts(board, released, PlayState.read(session));
      session.guide?.released(stackId);
      // A shovel can finish a zero block while no transport loop owns the round.
      if (!this.transportLoop) void this.runTransportLoop();
    });
  }

  /** 播放预加载音效。 */
  private async playSound(name: ColonySoundName, volumeNum = 0.72): Promise<void> {
    if (this.context.settings?.snapshot().soundEnabled === false) return;
    const unit = this.context.audioUnits.get(name);
    if (unit) await mk.audio.play(unit, { volumeNum });
  }
}
