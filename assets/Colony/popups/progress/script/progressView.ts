import { _decorator, Button, Color, Graphics, instantiate, Label, Node, Sprite, SpriteFrame, UITransform, tween, Tween, Vec3 } from 'cc';
import { ColonyPopupView } from './popupView';
import { GmLevelGrid } from './gmLevelGrid';
import mk from 'mk';
import { DELIVERY_HANDBOOK_TABS, type DeliveryHandbookTab, type ProgressRow } from './progressModel';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';
import { drawMarketPlate, fitMarketDialog, MARKET_CREAM, MARKET_INK, skinMarketBack, skinMarketClose, skinMarketDialog, skinMarketNode, skinMarketNotice } from '../../../scripts/presentation/marketSkin';

import { layoutMarketTabs } from '../../../scripts/presentation/marketTabs';
import { marketCurrency, marketEmblem } from '../../../scripts/presentation/marketSymbols';

const { ccclass, property } = _decorator;
const PANEL_WIDTH = 698;
const HANDBOOK_HEIGHT = 1112;
const ROW_HEIGHT = 156;
const BASKET_ROW_HEIGHT = 224;
const GM_ROW_HEIGHT = 112;
const ROW_SPACING = 12;

@ccclass('ColonyProgressView')
export class ColonyProgressView extends ColonyPopupView {
  private primaryActionFrame: SpriteFrame | null = null;
  private listTitle = '';
  private readonly handbookPositions = new Map<string, number>();
  private rowHeight = BASKET_ROW_HEIGHT;
  private gmGrid: GmLevelGrid | null = null;
  private pickerVisible = false;
  private panelRowTemplate: Node | null = null;
  private readonly gmToggles = new Map<string, Node>();
  private readonly renderedRows = new WeakMap<Node, ProgressRow>();

  @property(Node)
  public panel: Node | null = null;

  @property(VirtualScrollView)
  public list: VirtualScrollView | null = null;

  protected prepareOpen(): void {
    this.listTitle = '';
    this.handbookPositions.clear();
    this.pickerVisible = false;
    if (!this.list) return;
    if (this.panelRowTemplate) this.list.itemNode = this.panelRowTemplate;
    const template = this.list.itemNode;
    // The panel owns Row0. Keep the pool's source alive when a GM toggle expands the list.
    if (template && template === this.panel?.getChildByName('Row0')) this.list.provideNodeFn = () => template;
  }

