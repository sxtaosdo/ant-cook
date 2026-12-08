import { _decorator, Button, Color, Graphics, instantiate, Label, Node, Sprite, SpriteFrame, UITransform, tween, Tween, Vec3 } from 'cc';
import { ColonyPopupView } from './popupView';
import { GmLevelGrid } from './gmLevelGrid';
import mk from 'mk';
import { DELIVERY_HANDBOOK_TABS, type ProgressRow } from './progressModel';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';

const { ccclass, property } = _decorator;
const ROW_HEIGHT = 224;
const ROW_SPACING = 16;

@ccclass('ColonyProgressView')
export class ColonyProgressView extends ColonyPopupView {
  private primaryActionFrame: SpriteFrame | null = null;
  private selectedTabFrame: SpriteFrame | null = null;
  private normalTabFrame: SpriteFrame | null = null;
  private listTitle = '';
  private compactRows = false;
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
    const hasTabs = Boolean(page.activeTab);
    const height = compact || picker ? 1050 : (hasSummary ? 410 : 350) + 640 + (hasTabs ? 110 : 0);
    panel.getComponent(UITransform)!.setContentSize(698, height);
    const place = (name: string, x: number, y: number): void => {
      panel.getChildByName(name)!.setPosition(x, y, 0);
    };
    place('Title', 0, height / 2 - 145);
    place('Summary', 0, height / 2 - (compact ? 278 : hasTabs ? 295 : 215));
    place('Close', 230, height / 2 - 130);
    place('Back', -230, height / 2 - 130);
    panel.getChildByName('Back')!.active = page.showBack !== false;
    const tabs = panel.getChildByName('Tabs')!;
    tabs.active = hasTabs;
    if (hasTabs) {
      tabs.setPosition(0, height / 2 - 220, 0);
      this.selectedTabFrame ??= tabs.getChildByName('TabMarket')!.getComponent(Sprite)!.spriteFrame;
      this.normalTabFrame ??= tabs.getChildByName('TabThemes')!.getComponent(Sprite)!.spriteFrame;
      const tabPitch = 560 / DELIVERY_HANDBOOK_TABS.length;
      DELIVERY_HANDBOOK_TABS.forEach(({ section, title, node: name }, index) => {
        let tab = tabs.getChildByName(name);
        if (!tab) { tab = instantiate(tabs.getChildByName('TabDaily')!); tab.name = name; tab.parent = tabs; }
        const selected = page.activeTab === section;
        tab.setPosition((index - (DELIVERY_HANDBOOK_TABS.length - 1) / 2) * tabPitch, 0, 0);
        tab.getComponent(UITransform)!.setContentSize(tabPitch - 8, 66);
        tab.getComponent(Sprite)!.spriteFrame = selected ? this.selectedTabFrame : this.normalTabFrame;
        const text = tab.getChildByName('Text')!;
        text.getComponent(UITransform)!.setContentSize(tabPitch - 16, 44);
        const heading = text.getComponent(Label)!;
        heading.string = title;
        heading.fontSize = 25;
        heading.isBold = selected;
        heading.color = selected ? new Color(71, 44, 60) : new Color(116, 99, 83);
        this.bind(tab, true, () => this.event.emit('action', `section:${section}`));
      });
    }
    place('Feedback', 0, -height / 2 + 130);
    panel.getChildByName('Feedback')!.active = Boolean(feedback);
    panel.getChildByName('Title')!.getComponent(Label)!.string = page.title;
    const summary = panel.getChildByName('Summary')!;
    summary.active = hasSummary;
    summary.getComponent(Label)!.string = page.summary;
    panel.getChildByName('Feedback')!.getComponent(Label)!.string = feedback;
    for (const name of ['Row0', 'Row1']) panel.getChildByName(name)!.active = false;
    const template = panel.getChildByName('Row0')!;
    if (picker) {
      this.gmGrid ??= new GmLevelGrid(panel, picker.count);
      this.gmGrid.show(picker.current, !this.pickerVisible, (button, level) => {
        this.bind(button, true, () => this.event.emit('action', `gm-level:${level}`));
      });
    } else {
      this.gmGrid?.hide();
      list.node.getComponent(UITransform)!.setContentSize(560, compact ? hasSummary ? 552 : 600 : 640);
      if (compact || this.compactRows) list.configureFixedItems(compact ? ROW_HEIGHT / 2 : ROW_HEIGHT, compact ? ROW_SPACING / 2 : ROW_SPACING);
      this.compactRows = compact;
      if (page.rows[0]) this.renderRow(template, page.rows[0], compact);
      list.node.setPosition(0, height / 2 - (compact ? hasSummary ? 318 : 270 : hasSummary ? hasTabs ? 350 : 270 : hasTabs ? 290 : 210), 0);
      list.renderItemFn = (card, index) => this.renderRow(card, this._model.page.rows[index]!, compact);
      list.refreshList(page.rows.length);
      const pageKey = `${page.title}:${page.activeTab ?? ''}`;
      if (this.listTitle !== pageKey) {
        if (page.focusRow !== undefined) list.scrollToIndex(page.focusRow, false, undefined, undefined, true);
        else list.scrollToTop(false);
      }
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
    card.getComponent(UITransform)!.setContentSize(500, compact ? ROW_HEIGHT / 2 : ROW_HEIGHT);
    card.getComponent(Sprite)!.enabled = true;
    const title = card.getChildByName('Title')!;
    const detail = card.getChildByName('Detail')!;
    title.active = true;
    detail.active = true;
    const hasIcon = Boolean(row.itemId) || row.stage !== undefined;
    const textX = hasIcon ? -35 : compact ? -75 : -85;
    const textWidth = hasIcon ? 230 : compact ? 300 : 280;
    title.setPosition(textX, compact ? 21 : 70, 0);
    detail.setPosition(textX, compact ? -17 : -8, 0);
    title.getComponent(UITransform)!.setContentSize(textWidth, 34);
    detail.getComponent(UITransform)!.setContentSize(textWidth, compact ? 42 : 112);
    title.getComponent(Label)!.fontSize = 26;
    title.getComponent(Label)!.horizontalAlign = Label.HorizontalAlign.LEFT;
    detail.getComponent(Label)!.fontSize = compact ? 18 : 20;
    detail.getComponent(Label)!.lineHeight = compact ? 21 : 26;
    detail.getComponent(Label)!.horizontalAlign = Label.HorizontalAlign.LEFT;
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
      title.setPosition(-35, 86, 0);
      detail.setPosition(-35, 49, 0);
      title.getComponent(UITransform)!.setContentSize(230, 34);
      detail.getComponent(UITransform)!.setContentSize(230, 64);
    }
    const produce = card.getChildByName('ProduceIcon');
    if (produce) {
      produce.setPosition(-205, row.basketItems ? 53 : -15, 0);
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
    emblem.setPosition(-205, 0, 0);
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
    button.setPosition(170, row.basketItems ? 76 : 0, 0);
    button.getComponent(UITransform)!.setContentSize(128, 56);
    button.getChildByName('Text')!.getComponent(UITransform)!.setContentSize(112, 46);
    this.bind(button, row.enabled, () => this.event.emit('action', row.action));
    button.getChildByName('Text')!.getComponent(Label)!.string = row.button;
  }
}
