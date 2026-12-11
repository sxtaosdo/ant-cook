import { SpriteFrame, type Vec3 } from 'cc';
import { contentAsset, contentAssetPath, loadAntContent } from './contentBundles';
import { TIMED_EVENT_BUNDLES } from '../application/contentRegistry';
import { loadQueenArtwork } from './queenBundleArtwork';
import mk from 'mk';
import { ModuleEntryGate, UNAVAILABLE_ACCOUNT, type ProductAccountAction, type ProductAccountProjection } from '../../../shell/contracts';
import { ProgressControl } from '../../popups/progress/script/progressControl';
import type { ProgressNavigation, ProgressViewType } from '../../popups/progress/script/progressControl';
import { ColonyProgressView } from '../../popups/progress/script/progressView';
import { ColonyCommunityView } from '../../popups/progress/script/communityView';
import { CommunityControl } from '../../popups/progress/script/communityControl';
import { ColonySettingsView } from '../../popups/settings/script/settingsView';
import { ColonyConfirmView } from '../../popups/confirm/script/confirmView';
import { ColonyShopView } from '../../popups/shop/script/shopView';
import { ColonySpeedView } from '../../popups/speed/script/speedView';
import { ToolControl } from '../../popups/tool/script/toolControl';
import { ColonyToolView } from '../../popups/tool/script/toolView';
import type { DeliveryHandbookTab, ProgressPage, ProgressRow, SpeedProgressPage } from '../../popups/progress/script/progressModel';
import { swallowMkInterrupt } from '../../popups/resultPopupNav';
import { QueuedReceiptCoinFlight, type ReceiptCurrency } from '../../popups/resultSuccess/script/resultCoinFlight';
import { ACHIEVEMENTS, COLLECTIONS, MAIN_LEVEL_COUNT, SEASON_XP_PER_TIER } from '../application/playerProgress';
import { ANT, DAILY_TASKS } from '../application/antParameters';
import { dailyGiftId, QUEENS, SUPPLY_BUNDLES } from '../application/supplyCatalog';
import { dailyGoalRows, honorRows, timedEventRows } from './handbookContent';
import type { SupplyTool } from '../application/playerProgress';
import { COLONY_BUILD_VERSION } from '../application/buildInfo';
import { AD_BOOST_MS, FREE_BOOST_MS } from '../application/speedBoost';
import { readCollectionObject } from '../application/collectionObject';
import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import { PlayState } from './pageStates/playState';
import { ConstructionState } from './pageStates/constructionState';
import { SocialPresentation } from './social/socialPresentation';
import { holdAntPopupBackdrop } from './popupMotion';
import { beijingDay, WEEKEND_ORDERS, WEEKEND_ORDER_COINS, WEEKEND_ORDER_PREVIEW, weekendOrderReceipt } from '../application/timedActivities';

export type ProgressSection = 'market' | 'tasks' | 'task-achievements' | 'themes' | 'theme-detail' | 'object-detail' | 'tracked-object' | 'daily' | 'orders' | 'collection' | 'achievements' | 'growth-rewards' | 'legacy-rewards' | 'events' | 'activity-guide' | 'rush-trial-info' | 'festival-info' | 'queens' | 'weekend' | 'season' | 'return' | 'decorations' | 'shop' | 'settings' | 'leaderboard' | 'social' | 'speed' | 'gm' | 'gm-levels' | 'confirm-gm' | 'confirm-gm-cache' | 'confirm-home' | 'confirm-restart' | 'confirm-slot-ad' | `tool-${ToolbarTool}`;
const row = <Action extends string>(title: string, detail: string, action: Action, button: string, enabled = true): ProgressRow & { readonly action: Action } => ({ title, detail, action, button, enabled });
const TOOL_COPY = {
  trowel: { name: '小铲子', description: '清除一格外露货物，工蚁继续搬运。' },
  compass: { name: '指南针', description: '自动选取一块能搬货的数字块。' },
  swap: { name: '调度旗', description: '交换两个可单取的列头方块。' },
  recall: { name: '召回哨', description: '把一组停工方块退回原列，腾出槽位。' },
  clip: { name: '取货夹', description: '越过列头，取出后方第二块。' },
  lamp: { name: '探照灯', description: '照亮一块能搬货的方块和对应货物。' },
  rake: { name: '小耙子', description: '清掉最多三格相连的同色外露货物。' },
  tray: { name: '备用托盘', description: '暂放一组停工方块，腾出一个槽位。' },
} as const;
type ToolbarTool = keyof typeof TOOL_COPY;
const normalizeSection = (section: ProgressSection): ProgressSection => (section === 'tasks' || section === 'orders') ? 'daily'
  : section === 'task-achievements' ? 'achievements' : section;
const HANDBOOK_DETAIL_TABS: Partial<Record<ProgressSection, DeliveryHandbookTab>> = {
  themes: 'collection', 'theme-detail': 'collection', 'object-detail': 'collection',
};

/** 导航与命令留在表现协调层；MK 弹窗只接收投影。 */
export class ProgressPresentation {
  private themeIndex = 0;
  private objectId = '';
  private control: ProgressControl | ToolControl | CommunityControl | null = null;
  private returnSection: ProgressSection | null = null;
  private shopReturnSection: ProgressSection | null = null;
  private social: SocialPresentation | null = null;
  private partnerCoins: QueuedReceiptCoinFlight | null = null;
  private readonly rewardFlights = new Map<ReceiptCurrency, QueuedReceiptCoinFlight>();
  private pendingGm: { action: string; level: number } | null = null;
  private cancelled = false;
  private boardMode: 'total' | 'day' = 'day';
  private readonly accountGeneration: number;
  private readonly toolOrigin: { page: unknown; play: ColonySceneBootstrap['play']; roundId: string | null };
  private focusAction: string | undefined;
  private activityDetailDay: string | undefined;
  private topUp: { title?: string; price: number } | null = null;
  private readonly pendingPurchases = new Map<string, string>();
  private lastBuyAt = -Infinity;
  private purchaseId(bundle: string): string {
    let id = this.pendingPurchases.get(bundle);
    if (!id) { id = `bundle-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`; this.pendingPurchases.set(bundle, id); }
    return id;
  }

  public static notifyPartnerUnlock(context: ColonySceneBootstrap): void {
    if (context.destroyed || !context.progress) return;
    try {
      const message = context.progress.takePartnerUnlockNotice();
      if (message) context.toast.show(message, 'feature-unlocked', 'social');
    } catch { /* Retain the pending notice for the next safe page or settlement. */ }
    try {
      const message = context.progress.takeTrackedObjectNotice();
      if (message) context.toast.show(message, 'collection-complete', message);
    } catch { /* Completion stays pending when saving its acknowledgement fails. */ }
  }

  constructor(private readonly context: ColonySceneBootstrap, private section: ProgressSection, private readonly onClosed?: () => void) {
    this.accountGeneration = context.generation;
    this.toolOrigin = { page: context.StateMachine?.current, play: context.play, roundId: context.round?.id ?? null };
    this.section = normalizeSection(this.section);
    if (this.section === 'tracked-object') {
      this.objectId = context.progress?.snapshot().trackedObjectId ?? '';
      this.section = this.objectId ? 'object-detail' : 'themes';
    }
  }

  public static open(context: ColonySceneBootstrap, section: ProgressSection, onClosed?: () => void): Promise<void>;
  /** Guarded page-local requests report whether a control was accepted. */
  public static open(context: ColonySceneBootstrap, section: ProgressSection, onClosed: (() => void) | undefined, canOpen: () => boolean): Promise<boolean>;
  public static async open(context: ColonySceneBootstrap, section: ProgressSection, onClosed?: () => void, canOpen?: () => boolean): Promise<void | boolean> {
    const generation = context.generation;
    const page = context.StateMachine?.current;
    // Runtime callers from an older UI may still send the retired route.
    if ((section as string) === 'stage-rewards' || (canOpen && !canOpen())) return false;
    await context.guide?.cancel();
    if (context.destroyed || generation !== context.generation || page !== context.StateMachine?.current || (canOpen && !canOpen())) return false;
    if (context.destroyed || !context.progress) return false;
    if (context.progressPopup) {
      if (section === 'shop') { await context.progressPopup.navigateToShop(); return true; }
      return false;
    }
    if (section === 'shop' && context.currencyView?.hasSettlementPopup()) return false;
    if (section === 'market') { await ConstructionState.open(context); return true; }
    if (section === 'social') {
      if (!context.progress.socialAvailable()) { context.toast.show(context.progress.socialUnlockHint(), 'feature-locked', 'social'); return false; }
      context.progress.advanceSocial();
    }
    (page as PlayState | undefined)?.cancelTrialTool?.();
    const presentation = new ProgressPresentation(context, section, onClosed);
    context.hudView?.hideRailBackground();
    context.dailyActivity?.flush();
    context.inputLocked = true;
    presentation.control = presentation.createControl();
    context.progressPopup = presentation.control;
    await presentation.waitForControl();
    return true;
  }

  private async waitForControl(): Promise<void> {
    const control = this.control;
    if (!control) return;
    try { await control.whenOpened(); }
    catch (cause) {
      try { await control.forceClose(); }
      catch (cleanup) { this.context.inputLocked = true; console.error(cleanup); return; }
      if (this.context.progressPopup === control) this.context.progressPopup = null;
      if (this.context.destroyed) return;
      this.context.hudView?.setFeedback('页面资源加载失败，请重试');
      this.context.app.setError({ code: 'INVALID_OPERATION', message: String(cause) });
    }
  }