  public override close(): void {
    super.close();
    // Row0 is owned by the panel, not the list. Do not let VirtualScrollView
    // destroy that scene node again when closing this reusable popup.
    const template = this.list?.itemNode;
    if (this.list && template && template === this.panel?.getChildByName('Row0')) {
      this.panelRowTemplate = template;
      this.list.itemNode = null;
    }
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
    const compact = page.layout === 'gm';
    const picker = page.gmLevelPicker;
    list.node.active = !picker;
    for (const name of ['Title', 'Summary', 'Close', 'Back']) panel.getChildByName(name)!.active = true;
    secondaryAction.spriteFrame = this.primaryActionFrame;
    const hasSummary = Boolean(page.summary);
    const hasTabs = Boolean(page.activeTab);
    const height = compact || picker ? 1050 : HANDBOOK_HEIGHT, top = height / 2;
    panel.getComponent(UITransform)!.setContentSize(PANEL_WIDTH, height);
    const place = (name: string, x: number, y: number): void => {
      panel.getChildByName(name)!.setPosition(x, y, 0);
    };
    place('Title', 0, top - 53);
    place('Summary', 0, top - (compact ? 210 : hasTabs ? 238 : 144));
    skinMarketDialog(panel);
    fitMarketDialog(panel);
    skinMarketClose(panel.getChildByName('Close'), PANEL_WIDTH, height);
    skinMarketBack(panel.getChildByName('Back'), PANEL_WIDTH, height);
    panel.getChildByName('Back')!.active = page.showBack !== false;
    const tabs = panel.getChildByName('Tabs')!;
    tabs.active = hasTabs;
    if (hasTabs) this.renderTabs(tabs, page.activeTab!, top - 147);
    place('Feedback', 0, -top + 50);
    const notice = panel.getChildByName('Feedback')!;
    notice.active = Boolean(feedback);
    notice.getComponent(Label)!.string = feedback;
    skinMarketNotice(notice.getComponent(Label), 610, 52);
    const title = panel.getChildByName('Title')!.getComponent(Label)!;
    title.string = page.title;
    const summary = panel.getChildByName('Summary')!;
    summary.active = hasSummary;
    const subtitle = summary.getComponent(Label)!;
    subtitle.string = page.summary;
    title.node.getComponent(UITransform)!.setContentSize(480, 60);
    title.color = new Color(MARKET_INK); title.fontSize = 39; title.lineHeight = 51; title.isBold = true;
    title.overflow = Label.Overflow.SHRINK;
    subtitle.fontSize = 23; subtitle.lineHeight = 30;
    skinMarketNotice(subtitle, 610, compact ? 54 : 70);
    for (const name of ['Row0', 'Row1']) panel.getChildByName(name)!.active = false;
    const template = panel.getChildByName('Row0')!;
    if (picker) {
      this.gmGrid ??= new GmLevelGrid(panel, picker.count);
      this.gmGrid.node.setPosition(0, 52, 0);
      this.gmGrid.show(picker.current, !this.pickerVisible, (button, level) => {
        this.bind(button, true, () => this.event.emit('action', `gm-level:${level}`));
      });
    } else {
      this.gmGrid?.hide();
      const listTop = compact ? hasSummary ? 251 : 180 : hasTabs ? 298 : hasSummary ? 198 : 110;
      list.node.getComponent(UITransform)!.setContentSize(610, height - listTop - 88);
      const pageKey = `${page.title}:${page.activeTab ?? ''}`;
      const changedPage = this.listTitle !== pageKey;
      if (changedPage && this.listTitle.startsWith('配送手册:') && list.content) this.handbookPositions.set(this.listTitle, list.content.position.y);
      const rowHeight = compact ? GM_ROW_HEIGHT : page.rows.some(row => row.basketItems) ? BASKET_ROW_HEIGHT
        : page.activeTab === 'daily' ? 118 : page.activeTab === 'achievements' ? 138 : ROW_HEIGHT;
      if (this.rowHeight !== rowHeight || compact) list.configureFixedItems(rowHeight, compact ? 8 : ROW_SPACING);
      this.rowHeight = rowHeight;
      if (page.rows[0]) this.renderRow(template, page.rows[0], compact);
      list.node.setPosition(0, top - listTop, 0);
      list.renderItemFn = (card, index) => this.renderRow(card, this._model.page.rows[index]!, compact);
      list.refreshList(page.rows.length);
      if (changedPage) {
        const focus = page.focusAction ? page.rows.findIndex(item => item.action === page.focusAction) : -1;
        const restore = this.handbookPositions.get(pageKey);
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
    this.bind(panel.getChildByName('Close')!, true, () => this.event.emit('close'));
    this.bind(panel.getChildByName('Back')!, true, () => this.event.emit('action', 'back'));
  }

  private renderTabs(tabs: Node, active: DeliveryHandbookTab, y: number): void {
    tabs.setPosition(0, y, 0);
    layoutMarketTabs(tabs, 610, DELIVERY_HANDBOOK_TABS.map(({ section, title, node: name }) => {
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

  private renderHandbookMarks(card: Node, row: ProgressRow, left: number, width: number): void {
    const mark = (name: string, show: boolean): Node | null => {
      let node = card.getChildByName(name);
      if (!node && show) { node = new Node(name); node.layer = card.layer; node.parent = card; node.addComponent(UITransform); }
      if (node) node.active = show;
      return node;
    };
    const emblem = mark('HandbookMark', Boolean(row.emblem));
    if (row.emblem && emblem) {
      emblem.setPosition(-220, 0, 0);
      marketEmblem(emblem.getComponent(Graphics) ?? emblem.addComponent(Graphics), row.emblem);
    }
    const price = mark('HandbookReward', row.rewardCoins !== undefined);
    if (price && row.rewardCoins !== undefined) {
      price.setPosition(49, -14, 0);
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
      bar.setPosition(left, -this.rowHeight / 2 + 14, 0);
      const g = bar.getComponent(Graphics) ?? bar.addComponent(Graphics);
      g.clear(); g.fillColor = new Color('#EADDCA'); g.roundRect(0, 0, width, 5, 2.5); g.fill();
      const filled = width * Math.min(1, Math.max(0, row.completion));
      if (filled > 0) { g.fillColor = new Color('#487964'); g.roundRect(0, 0, filled, 5, 2.5); g.fill(); }
    }
  }

  private renderRow(card: Node, row: ProgressRow, compact: boolean): void {
    const revision = this.revision;
    this.renderedRows.set(card, row);
    card.getComponent(UITransform)!.setContentSize(594, this.rowHeight);
    skinMarketNode(card, 'paper', 22);
    const title = card.getChildByName('Title')!;
    const detail = card.getChildByName('Detail')!;
    title.active = true;
    detail.active = true;
    const hasIcon = Boolean(row.itemId || row.emblem) || row.stage !== undefined;
    const left = hasIcon ? -163 : -273;
    const right = row.button ? 124 : 266;
    const textWidth = right - left;
    const short = this.rowHeight <= 118;
    const detailWidth = textWidth - (row.rewardCoins !== undefined ? 93 : 0);
    title.setPosition((left + right) / 2, compact || short ? 24 : 39, 0);
    detail.setPosition(left + detailWidth / 2, compact || short ? -14 : -19, 0);
    title.getComponent(UITransform)!.setContentSize(textWidth, 36);
    detail.getComponent(UITransform)!.setContentSize(detailWidth, compact || short ? 44 : 74);
    this.renderHandbookMarks(card, row, left, detailWidth);
    const titleLabel = title.getComponent(Label)!;
    titleLabel.fontSize = 26; titleLabel.lineHeight = 34;
    titleLabel.horizontalAlign = Label.HorizontalAlign.LEFT;
    const detailLabel = detail.getComponent(Label)!;
    detailLabel.fontSize = compact ? 18 : 22;
    detailLabel.lineHeight = compact ? 21 : 27;
    detailLabel.horizontalAlign = Label.HorizontalAlign.LEFT;
    titleLabel.isBold = true; titleLabel.color = new Color(MARKET_INK);
    detailLabel.color = new Color('#6C4E38');
    title.getComponent(Label)!.string = row.title;
    detail.getComponent(Label)!.string = row.detail;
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
    if (produce) {
      produce.setPosition(-220, row.basketItems ? 55 : 0, 0);
      produce.active = Boolean(row.itemId);
      produce.getComponent(Sprite)!.grayscale = row.count === 0;
      if (row.itemId) {
        const iconPath = row.iconPath;
        produce.getComponent(Sprite)!.spriteFrame = null;
        void mk.asset.get(`db://${iconPath}`, SpriteFrame, this.node)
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
    emblem.setPosition(compact ? -205 : -220, 0, 0);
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
    button.setPosition(201, row.basketItems ? 76 : 0, 0);
    button.getComponent(UITransform)!.setContentSize(142, compact ? 72 : 56);
    const actionText = button.getChildByName('Text')!.getComponent(Label)!;
    actionText.node.getComponent(UITransform)!.setContentSize(125, 46);
    skinMarketNode(button, row.enabled ? 'primary' : 'secondary', 18);
    actionText.color = new Color(row.enabled ? MARKET_CREAM : '#6C4E38');
    this.bind(button, row.enabled, () => this.event.emit('action', row.action));
    actionText.string = row.button;
  }
}
