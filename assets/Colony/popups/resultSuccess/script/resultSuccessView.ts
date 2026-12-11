import { _decorator, Button, Color, Graphics, Label, Node, Sprite, SpriteFrame, tween, UITransform, Vec3, Widget } from 'cc';
import mk from 'mk';
import { contentAsset } from '../../../scripts/presentation/contentBundles';
import { drawCollectionPill, drawResultButton, drawResultSeal, drawResultTicket, playReceiptStars, receiptArt,
  RECEIPT_COIN_X, RECEIPT_HERO_Y, RECEIPT_TOTALS_Y } from './resultSuccessArt';
import { ResultSuccessModel } from './resultSuccessModel';
import { RECEIPT_TIME_SCALE, ResultSuccessEntrance } from './resultSuccessEntrance';
import { hideAntModal, showAntModal } from '../../../scripts/presentation/popupMotion';
import { IconFlight } from '../../../scripts/presentation/iconFlight';
import { drawReceiptCoin, ResultCoinFlight } from './resultCoinFlight';
import { ColonyUtil } from '../../../scripts/colonyUtil';
import { ANT } from '../../../scripts/application/antParameters';
import type { ResultCoinReceipt, ResultPopupNav } from '../../resultPopupNav';

const { ccclass, property } = _decorator;
const INK = new Color('#4B3026');
const MUTED = new Color('#7D5940');
const ACTION_INK = new Color('#FFF1CE');
const ACTION_DEPTH = 470, ACTION_HEIGHT = 90, ACTION_WIDTH = 478, ACTION_GAP = 16, SIDE_WIDTH = 98;
const PREVIEW_STATUS = '预览 · 不结算';
const AD_DEPTH = 559;
const STATUS_DEPTH = 550, AD_STATUS_DEPTH = 615;

@ccclass('ColonyResultSuccessView')
/** Victory receipt: show the delivery, then the one primary action. */
export class ColonyResultSuccessView extends mk.MVCViewBase<ResultSuccessModel> {
  private readonly boundNodes = new Set<Node>();
  private viewRoot: Node | null = null;
  private revision = 0;
  private top = 0;
  private itemReady: Promise<void> | null = null;
  private cancelItemLoad: (() => void) | null = null;
  private readonly entrance = new ResultSuccessEntrance();
  private pendingStampSound?: () => void;
  private departure: IconFlight | null = null;
  private readonly rewardCoins = new ResultCoinFlight();
  private cancelStallCatch: (() => void) | null = null;
  private stopStars: (() => void) | null = null;
  private coinFlight: ResultPopupNav['coinFlight'];
  public isAvailable(): boolean { return this.valid && !!this.viewRoot?.isValid && this.viewRoot.activeInHierarchy; }
  @property(Label) private titleLabel: Label | null = null;
  @property(Label) private detailLabel: Label | null = null;
  @property(Button) private primaryButton: Button | null = null;
  @property(Label) private primaryLabel: Label | null = null;
  @property(Button) private homeButton: Button | null = null;

  public init(data?: ResultSuccessModel): void {
    if (!data) throw new Error('Result success view requires a model');
    this._model = data;
    this.pendingStampSound = data.onVictoryStamp;
  }

