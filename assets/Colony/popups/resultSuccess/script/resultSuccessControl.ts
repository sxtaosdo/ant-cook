import type { Node } from 'cc';
import mk from 'mk';
import {
  successReceiptRoute,
  swallowMkInterrupt,
  type ResultPopupNav,
  type ResultPopupSeed,
} from '../../resultPopupNav';
import { ColonyUtil } from '../../../scripts/colonyUtil';
import { ResultSuccessModel } from './resultSuccessModel';
import { ColonyResultSuccessView } from './resultSuccessView';

/** 胜利结算 Control：打开弹窗并解释 primary/home 导航。 */
export class ResultSuccessControl extends mk.MVCControlBase<ResultSuccessModel, ColonyResultSuccessView> {
  private _seed!: ResultPopupSeed;
  private _parent!: Node;
  private _nav!: ResultPopupNav;
  private finishing = false;
  private adBusy = false;

  public constructor(seed: ResultPopupSeed, parent: Node, nav: ResultPopupNav) {
    super();
    this._seed = seed;
    this._parent = parent;
    this._nav = nav;
  }

  /** 创建 Model、打开 View 并订阅按钮事件。 */
  protected async open(): Promise<void> {
    this._model = await ResultSuccessModel.new();
    this._model.level = this._seed.level;
    this._model.transported = this._seed.transported;
    this._model.hasNextLevel = this._seed.hasNextLevel;
    this._model.coins = this._seed.coins ?? 0;
    this._model.preview = this._seed.preview ?? false;
    this._model.adPending = this._nav.isAdPending?.() ?? false;
    this._model.daily = this._seed.daily ?? false;
    this._model.activityTitle = this._seed.activityTitle;
    this._model.activityExpired = this._seed.activityExpired ?? false;
    this._model.adAvailable = this._seed.adAvailable ?? false;
    this._model.route = successReceiptRoute(this._seed);
    this._model.collection = this._seed.collection;
    this._model.onVictoryStamp = this._nav.onVictoryStamp;

    const opened = await mk.uiManage.open(ColonyResultSuccessView, {
      init: this._model,
      parent: this._parent,
    });
    if (!opened || !(opened instanceof ColonyResultSuccessView)) {
      throw new Error('Failed to open result success view');
    }
    this._view = opened;
    ColonyUtil.applyUiLayer(opened.node);
    if (this._nav.coinFlight) opened.setCoinFlight(this._nav.coinFlight);
    opened.event.on('primary', this.onPrimary, this);
    opened.event.on('home', this.onHome, this);
    opened.event.on('ad', this.onAd, this);
  }

  private async onAd(): Promise<void> {
    if (this.isClosing || this.finishing || this.adBusy || !this._model.adAvailable || !this._nav.onAd) return;
    const model = this._model, view = this._view;
    this.adBusy = true;
    const origin = view.adClaimOrigin?.();
    try {
      model.adAvailable = false;
      model.rewardText = '处理中…';
      view.refreshReward();
      const rewardText = await this._nav.onAd(async (amount, receipt) => {
        if (this.isClosing || this._view !== view || !view.isAvailable()) { receipt.release(); return; }
        try { await view.playAdReward(amount, receipt, origin); }
        catch (cause) { receipt.release(); console.warn('Ad coin effect failed after saving', cause); }
      });
      if (this.isClosing || this._model !== model || this._view !== view || !view.isAvailable()) return;
      model.rewardText = rewardText;
      model.adAvailable = this._nav.canAd?.() ?? false;
      model.adPending = this._nav.isAdPending?.() ?? false;
      view.refreshReward();
    } finally { this.adBusy = false; }
  }

  /** 主按钮：每日可再挑战；主线继续闯关或查看摊位。 */
  private async onPrimary(): Promise<void> {
    await this.finish('continue', true);
  }

  /** 侧边按钮：闯关继续时可选看摊位，其他结算回首页。 */
  private async onHome(): Promise<void> {
    await this.finish('home', false);
  }

  /** 关闭弹窗后执行导航。 */
  private async finish(action: 'continue' | 'home', primary: boolean): Promise<void> {
    if (this.isClosing || this.finishing || this.adBusy) return;
    if (this._nav.canNavigate?.() === false) {
      this._model.rewardText = '奖励待保存，请重试领取，无需再看视频';
      this._view.refreshReward();
      return;
    }
    this.finishing = true;
    const navigation = this._nav, view = this._view;
    const collectToStall = primary && this._model.route === 'next';
    if (navigation.coinFlight || (collectToStall && this._seed.collection)) {
      try { await view.playDeparture(collectToStall, navigation.coinFlight, navigation.onCollectionSound); }
      catch (cause) { navigation.coinFlight?.release(); console.warn('Result reward flight failed', cause); }
      if (this.isClosing || !view.isAvailable()) return;
    }
    // Replays or daily clears without any payout still show the stamp and the start of the celebration.
    await view.waitForReveal();
    if (this.isClosing || !view.isAvailable()) return;
    if (collectToStall && !this._seed.preview) {
      await view.slideAwayForRestock();
      if (this.isClosing || !view.isAvailable()) return;
    }
    await swallowMkInterrupt(Promise.resolve(this.close()));
    if (navigation.canNavigate?.() === false) return;
    if (action === 'continue') await navigation.onContinue();
    else await navigation.onHome();
  }
}
