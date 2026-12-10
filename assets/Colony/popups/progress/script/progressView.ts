import { _decorator, Button, Color, Graphics, instantiate, Label, Node, Sprite, SpriteFrame, UITransform, tween, Tween, Vec3, view } from 'cc';
import { ColonyPopupView } from './popupView';
import { GmLevelGrid } from './gmLevelGrid';
import mk from 'mk';
import { DELIVERY_HANDBOOK_TABS, isCoinClaim, type DeliveryHandbookTab, type ProgressRow } from './progressModel';
import { drawReceiptCoin } from '../../resultSuccess/script/resultCoinFlight';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';
import { drawMarketPlate, fitMarketDialog, MARKET_CREAM, MARKET_HEADER_CLEARANCE, MARKET_INK, MARKET_LAYOUT, marketType, skinMarketBack, skinMarketClose, skinMarketDialog, skinMarketNode, skinMarketNotice } from '../../../scripts/presentation/marketSkin';
import { marketViewport } from '../../../scripts/presentation/marketWallet';
import { ColonyPopupMotion, showAntModal } from '../../../scripts/presentation/popupMotion';

import { layoutMarketTabs } from '../../../scripts/presentation/marketTabs';
import { marketCurrency, marketEmblem } from '../../../scripts/presentation/marketSymbols';

const { ccclass, property } = _decorator;
const PANEL_WIDTH = MARKET_LAYOUT.panelWidth;
const HANDBOOK_HEIGHT = 1112;
const ROW_HEIGHT = 156;
const BASKET_ROW_HEIGHT = 224;
const GM_ROW_HEIGHT = 112;
const QUEEN_ROW_HEIGHT = 182 * 2;
const ORDER_ROW_HEIGHT = ROW_HEIGHT * 2;
const { gap, inset, section, tight } = MARKET_LAYOUT.spacing;

@ccclass('ColonyProgressView')
export class ColonyProgressView extends ColonyPopupView {
  private primaryActionFrame: SpriteFrame | null = null;
  private listTitle = '';
  private readonly handbookPositions = new Map<string, number>();
  private gmGrid: GmLevelGrid | null = null;
  private pickerVisible = false;
  private readonly gmToggles = new Map<string, Node>();
  private readonly renderedRows = new WeakMap<Node, ProgressRow>();
  private activitySurface: Node | null = null;
  private activityPosition: number | undefined;
  private activityMode: boolean | undefined;

  protected override get fullScreen(): boolean {
    return this._model?.page.layout === 'activities' || this._model?.page.layout === 'activity-detail';
  }
  protected override get animateModal(): boolean { return !this.fullScreen; }
  private readonly resizeActivity = (): void => { if (this.isAvailable()) this.render(); };
  private detachActivityLayout(): void {
    view.off('canvas-resize', this.resizeActivity, this);
    view.off('design-resolution-changed', this.resizeActivity, this);
  }
  protected override onDisable(): void { this.detachActivityLayout(); super.onDisable(); }
  protected override onDestroy(): void { this.detachActivityLayout(); super.onDestroy(); }

  @property(Node)
  public panel: Node | null = null;

  @property(VirtualScrollView)
  public list: VirtualScrollView | null = null;

  protected prepareOpen(): void {
    this.listTitle = '';
    this.handbookPositions.clear();
    this.activityPosition = undefined;
    this.activityMode = undefined;
    this.detachActivityLayout();
    view.on('canvas-resize', this.resizeActivity, this);
    view.on('design-resolution-changed', this.resizeActivity, this);
    this.pickerVisible = false;
    if (!this.list) return;
    // A separate pool-owned template lets one scroll contain section headings, tall cards and compact rows.
    if (!this.list.itemNodes.length) {
      const template = instantiate(this.panel!.getChildByName('Row0')!);
      template.active = false;
      this.list.itemNodes = [template];
    }
    this.list.itemNode = null;
    this.list.useDynamicSize = true;
    this.list.getItemTypeIndexFn = () => 0;
  }

  public override close(): void {
    this.detachActivityLayout();
    super.close();
  }

