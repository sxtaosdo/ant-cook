import type { IState } from 'db://shidai3/index';
import mk from 'mk';
import { ColonyToastView } from '../../../popups/toast/script/toastView';
import { type Asset, assetManager, BitmapFont, JsonAsset, Prefab, SpriteFrame, Texture2D } from 'cc';
import { PREVIEW } from 'cc/env';
import { readLevelDifficulty } from '../../application/levelDifficulty';
import { queenFor, type QueenId } from '../../application/supplyCatalog';
import { installAntParameters, parseAntParameters } from '../../application/antParameters';
import GlobalConfig from 'GlobalConfig';
import { readLeaderboardConfig } from '../../application/leaderboard/leaderboard';
import { readSocialConfig } from '../../application/social/social';
import { ColonyResultFailView } from '../../../popups/resultFail/script/resultFailView';
import { ColonyResultSuccessView } from '../../../popups/resultSuccess/script/resultSuccessView';
import { RuntimeLevelCatalog } from '../../application/runtimeLevelCatalog';
import { ColonyProgressView } from '../../../popups/progress/script/progressView';
import { ColonyCommunityView } from '../../../popups/progress/script/communityView';
import { ColonySettingsView } from '../../../popups/settings/script/settingsView';
import { ColonyConfirmView } from '../../../popups/confirm/script/confirmView';
import { ColonyShopView } from '../../../popups/shop/script/shopView';
import { ColonySpeedView } from '../../../popups/speed/script/speedView';
import { ColonyToolView } from '../../../popups/tool/script/toolView';
import type { ColonySceneBootstrap } from '../../bootstrap/colonySceneBootstrap';
import { ColonyFlowModel } from '../../gameModel';
import { HARD_SOUND_NAMES, RUSH_TONE_NAMES, RUSH_VOICE_NAMES, type ColonySoundName } from '../colonyViews';
import { HomeState } from './homeState';
import { mountPage } from '../pageNodes';
import { mountCurrencyOverlay } from '../currencyOverlay';
import { DELIVERY_KINDS, presentationBackgroundPath } from '../../application/levelPresentationConfig';

/** 启动页：加载音频、关卡目录与结算弹窗注册，完成后进入 Home。 */
export class LoadingState implements IState<ColonySceneBootstrap> {
  public context!: ColonySceneBootstrap;

  /** 显示 Loading，并启动异步 boot。 */
  public enter(): void {
    const session = this.context;
    session.homeView?.setVisible(false);
    session.constructionView?.setVisible(false);
    session.bootPromise = this.boot();
  }

  /** 准备启动资源；成功则切 Home，失败写入 AppModel 错误。 */
  public async boot(): Promise<void> {
    const session = this.context;
    try {
      if (!await mountPage(session, 'loading', () => session.StateMachine.current === this)) return;
      session.loadingView!.setProgress(0.15);
      const config = await mk.asset.get('db://assets/Colony/config/leaderboard.json', JsonAsset, session.node);
      if (session.destroyed) return;
      if (!config) throw new Error('排行榜配置未加载');
      session.leaderboardConfig = readLeaderboardConfig(config.json);
      const social = await mk.asset.get('db://assets/Colony/config/social.json', JsonAsset, session.node);
      if (session.destroyed) return;
      if (!social) throw new Error('虚拟伙伴配置未加载');
      session.socialConfig = readSocialConfig(social.json);
      const difficulty = await mk.asset.get('db://assets/Colony/config/level-difficulty.json', JsonAsset, session.node);
      if (session.destroyed) return;
      if (!difficulty) throw new Error('难度配置未加载');
      for (const [level, kind] of readLevelDifficulty(difficulty.json)) session.difficultyKinds.set(level, kind);
      await this.loadLevelCatalog(session);
      if (session.destroyed) return;
      const [parameters, activityBoards] = await Promise.all([
        mk.asset.get('db://assets/Colony/config/game-parameters.json', JsonAsset, session.node),
        mk.asset.get('db://assets/Colony/config/activity-boards.json', JsonAsset, session.node),
      ]);
      if (session.destroyed) return;
      if (!parameters || !activityBoards) throw new Error('Ant 参数或活动棋盘JSON未加载');
      const data = parseAntParameters(parameters.json);
      session.activityBoards = RuntimeLevelCatalog.parseActivityBoards(activityBoards.json, data.activities.orders.entries);
      installAntParameters(data);
      session.prepareProgress();
      const preparation = this.prepareBootAssets(session);
      session.loadingView!.setProgress(0.55);
      await preparation;
      if (session.destroyed) return;
      await mountCurrencyOverlay(session);
      if (session.destroyed) return;
      session.loadingView!.setProgress(1);
      if (!session.destroyed && session.play && session.catalog) {
        session.app.clearError();
        session.generation += 1;
        await session.StateMachine.changeState(HomeState);
        session.inputLocked = false;
        session.reportModuleReady();
      }
    } catch (cause) {
      if (session.destroyed) return;
      const message = cause instanceof Error ? cause.message : String(cause);
      session.app.setError({ code: 'CONFIG', message });
      if (session.loadingView) session.loadingView.setError(message.includes('存档') || message.startsWith('关卡JSON') ? message : '补给准备失败，请重新进入');
      else { session.homeView!.setVisible(true); session.homeView!.setFeedback('补给准备失败，请重新进入'); }
      console.error(`[Colony] startup failed: ${message}`);
      session.reportModuleFailure(cause);
    } finally {
      if (session.bootPromise) session.bootPromise = null;
    }
  }

