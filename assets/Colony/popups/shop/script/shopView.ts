import { _decorator, Button, Label, Node, UITransform } from 'cc';
import { ColonyPopupView } from '../../progress/script/popupView';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';
import { ColonyShopRow } from './shopRow';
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

  protected prepareOpen(): void { this.listTitle = ''; }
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
      const action = card.actionButton!;
      // Scale only the label so an edge press stays inside the original hit area.
      action.getComponent(Button)!.target = card.actionLabel!.node;
      const bounds = action.getComponent(UITransform);
      if (bounds) {
        bounds.height = 88;
        action.setPosition(85, -73);
        const labels = [
          { label: card.nameLabel, y: 99, fontSize: 28, lineHeight: 36 },
          { label: card.quantityLabel, y: 55, fontSize: 24, lineHeight: 32 },
          { label: card.statusLabel, y: 13, fontSize: 24, lineHeight: 32 },
        ];
        for (const { label, y, fontSize, lineHeight } of labels) {
          if (!label) continue;
          label.node.setPosition(85, y);
          label.node.getComponent(UITransform)!.setContentSize(340, lineHeight);
          label.fontSize = fontSize;
          label.lineHeight = lineHeight;
          label.overflow = Label.Overflow.CLAMP;
        }
        if (card.actionLabel) {
          card.actionLabel.fontSize = 28;
          card.actionLabel.lineHeight = 36;
        }
      }
      this.bind(action, row.enabled, () => this.event.emit('action', row.action));
    };
    this.list.refreshList(page.rows.length);
    if (this.listTitle !== page.title) this.list.scrollToTop(false);
    this.listTitle = page.title;
  }
}