  public countsAsBusinessPopup(): boolean {
    return this._model?.page.layout !== 'gm' && this._model?.page.layout !== 'gm-levels';
  }

  public render(): void {
    const panel = this.panel;
    if (!panel) throw new Error('Progress panel binding is missing');
    const secondaryAction = panel.getChildByName('Row1')!.getChildByName('Action')!.getComponent(Sprite)!;
    this.primaryActionFrame ??= secondaryAction.spriteFrame;
    const { page, feedback } = this._model;
    const list = this.list;
    if (!list) throw new Error('Progress list binding is missing');
    const fullPage = this.fullScreen;
    this.setActivityMode(fullPage);
    const compact = page.layout === 'gm';
    const picker = page.gmLevelPicker;
    list.node.active = !picker;
    for (const name of ['Title', 'Summary', 'Close', 'Back']) panel.getChildByName(name)!.active = true;
    secondaryAction.spriteFrame = this.primaryActionFrame;
    const hasSummary = Boolean(page.summary);
    const hasTabs = Boolean(page.activeTab);
    const activity = fullPage ? this.fitActivityPage(panel) : null;
    const safe = marketViewport();
    const availableHeight = safe.top - safe.bottom - MARKET_HEADER_CLEARANCE - gap;
    const height = activity?.height ?? (compact || picker ? 1050 : Math.min(HANDBOOK_HEIGHT, Math.max(440, availableHeight))), top = height / 2;
    const contentWidth = compact ? 610 : activity ? PANEL_WIDTH : PANEL_WIDTH - inset * 2;
    const cardWidth = compact ? 594 : contentWidth;
    panel.getComponent(UITransform)!.setContentSize(PANEL_WIDTH, height);
    const place = (name: string, x: number, y: number): void => {
      panel.getChildByName(name)!.setPosition(x, y, 0);
    };
    const titleY = activity?.titleY ?? top - 53;
    place('Title', 0, titleY);
    place('Summary', 0, activity ? titleY - 106 : top - (compact ? 210 : hasTabs ? 238 : 144));
    if (!activity) {
      skinMarketDialog(panel);
      const paper = panel.getChildByName('MarketSurface');
      if (paper) paper.active = true;
      fitMarketDialog(panel);
    }
    const close = panel.getChildByName('Close')!, back = panel.getChildByName('Back')!;
    skinMarketClose(close, PANEL_WIDTH, height);
    skinMarketBack(back, PANEL_WIDTH, height);
    if (activity) place('Back', -(PANEL_WIDTH / 2 - 51), titleY);
    close.active = !activity;
    back.active = Boolean(activity) || page.showBack !== false;
    const tabs = panel.getChildByName('Tabs')!;
    tabs.active = hasTabs;
    if (hasTabs) this.renderTabs(tabs, page.activeTab!, top - 147);
    place('Feedback', 0, -top + 50);
    const notice = panel.getChildByName('Feedback')!;
    notice.active = Boolean(feedback);
    notice.getComponent(Label)!.string = feedback;
    skinMarketNotice(notice.getComponent(Label), contentWidth, 52);
    const title = panel.getChildByName('Title')!.getComponent(Label)!;
    title.string = page.title;
    const summary = panel.getChildByName('Summary')!;
    summary.active = hasSummary;
    const subtitle = summary.getComponent(Label)!;
    subtitle.string = page.summary;
    title.node.getComponent(UITransform)!.setContentSize(480, 60);
    title.color = new Color(activity ? MARKET_CREAM : MARKET_INK);
    marketType(title, compact || picker ? 'section' : 'page');
    title.overflow = Label.Overflow.SHRINK;
    marketType(subtitle, 'meta');
    skinMarketNotice(subtitle, contentWidth, compact ? 54 : 70);
    for (const name of ['Row0', 'Row1']) panel.getChildByName(name)!.active = false;
    if (picker) {
      this.gmGrid ??= new GmLevelGrid(panel, picker.count);
      this.gmGrid.node.setPosition(0, 52, 0);
      this.gmGrid.show(picker.current, !this.pickerVisible, (button, level) => {
        this.bind(button, true, () => this.event.emit('action', `gm-level:${level}`));
      });
    } else {
      this.gmGrid?.hide();
      const listTop = activity ? top - titleY + (hasSummary ? 157 : 62) : compact ? hasSummary ? 251 : 180 : hasTabs ? 298 : hasSummary ? 198 : 110;
      const bottom = feedback ? 88 : inset;
      list.node.getComponent(UITransform)!.setContentSize(contentWidth, Math.max(1, height - listTop - bottom));
      const pageKey = page.layout === 'activities' ? 'activities' : `${page.title}:${page.activeTab ?? ''}`;
      const changedPage = this.listTitle !== pageKey;
      if (changedPage && list.content) {
        if (this.listTitle === 'activities') this.activityPosition = list.content.position.y;
        else if (this.listTitle.startsWith('配送手册:')) this.handbookPositions.set(this.listTitle, list.content.position.y);
      }
      const heightFor = (row: ProgressRow | undefined): number => {
        if (compact) return GM_ROW_HEIGHT;
        if (row?.cardStyle === 'queen') return QUEEN_ROW_HEIGHT;
        if (row?.cardStyle === 'order') return ORDER_ROW_HEIGHT;
        if (row?.cardStyle === 'heading') return 116;
        if (row?.basketItems) return BASKET_ROW_HEIGHT;
        return page.activeTab === 'daily' ? 118 : page.activeTab === 'achievements' ? 138 : ROW_HEIGHT;
      };
      list.spacing = compact ? tight : gap;
      list.getItemHeightFn = index => heightFor(page.rows[index]);
      list.node.setPosition(0, top - listTop, 0);
      list.renderItemFn = (card, index) => this.renderRow(card, page.rows[index]!, compact, cardWidth, heightFor(page.rows[index]));
      list.refreshList(page.rows.length);
      if (changedPage) {
        const focus = page.focusAction ? page.rows.findIndex(item => item.action === page.focusAction) : -1;
        const restore = pageKey === 'activities' ? this.activityPosition : this.handbookPositions.get(pageKey);
        if (focus >= 0) list.scrollToIndex(focus, false, undefined, undefined, true);
        else if (restore !== undefined) list.scrollToPosition(restore, false);
        else list.scrollToTop(false);
      }
      this.listTitle = pageKey;
    }
    this.pickerVisible = Boolean(picker);
    const toggleY = top - 133;
    this.renderGmToggle(panel, 'GmSaveToggle', '隔离存档', 'gm-save', -194, toggleY, 154, page.gm?.isolated);
    this.renderGmToggle(panel, 'GmAutoToggle', '自动消除', 'gm-auto', -29, toggleY, 154, page.gm?.autoEnabled);
    this.renderGmToggle(panel, 'GmLevelInfoToggle', '显示关卡信息', 'gm-level-info', 162, toggleY, 206, page.gm?.levelInfoVisible);
    this.bind(close, close.active, () => this.event.emit('close'));
    this.bind(back, back.active, () => {
      if (activity && page.showBack === false) this.event.emit('close');
      else this.event.emit('action', 'back');
    });
  }

