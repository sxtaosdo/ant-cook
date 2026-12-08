import { _decorator, Button, Color, Graphics, instantiate, Label, Node, Sprite, SpriteFrame, UITransform, tween, Tween, Vec3 } from 'cc';
import { ColonyPopupView } from './popupView';
import { GmLevelGrid } from './gmLevelGrid';
import mk from 'mk';
import { DELIVERY_HANDBOOK_TABS, type DeliveryHandbookTab, type ProgressRow } from './progressModel';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';
import { fitMarketDialog, MARKET_CREAM, MARKET_INK, skinMarketBack, skinMarketClose, skinMarketDialog, skinMarketNode, skinMarketNotice } from '../../../scripts/presentation/marketSkin';

const { ccclass, property } = _decorator;
const PANEL_WIDTH = 698;
const HANDBOOK_HEIGHT = 1112;
const ROW_HEIGHT = 156;
const BASKET_ROW_HEIGHT = 224;
const GM_ROW_HEIGHT = 112;
const ROW_SPACING = 12;

function drawTabIcon(art: Graphics, tab: DeliveryHandbookTab, color: string): void {
  const path = (...p: number[]): void => {
    art.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) art.lineTo(p[i]!, p[i + 1]!);
    art.stroke();
  };
  art.clear(); art.strokeColor = new Color(color); art.lineWidth = 3;
  art.lineCap = Graphics.LineCap.ROUND; art.lineJoin = Graphics.LineJoin.ROUND;
  switch (tab) {
    case 'daily':
      art.roundRect(-13, -12, 26, 23, 4); art.stroke();
      path(-12, 4, 12, 4); path(-6, 14, -6, 8); path(6, 14, 6, 8);
      path(-5, -3, -1, -7, 6, 0); break;
    case 'events':
      path(-10, -13, -10, 13, -2, 13, 4, 9, 12, 11, 12, -2, 4, -4, -2, 0, -10, 0); break;
    case 'achievements':
      art.circle(0, 4, 9); art.stroke();
      path(-7, -3, -10, -14, -3, -11, 0, -14, 3, -11, 10, -14, 7, -3);
      path(-4, 4, -1, 1, 4, 7); break;
    case 'collection':
      path(-13, 4, 13, 4, 9, -11, -9, -11, -13, 4); path(-8, 4, -3, 12); path(8, 4, 3, 12);
      path(-4, 0, -3, -6); path(4, 0, 3, -6); break;
  }
}

