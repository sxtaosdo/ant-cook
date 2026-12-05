import { _decorator, Color, EditBox, Label, Node, Sprite, SpriteFrame, sys, UITransform, tween, Tween, Vec3, view } from 'cc';
import { ColonyPopupView } from './popupView';
import mk from 'mk';
import { type ProgressRow } from './progressModel';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';

const { ccclass, property } = _decorator;

@ccclass('ColonyProgressView')
export class ColonyProgressView extends ColonyPopupView {
  private primaryActionFrame: SpriteFrame | null = null;
  private selectedTabFrame: SpriteFrame | null = null;
  private normalTabFrame: SpriteFrame | null = null;
  private listTitle = '';
  private collectionListKey: string | undefined;
  private readonly collectionScrollPositions = new Map<string, number>();
  private readonly renderedRows = new WeakMap<Node, ProgressRow>();

  @property(Node)
  public panel: Node | null = null;

  @property(VirtualScrollView)
  public list: VirtualScrollView | null = null;

  protected prepareOpen(): void {
    this.listTitle = '';
    this.collectionListKey = undefined;
    this.collectionScrollPositions.clear();
    this.observeViewportLayout(() => this.fitPanel());
  }

  public countsAsBusinessPopup(): boolean { return this._model?.page.layout !== 'gm'; }