  private setActivityMode(fullPage: boolean): void {
    if (this.activityMode === fullPage) return;
    const previous = this.activityMode;
    this.activityMode = fullPage;
    const mask = this.node.getChildByName('遮罩');
    if (fullPage) this.node.getComponent(ColonyPopupMotion)?.suspendModal();
    if (mask) mask.active = !fullPage;
    if (!fullPage) {
      if (this.activitySurface) this.activitySurface.active = false;
      // The handbook returns in place; restore only its backdrop, not its opening tween.
      if (previous) showAntModal(this.node, { sharedBackdrop: true, fullScreen: true });
    }
  }

  private fitActivityPage(panel: Node): { height: number; titleY: number } {
    const { width, height, left, right, top, bottom } = marketViewport();
    const scale = Math.min(1, Math.max(1, right - left - 16) / PANEL_WIDTH);
    const safeHeight = top - bottom;
    panel.setScale(scale, scale, 1);
    panel.setPosition((left + right) / 2, (top + bottom) / 2, 0);
    const titleY = (safeHeight / 2 - MARKET_HEADER_CLEARANCE) / scale - 40;
    const panelSprite = panel.getComponent(Sprite);
    if (panelSprite) panelSprite.enabled = false;
    const paper = panel.getChildByName('MarketSurface');
    if (paper) paper.active = false;
    if (!this.activitySurface) {
      const surface = new Node('ActivityPageBackground');
      surface.layer = this.node.layer; surface.parent = this.node; surface.setSiblingIndex(0);
      surface.addComponent(UITransform);
      this.activitySurface = surface;
    }
    this.activitySurface.active = true;
    const g = this.activitySurface.getComponent(Graphics) ?? this.activitySurface.addComponent(Graphics);
    const headerEnd = top - MARKET_HEADER_CLEARANCE - 88 * scale;
    g.clear();
    g.fillColor = new Color('#F4E9D7'); g.rect(-width / 2, -height / 2, width, height); g.fill();
    g.fillColor = new Color('#254737'); g.rect(-width / 2, headerEnd, width, Math.max(0, height / 2 - headerEnd)); g.fill();
    g.fillColor = new Color('#C59553'); g.rect(-width / 2, headerEnd - 4, width, 4); g.fill();
    return { height: safeHeight / scale, titleY };
  }