  /** 隐藏 Loading 视图。 */
  public exit(): void {
    this.context.loadingView?.node.destroy(); this.context.loadingView = null;
  }

  /** 并行预加载音频、关卡与结算 UI。 */
  protected async prepareBootAssets(session: ColonySceneBootstrap): Promise<void> {
    const colonyLoad = { loadConfig: { bundleStr: 'Colony' }, parent: session.popupRoot!,
      poolInitFillNum: 0, poolMinHoldNum: 0, poolMaxHoldNum: 0 };
    await Promise.all([
      this.preloadAudio(session),
      this.loadCollectionFrames(session),
      this.preloadBoardArt(session),
      this.preloadHardLevelNotice(session),
      this.preloadDelivery(session),
      mk.uiManage.regis(ColonyResultSuccessView, 'popups/resultSuccess/prefab/resultSuccess', session.popupRoot!, colonyLoad),
      mk.uiManage.regis(ColonyResultFailView, 'popups/resultFail/prefab/resultFail', session.popupRoot!, colonyLoad),
      mk.uiManage.regis(ColonyProgressView, 'popups/progress/progress', session.popupRoot!, colonyLoad),
      mk.uiManage.regis(ColonyCommunityView, 'popups/progress/community', session.popupRoot!, colonyLoad),
      mk.uiManage.regis(ColonySettingsView, 'popups/settings/prefab/settings', session.popupRoot!, colonyLoad),
      mk.uiManage.regis(ColonyConfirmView, 'popups/confirm/prefab/confirm', session.popupRoot!, colonyLoad),
      mk.uiManage.regis(ColonyShopView, 'popups/shop/prefab/shop', session.popupRoot!, colonyLoad),
      mk.uiManage.regis(ColonySpeedView, 'popups/speed/prefab/speed', session.popupRoot!, colonyLoad),
      mk.uiManage.regis(ColonyToolView, 'popups/tool/tool', session.popupRoot!, colonyLoad),
      mk.uiManage.regis(ColonyToastView, 'popups/toast/prefab/toast', session.popupRoot!, { ...colonyLoad, isRepeat: true }),
    ]);
  }

