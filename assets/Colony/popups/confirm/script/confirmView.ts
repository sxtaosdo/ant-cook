import { _decorator, Color, Label, Node, UITransform } from 'cc';
import { ColonyPopupView } from '../../progress/script/popupView';
import { MARKET_CREAM, MARKET_INK, skinMarketClose, skinMarketDialog, skinMarketNode, skinMarketNotice } from '../../../scripts/presentation/marketSkin';

const { ccclass, property } = _decorator;

@ccclass('ColonyConfirmView')
export class ColonyConfirmView extends ColonyPopupView {
  @property(Node) public panel: Node | null = null;
  @property(Label) public titleLabel: Label | null = null;
  @property(Label) public headingLabel: Label | null = null;
  @property(Label) public detailLabel: Label | null = null;
  @property(Label) public noticeLabel: Label | null = null;
  @property(Node) public closeButton: Node | null = null;
  @property(Node) public confirmButton: Node | null = null;
  @property(Node) public cancelButton: Node | null = null;
  @property(Label) public confirmLabel: Label | null = null;
  @property(Label) public cancelLabel: Label | null = null;

  public render(): void {
    const { page, feedback } = this._model;
    const [confirm, cancel] = page.rows;
    if (page.layout !== 'confirm' || !confirm || !cancel || !this.panel || !this.titleLabel || !this.headingLabel
      || !this.detailLabel || !this.noticeLabel || !this.closeButton || !this.confirmButton || !this.cancelButton
      || !this.confirmLabel || !this.cancelLabel) throw new Error('Confirmation popup binding is missing');
    const size = this.panel.getComponent(UITransform)!;
    skinMarketDialog(this.panel);
    skinMarketClose(this.closeButton, size.width, size.height);
    skinMarketNode(this.confirmButton, 'primary', 19);
    skinMarketNode(this.cancelButton, 'secondary', 19);
    this.titleLabel.color = this.headingLabel.color = this.detailLabel.color = this.cancelLabel.color = new Color(MARKET_INK);
    this.confirmLabel.color = new Color(MARKET_CREAM);
    this.titleLabel.string = page.title;
    this.headingLabel.string = confirm.title;
    this.detailLabel.string = confirm.detail;
    this.noticeLabel.node.active = Boolean(feedback);
    this.noticeLabel.string = feedback;
    skinMarketNotice(this.noticeLabel, 530, 52);
    this.confirmLabel.string = confirm.button;
    this.cancelLabel.string = cancel.button;
    this.bind(this.closeButton, true, () => this.event.emit('close'));
    this.bind(this.confirmButton, confirm.enabled, () => this.event.emit('action', confirm.action));
    this.bind(this.cancelButton, cancel.enabled, () => this.event.emit('action', cancel.action));
  }
}