  private renderTabs(tabs: Node, active: DeliveryHandbookTab, y: number): void {
    tabs.setPosition(0, y, 0);
    layoutMarketTabs(tabs, PANEL_WIDTH - inset * 2, DELIVERY_HANDBOOK_TABS.map(({ section, title, node: name }) => {
      let tab = tabs.getChildByName(name);
      if (!tab) { tab = instantiate(tabs.getChildByName('TabDaily')!); tab.name = name; tab.parent = tabs; }
      const selected = active === section;
      this.bind(tab, true, () => { if (!selected || this._model.page.showBack) this.event.emit('action', `section:${section}`); });
      return { node: tab, title, icon: section, selected };
    }));
  }

  private renderGmToggle(panel: Node, name: string, caption: string, action: string, x: number, y: number, width: number, checked: boolean | undefined): void {
    let node = this.gmToggles.get(name);
    if (checked === undefined) { if (node) node.active = false; return; }
    if (!node) {
      node = new Node(name);
      node.parent = panel;
      node.layer = panel.layer;
      node.addComponent(UITransform).setContentSize(width, 60);
      node.addComponent(Graphics);
      node.addComponent(Button).transition = Button.Transition.SCALE;
      const text = new Node('Text');
      text.parent = node;
      text.layer = panel.layer;
      text.setPosition(25, 0, 0);
      text.addComponent(UITransform).setContentSize(width - 62, 44);
      const label = text.addComponent(Label);
      label.string = caption;
      label.fontSize = 22;
      label.lineHeight = 30;
      label.color = new Color(MARKET_INK);
      label.horizontalAlign = Label.HorizontalAlign.LEFT;
      label.verticalAlign = Label.VerticalAlign.CENTER;
      this.gmToggles.set(name, node);
    }
    node.active = true;
    node.setPosition(x, y, 0);
    const gfx = node.getComponent(Graphics)!;
    const left = -width / 2, box = left + 14;
    gfx.clear();
    drawMarketPlate(gfx, width, 60, checked ? 'active' : 'secondary', 14);
    gfx.fillColor = checked ? new Color('#327B62') : new Color('#FCF4E3');
    gfx.roundRect(box, -17, 34, 34, 7); gfx.fill();
    gfx.strokeColor = new Color(checked ? '#FFFFFF' : '#96764F');
    gfx.lineWidth = checked ? 4 : 2;
    if (checked) { gfx.moveTo(box + 7, 0); gfx.lineTo(box + 15, -7); gfx.lineTo(box + 27, 7); }
    else gfx.roundRect(box, -17, 34, 34, 7);
    gfx.stroke();
    this.bind(node, true, () => this.event.emit('action', action));
  }

