import { _decorator, Color, Label, Node, UITransform } from 'cc';
import { ColonyPopupView } from '../../progress/script/popupView';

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
    this.titleLabel.string = page.title;
    this.headingLabel.string = confirm.title;
    this.detailLabel.string = confirm.detail;
    this.noticeLabel.node.active = Boolean(feedback);
    this.noticeLabel.string = feedback;
    this.confirmLabel.string = confirm.button;
    this.confirmLabel.color = new Color(confirm.enabled ? '#FFF7E5' : '#352217');
    this.cancelLabel.string = cancel.button;
    const measure = (label: Label, font: number, lineHeight: number): number => {
      label.fontSize = font;
      label.lineHeight = lineHeight;
      label.enableWrapText = true;
      label.overflow = Label.Overflow.RESIZE_HEIGHT;
      const bounds = label.node.getComponent(UITransform)!;
      bounds.width = 496;
      label.updateRenderData(true);
      return Math.max(lineHeight, bounds.height);
    };
    const detailHeight = measure(this.detailLabel, 28, 36);
    const feedbackHeight = feedback ? measure(this.noticeLabel, 24, 32) : 0;
    const feedbackGap = feedbackHeight ? 20 : 0;
    // Reserve the wrapped text, a 24 DU action gap, and 56 DU below the action row.
    const panelHeight = Math.max(560, 394 + detailHeight + feedbackGap + feedbackHeight);
    const top = panelHeight / 2;
    const detailTop = top - 226;
    this.panel.getComponent(UITransform)!.height = panelHeight;
    this.titleLabel.node.setPosition(0, top - 140);
    this.headingLabel.node.setPosition(0, top - 200);
    this.closeButton.setPosition(this.closeButton.position.x, top - 75);
    this.detailLabel.node.setPosition(0, detailTop - detailHeight / 2);
    if (feedbackHeight) this.noticeLabel.node.setPosition(0, detailTop - detailHeight - feedbackGap - feedbackHeight / 2);
    for (const button of [this.confirmButton, this.cancelButton]) {
      const transform = button.getComponent(UITransform)!;
      transform.setContentSize(transform.width, 88);
      button.setPosition(button.position.x, -top + 100, button.position.z);
    }
    this.bind(this.closeButton, true, () => this.event.emit('close'));
    this.bind(this.confirmButton, confirm.enabled, () => this.event.emit('action', confirm.action));
    this.bind(this.cancelButton, cancel.enabled, () => this.event.emit('action', cancel.action));
  }
}
