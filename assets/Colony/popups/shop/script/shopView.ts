import { _decorator, Label, Node, UITransform, view } from 'cc';
import { ColonyPopupView } from '../../progress/script/popupView';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';
import { ColonyShopRow } from './shopRow';
import { MARKET_HEADER_CLEARANCE, skinMarketBack, skinMarketClose } from '../../../scripts/presentation/marketSkin';
import { marketViewport } from '../../../scripts/presentation/marketWallet';
const { ccclass, property } = _decorator;

@ccclass('ColonyShopView')
export class ColonyShopView extends ColonyPopupView {
  @property(Label) public titleLabel: Label | null = null;
  @property(Label) public summaryLabel: Label | null = null;
  @property(Label) public feedbackLabel: Label | null = null;
  @property(Node) public closeButton: Node | null = null;
  @property(Node) public backButton: Node | null = null;
  @property(VirtualScrollView) public list: VirtualScrollView | null = null;
  private listTitle = '';

  protected override get fullScreen(): boolean { return true; }
  protected prepareOpen(): void {
    this.listTitle = '';
    this.list?.captureChildButtonDrags();
    this.detachLayout();
    view.on('canvas-resize', this.resize, this);
    view.on('design-resolution-changed', this.resize, this);
  }

  private detachLayout(): void {
    view.off('canvas-resize', this.resize, this);
    view.off('design-resolution-changed', this.resize, this);
  }

  public override close(): void { this.detachLayout(); super.close(); }
  protected override onDisable(): void { this.detachLayout(); super.onDisable(); }
  protected override onDestroy(): void { this.detachLayout(); super.onDestroy(); }

  private readonly resize = (): void => {
    if (!this.isAvailable() || !this.list || !this.closeButton || !this.backButton || !this.summaryLabel || !this.feedbackLabel) return;
    const panel = this.node.getChildByName('Panel')!;
    const { width, height, left, right, top, bottom } = marketViewport();
    if (!(width > 0 && height > 0 && right > left && top > bottom)) return;
    const size = (node: Node, w: number, h: number): void => { node.getComponent(UITransform)!.setContentSize(w, h); };
    const x = (left + right) / 2;
    const chrome = Math.min(1, (right - left) / 750, (top - bottom) / 1300);
    const start = top - MARKET_HEADER_CLEARANCE;
    // The patterned Panel covers the complete viewport; only controls obey its safe-area insets.
    size(panel, width, height);
    const canopy = panel.getChildByName('ShopCanopy')!;
    canopy.setPosition(0, start - 66 * chrome, 0);
    size(canopy, width, 132 * chrome);
    const sign = panel.getChildByName('ShopWoodSign')!;
    const titleY = start - 186 * chrome;
    sign.setPosition(x, titleY, 0);
    sign.setScale(chrome, chrome, 1);
    skinMarketClose(this.closeButton, right - left, height);
    skinMarketBack(this.backButton, right - left, height);
    this.closeButton.setPosition(right - 55 * chrome, titleY, 0);
    this.backButton.setPosition(left + 55 * chrome, titleY, 0);
    this.summaryLabel.node.setPosition(x, start - 267 * chrome, 0);
    size(this.summaryLabel.node, Math.min(660, right - left - 28), 46 * chrome);
    const listTop = start - 301 * chrome;
    const inset = this.feedbackLabel.node.active ? 76 * chrome : 22 * chrome;
    const list = this.list.node;
    list.setPosition(x, listTop, 0);
    size(list, Math.min(700, right - left), Math.max(1, listTop - bottom - inset));
    this.feedbackLabel.node.setPosition(x, bottom + 40 * chrome, 0);
    this.list.refreshList(this._model.page.rows.length);
  };
  public render(): void {
    const { page, feedback } = this._model;
    if (page.layout !== 'shop' || !this.titleLabel || !this.summaryLabel || !this.feedbackLabel || !this.closeButton || !this.backButton || !this.list) {
      throw new Error('Shop popup binding is missing');
    }
    this.titleLabel.string = page.title; this.summaryLabel.string = page.summary;
    this.summaryLabel.node.active = Boolean(page.summary);
    this.feedbackLabel.node.active = Boolean(feedback); this.feedbackLabel.string = feedback;
    this.backButton.active = page.showBack !== false;
    this.bind(this.closeButton, true, () => this.event.emit('close'));
    this.bind(this.backButton, true, () => this.event.emit('action', 'back'));
    const revision = this.revision, rows = page.rows;
    this.list.renderItemFn = (node, index) => {
      if (revision !== this.revision || !this.isAvailable()) return;
      const card = node.getComponent(ColonyShopRow), row = rows[index];
      if (!card || !row) throw new Error('Shop list row is missing');
      card.render(row);
      this.bind(card.actionButton!, row.enabled, () => {
        if (!this.list?.didDragOnChildButton()) this.event.emit('action', row.action);
      });
    };
    this.resize();
    if (this.listTitle !== page.title) this.list.scrollToTop(false);
    this.listTitle = page.title;
  }
}