  public render(): void {
    const panel = this.panel;
    if (!panel) throw new Error('Progress panel binding is missing');
    const secondaryAction = panel.getChildByName('Row1')!.getChildByName('Action')!.getComponent(Sprite)!;
    this.primaryActionFrame ??= secondaryAction.spriteFrame;
    const { page, feedback } = this._model;
    const list = this.list;
    if (!list) throw new Error('Progress list binding is missing');
    const collectionPageChanged = this.collectionListKey !== page.collectionListKey;
    if (collectionPageChanged && this.collectionListKey && list.content) {
      this.collectionScrollPositions.set(this.collectionListKey, list.content.position.y);
    }
    const selector = panel.getChildByName('GmLevelSelector');
    if (selector) selector.active = page.layout === 'gm';
    for (const name of ['Title', 'Summary', 'Close', 'Back']) panel.getChildByName(name)!.active = true;
    secondaryAction.spriteFrame = this.primaryActionFrame;
    const hasSummary = Boolean(page.summary);
    const hasTabs = Boolean(page.activeTab);
    const height = (hasSummary ? 410 : 350) + 640 + (hasTabs ? 158 : 0);
    panel.getComponent(UITransform)!.setContentSize(698, height);
    this.fitPanel();
    const place = (name: string, x: number, y: number): void => {
      panel.getChildByName(name)!.setPosition(x, y, 0);
    };
    const title = panel.getChildByName('Title')!;
    const titleLabel = title.getComponent(Label)!;
    title.getComponent(UITransform)!.setContentSize(350, 88);
    titleLabel.fontSize = 36;
    titleLabel.lineHeight = 44;
    titleLabel.overflow = Label.Overflow.CLAMP;
    titleLabel.string = page.title;
    place('Title', 0, height / 2 - 88);
    place('Close', 230, height / 2 - 88);
    place('Back', -230, height / 2 - 88);
    panel.getChildByName('Back')!.active = page.showBack !== false;
    const tabs = panel.getChildByName('Tabs')!;
    tabs.active = hasTabs;
    if (hasTabs) {
      tabs.setPosition(0, height / 2 - 200, 0);
      this.selectedTabFrame ??= tabs.getChildByName('TabMarket')!.getComponent(Sprite)!.spriteFrame;
      this.normalTabFrame ??= tabs.getChildByName('TabThemes')!.getComponent(Sprite)!.spriteFrame;
      for (const [name, section, label] of [['TabMarket', 'themes', '收集'], ['TabThemes', 'task-achievements', '成就'], ['TabDaily', 'daily', '每日']] as const) {
        const tab = tabs.getChildByName(name)!;
        const selected = page.activeTab === section;
        tab.setPosition(section === 'themes' ? -170 : section === 'daily' ? 170 : 0, 0, 0);
        tab.getComponent(UITransform)!.setContentSize(152, 88);
        tab.getComponent(Sprite)!.spriteFrame = selected ? this.selectedTabFrame : this.normalTabFrame;
        const text = tab.getChildByName('Text')!;
        text.getComponent(UITransform)!.setContentSize(140, 44);
        const heading = text.getComponent(Label)!;
        heading.string = label;
        heading.fontSize = 28;
        heading.lineHeight = 36;
        heading.isBold = selected;
        heading.color = selected ? new Color(71, 44, 60) : new Color(74, 48, 32);
        this.bind(tab, true, () => this.event.emit('action', `section:${section}`));
      }
    }
    place('Feedback', 0, -height / 2 + 86);
    panel.getChildByName('Feedback')!.active = Boolean(feedback);
    const summary = panel.getChildByName('Summary')!;
    summary.active = hasSummary;
    summary.getComponent(UITransform)!.setContentSize(600, 96);
    const summaryLabel = summary.getComponent(Label)!;
    summaryLabel.fontSize = 24;
    summaryLabel.lineHeight = 32;
    summaryLabel.overflow = Label.Overflow.CLAMP;
    summaryLabel.string = page.summary;
    const summaryTop = hasTabs ? 264 : 152;
    place('Summary', 0, height / 2 - summaryTop - 48);
    panel.getChildByName('Feedback')!.getComponent(Label)!.string = feedback;
    for (const name of ['Row0', 'Row1']) panel.getChildByName(name)!.active = false;
    const template = panel.getChildByName('Row0')!;
    // The object-detail projection identifies this page with this title suffix.
    const isObjectDetail = page.title.endsWith(' · 对象详情');
    list.node.getComponent(UITransform)!.setContentSize(560, page.layout === 'gm' ? 540 : 640);
    if (page.rows[0]) {
      this.renderRow(template, page.rows[0], isObjectDetail);
    }
    const listTop = hasSummary ? summaryTop + 120 : hasTabs ? 268 : 156;
    list.node.setPosition(0, height / 2 - listTop, 0);
    if (selector?.active) {
      selector.setPosition(0, height / 2 - 295, 0);
      list.node.setPosition(0, height / 2 - 355, 0);
    }
    list.renderItemFn = (card, index) => this.renderRow(card, page.rows[index]!, isObjectDetail);
    list.refreshList(page.rows.length);
    if (collectionPageChanged || this.listTitle !== page.title) {
      const position = page.collectionListKey && this.collectionScrollPositions.get(page.collectionListKey);
      if (typeof position === 'number') list.scrollToPosition(position, false);
      else list.scrollToTop(false);
    }
    this.collectionListKey = page.collectionListKey;
    this.listTitle = page.title;
    this.bind(panel.getChildByName('Close')!, true, () => this.event.emit('close'));
    this.bind(panel.getChildByName('Back')!, true, () => this.event.emit('action', 'back'));
  }

  private fitPanel(): void {
    const panel = this.panel!;
    const height = panel.getComponent(UITransform)!.height;
    const visibleHeight = view.getVisibleSize().height;
    const safeArea = sys.getSafeAreaRect(false);
    const safeTop = Math.min(visibleHeight, safeArea.y + safeArea.height);
    // Reserve space for wallet input and the profile line above tall business panels.
    const centeredMargin = (visibleHeight - height) / 2;
    const clearance = this.countsAsBusinessPopup() ? Math.max(0, 100 + visibleHeight - safeTop - centeredMargin) : 0;
    const bottomRoom = Math.max(0, centeredMargin - Math.max(0, safeArea.y) - 24);
    panel.setPosition(panel.position.x, -Math.min(clearance, bottomRoom), panel.position.z);
  }