  private createControl(): ProgressControl | ToolControl | CommunityControl {
    let owner: ProgressControl | ToolControl | CommunityControl;
    const navigation: ProgressNavigation = {
      read: () => this.read(),
      timedKey: () => (['events', 'weekend', 'activity-guide', 'season', 'daily', 'achievements', 'shop'] as ProgressSection[]).includes(this.section)
        ? this.context.progress?.timedKey?.() ?? null : null,
      act: async (action, origin) => {
        const owner = this.control;
        const generation = this.context.generation;
        const section = this.section;
        let result: string;
        try { result = await this.act(action, origin); }
        catch (cause) {
          if (action.startsWith('profile-save:') && !this.context.destroyed && generation === this.context.generation) {
            this.context.toast.show(cause instanceof Error ? cause.message : String(cause), 'profile-save-failed', 'profile');
          }
          throw cause;
        }
        if (this.partnerCoins && (this.section !== 'social' || !this.social?.isInbox())) this.cancelPartnerCoins();
        if (this.section !== section) this.cancelRewardFlights();
        if (owner && owner === this.control && this.context.progressPopup === owner
          && (owner instanceof ToolControl ? !this.section.startsWith('tool-') : owner.viewType !== this.progressViewType())) await this.switchControl();
        if (result && generation === this.context.generation && !this.context.destroyed && !this.context.ads?.hasPendingReward()) {
          this.context.toast.show(result, 'action', action);
          return '';
        }
        return result;
      },
      readAccount: () => this.readAccount(),
      actAccount: action => this.actAccount(action),
      canClose: () => !this.context.ads?.hasPendingReward(),
      cleanupFailed: (cause, retryAvailable) => {
        if (retryAvailable) return;
        this.context.app.setError({ code: 'RUNTIME', message: `弹窗清理未完成且关闭入口不可用：${String(cause)}` });
        this.context.hudView?.setFeedback('弹窗清理未完成，页面保持锁定');
      },
      closing: () => {
        if (this.control === owner) {
          this.cancelled = true;
          if (this.partnerCoins) this.cancelPartnerCoins();
          this.cancelRewardFlights();
        }
      },
      closed: () => {
        if (this.context.progressPopup !== owner) return;
        this.context.progressPopup = null;
        if (this.control === owner) this.control = null;
        if (this.context.destroyed) { this.context.inputLocked = true; return; }
        if ((this.section?.startsWith('tool-') || this.section === 'confirm-slot-ad') && !this.toolOwner()) return;
        this.context.inputLocked = Boolean(PlayState.current(this.context) && this.context.play?.snapshot().result !== 'PLAYING');
        void PlayState.current(this.context)?.finishStoredSupplyPresentation().catch(cause => {
          this.context.app.setError({ code: 'INVALID_OPERATION', message: String(cause) });
          this.context.hudView?.setFeedback('库存已使用，显示待恢复');
        });
        // Resource cleanup has completed. A failed refresh/notification must not
        // become a cleanup failure with no remaining owner and locked input.
        try {
          this.context.homeView?.refresh(this.context.progress!);
          this.context.constructionView?.refreshSocialNotice(this.context.progress!.readSocial().unread);
          this.onClosed?.();
          PlayState.current(this.context)?.resumeArmedGmAuto();
          if (!this.context.progressPopup) this.context.guide?.open();
        } catch (cause) {
          this.context.app.setError({ code: 'INVALID_OPERATION', message: String(cause) });
          this.context.hudView?.setFeedback('页面刷新未完成，请重试');
        }
      },
    };
    owner = this.section.startsWith('tool-')
      ? new ToolControl(this.context.popupRoot!, navigation)
      : this.section === 'leaderboard' || this.section === 'social'
      ? new CommunityControl(this.context.popupRoot!, navigation)
      : new ProgressControl(this.context.popupRoot!, navigation, this.progressViewType());
    return owner;
  }

  private progressViewType(): ProgressViewType {
    if (this.section === 'leaderboard' || this.section === 'social') return ColonyCommunityView;
    if (this.section === 'settings') return ColonySettingsView;
    if (this.section === 'shop') return ColonyShopView;
    if (this.section === 'speed') return ColonySpeedView;
    if (this.section.startsWith('confirm-')) return ColonyConfirmView;
    return ColonyProgressView;
  }

  private async switchControl(): Promise<void> {
    const releaseHold = this.context.currencyView?.holdDuringSwitch();
    const releaseBackdrop = holdAntPopupBackdrop(this.context.popupRoot);
    try {
      const previous = this.control;
      const generation = this.context.generation;
      if (previous) await swallowMkInterrupt(Promise.resolve(previous.close()));
      if (this.cancelled || this.context.destroyed || this.context.generation !== generation
        || this.control !== previous || this.context.progressPopup !== previous) return;
      this.control = this.createControl();
      this.context.progressPopup = this.control;
      await this.waitForControl();
    } finally { releaseBackdrop?.(); releaseHold?.(); }
  }