  public open(): void {
    this.clearBindings();
    this.viewRoot = this.node;
    this.event.off('primary'); this.event.off('home'); this.event.off('ad');
    if (!this.titleLabel || !this.detailLabel || !this.primaryButton || !this.primaryLabel || !this.homeButton) {
      throw new Error('Result Prefab is missing required editor bindings');
    }
    const model = this._model, item = model.collection, milestone = item?.milestone;
    const stampSound = this.pendingStampSound;
    this.pendingStampSound = undefined;
    const panel = this.node.getChildByName('ResultPanel')!;
    const needsFooter = (model.preview && !this.previewInHeader) || model.rewardText;
    const height = model.adAvailable ? 660 : needsFooter ? 590 : 540;
    this.top = height / 2;
    const heroY = this.top - RECEIPT_HERO_Y, totalsY = this.top - RECEIPT_TOTALS_Y;
    panel.getComponent(UITransform)!.setContentSize(574, height);
    this.hideSprite(panel);
    drawResultTicket(receiptArt(panel), height, model.coins > 0);
    this.stopStars = playReceiptStars(panel, heroY);

    // Share the collection/status line instead of growing the ticket for a preview notice alone.
    const status = model.activityExpired ? '活动已结束' : this.previewInHeader ? PREVIEW_STATUS : '';
    this.titleLabel.node.active = Boolean(status);
    this.placeLabel(this.titleLabel, 0, this.top - 281, 500, 58, model.activityExpired ? 46 : 25, model.activityExpired ? INK : MUTED, status);
    this.placeLabel(this.label(panel, 'DeliveredNumber'), model.coins > 0 ? -88 : 25, totalsY, 141, 54, 39, INK, `${model.transported}`);
    const coins = this.label(panel, 'CoinNumber');
    coins.node.active = model.coins > 0;
    this.placeLabel(coins, 158, totalsY, 146, 54, 39, INK, `+${model.coins}`);

    const badge = panel.getChildByName('ResultBadge')!;
    this.hideSprite(badge);
    this.place(badge, 0, heroY, 200, 200);
    badge.setSiblingIndex(panel.children.length - 1);
    badge.active = false;
    const check = this.artAnchor(badge, 'CheckMark');
    check.setSiblingIndex(badge.children.length - 1);
    const collection = panel.getChildByName('Collection')!;
    collection.active = Boolean(item);
    this.place(collection, 0, heroY, 200, 200);
    collection.getChildByName('Name')!.active = false;
    const progress = collection.getChildByName('Progress')!.getComponent(Label)!;
    const progressY = RECEIPT_HERO_Y - 280;
    this.placeLabel(progress, 15, progressY, 105, 40, 25, MUTED, item ? `${item.collected}/${item.total}` : '');
    const pill = this.artAnchor(collection, 'ProgressPill');
    this.place(pill, 0, progressY, 145, 41);
    drawCollectionPill(receiptArt(pill));
    const icon = collection.getChildByName('Icon')!.getComponent(Sprite)!;
    const dimensions = milestone === 'open' ? 177 : 158;
    icon.node.active = Boolean(item);
    icon.sizeMode = Sprite.SizeMode.CUSTOM;
    icon.trim = true;
    this.place(icon.node, 0, 0, dimensions, dimensions);
    const revision = this.revision;
    const reveal = (): Promise<void> | undefined => {
      const current = (): boolean => this.revision === revision && this.isAvailable();
      if (!current()) return;
      const hero = item && icon.spriteFrame ? icon.node : null;
      icon.node.active = Boolean(hero);
      const mark = check.getComponent(Graphics) ?? check.addComponent(Graphics);
      mark.clear();
      drawResultSeal(receiptArt(badge), mark, Boolean(hero));
      return this.entrance.play(this.node, hero, badge, check, current, () => stampSound?.());
    };
    this.itemReady = item ? new Promise<void>(resolve => {
      let waiting = true;
      const finish = (show: boolean): void => {
        if (!waiting) return;
        waiting = false; clearTimeout(timeout);
        this.cancelItemLoad = null;
        if (show) void Promise.resolve(reveal()).then(resolve);
        else resolve();
      };
      const timeout = setTimeout(() => finish(true), 420);
      this.cancelItemLoad = () => finish(false);
      void this.showCollectionIcon(item.iconPath, icon, dimensions, () => waiting).then(() => finish(true));
    }) : reveal() ?? null;

    const primaryKind = model.route, next = primaryKind === 'next';
    const primaryText = next ? '下一关' : model.activityTitle ? '回活动' : '';
    const primaryWidth = ACTION_WIDTH - SIDE_WIDTH - ACTION_GAP;
    const actionY = this.top - ACTION_DEPTH;
    const primary = this.primaryButton.node, side = this.homeButton.node;
    this.primaryButton.interactable = this.homeButton.interactable = true;
    this.place(primary, (primaryWidth - ACTION_WIDTH) / 2, actionY, primaryWidth, ACTION_HEIGHT);
    this.hideSprite(primary);
    drawResultButton(receiptArt(primary), primaryWidth, ACTION_HEIGHT, next || model.activityTitle ? null : primaryKind, true);
    this.placeLabel(this.primaryLabel, 0, 0, primaryWidth - 24, 54, 34, ACTION_INK, primaryText);
    this.primaryLabel.node.active = Boolean(primaryText);
    side.active = true;
    this.place(side, (ACTION_WIDTH - SIDE_WIDTH) / 2, actionY, SIDE_WIDTH, ACTION_HEIGHT);
    this.hideSprite(side);
    const oldSideText = side.getChildByName('HomeButtonText');
    if (oldSideText) oldSideText.active = false;
    drawResultButton(receiptArt(side), SIDE_WIDTH, ACTION_HEIGHT, next ? 'stall' : 'home', false);
    this.bind(primary, 'primary'); this.bind(side, 'home');

    const ad = panel.getChildByName('RewardAd')!;
    this.place(ad, 0, this.top - AD_DEPTH, 270, 60);
    this.hideSprite(ad);
    this.bind(ad, 'ad');
    this.refreshReward();
    showAntModal(this.node);
  }

  public setCoinFlight(flight: ResultPopupNav['coinFlight']): void { this.coinFlight = flight; }
  public async waitForReveal(): Promise<void> { await this.itemReady; }