  private renderRow(card: Node, row: ProgressRow, isObjectDetail: boolean): void {
    const revision = this.revision;
    this.renderedRows.set(card, row);
    card.getComponent(UITransform)!.setContentSize(500, 224);
    card.getComponent(Sprite)!.enabled = true;
    const title = card.getChildByName('Title')!;
    const detail = card.getChildByName('Detail')!;
    title.active = true;
    detail.active = true;
    const hasIcon = Boolean(row.itemId) || row.stage !== undefined;
    const left = hasIcon ? (isObjectDetail ? -122 : -145) : -226;
    const right = row.button ? 82 : 226;
    const center = (left + right) / 2;
    title.setPosition(center, 52, 0);
    detail.setPosition(center, -43, 0);
    title.getComponent(UITransform)!.setContentSize(right - left, 72);
    detail.getComponent(UITransform)!.setContentSize(right - left, 108);
    const heading = title.getComponent(Label)!;
    heading.fontSize = 28;
    heading.lineHeight = 36;
    heading.horizontalAlign = Label.HorizontalAlign.LEFT;
    heading.verticalAlign = Label.VerticalAlign.TOP;
    heading.overflow = Label.Overflow.CLAMP;
    heading.string = row.title;
    const body = detail.getComponent(Label)!;
    body.fontSize = 28;
    body.lineHeight = 36;
    body.horizontalAlign = Label.HorizontalAlign.LEFT;
    body.verticalAlign = Label.VerticalAlign.TOP;
    body.overflow = Label.Overflow.CLAMP;
    body.string = row.detail;
    const basket = card.getChildByName('Basket');
    if (basket) basket.active = false;
    const produceItems = row.basketItems?.filter(item => item.kind === 'produce');
    for (let i = 0; i < 4; i += 1) {
      const icon = card.getChildByName(`Produce${i}`);
      if (!icon) continue;
      const item = produceItems?.[i];
      icon.active = Boolean(item);
      if (!item) continue;
      icon.setPosition(-165 + i * 110, -42, 0);
      icon.getComponent(UITransform)!.setContentSize(48, 48);
      const sprite = icon.getComponent(Sprite)!;
      sprite.spriteFrame = null;
      sprite.grayscale = item.count === 0;
      const count = icon.getChildByName('Count')!.getComponent(Label)!;
      count.node.setPosition(0, -40, 0);
      count.fontSize = 24;
      count.lineHeight = 32;
      count.string = `${item.count}/${item.target}`;
      void mk.asset.get(`db://${item.iconPath}`, SpriteFrame, this.node)
        .then(frame => { if (revision === this.revision && this.isAvailable() && frame && icon.isValid && this.renderedRows.get(card) === row) sprite.spriteFrame = frame; })
        .catch(cause => { if (revision === this.revision && this.isAvailable()) console.error('Failed to load basket icon', cause); });
    }
    if (row.basketItems) {
      title.setPosition(-24, 69, 0);
      detail.setPosition(-24, 17, 0);
      title.getComponent(UITransform)!.setContentSize(212, 36);
      detail.getComponent(UITransform)!.setContentSize(212, 64);
      body.fontSize = 24;
      body.lineHeight = 32;
    }
    const produce = card.getChildByName('ProduceIcon');
    if (produce) {
      produce.setPosition(isObjectDetail || row.basketItems ? -182 : -205, row.basketItems ? 42 : -15, 0);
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
    const actionSprite = button.getComponent(Sprite)!;
    actionSprite.spriteFrame = this.primaryActionFrame;
    actionSprite.grayscale = !row.enabled;
    button.setPosition(166, row.basketItems ? 44 : 0, 0);
    button.getComponent(UITransform)!.setContentSize(120, 88);
    const actionText = button.getChildByName('Text')!;
    actionText.getComponent(UITransform)!.setContentSize(120, 72);
    const actionLabel = actionText.getComponent(Label)!;
    actionLabel.fontSize = 28;
    actionLabel.lineHeight = 36;
    actionLabel.overflow = Label.Overflow.CLAMP;
    actionLabel.string = row.button;
    actionLabel.color = new Color('#100C08');
    this.bind(button, row.enabled, () => {
      const action = row.action === 'gm:level' ? `${row.action}:${this.panel!.getChildByName('GmLevelSelector')!.getComponent(EditBox)!.string}` : row.action;
      this.event.emit('action', action);
    });
  }
}