  private renderHandbookMarks(card: Node, row: ProgressRow, left: number, width: number, height: number, iconX: number, tall: boolean): void {
    const mark = (name: string, show: boolean): Node | null => {
      let node = card.getChildByName(name);
      if (!node && show) { node = new Node(name); node.layer = card.layer; node.parent = card; node.addComponent(UITransform); }
      if (node) node.active = show;
      return node;
    };
    const emblem = mark('HandbookMark', Boolean(row.emblem));
    if (row.emblem && emblem) {
      emblem.setPosition(iconX, 0, 0);
      marketEmblem(emblem.getComponent(Graphics) ?? emblem.addComponent(Graphics), row.emblem);
    }
    const price = mark('HandbookReward', row.rewardCoins !== undefined);
    if (price && row.rewardCoins !== undefined) {
      price.setPosition(tall ? left + 14 : left + width + 14, tall ? -height / 2 + 56 : -14, 0);
      marketCurrency(price.getComponent(Graphics) ?? price.addComponent(Graphics), 'coins', 12);
      let label = price.getChildByName('Amount')?.getComponent(Label);
      if (!label) {
        const digits = new Node('Amount'); digits.layer = price.layer; digits.parent = price; digits.setPosition(40, 0, 0);
        digits.addComponent(UITransform).setContentSize(64, 32); label = digits.addComponent(Label);
        label.fontSize = 21; label.lineHeight = 27; label.color = new Color('#875423'); label.isBold = true;
      }
      label.string = `+${row.rewardCoins}`;
    }
    const bar = mark('HandbookCompletion', row.completion !== undefined);
    if (bar && row.completion !== undefined) {
      bar.setPosition(left, -height / 2 + gap, 0);
      const g = bar.getComponent(Graphics) ?? bar.addComponent(Graphics);
      g.clear(); g.fillColor = new Color('#EADDCA'); g.roundRect(0, 0, width, 5, 2.5); g.fill();
      const filled = width * Math.min(1, Math.max(0, row.completion));
      if (filled > 0) { g.fillColor = new Color('#487964'); g.roundRect(0, 0, filled, 5, 2.5); g.fill(); }
    }
  }