@ccclass('ColonyProgressView')
export class ColonyProgressView extends ColonyPopupView {
  private primaryActionFrame: SpriteFrame | null = null;
  private listTitle = '';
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
    this.pickerVisible = false;
    if (this.list && this.panelRowTemplate) this.list.itemNode = this.panelRowTemplate;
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
    const standard = !compact && !picker;
    const hasTabs = Boolean(page.activeTab);
    const height = standard ? HANDBOOK_HEIGHT : 1050, top = height / 2;
    panel.getComponent(UITransform)!.setContentSize(PANEL_WIDTH, height);
    const place = (name: string, x: number, y: number): void => {
      panel.getChildByName(name)!.setPosition(x, y, 0);
    };
    place('Title', 0, top - (standard ? 53 : 145));
    place('Summary', 0, top - (compact ? 278 : hasTabs ? 238 : 144));
    if (standard) {
      skinMarketDialog(panel);
      fitMarketDialog(panel);
      skinMarketClose(panel.getChildByName('Close'), PANEL_WIDTH, height);
      skinMarketBack(panel.getChildByName('Back'), PANEL_WIDTH, height);
    } else {
      place('Close', 230, top - 130);
      place('Back', -230, top - 130);
    }
    panel.getChildByName('Back')!.active = page.showBack !== false;
    const tabs = panel.getChildByName('Tabs')!;
    tabs.active = hasTabs;
    if (hasTabs) this.renderTabs(tabs, page.activeTab!, top - 147);
    place('Feedback', 0, -top + (standard ? 50 : 130));
    const notice = panel.getChildByName('Feedback')!;
    notice.active = Boolean(feedback);
    notice.getComponent(Label)!.string = feedback;
    if (standard) skinMarketNotice(notice.getComponent(Label), 610, 52);
    const title = panel.getChildByName('Title')!.getComponent(Label)!;
    title.string = page.title;
    const summary = panel.getChildByName('Summary')!;
    summary.active = hasSummary;
    const subtitle = summary.getComponent(Label)!;
    subtitle.string = page.summary;
    if (standard) {
      title.node.getComponent(UITransform)!.setContentSize(480, 60);
      title.color = new Color(MARKET_INK); title.fontSize = 39; title.lineHeight = 51; title.isBold = true;
      title.overflow = Label.Overflow.SHRINK;
      subtitle.color = new Color('#6C4E38'); subtitle.fontSize = 23; subtitle.lineHeight = 30;
      skinMarketNotice(subtitle, 610, 70);
    }
    for (const name of ['Row0', 'Row1']) panel.getChildByName(name)!.active = false;
    const template = panel.getChildByName('Row0')!;
    if (picker) {
      this.gmGrid ??= new GmLevelGrid(panel, picker.count);
      this.gmGrid.show(picker.current, !this.pickerVisible, (button, level) => {
        this.bind(button, true, () => this.event.emit('action', `gm-level:${level}`));
      });
    } else {
      this.gmGrid?.hide();
      const listTop = compact ? hasSummary ? 318 : 270 : hasTabs ? 298 : hasSummary ? 198 : 110;
      list.node.getComponent(UITransform)!.setContentSize(standard ? 610 : 560, standard ? height - listTop - 88 : hasSummary ? 552 : 600);
      const rowHeight = compact ? GM_ROW_HEIGHT : page.rows.some(row => row.basketItems) ? BASKET_ROW_HEIGHT : ROW_HEIGHT;
      if (this.rowHeight !== rowHeight || compact) list.configureFixedItems(rowHeight, compact ? 8 : ROW_SPACING);
      this.rowHeight = rowHeight;
      if (page.rows[0]) this.renderRow(template, page.rows[0], compact);
      list.node.setPosition(0, top - listTop, 0);
      list.renderItemFn = (card, index) => this.renderRow(card, this._model.page.rows[index]!, compact);
      list.refreshList(page.rows.length);
      const pageKey = `${page.title}:${page.activeTab ?? ''}`;
      if (this.listTitle !== pageKey) list.scrollToTop(false);
      this.listTitle = pageKey;
    }
    this.pickerVisible = Boolean(picker);
    const toggleY = height / 2 - 222;
    this.renderGmToggle(panel, 'GmSaveToggle', '隔离存档', 'gm-save', -194, toggleY, 154, page.gm?.isolated);
    this.renderGmToggle(panel, 'GmAutoToggle', '自动消除', 'gm-auto', -29, toggleY, 154, page.gm?.autoEnabled);
    this.renderGmToggle(panel, 'GmLevelInfoToggle', '显示关卡信息', 'gm-level-info', 162, toggleY, 206, page.gm?.levelInfoVisible);
    this.bind(panel.getChildByName('Close')!, true, () => this.event.emit('close'));
    this.bind(panel.getChildByName('Back')!, true, () => this.event.emit('action', 'back'));
  }

  private renderTabs(tabs: Node, active: DeliveryHandbookTab, y: number): void {
    tabs.setPosition(0, y, 0);
    skinMarketNode(tabs, 'secondary', 24, 610, 88);
    const pitch = 147;
    DELIVERY_HANDBOOK_TABS.forEach(({ section, title, node: name }, index) => {
      let tab = tabs.getChildByName(name);
      if (!tab) { tab = instantiate(tabs.getChildByName('TabDaily')!); tab.name = name; tab.parent = tabs; }
      const selected = active === section;
      const ink = selected ? MARKET_CREAM : '#68523C';
      tab.setPosition((index - 1.5) * pitch, 0, 0);
      tab.getComponent(UITransform)!.setContentSize(pitch - 6, 68);
      skinMarketNode(tab, selected ? 'primary' : 'paper', 17);
      const text = tab.getChildByName('Text')!;
      text.setPosition(18, 0, 0);
      text.getComponent(UITransform)!.setContentSize(84, 44);
      const heading = text.getComponent(Label)!;
      heading.string = title; heading.fontSize = 25; heading.lineHeight = 34;
      heading.isBold = selected; heading.color = new Color(ink);
      let icon = tab.getChildByName('TabIcon');
      if (!icon) { icon = new Node('TabIcon'); icon.layer = tab.layer; icon.parent = tab; icon.setPosition(-35, 0, 0); }
      drawTabIcon(icon.getComponent(Graphics) ?? icon.addComponent(Graphics), section, ink);
      this.bind(tab, true, () => { if (!selected || this._model.page.showBack) this.event.emit('action', `section:${section}`); });
    });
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
      node.addComponent(Button).transition = Button.Transition.NONE;
      const text = new Node('Text');
      text.parent = node;
      text.layer = panel.layer;
      text.setPosition(25, 0, 0);
      text.addComponent(UITransform).setContentSize(width - 62, 44);
      const label = text.addComponent(Label);
      label.string = caption;
      label.fontSize = 22;
      label.lineHeight = 30;
      label.color = new Color('#573925');
      label.horizontalAlign = Label.HorizontalAlign.LEFT;
      label.verticalAlign = Label.VerticalAlign.CENTER;
      this.gmToggles.set(name, node);
    }
    node.active = true;
    node.setPosition(x, y, 0);
    const gfx = node.getComponent(Graphics)!;
    const left = -width / 2, box = left + 14;
    gfx.clear();
    gfx.fillColor = new Color('#EBDABC');
    gfx.roundRect(left, -30, width, 60, 13); gfx.fill();
    gfx.fillColor = checked ? new Color('#327B62') : new Color('#FCF4E3');
    gfx.roundRect(box, -17, 34, 34, 7); gfx.fill();
    gfx.strokeColor = new Color(checked ? '#FFFFFF' : '#96764F');
    gfx.lineWidth = checked ? 4 : 2;
    if (checked) { gfx.moveTo(box + 7, 0); gfx.lineTo(box + 15, -7); gfx.lineTo(box + 27, 7); }
    else gfx.roundRect(box, -17, 34, 34, 7);
    gfx.stroke();
    this.bind(node, true, () => this.event.emit('action', action));
  }

  private renderRow(card: Node, row: ProgressRow, compact: boolean): void {
    const revision = this.revision;
    this.renderedRows.set(card, row);
    card.getComponent(UITransform)!.setContentSize(compact ? 500 : 594, this.rowHeight);
    if (compact) card.getComponent(Sprite)!.enabled = true;
    else skinMarketNode(card, 'paper', 22);
    const title = card.getChildByName('Title')!;
    const detail = card.getChildByName('Detail')!;
    title.active = true;
    detail.active = true;
    const hasIcon = Boolean(row.itemId) || row.stage !== undefined;
    const left = compact ? -225 : hasIcon ? -163 : -273;
    const right = compact ? 75 : row.button ? 124 : 266;
    const textWidth = right - left;
    title.setPosition((left + right) / 2, compact ? 21 : 39, 0);
    detail.setPosition((left + right) / 2, compact ? -17 : -19, 0);
    title.getComponent(UITransform)!.setContentSize(textWidth, 36);
    detail.getComponent(UITransform)!.setContentSize(textWidth, compact ? 42 : 74);
    const titleLabel = title.getComponent(Label)!;
    titleLabel.fontSize = 26; titleLabel.lineHeight = 34;
    titleLabel.horizontalAlign = Label.HorizontalAlign.LEFT;
    const detailLabel = detail.getComponent(Label)!;
    detailLabel.fontSize = compact ? 18 : 22;
    detailLabel.lineHeight = compact ? 21 : 27;
    detailLabel.horizontalAlign = Label.HorizontalAlign.LEFT;
    if (!compact) {
      titleLabel.isBold = true; titleLabel.color = new Color(MARKET_INK);
      detailLabel.color = new Color('#6C4E38');
    }
    title.getComponent(Label)!.string = row.title;
    detail.getComponent(Label)!.string = row.detail;
    const basket = card.getChildByName('Basket');
    if (basket) basket.active = false;
    const produceItems = row.basketItems?.filter(item => item.kind === 'produce');
    for (let i = 0; i < 4; i += 1) {
      const icon = card.getChildByName(`Produce${i}`);
      if (!icon) continue;
      const item = produceItems?.[i];
      icon.active = Boolean(item);
      if (!item) continue;
      const sprite = icon.getComponent(Sprite)!;
      sprite.spriteFrame = null;
      sprite.grayscale = item.count === 0;
      icon.getChildByName('Count')!.getComponent(Label)!.string = `${item.count}/${item.target}`;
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
    button.setPosition(compact ? 170 : 201, row.basketItems ? 76 : 0, 0);
    button.getComponent(UITransform)!.setContentSize(compact ? 128 : 142, 56);
    const actionText = button.getChildByName('Text')!.getComponent(Label)!;
    actionText.node.getComponent(UITransform)!.setContentSize(125, 46);
    if (!compact) {
      skinMarketNode(button, row.enabled ? 'primary' : 'secondary', 18);
      actionText.color = new Color(row.enabled ? MARKET_CREAM : '#6C4E38');
    }
    this.bind(button, row.enabled, () => this.event.emit('action', row.action));
    actionText.string = row.button;
  }
}