  /** 预加载对局音效。 */
  private async preloadAudio(session: ColonySceneBootstrap): Promise<void> {
    const names: ColonySoundName[] = ['click', 'victory-sequence', 'fail', 'pickup', 'speed-start', 'slot-clear', 'collection-catch', 'collection-lift', 'collection-flight', 'wallet-change', 'receipt-coin-shower', ...RUSH_TONE_NAMES, ...RUSH_VOICE_NAMES, ...HARD_SOUND_NAMES];
    await Promise.all(names.map(async (name) => {
      const unit = await mk.audio.add(
        `audio/${name}`,
        session.popupRoot!,
        { type: GlobalConfig.Audio.Type.Effect, loadConfig: { bundleStr: 'Colony' } },
      );
      if (unit) session.audioUnits.set(name, unit);
    }));
  }
  private async preloadHardLevelNotice(session: ColonySceneBootstrap): Promise<void> {
    const portrait = async (id: QueenId): Promise<SpriteFrame | null> => {
      const config = queenFor(id)!;
      const path = `db://assets/Colony/art/toy-market/ui/${config.portrait}`;
      if (config.portraitImport === 'frame') return await mk.asset.get(path, SpriteFrame, session.node) ?? null;
      const texture = await mk.asset.get(path, Texture2D, session.node);
      if (!texture || session.destroyed) return null;
      const frame = new SpriteFrame(); frame.texture = texture;
      session.generatedQueenFrames.add(frame);
      return frame;
    };
    const [notice, queen, greenhouse, orchard] = await Promise.allSettled([
      mk.asset.get('db://assets/Colony/ui/hardLevelNotice.prefab', Prefab, session.node),
      portrait('harbor'), portrait('greenhouse'), portrait('orchard'),
    ]);
    if (session.destroyed) return;
    if (notice.status === 'fulfilled') session.hardLevelNoticePrefab = notice.value ?? null;
    else console.warn('Hard-level warning unavailable', notice.reason);
    if (queen.status === 'fulfilled') session.hardLevelQueenFrame = queen.value ?? null;
    else console.warn('Hard-level queen artwork unavailable', queen.reason);
    if (greenhouse.status === 'fulfilled') session.greenhouseQueenFrame = greenhouse.value ?? null;
    else console.warn('Greenhouse queen artwork unavailable', greenhouse.reason);
    if (orchard.status === 'fulfilled') session.orchardQueenFrame = orchard.value ?? null;
    else console.warn('Orchard queen artwork unavailable', orchard.reason);
  }
  private async preloadBoardArt(session: ColonySceneBootstrap): Promise<void> {
    const load = async <T extends Asset>(path: string, type: new () => T): Promise<T | null> => {
      try { return await mk.asset.get(`db://${path}`, type, session.node) ?? null; }
      catch (cause) { console.warn(`Board art unavailable at boot: ${path}`, cause); return null; }
    };
    const ui = 'assets/Colony/art/toy-market/ui';
    const [nightMarket, cell, mosaic, stack, numbers, hudInk] = await Promise.all([
      load(presentationBackgroundPath('night-market'), SpriteFrame),
      load(`${ui}/r04/gameplay/cargo-cell.png`, SpriteFrame),
      load(`${ui}/r04/gameplay/mosaic-cell.png`, SpriteFrame),
      load(`${ui}/r07/number-card-neutral.png`, SpriteFrame),
      load(`${ui}/r07/cargo-number-ink.fnt`, BitmapFont),
      load(`${ui}/r07/play-hud-ink.fnt`, BitmapFont),
    ]);
    if (session.destroyed) return;
    session.boardVisualAssets = { nightMarket, cell, mosaic, stack, numbers };
    if (hudInk?.spriteFrame?.texture) {
      // The tool sprites address this page in original pixel coordinates.
      hudInk.spriteFrame.packable = false;
      session.playHudInk = hudInk;
    }
  }
  private async preloadDelivery(session: ColonySceneBootstrap): Promise<void> {
    async function optional<T extends Asset>(path: string, type: new () => T): Promise<T | null> {
      try { return await mk.asset.get(`db://assets/Colony/${path}`, type, session.node) ?? null; }
      catch (cause) { console.warn(`Optional transport art unavailable: ${path}`, cause); return null; }
    }
    const [stations, headings] = await Promise.all([
      Promise.all(DELIVERY_KINDS.map(async kind => [kind, await optional(`ui/delivery/delivery-${kind}.prefab`, Prefab)] as const)),
      Promise.all(Array.from({ length: 8 }, (_, i) => optional(`art/toy-market/transport/ants/heading-${i}.png`, SpriteFrame))),
    ]);
    if (session.destroyed) return;
    for (const [kind, prefab] of stations) if (prefab) session.deliveryStations.set(kind, prefab);
    if (headings.every(frame => frame !== null)) session.antTransportHeadings = headings;
  }
  private async loadCollectionFrames(session: ColonySceneBootstrap): Promise<void> {
    const orb = await mk.asset.get('db://assets/Colony/art/toy-market/ui/r07/energy-orb.png', SpriteFrame, session.node);
    if (session.destroyed) return;
    if (!orb) throw new Error('搬运反馈素材未加载');
    session.collectionFrames = { orb };
    const chain = await mk.asset.get('db://assets/Colony/art/toy-market/ui/r10/locked-chains-padlock.png', SpriteFrame, session.node);
    if (session.destroyed) return;
    if (!chain) throw new Error('锁链素材未加载');
    session.stackChainFrame = chain;
  }

  /** 加载开发关卡目录并构建 ColonyFlowModel。 */
  private async loadLevelCatalog(session: ColonySceneBootstrap): Promise<void> {
    try {
      const imported = await mk.asset.get('db://assets/Colony/config/runtime-levels.json', JsonAsset, session.node);
      if (session.destroyed) return;
      if (!imported) throw new Error('关卡JSON未加载，请等待Creator导入完成后刷新');
      // Preview reloads this one imported asset without engine caching and with HTTP revalidation; global caches stay unchanged.
      const config = PREVIEW ? await new Promise<JsonAsset>((resolve, reject) => {
        assetManager.loadAny({ uuid: imported.uuid }, { reloadAsset: true, cacheAsset: false, xhrHeader: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } }, (error: Error | null, value: unknown) => {
          if (error) reject(new Error(`关卡JSON加载失败：${error.message}`));
          else if (!(value instanceof JsonAsset)) reject(new Error('关卡JSON资源类型无效'));
          else resolve(value);
        });
      }) : imported;
      if (session.destroyed) return;
      const catalog = RuntimeLevelCatalog.parse(config.json);
      session.catalog = catalog;
      session.play = new ColonyFlowModel(catalog);
    } catch (cause) {
      session.play = null;
      session.catalog = null;
      const detail = cause instanceof Error ? cause.message : String(cause);
      throw new Error(detail.startsWith('关卡JSON') ? detail : `关卡JSON加载失败：${detail}`);
    }
  }
}