  private renderRow(card: Node, row: ProgressRow, compact: boolean, width: number, height: number): void {
    const revision = this.revision;
    this.renderedRows.set(card, row);
    const tall = row.cardStyle === 'queen' || row.cardStyle === 'order';
    const heading = row.cardStyle === 'heading';
    const side = width / 2 - inset;
    const artWidth = 216;
    const iconX = -side + (tall ? artWidth / 2 : 52);
    const actionWidth = tall ? 174 : 142, actionX = side - actionWidth / 2;
    card.getComponent(UITransform)!.setContentSize(width, height);
    skinMarketNode(card, heading ? 'secondary' : 'paper', 22);
    const title = card.getChildByName('Title')!;
    const detail = card.getChildByName('Detail')!;
    title.active = true;
    detail.active = Boolean(row.detail);
    const hasIcon = Boolean(row.itemId || row.emblem) || row.stage !== undefined;
    const left = -side + (tall ? artWidth + inset : hasIcon ? 110 : 0);
    const right = !tall && row.button ? side - actionWidth - gap : side;
    const textWidth = right - left;
    const short = height <= 118;
    const detailWidth = textWidth - (!tall && row.rewardCoins !== undefined ? 90 : 0);
    const titleY = tall ? height / 2 - section : heading || compact || short ? 30 : 39;
    title.setPosition(left + textWidth / 2, row.detail ? titleY : 0, 0);
    detail.setPosition(left + detailWidth / 2, tall ? titleY - 84 : heading || compact || short ? -16 : -19, 0);
    title.getComponent(UITransform)!.setContentSize(textWidth, tall || heading ? 46 : 38);
    detail.getComponent(UITransform)!.setContentSize(detailWidth, tall ? 92 : heading ? 64 : compact || short ? 48 : 74);
    this.renderHandbookMarks(card, row, left, detailWidth, height, iconX, tall);
    const titleLabel = title.getComponent(Label)!;
    marketType(titleLabel, heading || tall ? 'section' : 'card');
    titleLabel.horizontalAlign = Label.HorizontalAlign.LEFT;
    const detailLabel = detail.getComponent(Label)!;
    marketType(detailLabel, tall ? 'body' : 'meta');
    if (compact) { detailLabel.fontSize = 18; detailLabel.lineHeight = 21; }
    detailLabel.horizontalAlign = Label.HorizontalAlign.LEFT;
    titleLabel.color = new Color(MARKET_INK);
    detailLabel.color = new Color('#6C4E38');
    titleLabel.string = row.title;
    detailLabel.string = row.detail;
    const basket = card.getChildByName('Basket');
    if (basket) basket.active = false;
    const produceItems = row.basketItems?.filter(item => item.kind === 'produce');
    for (let i = 0; i < 8; i += 1) {
      const item = produceItems?.[i];
      let icon = card.getChildByName(`Produce${i}`);
      const template = card.getChildByName('Produce0');
      if (!icon && template && item) { icon = instantiate(template); icon.name = `Produce${i}`; icon.parent = card; }
      if (!icon) continue;
      icon.active = Boolean(item);
      if (!item) continue;
      icon.setPosition((i - 3.5) * 68, -24, 0);
      const sprite = icon.getComponent(Sprite)!;
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      icon.getComponent(UITransform)!.setContentSize(54, 54);
      icon.getChildByName('Count')!.setPosition(0, -42, 0);
      sprite.spriteFrame = null;
      sprite.grayscale = item.count === 0;
      icon.getChildByName('Count')!.getComponent(Label)!.string = item.count > item.target ? `×${item.count}` : `${item.count}/${item.target}`;
      void mk.asset.get(`db://${item.iconPath}`, SpriteFrame, this.node)
        .then(frame => { if (revision === this.revision && this.isAvailable() && frame && icon.isValid && this.renderedRows.get(card) === row) sprite.spriteFrame = frame; })
        .catch(cause => { if (revision === this.revision && this.isAvailable()) console.error('Failed to load basket icon', cause); });
    }
    if (row.basketItems) {
      title.setPosition(-19, 82, 0);
      detail.setPosition(-19, 50, 0);
      title.getComponent(UITransform)!.setContentSize(274, 34);
      detail.getComponent(UITransform)!.setContentSize(274, 42);
    }
    const produce = card.getChildByName('ProduceIcon');
    let scene = card.getChildByName('PortraitScene');
    if (row.portraitBackground && !scene && produce) {
      scene = new Node('PortraitScene'); scene.layer = card.layer; scene.parent = card;
      scene.addComponent(UITransform);
      scene.addComponent(Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
      scene.setSiblingIndex(produce.getSiblingIndex());
    }
    if (scene) {
      const background = scene.getComponent(Sprite)!;
      scene.active = Boolean(row.portraitBackground);
      scene.setPosition(iconX, 0, 0);
      scene.getComponent(UITransform)!.setContentSize(artWidth, height - inset * 2);
      background.spriteFrame = null;
      if (row.portraitBackground) void mk.asset.get(`db://${row.portraitBackground}`, SpriteFrame, this.node).then(frame => {
        if (revision === this.revision && this.isAvailable() && scene?.isValid && this.renderedRows.get(card) === row) background.spriteFrame = frame;
      }).catch(cause => console.warn('Queen habitat artwork unavailable', cause));
    }
    if (produce) {
      const artSize = produce.getComponent(UITransform)!;
      const portrait = row.portraitFrame?.resolve(), sprite = produce.getComponent(Sprite)!;
      if (portrait) {
        const size = portrait.rect, scale = Math.min(186 / size.width, (height - 72) / size.height);
        artSize.setContentSize(size.width * scale, size.height * scale);
      } else artSize.setContentSize(tall ? 154 : 88, tall ? 154 : 88);
      produce.setPosition(iconX, row.basketItems ? 55 : 0, 0);
      produce.active = Boolean(row.itemId);
      sprite.grayscale = row.count === 0;
      sprite.spriteFrame = portrait ?? null;
      if (row.itemId && row.iconPath) {
        void mk.asset.get(`db://${row.iconPath}`, SpriteFrame, this.node)
          .then((frame) => {
            if (revision === this.revision && this.isAvailable() && frame && produce.isValid && this.renderedRows.get(card) === row) {
              produce.getComponent(Sprite)!.spriteFrame = frame;
            }
          }).catch(cause => { if (revision === this.revision && this.isAvailable()) console.error('Failed to load collection icon', cause); });
      }
    }
    const emblem = card.getChildByName('Emblem')!;
    const lantern = emblem.getChildByName('Lantern');
    if (lantern) {
      Tween.stopAllByTarget(lantern);
      lantern.active = false;
      lantern.setRotationFromEuler(0, 0, 0);
    }
    emblem.setPosition(iconX, 0, 0);
    emblem.active = row.stage !== undefined;
    if (row.stage !== undefined) {
      const colors = [new Color(92, 91, 107), new Color(147, 111, 81), new Color(227, 174, 99), new Color(255, 225, 120)];
      emblem.getComponent(Sprite)!.color = colors[row.stage] ?? colors[0];
      emblem.getChildByName('Stage')!.getComponent(Label)!.string = ['待清理', '已清理', '已修复', '已点亮'][row.stage] ?? '';
      if (row.decoration && row.decoration !== 'base') {
        emblem.getComponent(Sprite)!.color = row.decoration === 'season' ? new Color(100, 236, 234) : new Color(255, 163, 104);
        emblem.getChildByName('Stage')!.getComponent(Label)!.string = row.decoration === 'season' ? '季节灯饰' : '暖色灯笼';
      }
      if (lantern) {
        const decorated = Boolean(row.decoration && row.decoration !== 'base');
        lantern.active = decorated;
        if (decorated) {
          lantern.setRotationFromEuler(0, 0, -5);
          tween(lantern).repeatForever(
            tween().to(0.75, { eulerAngles: new Vec3(0, 0, 5) }).to(0.75, { eulerAngles: new Vec3(0, 0, -5) }),
          ).start();
        }
      }
    }
    const button = card.getChildByName('Action')!;
    button.active = Boolean(row.button);
    button.getComponent(Sprite)!.spriteFrame = this.primaryActionFrame;
    button.setPosition(actionX, tall ? -height / 2 + inset + 40 : row.basketItems ? 76 : 0, 0);
    button.getComponent(UITransform)!.setContentSize(actionWidth, tall ? 80 : compact ? 72 : 60);
    const actionText = button.getChildByName('Text')!.getComponent(Label)!;
    actionText.node.getComponent(UITransform)!.setContentSize(actionWidth - gap, 46);
    marketType(actionText, 'button');
    skinMarketNode(button, row.enabled ? 'primary' : 'secondary', 18);
    actionText.color = new Color(row.enabled ? MARKET_CREAM : '#6C4E38');
    let glyph = button.getChildByName('ClaimCoin');
    const coinClaim = row.enabled && isCoinClaim(row.action);
    if (coinClaim && !glyph) {
      glyph = new Node('ClaimCoin'); glyph.layer = button.layer; glyph.parent = button;
      drawReceiptCoin(glyph.addComponent(Graphics)); glyph.setPosition(-44, 0, 0); glyph.setScale(.72, .72, 1);
    }
    if (glyph) glyph.active = coinClaim;
    let cost = button.getChildByName('QueenCostIcon');
    if (row.costCurrency && !cost) {
      cost = new Node('QueenCostIcon'); cost.layer = button.layer; cost.parent = button; cost.addComponent(Graphics); cost.setPosition(-44, 0, 0);
    }
    if (cost) { cost.active = Boolean(row.costCurrency); if (row.costCurrency) marketCurrency(cost.getComponent(Graphics)!, row.costCurrency, 13); }
    actionText.node.setPosition(coinClaim || row.costCurrency ? 12 : 0, 0, 0);
    this.bind(button, row.enabled, () => this.event.emit('action', row.action, (coinClaim ? glyph : button)?.worldPosition.clone()));
    actionText.string = row.button;
  }
}