  public adClaimOrigin(): Vec3 | undefined {
    return this.node.getChildByName('ResultPanel')?.getChildByName('RewardAd')?.getChildByName('ClaimCoin')?.worldPosition.clone();
  }

  public async playAdReward(amount: number, receipt: ResultCoinReceipt, origin: Readonly<Vec3> | undefined): Promise<void> {
    const revision = this.revision;
    const current = (): boolean => this.revision === revision && this.isAvailable();
    try {
      const target = receipt.target(), layer = receipt.layer?.();
      if (origin && target?.node.activeInHierarchy && current()) await this.rewardCoins.play(layer?.isValid ? layer : this.node, origin, target.node, amount, current, receipt.startSound, receipt.release);
    } finally { receipt.release(); }
  }

  /** Keep the receipt on screen until both real rewards reach their visual destinations. */
  public async playDeparture(collectToStall: boolean, coinFlight: ResultPopupNav['coinFlight'], playSound?: ResultPopupNav['onCollectionSound']): Promise<void> {
    const revision = this.revision;
    const panel = this.node.getChildByName('ResultPanel')!;
    const item = this._model.collection;
    for (const button of [this.primaryButton, this.homeButton, panel.getChildByName('RewardAd')?.getComponent(Button)]) {
      if (button) button.interactable = false;
    }
    const flyItem = Boolean(collectToStall && item);
    const current = (): boolean => this.revision === revision && this.isAvailable();
    await this.itemReady;
    if (!current()) return;
    const flights = new IconFlight(this.node);
    this.departure = flights;
    try {
      const icon = panel.getChildByName('Collection')?.getChildByName('Icon')?.getComponent(Sprite);
      const stall = this.homeButton?.node;
      if (flyItem && icon?.spriteFrame && stall?.activeInHierarchy) {
        const { width, height } = icon.node.getComponent(UITransform)!;
        const itemFlight = flights.fly(icon.node, stall, icon.spriteFrame, 1, 450 * RECEIPT_TIME_SCALE, Color.WHITE, {
          size: { width, height }, endScale: 0.18, windup: { durationMs: 145 * RECEIPT_TIME_SCALE, scale: 1.22 },
          onWindupStart: () => { if (current()) playSound?.('lift'); },
          onTravelStart: () => { if (current()) playSound?.('flight'); },
        });
        icon.node.active = false;
        if (await itemFlight.finished === 'completed' && current() && stall.activeInHierarchy) {
          playSound?.('catch');
          await this.playStallCatch(stall);
        }
      }
      if (!current() || !coinFlight || this._model.coins <= 0) return;
      // Ambient stars may keep breathing, but the receipt's celebration and catch must finish first.
      await this.entrance.waitForCelebration();
      if (!current()) return;
      const target = coinFlight.target();
      if (target?.node.activeInHierarchy) {
        const start = panel.getComponent(UITransform)!.convertToWorldSpaceAR(new Vec3(RECEIPT_COIN_X, this.top - RECEIPT_TOTALS_Y, 0));
        const layer = coinFlight.layer?.();
        // The wallet already lives above the popup tree. Fly on the Canvas above both.
        const landed = await this.rewardCoins.play(layer?.isValid ? layer : this.node, start, target.node,
          this._model.coins, current, coinFlight.startSound, coinFlight.release);
        if (landed && current()) await ColonyUtil.delay(0.21);
      }
    } finally {
      coinFlight?.release();
      flights.dispose();
      if (this.departure === flights) this.departure = null;
    }
  }

  public async slideAwayForRestock(): Promise<void> {
    const revision = this.revision;
    await this.itemReady;
    await this.entrance.waitForCelebration();
    if (revision !== this.revision || !this.isAvailable()) return;
    await hideAntModal(this.node);
  }

  /** Move the visible art, not the Cocos Button's hitbox or its own press transition. */
  private playStallCatch(stall: Node): Promise<void> {
    const art = stall.getChildByName('TicketInk');
    if (!art?.isValid) return Promise.resolve();
    const rest = art.scale.clone();
    return new Promise(resolve => {
      const finish = (): void => {
        if (this.cancelStallCatch !== cancel) return;
        this.cancelStallCatch = null;
        if (art.isValid) art.setScale(rest);
        resolve();
      };
      const motion = tween(art)
        .to(0.06 * RECEIPT_TIME_SCALE, { scale: new Vec3(rest.x * 1.14, rest.y * 0.84, rest.z) }, { easing: 'quadOut' })
        .to(0.075 * RECEIPT_TIME_SCALE, { scale: new Vec3(rest.x * 0.98, rest.y * 1.13, rest.z) }, { easing: 'quadOut' })
        .to(0.095 * RECEIPT_TIME_SCALE, { scale: rest }, { easing: 'sineOut' }).call(finish);
      const cancel = (): void => { motion.stop(); finish(); };
      this.cancelStallCatch = cancel;
      motion.start();
    });
  }