  private read(): ProgressPage {
    const p = this.context.progress!;
    const currentPeriod = this.section;
    const activityDetail = currentPeriod === 'season' || currentPeriod === 'weekend'
      ? p.eventWindows().find(item => item.id === currentPeriod && item.phase === 'open'
        && (!this.activityDetailDay || item.day === this.activityDetailDay)) : undefined;
    if (currentPeriod === 'season' || currentPeriod === 'weekend') {
      this.activityDetailDay = activityDetail?.day;
      if (!activityDetail) this.section = 'events';
    }
    if (this.section === 'social') return this.socialPresentation().read();
    if (this.section === 'leaderboard') {
      const entries = this.context.profile?.leaderboard(p.readLeaderboard(), this.context.leaderboardConfig!.avatarColors) ?? p.readLeaderboard();
      const self = entries.find(entry => entry.isSelf)!;
      return { title: '排行榜', summary: '', rows: [], layout: 'leaderboard', showBack: false,
        leaderboard: { entries, self, canVisit: p.socialAvailable(), mode: this.boardMode,
          readDay: () => p.readDailyLeaderboard(0, self) } };
    }
    const s = p.snapshot();
    const unlock = p.availability();
    let activeTab: DeliveryHandbookTab | undefined;
    let summary = s.clockRolledBack ? '时间回退：每日领奖暂缓' : '';
    let title = '';
    let rows: ProgressRow[] = [];
    let toolPanel: ProgressPage['tool'];
    switch (this.section) {
      case 'themes': {
        title = '配送收集';
        summary = '蚂蚁给兔子餐厅运送食材、器具和陈设\n主线首通获得，永久展示';
        rows = p.themeBasketProgress().map((basket, index) => {
          const collected = basket.items.filter(item => item.count >= item.target).length;
          const target = basket.items.reduce((total, item) => total + item.target, 0);
          const stall = basket.items.find(item => item.kind === 'stall')!;
          return { ...row(basket.name, basket.unlocked ? `已收集 ${collected}/${target} 件${collected === target ? ' · 已集齐' : ''}` : '集齐前一主题后开放', `theme:${index}`, basket.unlocked ? '查看摊位' : '预览'), basketItems: basket.items, itemId: stall.id, iconPath: stall.iconPath, kind: stall.kind, count: stall.count, target: stall.target };
        });
        break;
      }
      case 'theme-detail': {
        const basket = p.themeBasketProgress()[this.themeIndex];
        title = `${basket.name} · 收集清单`;
        summary = basket.unlocked ? `已收集 ${basket.items.filter(item => item.count >= item.target).length}/${basket.items.length} 种 · 通关自动展示\n历史收货保留；新版补收不重复发金币` : '集齐前一主题后开放\n现在可以预览本主题的收集物';
        rows = basket.items.map(item => ({ ...row(item.name, `${item.count > 0 ? '已收集' : '待收集'}${s.trackedObjectId === item.id ? ' · 正在追踪' : ''}`, `object:${item.id}`, '详情'), itemId: item.id, count: item.count, target: item.target, kind: item.kind, iconPath: item.iconPath }));
        rows.push(row('主题摊位', '查看已经摆上摊位的收集成果', `stall:${this.themeIndex}`, '查看摊位'));

        break;
      }
      case 'object-detail': {
        const detail = readCollectionObject(s, this.objectId);
        if (!detail) throw new Error('收集对象不存在');
        this.themeIndex = detail.themeIndex;
        title = `${detail.item.name} · 对象详情`;
        summary = `${detail.theme.name} · 已收集 ${detail.count} 件\n${detail.complete ? '已集齐，永久展示' : '通关对应新版关卡收集'}`;
        const kinds = { stall: '主题摊位', produce: '果蔬收集物', decoration: '主题装饰' };
        rows = [{ ...row('这是什么', kinds[detail.item.kind], 'noop', '', false), itemId: detail.item.id, iconPath: detail.item.iconPath, kind: detail.item.kind, count: detail.count, target: detail.item.target },
          row('如何获得', `新版第 ${detail.currentSources.join('、')} 关 · 可收集 1 件${detail.legacySources.length ? `\n旧版第 ${detail.legacySources.join('、')} 关的收货已保留` : ''}`, 'noop', '', false),
          row('真实用途', `${detail.purpose}\n不作为货币或可消耗道具`, `stall:${detail.themeIndex}`, '看摊位'),
          row('当前数量', `${detail.count} 件 · 来自保存的收货记录`, 'noop', '', false),
          row('追踪目标', s.trackedObjectId === detail.item.id ? '配送清单正在关注此对象，可随时取消' : '一次关注一个对象，完成仅提示，不增发奖励', s.trackedObjectId === detail.item.id ? 'untrack-object' : `track-object:${detail.item.id}`, s.trackedObjectId === detail.item.id ? '取消追踪' : '追踪')];
        if (detail.nextLevel !== null) rows.push(row('下一步', detail.nextSource === detail.nextLevel ? `完成新版第 ${detail.nextLevel} 关即可收集` : `先完成第 ${detail.nextLevel} 关，逐步解锁来源第 ${detail.nextSource} 关`, `level:${detail.nextLevel}`, '去收集'));
        else rows.push(row('下一步', '此对象已经集齐，可返回清单关注其他对象', `theme:${detail.themeIndex}`, '看清单'));
        // Keep replay at the collected object's source, without recreating a chapter list.
        for (const level of detail.earnedSources) {
          const legacy = detail.legacySources.includes(level);
          rows.push(row(`重玩${legacy ? '旧版' : ''}第 ${level} 关`, '已收集 · 重玩不重复获得', `${legacy ? 'legacy-level' : 'level'}:${level}`, '重玩'));
        }
        break;
      }
      case 'market':
        title = '主题摊位';
        rows = [row('收集成果', '摊位、果蔬和装饰均由关卡收集', 'section:market', '查看摊位')];
        break;
      case 'daily':
        activeTab = this.section;
        summary = `今日 ${s.daily.day}${s.clockRolledBack ? ' · 时间回退，领奖暂缓' : ''}\n每日目标和奖励在北京时间零点更新`;
        if (!unlock.daily) {
          summary = `完成第${ANT.unlock.daily}关后开放每日签到`;
          rows = [row('每日任务尚未开放', `先完成第${ANT.unlock.daily}关，再来领取签到奖励`, `level:${p.nextLevel()}`, '去闯关')];
          break;
        }
        const tier = s.signInCount % 7 + 1, signed = s.signInDays.includes(s.daily.day);
        rows.push({ ...row(`累计签到 · 第 ${tier} 档`, `漏签不清零${tier === 7 ? ' · 另送装饰券' : ''}`, 'signin', signed ? '今日已签' : '签到', !signed && !s.clockRolledBack),
          emblem: 'calendar', ...(signed ? {} : { rewardCoins: ANT.rewards.signIn.coins[tier - 1] }) });
        if (unlock.challenge) {
          const done = s.dailyCompleted.includes(s.daily.day);
          rows.push({ ...row('每日挑战', done ? '今日首胜已领取 · 可免费再挑战' : '今日首胜 · 可免费重试', 'challenge', '出发'), emblem: 'skill', ...(done ? {} : { rewardCoins: 40 }) });
        } else rows.push(row('每日挑战', `完成第${ANT.unlock.challenge}关后开放 · 今日首胜奖励${ANT.rewards.firstClear.dailyCoins}金币`, 'noop', '未开放', false));
        if (unlock.orders) rows.push(...dailyGoalRows(s));
        else rows.push(row('每日目标', `完成第${ANT.unlock.orders}关后开放 · ${DAILY_TASKS.length}项目标共${DAILY_TASKS.reduce((sum, task) => sum + task.coins, 0)}金币`, 'noop', '未开放', false));
        break;
      case 'collection': {
        activeTab = this.section;
        summary = `收藏 · 持有 ${s.stamps} 枚印章\n配送收集与印章纪念品分开记录`;
        rows = [row('配送收集', '查看主线首通的食材、器具和陈设', 'section:themes', '打开清单')];
        const tracked = s.trackedObjectId ? readCollectionObject(s, s.trackedObjectId) : null;
        if (tracked) rows.unshift(row(`追踪中 · ${tracked.item.name}`, `${tracked.theme.name} · ${tracked.count} 件${tracked.complete ? ' · 已集齐' : ''}`, `object:${tracked.item.id}`, '详情'));
        if (unlock.collection) rows.push(...COLLECTIONS.map(item => row(item.name, `印章纪念品 · ${item.cost}枚印章`, `collection:${item.id}`, s.collections.includes(item.id) ? '已收藏' : '兑换', !s.collections.includes(item.id) && s.stamps >= item.cost)));
        else rows.push(row('印章纪念品', `完成第${ANT.unlock.collection}关后可兑换`, 'noop', '未开放', false));
        break;
      }
      case 'achievements': {
        activeTab = this.section;
        const honors = honorRows(s, unlock.events);
        summary = `配送荣誉 · 已获得 ${honors.filter(item => item.button === '已获得').length} 项`;
        rows = [...honors, row('成长奖励', '原有七组奖励照常领取', 'section:growth-rewards', '查看'),
          row('旧版奖励', '保留旧成就的领取记录和资格', 'section:legacy-rewards', '查看')];
        break;
      }
      case 'growth-rewards': {
        title = '成长奖励'; summary = `${s.newcomer.length}/7 组已领`;
        rows = Array.from({ length: 7 }, (_, i) => {
          const goal = p.newcomerProgress(i);
          const claimed = s.newcomer.includes(i), ready = unlock.daily && goal.progress >= goal.target;
          return row(goal.name, `成长 · ${Math.min(goal.progress, goal.target)}/${goal.target} · ${ANT.rewards.growth.coins}金币${i === 2 && ANT.rewards.growth.orderGoalStamps ? ` ＋${ANT.rewards.growth.orderGoalStamps}印章` : ''}`,
            `newcomer:${i}`, claimed ? '已领取' : !unlock.daily ? `第${ANT.unlock.daily}关开放` : ready ? '领取' : '进行中', ready && !claimed);
        });
        if (s.returnVisit) rows.push(row('回归欢迎', '原回归任务和奖励', 'section:return', '查看'));
        break;
      }
      case 'legacy-rewards': {
        title = '旧版奖励'; summary = '';
        rows = ACHIEVEMENTS.map(item => row(item.name, `${{ wins: '完成主线配送', builds: '历史建设记录', transported: '搬运货物', challenges: '完成每日挑战' }[item.kind]} ${Math.min(s.totals[item.kind], item.target)}/${item.target} · 奖励 ${item.coins}金币`, `achievement:${item.id}`, s.achievements.includes(item.id) ? '已领取' : s.totals[item.kind] >= item.target ? '领取' : '进行中', !s.achievements.includes(item.id) && s.totals[item.kind] >= item.target));
        break;
      }
      case 'events': {
        title = '限时活动';
        summary = '';
        summary = unlock.events ? (s.clockRolledBack ? '时间回退，领奖暂缓' : '北京时间') : '';
        const windows = p.eventWindows(), weekend = windows.find(w => w.id === 'weekend');
        const orderCards = (day: string, phase: 'preview' | 'open' | 'gm', end?: number): ProgressRow[] => {
          const gm = phase === 'gm';
          const done = new Set(gm ? [] : WEEKEND_ORDERS.filter(order => s.rewardLedger.includes(weekendOrderReceipt(day, order.level))).map(order => order.level));
          const status = gm ? '不限时段 · 隔离试单，不发奖励' : phase === 'preview' ? `${day} 00:00 开放 · 现在仅预告`
            : `至 ${beijingDay(end!)} 零点 · 已送达 ${done.size}/${WEEKEND_ORDERS.length}\n${ANT.activities.orders.coinCount} 单可领金币 · 送齐获当届印记`;
          return [{ ...row(gm ? '周末三单 · GM 预览' : '周末三单', status, 'noop', '', false), cardStyle: 'heading' },
            ...WEEKEND_ORDERS.map<ProgressRow>(order => {
              const delivered = done.has(order.level);
              const button = gm ? '试单' : phase === 'preview' ? '待开放' : delivered ? '重玩' : '出发';
              const bundleArt = { resolve: async () => {
                const source = await loadAntContent('event', 'weekend-orders');
                const art = source.order(order.level);
                if (!art || this.context.destroyed || this.cancelled) return {};
                const [foreground, background] = await Promise.all([art.icon, art.entry].map(path =>
                  contentAsset(contentAssetPath(source, path), SpriteFrame, this.context.node)));
                return { foreground, background };
              } };
              return { ...row(order.title, `${order.description}${delivered ? '\n本期已送达' : ''}`,
                `weekend-order:${order.level}:${day}`, button, gm || (phase === 'open' && !s.clockRolledBack)), itemId: order.boardId, bundleArt,
                cardStyle: 'order', ...(!gm && done.size < ANT.activities.orders.coinCount && WEEKEND_ORDER_COINS > 0 && !delivered ? { rewardCoins: WEEKEND_ORDER_COINS } : {}) };
            })];
        };
        if (unlock.events && weekend) rows.push(...orderCards(weekend.day, weekend.phase, weekend.end));
        if (this.context.gm?.weekendPreview) rows.push(...orderCards(WEEKEND_ORDER_PREVIEW, 'gm'));
        if (!unlock.events) {
          rows.push(row('活动尚未开放', `完成第${ANT.activities.minClears}关后开放限时补助和补给季`, 'noop', '未开放', false));
          break;
        }
        rows.push(...timedEventRows(s, windows).map((item, i) => {
          const window = windows[i]!;
          return { ...item, eventEntry: { resolve: async () => {
            const source = await loadAntContent('event', TIMED_EVENT_BUNDLES[window.id]);
            if (this.cancelled || this.context.destroyed) return;
            const period = window.id === 'weekend' ? ANT.activities.weekend : window.id === 'season' ? ANT.activities.season : undefined;
            const data = source.entry({ window, days: period?.days ?? 1, honorDays: period?.honorDays ?? 1,
              fulfilledDays: s.rewardLedger.filter(key => key.startsWith(`event-day:${window.id}:${window.day}:`)).length });
            return { frame: await contentAsset(contentAssetPath(source, data.path), SpriteFrame, this.context.node), detail: data.detail };
          } } };
        }));
        if (!rows.length) rows.push(row('暂无限时活动', '', 'noop', '', false));
        rows.push(row('活动玩法', '查看三种挑战的玩法说明', 'section:activity-guide', '查看'));
        if (s.pendingMessages.length) rows.push(row('奖励补发', [...new Set(s.pendingMessages)].join('\n'), 'messages', '知道了'));
        break;
      }
      case 'activity-guide': {
        title = '活动玩法'; summary = '玩法介绍不代表开放 · 当期活动见上一页';
        rows = [row('周末三单', `任选订单，送满 ${ANT.activities.orders.coinCount} 单拿齐金币`, 'noop', '', false),
          row('急送试车场', '单局连击与成功送达', 'section:rush-trial-info', '介绍'),
          row('节庆配餐图鉴', '配送主题餐、集齐当届纪念图', 'section:festival-info', '介绍')];
        break;
      }
      case 'rush-trial-info':
      case 'festival-info': {
        const rush = this.section === 'rush-trial-info';
        title = rush ? '急送试车场' : '节庆配餐图鉴'; summary = '仅玩法介绍 · 暂未安排档期';
        rows = [row(rush ? '连续出蚁' : '挑选主题餐', rush ? '用同一张图挑战连击，再把货物都送达。' : '完成指定配送订单，收集当届配餐图样。', 'noop', '', false)];
        break;
      }
      case 'queens': {
        title = '蚁后工作台'; summary = '每完成一个主题，解锁对应蚁后';
        const roster = p.queenRoster();
        rows = QUEENS.map(queen => {
          const detail = `${queen.habitat} · ${queen.carriage}\n困难 +${queen.hardSupply} · 急送 ${queen.rushMs / 1000} 秒`;
          const owned = roster.owned.includes(queen.id), unlocked = p.queenUnlocked(queen.id);
          const portrait = { cardStyle: 'queen' as const, itemId: `queen:${queen.id}`, bundleArt: { resolve: async () => {
            const art = await loadQueenArtwork(this.context, queen.id);
            if (!art || this.context.destroyed || this.cancelled) return {};
            return { foreground: art.portrait,
              background: await contentAsset(contentAssetPath(art.content, art.content.habitatArt), SpriteFrame, this.context.node) };
          } } };
          if (!unlocked) return { ...row(queen.title, detail, 'noop', owned && queen.price ? '已购待开放' : `完成 ${queen.unlockLevel} 关`, false), ...portrait };
          if (owned || !queen.price) return { ...row(queen.title, detail, `queen-select:${queen.id}`, roster.selected === queen.id ? '当班中' : '选用', roster.selected !== queen.id), ...portrait };
          return { ...row(queen.title, detail, `queen-buy:${queen.id}:${queen.price.currency}`, `${queen.price.amount}`), costCurrency: queen.price.currency, ...portrait };
        });
        break;
      }
      case 'weekend': {
        if (!activityDetail) break;
        title = '周末补助'; const current = activityDetail;
        const period = s.weekends[current.day];
        const config = ANT.activities.weekend;
        summary = `首胜：主线 +${config.mainPoints} · 每日挑战 +${config.dailyPoints} 分\n纪念章：开放期间，任意 ${config.honorDays} 天完成有效配送`;
        rows = config.tiers.map(({ target, coins, stamps, vouchers }, i) => {
          const reward = [coins ? `${coins}金币` : '', stamps ? `${stamps}印章` : '', vouchers ? `${vouchers}装饰券` : ''].filter(Boolean).join(' +');
          return row(`累计 ${target} 积分`, `当前 ${period?.points ?? 0} 分${reward ? ` · ${reward}` : ''}`, `weekend:${i}:${current.day}`, period?.claimed.includes(i) ? '已领取' : '领取', Boolean(!s.clockRolledBack && period && period.points >= target && !period.claimed.includes(i)));
        });
        break;
      }
      case 'season': {
        if (!activityDetail) break;
        const config = ANT.activities.season;
        title = `${config.days} 日补给季`; const current = activityDetail;
        const period = s.seasons[current.day];
        summary = `至 ${beijingDay(current.end)} 零点 · 首胜计分\n纪念章：本季任意 ${config.honorDays} 个有效活动日`;
        rows = Array.from({ length: 30 }, (_, i) => { const tier = i + 1; return row(`第 ${tier} 级 · ${tier * SEASON_XP_PER_TIER} 经验`, `当前 ${period?.points ?? 0} 经验 · ${tier === 30 ? `主题灯饰 +${config.finalStamps}印章` : tier % config.stampEvery === 0 ? `${config.intervalStamps}枚印章` : `${config.ordinaryCoins}金币`}`, `season:${tier}:${current.day}`, period?.claimed.includes(tier) ? '已领取' : '领取', Boolean(!s.clockRolledBack && period && period.points >= tier * SEASON_XP_PER_TIER && !period.claimed.includes(tier))); });
        break;
      }
      case 'return':
        title = '欢迎回来';
        rows = ANT.rewards.returnVisit.tiers.map(({ wins: target, coins, supplyTokens }, i) => row(`累计完成 ${target} 次配送`, `${s.returnVisit ? s.totals.validWins - s.returnVisit.baseline : 0}/${target} · ${coins}金币${supplyTokens ? ` +${supplyTokens}补给` : ''}`, `return:${i}`, s.returnVisit?.claimed.includes(i) ? '已领取' : '领取', Boolean(s.returnVisit && !s.returnVisit.claimed.includes(i) && s.totals.validWins - s.returnVisit.baseline >= target)));
        break;
      case 'decorations':
        title = '收集装饰';
        summary = '灯笼、招牌和主题摆件都由关卡收集，通关后自动展示';
        rows = p.themeBasketProgress().map((basket, index) => row(basket.name, basket.items.filter(item => item.kind === 'decoration').map(item => `${item.name} ${item.count}/${item.target}`).join(' · '), `stall:${index}`, '查看摊位'));
        break;
      case 'shop': {
        const claimed = s.rewardLedger.includes(dailyGiftId(s.daily.day));
        const dailyAction = `daily-diamonds:${s.daily.day}`;
        const legacyOffer = s.bundleShop.legacyOffer && !s.starterDiamondsClaimed;
        rows = [row('蚁群补给', '每日一次', dailyAction, claimed ? '今日已领' : '领取', !claimed && !s.clockRolledBack),
          ...SUPPLY_BUNDLES.map(bundle => row(bundle.title, '', `buy-bundle:${bundle.id}`, String(bundle.price)))];
        if (legacyOffer) rows.push(row('旧版体验礼包', '一次性', 'starter-diamonds', '领取', !s.clockRolledBack));
        return { title: '补给商城', summary: '', rows, layout: 'shop', showBack: Boolean(this.shopReturnSection), shop: {
          bundles: SUPPLY_BUNDLES, dailyAction, dailyAvailable: !claimed && !s.clockRolledBack, dailyClaimed: claimed, legacyOffer,
          topUp: this.topUp ? { ...this.topUp, short: Math.max(0, this.topUp.price - s.diamonds) } : null,
        } };
      }
      case 'speed': {
        const remainingMs = p.readSpeedBoost().remainingMs;
        const clockRolledBack = p.snapshot().clockRolledBack;
        const pending = Boolean(this.context.ads?.pendingRequestKey('speed'));
        const otherPending = !pending && Boolean(this.context.ads?.hasPendingReward());
        const showing = this.context.ads?.isShowing() ?? false;
        const available = this.context.ads?.available('speed') ?? false;
        const durationText = `${AD_BOOST_MS / 60000}分钟`;
        const seconds = Math.ceil(remainingMs / 1000);
        const remainingText = `剩余 ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
        let detail = '完整观看视频后到账';
        if (pending) detail = '奖励待保存，重试无需再看视频';
        else if (otherPending) detail = '其他奖励待保存，请先重试原奖励';
        else if (clockRolledBack) detail = '时间回退，恢复正常时间后可领取';
        let button = '视频暂不可用';
        if (pending) button = '重试领取';
        else if (otherPending) button = '奖励待保存';
        else if (showing) button = '视频播放中';
        else if (clockRolledBack) button = '暂不可领取';
        else if (available) button = '观看视频';
        return { title: remainingMs === 0 ? '加速时间已用完' : '加速时间',
          summary: `每天0点赠送${FREE_BOOST_MS / 60000}分钟\n2倍、3倍共用时间，仅搬运时消耗`,
          rows: [row(`增加${durationText}加速时间`, detail, 'ad-speed', button,
            !showing && !otherPending && !clockRolledBack && (pending || available))],
          layout: 'speed', showBack: false, speed: { durationText, remainingText, remainingSeconds: seconds } } satisfies SpeedProgressPage;
      }
      case 'settings': {
        const inRound = Boolean(PlayState.current(this.context) && this.context.round);
        const profile = this.context.profile?.snapshot();
        return { title: '设置', summary: '', rows: [], layout: 'settings', showBack: false,
          settings: { soundEnabled: this.context.settings?.snapshot().soundEnabled !== false,
            musicEnabled: this.context.settings?.snapshot().musicEnabled !== false, inRound, version: `v${COLONY_BUILD_VERSION}`,
            userId: profile?.playerId ?? '暂不可用', gmAvailable: this.context.gm?.available ?? false, account: this.readAccount(),
            profile: profile ? { ...profile, avatarColor: this.context.leaderboardConfig!.avatarColors[profile.avatar], avatarColors: this.context.leaderboardConfig!.avatarColors } : undefined } };
      }
      case 'gm': {
        if (!this.context.gm?.available) throw new Error('GM仅在开发与Preview可用');
        const { isolated, levelInfoVisible, autoEnabled, weekendPreview } = this.context.gm;
        const toggle = (title: string, detail: string, action: string, checked: boolean): ProgressRow =>
          ({ ...row(title, detail, action, ''), toggle: checked });
        const level = this.context.round?.levelId ?? this.context.play?.snapshot().level ?? 1;
        const balance = isolated ? '写入隔离档' : '写入当前用户存档';
        rows = [toggle('隔离存档', isolated ? '测试改动不写入正式档，退出后丢弃' : '开启后，GM 测试改动与正式档分开', 'gm-save', isolated),
          toggle('自动消除', '自动选择可搬运的货物', 'gm-auto', autoEnabled),
          toggle('显示关卡信息', '在对局中显示关卡调试信息', 'gm-level-info', levelInfoVisible),
          toggle('预览周末三单', '活动页显示试单 · 隔离试玩，无奖励', 'gm-weekend-preview', weekendPreview),
          row('下一关', '直接跳转，不领取通关奖励', 'gm:next', '下一关', level < MAIN_LEVEL_COUNT && this.context.round?.mode !== 'daily'),
          row('指定关卡', '从主线关卡列表选择', 'gm:level', '选关'),
          row('金币 +1000', balance, 'gm:coins', '+1000'),
          row('钻石 +100', balance, 'gm:diamonds', '+100'), row('倍速补足3分钟', '余额超过3分钟时保留', 'gm:speed', '补足'),
          row('胜利弹窗', '仅预览，不结算', 'gm:success', '预览', Boolean(this.context.round)), row('失败弹窗', '仅预览，不结算', 'gm:fail', '预览', Boolean(this.context.round)),
          row('切换玩法', '打开玩法选择，不会修改隔离或正式存档', 'product-navigation', '打开'),
          row('清除缓存', '清空 Ant 本机存档，创建新玩家', 'gm-clear-cache', '清除')];
        return { title: 'GM', summary: isolated ? '' : '隔离已关闭 · GM 修改将写入正式档', rows, layout: 'gm', showBack: false };
      }
      case 'gm-levels': {
        const gm = this.context.gm;
        if (!gm?.available) throw new Error('GM仅在开发与Preview可用');
        const current = this.context.round?.mode === 'main' ? this.context.round.levelId : p.nextLevel();
        return { title: '指定关卡', summary: `${gm.isolated ? '隔离档' : '正式档'} · 第 ${current} 关 · 点关号跳转`, rows: [],
          layout: 'gm-levels', gmLevelPicker: { current, count: MAIN_LEVEL_COUNT }, showBack: true };
      }
      case 'confirm-gm': {
        title = '进入GM测试档？'; summary = '';
        rows = [row('将结束当前棋盘', '正式进度不变，测试变化退出后丢弃', 'gm-confirm', '进入测试'), row('继续本局', '不切换档案', 'section:gm', '取消')];
        break;
      }
      case 'confirm-gm-cache':
        title = '清除 Ant 本机数据？';
        rows = [row('正式存档也会清除，无法撤销', '进度、备份、资料、设置和 GM 位置都会重置（即使已开隔离）。\n不会退出平台账号，也不影响 Cook。', 'gm-confirm-cache', '确认清除'),
          row('保留数据', '', 'section:gm', '取消')];
        break;
      case 'confirm-home':
        title = '确认返回首页？';
        summary = '';
        rows = [row('当前棋盘不会保留', '长期进度、钻石和已领奖励不会丢失', 'confirm-home', '确认返回'), row('继续本局', '关闭设置并继续搬运', 'section:settings', '取消')];
        break;
      case 'confirm-restart':
        title = '确认重新开始？';
        summary = '';
        rows = [row('重新生成当前棋盘', '失败不扣资源；本局已使用的道具不会退还', 'confirm-restart', '确认重开'), row('继续本局', '关闭设置并继续搬运', 'section:settings', '取消')];
        break;
      case 'confirm-slot-ad': {
        title = '额外槽位';
        const available = this.context.ads?.available('slot') === true;
        const ready = Boolean(this.toolOwner()?.canUnlockRewardedSlot());
        toolPanel = { kind: 'slot', description: '完整看完视频，解锁一个本局暂存槽。',
          status: !available ? '广告暂不可用' : ready ? '' : '当前槽位无法解锁' };
        rows = [row(title, '', 'unlock-ad-slot', available && ready ? '看广告解锁' : '暂不可用', ready && available)];
        break;
      }
      case 'tool-trowel':
      case 'tool-compass':
      case 'tool-swap':
      case 'tool-recall':
      case 'tool-clip':
      case 'tool-lamp':
      case 'tool-rake':
      case 'tool-tray': {
        const tool = this.section.slice(5) as ToolbarTool;
        const { name, description } = TOOL_COPY[tool];
        const owner = this.toolOwner();
        const free = owner?.freeToolCount(tool) ?? 0;
        const canUse = Boolean(owner?.canUseToolbarTool(tool));
        const parked = tool === 'tray' && this.context.play?.snapshot().parked;
        title = name;
        if (parked) {
          toolPanel = { kind: tool, returning: true, description: '有空槽时可放回暂放的方块。', status: canUse ? `托盘里还有 ${parked.remaining} 件待搬` : '请先腾出一个暂存槽' };
          rows.push(row(name, '', `free-tool:${tool}`, '放回方块', canUse));
        } else if (free > 0) {
          toolPanel = { kind: tool, description, status: canUse ? '' : '当前没有可用目标' };
          rows.push(row(name, '', `free-tool:${tool}`, canUse ? '使用' : '当前不可用', canUse));
        } else if (tool === 'trowel' || tool === 'compass') {
          const extraUsed = Boolean(this.context.round && s.rounds[this.context.round.id]?.extraSupply);
          const can = Boolean(owner && this.context.play?.canUseExtraSupply(tool) && !extraUsed);
          toolPanel = { kind: tool, description, status: extraUsed ? '本局额外补给已用完' : can ? '' : '当前不能额外补给' };
          rows.push(row('永久库存', `持有 ${s.toolInventory[tool]} 个`, `stored-supply:${tool}`, '库存使用', can && s.toolInventory[tool] > 0));
          if (s.supplyTokens > 0) rows.push(row('补给券', `持有 ${s.supplyTokens} 张`, `supply:${tool}`, '补给券使用', can));
          rows.push(row('自愿观看视频', this.context.hasAds ? '完整观看 · 每日最多 3 次' : '未配置广告', `ad-supply:${tool}`, this.context.hasAds ? '看广告使用' : '广告不可用', can && this.context.hasAds));
          rows.push(row('钻石使用', `${s.diamonds < 10 ? '需 10 钻 · ' : ''}当前 ${s.diamonds} 钻`, `diamond-supply:${tool}`, s.diamonds >= 10 ? '10 钻石使用' : '去商城', can));
        } else {
          const stock = s.toolInventory[tool] ?? 0;
          const extra = Boolean(this.context.round && !s.rounds[this.context.round.id]?.extraSupply);
          const status = extra ? '本局免费次数已用完' : '本局额外补给已用完';
          toolPanel = { kind: tool, description, status };
          rows.push(row('永久库存', `持有 ${stock} 个`, `free-tool:${tool}`, '库存使用', extra && stock > 0 && canUse));
        }
        break;
      }
    }
    const detailTab = this.section === 'object-detail' && this.returnSection === 'social' ? undefined : HANDBOOK_DETAIL_TABS[this.section];
    return { title: activeTab ? '配送手册' : title, summary, rows,
      layout: this.section === 'events' ? 'activities' : activityDetail || (['activity-guide', 'rush-trial-info', 'festival-info', 'queens'] as ProgressSection[]).includes(this.section) ? 'activity-detail'
        : this.section.startsWith('confirm-') ? 'confirm' : this.section === 'themes' || this.section === 'theme-detail' ? 'collection' : undefined,
      showBack: !activeTab && !this.section.startsWith('tool-') && !(['market', 'settings', 'speed', 'queens'] as ProgressSection[]).includes(this.section) && (this.section !== 'events' || this.returnSection === 'achievements'),
      focusAction: this.section === 'events' ? this.focusAction : undefined,
      activeTab: activeTab ?? detailTab, ...(toolPanel ? { tool: toolPanel } : {}) };
  }

  private toolOwner(): PlayState | null {
    const context = this.context;
    if (context.destroyed || context.navigating || context.generation !== this.accountGeneration
      || context.StateMachine?.current !== this.toolOrigin.page || context.play !== this.toolOrigin.play
      || (context.round?.id ?? null) !== this.toolOrigin.roundId || !this.toolOrigin.roundId
      || context.play?.snapshot().result !== 'PLAYING') return null;
    return PlayState.current(context);
  }

  private readAccount(): ProductAccountProjection {
    if (this.cancelled || this.context.destroyed || this.context.generation !== this.accountGeneration
      || this.section !== 'settings') return UNAVAILABLE_ACCOUNT;
    try { return ModuleEntryGate.require('ant').account?.snapshot() ?? UNAVAILABLE_ACCOUNT; }
    catch { return UNAVAILABLE_ACCOUNT; }
  }

  private actAccount(action: ProductAccountAction): void {
    const owner = this.control, generation = this.context.generation;
    if (this.cancelled || this.context.destroyed || this.context.generation !== this.accountGeneration
      || this.section !== 'settings' || !(owner instanceof ProgressControl) || owner.isClosing || this.context.progressPopup !== owner) return;
    let entry: ReturnType<typeof ModuleEntryGate.require>;
    try { entry = ModuleEntryGate.require('ant'); } catch { return; }
    const account = entry.account;
    if (!account) return;
    const refresh = (): void => {
      if (!this.cancelled && !this.context.destroyed && generation === this.context.generation
        && entry.isCurrent() && this.control === owner && this.context.progressPopup === owner && !owner.isClosing) owner.refreshAccount();
    };
    try {
      if (action === 'login') {
        // Handle injected port failures without logging proof/errors or blocking other settings.
        void Promise.resolve(account.requestLogin()).then(refresh, refresh);
      } else if (action === 'cancel') account.cancel();
      else account.logout();
    } catch { refresh(); }
  }

  private async act(action: string, origin?: Readonly<Vec3>): Promise<string> {
    const p = this.context.progress!;
    const [kind, value, detail] = action.split(':');
    if ((kind === 'section' && value === 'stage-rewards') || kind === 'stage-goal') return '';
    const receive = <T>(claim: () => T): T => {
      const before = p.wallet(), result = claim(), after = p.wallet();
      this.enqueueReward('coins', after.coins - before.coins, origin);
      this.enqueueReward('diamonds', after.diamonds - before.diamonds, origin);
      return result;
    };
    if (this.context.ads?.hasPendingReward() && kind !== 'ad-supply' && kind !== 'ad-speed') {
      if (kind === 'profile-save') throw new Error('奖励待保存，请重试原广告领取，无需再看视频');
      return '奖励待保存，请重试原广告领取，无需再看视频';
    }
    if (kind === 'product-navigation') {
      const context = this.context;
      if (action !== 'product-navigation' || this.section !== 'gm' || !context.gm?.available || this.cancelled
        || context.destroyed || context.navigating || context.generation !== this.accountGeneration || !this.control
        || context.progressPopup !== this.control || this.control.isClosing) return '';
      if (context.ads?.isShowing()) return '视频播放中，请稍后再试';
      const entry = ModuleEntryGate.require('ant');
      return entry.isCurrent() && entry.requestNavigation?.() ? '' : '暂时无法打开玩法选择，请稍后再试';
    }
    if (this.section === 'confirm-slot-ad') {
      if (kind !== 'unlock-ad-slot') return '';
      const ads = this.context.ads, control = this.control;
      const owner = this.toolOwner();
      if (this.cancelled || !owner?.canUnlockRewardedSlot() || !ads || !control || this.context.progressPopup !== control) return '本局已不能解锁该槽位';
      let applied = false;
      const status = await ads.request('slot', () => {
        if (!this.cancelled && this.control === control && this.context.progressPopup === control && this.toolOwner() === owner) {
          applied = owner.unlockRewardedSlot();
        }
      });
      if (this.cancelled || this.context.progressPopup !== control) return '';
      if (applied) { await this.close(); return '额外槽位已解锁'; }
      return status === 'unavailable' || status === 'failed' ? '广告暂不可用，槽位未解锁'
        : status === 'completed' || status === 'stale' ? '本局已结束，槽位未解锁' : '未完整观看广告，槽位仍锁定';
    }
    if (kind === 'free-tool') {
      if (this.cancelled || !Object.hasOwn(TOOL_COPY, value) || this.section !== `tool-${value}`
        || !this.control || this.context.progressPopup !== this.control) return '道具页已过期，请重新打开';
      const tool = value as ToolbarTool, owner = this.toolOwner();
      if (!owner?.canUseToolbarTool(tool)) return '当前没有可用目标，未扣次数';
      await this.close();
      if (this.toolOwner() === owner && !this.context.progressPopup && !this.context.inputLocked) await owner.useFreeToolbarTool(tool);
      return '';
    }
    if (kind === 'profile-save' && this.section === 'settings') {
      const edit: unknown = JSON.parse(decodeURIComponent(value));
      if (!edit || typeof edit !== 'object' || !('nickname' in edit) || typeof edit.nickname !== 'string' || !('avatar' in edit) || typeof edit.avatar !== 'number' || !this.context.profile) throw new Error('资料输入无效，请重试');
      try { this.context.profile.save(edit.nickname, edit.avatar); }
      catch (cause) { throw new Error(`资料保存未完成，请重试：${cause instanceof Error ? cause.message : String(cause)}`); }
      this.context.refreshProfile();
      return '资料已保存';
    }
    if (kind === 'gm-auto' && this.section === 'gm') {
      const context = this.context, gm = context.gm, round = context.round;
      if (!gm?.available || context.destroyed || context.navigating || this.cancelled || context.generation !== this.accountGeneration) return '';
      gm.toggleAuto();
      if (!gm.autoEnabled || !PlayState.current(context) || !round || context.play?.snapshot().result !== 'PLAYING') return '';
      await this.close();
      if (context.destroyed || context.navigating || context.generation !== this.accountGeneration || context.round !== round
        || context.progress !== p || context.progressPopup || !gm.autoEnabled) return '';
      await gm.startEnabledAuto();
      return '';
    }
    if (kind === 'gm-weekend-preview' && this.section === 'gm') {
      const gm = this.context.gm;
      if (!gm?.available || this.cancelled || this.context.generation !== this.accountGeneration) return '';
      gm.toggleWeekendPreview();
      return gm.weekendPreview ? '返回首页，点底部活动图标试单' : '已关闭周末三单预览';
    }
    if (kind === 'gm-level-info' && this.section === 'gm') {
      const gm = this.context.gm;
      if (!gm?.available || this.cancelled || this.context.generation !== this.accountGeneration) return '';
      gm.toggleLevelInfo();
      PlayState.current(this.context)?.refreshLevelInfo();
      return '';
    }
    if (kind === 'back' && (this.section === 'gm-levels' || this.section === 'confirm-gm-cache')) { this.section = 'gm'; return ''; }
    if (kind === 'gm-clear-cache' || kind === 'gm-confirm-cache') {
      const context = this.context, gm = context.gm;
      if (!gm?.available || this.cancelled || context.generation !== this.accountGeneration) return '';
      if (kind === 'gm-clear-cache') {
        if (this.section === 'gm') this.section = 'confirm-gm-cache';
        return '';
      }
      if (this.section !== 'confirm-gm-cache') return '';
      try {
        const cleared = await gm.clearLocalCache(async () => {
          await this.close();
          return !context.destroyed && context.generation === this.accountGeneration && context.progress === p && !context.progressPopup;
        });
        if (cleared && !context.destroyed) context.toast.show('清除完成，已创建新的本机玩家', 'gm-cache-reset');
      } catch (cause) {
        if (!this.cancelled) throw cause;
        if (!context.destroyed) context.toast.show(cause instanceof Error ? cause.message : String(cause), 'gm-error');
      }
      return '';
    }
    if (kind === 'gm' || kind === 'gm-level' || kind === 'gm-confirm' || kind === 'gm-save') {
      const gm = this.context.gm;
      if (!gm?.available) throw new Error('GM仅在开发与Preview可用');
      if (this.cancelled || this.context.generation !== this.accountGeneration) return '';
      if (this.context.ads?.hasPendingReward()) return '视频奖励待保存，请先重试领取';
      if (kind === 'gm-save') {
        if (this.section !== 'gm') return '';
        if (!gm.isolated) { gm.selectSave(true); return ''; }
        if (!gm.active) { gm.selectSave(false); return ''; }
        // Discard only the isolated session; it must never transition into the live save in place.
        await this.close();
        if (this.context.destroyed || this.context.generation !== this.accountGeneration || this.context.progressPopup) return '';
        try { await gm.exit(); gm.selectSave(false); }
        catch (cause) { if (!this.context.destroyed) this.context.toast.show(String(cause instanceof Error ? cause.message : cause), 'gm-error'); return ''; }
        await ProgressPresentation.open(this.context, 'gm');
        return '';
      }
      let request: { action: string; level: number };
      if (kind === 'gm-confirm') {
        if (this.section !== 'confirm-gm' || !this.pendingGm) return '';
        request = this.pendingGm;
        this.pendingGm = null;
      } else if (kind === 'gm-level') {
        if (this.section !== 'gm-levels') return '请先打开选关列表';
        const level = Number(value);
        if (action !== `gm-level:${level}` || !Number.isInteger(level) || level < 1 || level > MAIN_LEVEL_COUNT) return '关卡不存在';
        request = { action: 'level', level };
      } else {
        if (this.section !== 'gm' || !this.read().rows.some(row => row.enabled && row.action === action)) return '当前GM命令不可用';
        if (value === 'level') { this.section = 'gm-levels'; return ''; }
        const level = this.context.round?.levelId ?? this.context.play?.snapshot().level ?? 1;
        request = { action: value, level };
        if (gm.isolated && !gm.active) {
          this.pendingGm = request; this.section = 'confirm-gm'; return '';
        }
      }
      const isGrant = ['coins', 'diamonds', 'speed'].includes(request.action);
      if (isGrant && (gm.active || !gm.isolated)) {
        await gm.run(request.action);
        return gm.active ? '隔离档已更新' : '当前用户存档已更新';
      }
      await this.close();
      if (this.context.destroyed || this.context.generation !== this.accountGeneration || this.context.progressPopup) return '';
      try { await gm.run(request.action, request.level); }
      catch (cause) { if (!this.context.destroyed) this.context.toast.show(String(cause instanceof Error ? cause.message : cause), 'gm-error'); return ''; }
      if (isGrant) await ProgressPresentation.open(this.context, 'gm');
      return '';
    }
    if (kind === 'settings-link' && (value === 'feedback' || value === 'agreement' || value === 'privacy')) return this.context.openSettingsLink(value);
    if (kind === 'toggle-music' || kind === 'toggle-sound') {
      if (kind === 'toggle-music') this.context.settings?.toggleMusic();
      else this.context.settings?.toggleSound();
      this.context.applyAudioSettings();
      return '';
    }
    if (kind === 'partner') {
      if (!p.socialAvailable()) { this.context.toast.show(p.socialUnlockHint(), 'feature-locked', 'social'); return ''; }
      this.socialPresentation().openPartner(value); this.returnSection = 'leaderboard'; this.section = 'social'; return '';
    }
    if (this.section === 'leaderboard' && kind === 'board-mode' && (value === 'total' || value === 'day')) {
      this.boardMode = value; return '';
    }
    if (kind === 'community-tab') {
      if (value !== 'leaderboard' && value !== 'social') throw new Error('社区页面不存在');
      if (value === 'social' && !p.socialAvailable()) { this.context.toast.show(p.socialUnlockHint(), 'feature-locked', 'social'); return ''; }
      if (value === 'social') { p.advanceSocial(); this.socialPresentation().act('tab:partners'); }
      this.returnSection = null; this.section = value; return '';
    }
    if (kind === 'section') {
      if (value === 'market') { await this.close(); await ConstructionState.open(this.context); return ''; }
      if (value === 'shop') {
        if (this.section === 'shop') { this.topUp ??= { price: 0 }; return ''; }
        this.shopReturnSection = this.section;
      }
      if (value === 'weekend' || value === 'season') {
        const current = p.eventWindows().find(item => item.id === value && item.phase === 'open' && (!detail || detail === item.day));
        if (!current) return '活动未开放';
        this.activityDetailDay = current.day;
        this.focusAction = undefined;
      }
      if (value === 'daily' || value === 'events' || value === 'achievements' || value === 'collection') {
        this.returnSection = null; this.focusAction = undefined; this.activityDetailDay = undefined;
      }
      this.section = normalizeSection(value as ProgressSection);
      return '';
    }
    if (this.section === 'social') {
      if (kind === 'dialogue-source') {
        this.socialPresentation().act('dialogue:source');
        this.objectId = this.socialPresentation().dialogueObjectId()!;
        this.returnSection = 'social'; this.section = 'object-detail'; return '';
      }
      if (kind === 'back' && this.returnSection === 'leaderboard' && this.socialPresentation().isProfile()) {
        this.section = 'leaderboard'; this.returnSection = null; return '';
      }
      const coinsBefore = kind === 'help' ? p.wallet().coins : null;
      const feedback = this.socialPresentation().act(action);
      const flying = coinsBefore !== null && this.enqueueReward('coins', p.wallet().coins - coinsBefore, origin, true);
      this.context.homeView?.refresh(p);
      if (action === 'tab:inbox') this.context.constructionView?.refreshSocialNotice(p.readSocial().unread);
      return flying ? '' : feedback;
    }
    if (kind === 'honor-link' && this.section === 'achievements') {
      const windows = p.eventWindows();
      const target = value === 'meals' ? windows.find(item => !['weekend', 'season'].includes(item.id) && item.phase === 'open')
        ?? windows.find(item => !['weekend', 'season'].includes(item.id)) : windows.find(item => item.id === value && item.phase === 'open')
        ?? windows.find(item => item.id === value);
      this.section = 'events'; this.returnSection = 'achievements';
      this.focusAction = target ? `${['weekend', 'season'].includes(target.id) ? 'section' : 'meal'}:${target.id}:${target.day}` : undefined;
      return '';
    }
    if (kind === 'theme') { this.themeIndex = Number(value); this.section = 'theme-detail'; return ''; }
    if (kind === 'object') {
      if (!readCollectionObject(p.snapshot(), value)) throw new Error('收集对象不存在');
      if (this.section === 'collection') this.returnSection = 'collection';
      this.objectId = value; this.section = 'object-detail'; return '';
    }
    if (kind === 'track-object' || kind === 'untrack-object') {
      p.trackObject(kind === 'track-object' ? value : null);
      this.context.homeView?.refresh(p);
      return kind === 'track-object' ? '已在配送清单追踪此对象' : '已取消追踪';
    }
    if (kind === 'stall') { await this.close(); await ConstructionState.open(this.context, Number(value)); return ''; }
    if (['build', 'finish', 'decoration', 'equip'].includes(kind)) return '摊位和装饰改为关卡收集，不再花费资源';
    if (kind === 'back') {
      if (this.section === 'object-detail' && (this.returnSection === 'social' || this.returnSection === 'collection')) {
        this.section = this.returnSection; this.returnSection = null; return '';
      }
      if (this.section === 'shop' && this.topUp) { this.topUp = null; return ''; }
      if (this.section === 'events' && this.returnSection === 'achievements') {
        this.section = 'achievements'; this.returnSection = null; this.focusAction = undefined; return '';
      }
      if (this.section === 'return') { this.section = 'growth-rewards'; return ''; }
      if (this.section === 'growth-rewards' || this.section === 'legacy-rewards') {
        this.section = 'achievements'; return '';
      }
      if (this.section === 'weekend' || this.section === 'season') { this.activityDetailDay = undefined; this.section = 'events'; return ''; }
      if (this.section === 'rush-trial-info' || this.section === 'festival-info') { this.section = 'activity-guide'; return ''; }
      if (this.section === 'activity-guide') { this.section = 'events'; return ''; }
      if (this.section === 'shop' && this.shopReturnSection) { this.section = this.shopReturnSection; this.shopReturnSection = null; }
      else this.section = this.section === 'object-detail' ? 'theme-detail'
        : this.section === 'theme-detail' ? 'themes'
        : this.section === 'themes' ? 'collection'
        : this.section === 'orders' ? 'daily' : 'market';
      if (this.section === 'market') { await this.close(); await ConstructionState.open(this.context); }
      return '';
    }
    if (kind === 'ad-speed') {
      const ads = this.context.ads;
      if (!ads) return '视频暂不可用';
      if (ads.hasPendingReward() && !ads.pendingRequestKey('speed')) return '其他奖励待保存，请先重试原奖励';
      if (ads.isShowing()) return '视频播放中';
      // Re-evaluate the day/clock through the budget owner before offering a fresh video.
      p.readSpeedBoost();
      const s = p.snapshot();
      if (s.clockRolledBack) return '时间回退，恢复正常时间后可领取';
      const rewardId = ads.pendingRequestKey('speed') ?? `${s.daily.day}:${s.daily.boostAds}`;
      const page = PlayState.current(this.context), roundId = this.context.round?.id, generation = this.context.generation;
      const popupOwner = this.control;
      const status = await ads.request('speed', () => { p.grantSpeedBoostReward(rewardId); }, rewardId);
      if (status === 'completed') {
        if (page !== PlayState.current(this.context) || roundId !== this.context.round?.id || generation !== this.context.generation) return '';
        if (popupOwner && !this.cancelled && this.control === popupOwner && this.context.progressPopup === popupOwner) {
          await this.close();
          if (page !== PlayState.current(this.context) || generation !== this.context.generation) return '';
          this.onClosed?.();
        }
        if (page && this.context.play?.snapshot().result !== 'PLAYING') {
          await page.waitForTransportIdle();
          if (page === PlayState.current(this.context) && roundId === this.context.round?.id && roundId && !p.snapshot().rounds[roundId]?.settled)
            await page.showResult(this.context.play?.snapshot().result === 'SUCCESS');
        }
        return '';
      }
      return status === 'pending' ? '奖励待保存，请重试领取，无需再看视频' : status === 'unavailable' ? '视频暂不可用' : status === 'failed' ? '视频加载失败，请稍后重试' : '视频未完成，未增加时间';
    }
    if (kind === 'queen-buy' && this.section === 'queens' && (detail === 'coins' || detail === 'diamonds')) return p.buyQueen(value, detail) ? '已拥有，可选用' : '已拥有';
    if (kind === 'queen-select' && this.section === 'queens') return p.selectQueen(value) ? '下单起由她带队' : '';
    if (kind === 'weekend-order' && this.section === 'events') {
      const gm = this.context.gm, preview = detail === WEEKEND_ORDER_PREVIEW && gm?.weekendPreview;
      if (!preview && !p.eventWindows().some(w => w.id === 'weekend' && w.day === detail && w.phase === 'open')) return '本届周末三单未开放或已结束';
      if (!WEEKEND_ORDERS.some(order => order.level === Number(value)) || (!preview && p.snapshot().clockRolledBack)) return '当前不可接单';
      await this.close();
      try {
        if (preview) await gm.enterWeekendPreview();
        await PlayState.enterWeekendOrder(this.context, Number(value), detail);
      } catch (cause) {
        if (preview) await gm.exitWeekendPreview().catch(error => console.warn('Weekend preview cleanup failed', error));
        await ProgressPresentation.open(this.context, 'events');
        this.context.toast.show(String(cause), 'weekend-order');
      }
      return '';
    }
    if (kind === 'signin') receive(() => p.claimSignIn());
    else if (kind === 'daily-task') { receive(() => p.claimDailyTask(value)); return '奖励已领取'; }
    else if (kind === 'newcomer') receive(() => p.claimNewcomer(Number(value)));
    else if (kind === 'collection') p.redeemCollection(value);
    else if (kind === 'achievement') receive(() => p.claimAchievement(value));
    else if (kind === 'weekend' || kind === 'season') {
      if (this.section !== kind || !p.eventWindows().some(item => item.id === kind && item.day === detail && item.phase === 'open')) return '本期已结束';
      receive(() => kind === 'weekend' ? p.claimWeekend(Number(value), detail) : p.claimSeason(Number(value), detail));
    } else if (kind === 'meal' && this.section === 'events') return receive(() => p.claimMeal(value, detail)) ? '补助已领取' : '本时段已领取';
    else if (kind === 'return') receive(() => p.claimReturn(Number(value)));
    else if (kind === 'starter-diamonds' && this.section === 'shop' && !this.topUp) {
      if (!p.snapshot().bundleShop.legacyOffer) return '';
      receive(() => p.claimStarterDiamonds());
    } else if (kind === 'top-up-close' && this.section === 'shop') { this.topUp = null; return ''; }
    else if (kind === 'daily-diamonds' && this.section === 'shop' && !this.topUp) return receive(() => p.claimDailyDiamonds(value)) ? '蚁群补给已领取' : '今天已领取';
    else if (kind === 'shop-item' && this.section === 'shop' && !this.topUp) {
      const count = /^([1-9]\d?)-(gift|base)$/.exec(detail);
      if (!count || !Object.prototype.hasOwnProperty.call(TOOL_COPY, value)) return '';
      return `${TOOL_COPY[value as ToolbarTool].name} ×${count[1]}${count[2] === 'gift' ? ' · 赠品' : ''}`;
    } else if (kind === 'buy-bundle' && this.section === 'shop' && !this.topUp) {
      const bundle = SUPPLY_BUNDLES.find(item => item.id === value);
      if (!bundle || Date.now() - this.lastBuyAt < 360) return '';
      const bought = p.buySupplyBundle(value, this.purchaseId(value));
      if (bought === 'short') {
        if (bundle.currency === 'coins') return `还差 ${bundle.price - p.wallet().coins} 金币`;
        this.topUp = { title: bundle.title, price: bundle.price }; return '';
      }
      this.pendingPurchases.delete(value); this.lastBuyAt = Date.now();
      try { PlayState.current(this.context)?.refreshToolCounts(); }
      catch (cause) { console.warn('Ant bundle saved; toolbar refresh deferred', cause); }
      return '整包已入库';
    } else if (kind === 'stored-supply') {
      if (value !== 'trowel' && value !== 'compass') throw new Error('此道具不出售');
      const page = PlayState.current(this.context);
      if (!page) throw new Error('对局已变化，库存未消耗');
      page.commitStoredSupply(value);
      // MK cleanup retains the same owner after failure; retry it once before
      // returning a terminal controller to a screen with no actionable buttons.
      try { await this.close(); } catch { await this.close(); }
      await page.finishStoredSupplyPresentation();
      return '';
    }
    else if (kind === 'diamond-supply') {
      const tool = value as SupplyTool;
      const round = this.context.round;
      if (!round || !this.context.play?.canUseExtraSupply(tool)) throw new Error('当前没有可生效的目标，未消耗钻石');
      if (p.snapshot().diamonds < 10) {
        this.shopReturnSection = this.section; this.section = 'shop'; this.topUp = { title: '本局补给', price: 10 }; return '';
      }
      p.buyExtraSupply(round.id, tool, 'diamond');
      this.context.play.useExtraSupply(tool);
      await this.close();
      await PlayState.current(this.context)?.presentExtraSupply(tool);
      return '';
    } else if (kind === 'confirm-home') {
      const gmOrder = this.context.round?.activityDay === WEEKEND_ORDER_PREVIEW;
      await this.close();
      if (!gmOrder || !await this.context.gm?.exitWeekendPreview()) await PlayState.goHome(this.context);
      return '';
    } else if (kind === 'confirm-restart') {
      const round = this.context.round;
      await this.close();
      if (round?.mode === 'daily') await PlayState.enterDaily(this.context, round.queenId);
      else if (round?.mode === 'weekend-order' && round.activityDay) {
        const day = round.activityDay;
        if (PlayState.weekendOrderOpen(this.context, day))
          await PlayState.enterWeekendOrder(this.context, round.levelId, day, round.queenId);
        else await PlayState.returnToWeekendOrders(this.context, day);
      } else await PlayState.enterLevel(this.context, round?.levelId ?? this.context.play?.snapshot().level ?? 1, undefined, false, round?.legacyCollection, round?.queenId);
      return '';
    }
    else if (kind === 'messages') p.acknowledgeMessages();
    else if (kind === 'challenge') {
      await this.close(); await PlayState.enterDaily(this.context); return '';
    } else if (kind === 'level' || kind === 'legacy-level') {
      const legacy = kind === 'legacy-level';
      const sources = legacy && this.section === 'object-detail' ? readCollectionObject(p.snapshot(), this.objectId)?.legacySources : undefined;
      if (legacy && !sources?.includes(Number(value))) return '没有此关的旧版收货记录';
      await this.close(); await PlayState.enterLevel(this.context, Number(value), undefined, false, legacy); return '';
    } else if (kind === 'supply' || kind === 'ad-supply') {
      const tool = value as SupplyTool;
      const round = this.context.round;
      if (!round || !this.context.play?.canUseExtraSupply(tool)) throw new Error('请先使用本局免费道具');
      if (kind === 'supply') {
        p.buyExtraSupply(round.id, tool, 'token');
        this.context.play.useExtraSupply(tool);
      }
      else {
        if (!this.context.ads?.hasPendingReward() && !p.isAdEligible(round.id, 'supply')) return '本局或当日补给次数已用完';
        const status = await this.context.ads!.request('supply', () => {
          if (!this.context.play?.canUseExtraSupply(tool)) throw new Error('对局已变化，请重试');
          p.grantAdReward(`${round.id}:supply`, round.id, 'supply', tool);
          this.context.play.useExtraSupply(tool);
        }, tool);
        if (status !== 'completed') return status === 'pending' ? '奖励待保存，请重试原道具，无需再看视频' : status === 'unavailable' ? '视频暂不可用，免费玩法不受影响' : status === 'failed' ? '视频加载或奖励保存失败，请稍后重试' : '视频未完成，未消耗资源';
      }
      await this.close();
      await PlayState.current(this.context)?.presentExtraSupply(tool);
      return '';
    }
    return kind === 'reroll' ? '订单已更换' : kind === 'starter-diamonds' ? '30钻石已到账' : '已保存';
  }

  private socialPresentation(): SocialPresentation {
    return this.social ??= new SocialPresentation(this.context.progress!, this.context.socialConfig!, this.context.leaderboardConfig!);
  }

  /** A claim reaches this lane only after the save succeeds; origin was captured before any list recycle. */
  private enqueueReward(currency: ReceiptCurrency, amount: number, origin?: Readonly<Vec3>, partner = false): boolean {
    const session = this.context, wallet = session.currencyView, owner = this.control, progress = session.progress;
    const root = wallet?.node?.parent, target = currency === 'coins' ? wallet?.coinFlightTarget()?.node : wallet?.diamondFlightTarget();
    if (!(amount > 0) || !wallet || !root?.isValid || !target?.activeInHierarchy || !owner) return false;
    const generation = session.generation, section = this.section;
    const current = (): boolean => session.generation === generation && !session.destroyed && !this.cancelled
      && session.progress === progress && this.control === owner && session.progressPopup === owner && !owner.isClosing
      && this.section === section && (!partner || Boolean(this.social?.isInbox()));
    if (!current()) return false;
    let lane = partner ? this.partnerCoins : this.rewardFlights.get(currency);
    if (!lane) lane = new QueuedReceiptCoinFlight(root, target, current, () => {
      const unit = session.audioUnits.get('receipt-coin-shower');
      if (!unit || !current() || session.settings?.snapshot().soundEnabled === false) return;
      let stopped = false;
      void mk.audio.play(unit, { volumeNum: .42, isLoop: true }).then(playing => {
        if (playing && stopped) mk.audio.stop(playing);
      }).catch(cause => console.warn('Wallet receipt sound failed', cause));
      return () => { stopped = true; mk.audio.stop(unit); };
    }, currency);
    if (partner) this.partnerCoins = lane; else this.rewardFlights.set(currency, lane);
    const release = wallet.holdRewardUntilArrival(currency, amount);
    lane.enqueue(amount, origin, () => release(true));
    return true;
  }

  private cancelPartnerCoins(): void { this.partnerCoins?.dispose(); this.partnerCoins = null; }
  private cancelRewardFlights(): void {
    for (const lane of this.rewardFlights?.values() ?? []) lane.dispose();
    this.rewardFlights?.clear();
  }

  private async close(): Promise<void> {
    this.cancelled = true;
    if (this.partnerCoins) this.cancelPartnerCoins();
    this.cancelRewardFlights();
    const control = this.control;
    if (this.context.constructionView) this.context.constructionView.refreshSocialNotice(this.context.progress!.readSocial().unread);
    if (control) {
      try { await swallowMkInterrupt(Promise.resolve(control.close())); }
      catch (cause) {
        if (control instanceof ToolControl && !control.offerCleanupRetry()) {
          this.context.app.setError({ code: 'RUNTIME', message: `弹窗清理未完成且关闭入口不可用：${String(cause)}` });
          this.context.hudView?.setFeedback('弹窗清理未完成，页面保持锁定');
        }
        throw cause;
      }
    }
    if (this.context.progressPopup !== control) return;
    this.context.progressPopup = null;
    if (this.control === control) this.control = null;
    if (!(this.section?.startsWith('tool-') || this.section === 'confirm-slot-ad') || this.toolOwner()) this.context.inputLocked = false;
  }
}