  private get previewInHeader(): boolean {
    return this._model.preview && !this._model.activityExpired && !this._model.collection;
  }

  public refreshReward(): void {
    const ad = this.node.getChildByName('ResultPanel')?.getChildByName('RewardAd');
    if (ad) {
      ad.active = this._model.adAvailable;
      const button = ad.getComponent(Button)!;
      button.interactable = this._model.adAvailable;
      button.transition = Button.Transition.SCALE;
      if (ad.active) {
        drawResultButton(receiptArt(ad), 270, 60, this._model.adPending ? 'replay' : 'video', false, -86);
        const coin = this.artAnchor(ad, 'ClaimCoin');
        coin.setPosition(-34, 0, 0); coin.setScale(.69, .69, 1); drawReceiptCoin(receiptArt(coin));
      }
      const label = ad.getChildByName('Text')?.getComponent(Label);
      if (label) this.placeLabel(label, 46, 0, 144, 42, 25, INK, this._model.adPending ? '重试领取' : `+${ANT.rewards.clearAdCoins}`);
    }
    if (this.detailLabel) {
      const status = this._model.preview && !this.previewInHeader ? PREVIEW_STATUS : this._model.rewardText;
      this.detailLabel.node.active = Boolean(status);
      this.placeLabel(this.detailLabel, 0, this.top - (this._model.adAvailable ? AD_STATUS_DEPTH : STATUS_DEPTH), 501, 40, 21, MUTED, status);
    }
  }

  private hideSprite(node: Node): void { const sprite = node.getComponent(Sprite); if (sprite) sprite.enabled = false; }
  private place(node: Node, x: number, y: number, width: number, height: number): void {
    const widget = node.getComponent(Widget);
    if (widget) widget.enabled = false;
    node.setPosition(x, y, 0);
    node.getComponent(UITransform)!.setContentSize(width, height);
  }
  private artAnchor(parent: Node, name: string): Node {
    const existing = parent.getChildByName(name);
    if (existing) return existing;
    const node = new Node(name); node.layer = parent.layer; node.parent = parent;
    node.addComponent(UITransform);
    node.setSiblingIndex(0);
    return node;
  }
  private label(parent: Node, name: string): Label {
    const node = parent.getChildByName(name) ?? this.artAnchor(parent, name);
    const label = node.getComponent(Label) ?? node.addComponent(Label);
    node.setSiblingIndex(parent.children.length - 1);
    return label;
  }
  private placeLabel(label: Label, x: number, y: number, w: number, h: number, font: number, color: Color, text: string): void {
    this.place(label.node, x, y, w, h);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = false;
    label.fontSize = font;
    label.lineHeight = font + 4;
    label.isBold = true;
    label.color = color;
    label.string = text;
  }
  private async showCollectionIcon(path: string, icon: Sprite, span: number, waiting: () => boolean): Promise<void> {
    const revision = this.revision, owner = this.viewRoot!;
    icon.spriteFrame = null;
    try {
      const frame = await contentAsset(path, SpriteFrame, owner);
      if (waiting() && revision === this.revision && this.isAvailable() && icon.isValid && this._model.collection?.iconPath === path && frame) {
        // The sprite renders the trimmed rect, so fit those actual pixels, not a square or the padded PNG size.
        const { width, height } = frame.rect;
        if (width <= 0 || height <= 0) return;
        const fit = span / Math.max(width, height);
        icon.node.getComponent(UITransform)!.setContentSize(width * fit, height * fit);
        icon.spriteFrame = frame;
      }
    } catch (cause) { if (revision === this.revision && this.isAvailable()) console.error('Failed to load collected result icon', cause); }
  }

  private bind(node: Node, event: string): void {
    this.boundNodes.add(node);
    node.targetOff(this);
    node.on(Button.EventType.CLICK, () => { if (this.isAvailable() && node.activeInHierarchy) this.event.emit(event); }, this);
  }
  private clearBindings(): void {
    this.revision++;
    this.entrance?.dispose();
    this.stopStars?.(); this.stopStars = null;
    this.departure?.dispose(); this.departure = null;
    this.rewardCoins.dispose();
    this.cancelStallCatch?.(); this.cancelStallCatch = null;
    this.coinFlight?.release(); this.coinFlight = undefined;
    this.cancelItemLoad?.();
    this.itemReady = null;
    this.viewRoot = null;
    for (const node of this.boundNodes) if (node.isValid) node.targetOff(this);
    this.boundNodes.clear();
  }
  public close(): void { this.clearBindings(); }
  protected lateClose(): Promise<void> { return hideAntModal(this.node); }
  protected onDisable(): void { this.clearBindings(); }
  protected onDestroy(): void { this.clearBindings(); }
}
