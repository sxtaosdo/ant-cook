import { _decorator, Color, Label, Node, Sprite, UITransform } from 'cc';
import { ColonyPopupView } from '../../progress/script/popupView';

const { ccclass, property } = _decorator;

/** Fixed cards/mask/art come from the dedicated Creator prefab; this view only projects data. */
@ccclass('ColonySpeedView')
export class ColonySpeedView extends ColonyPopupView {
  @property(Label) public titleLabel: Label | null = null;
  @property(Label) public summaryLabel: Label | null = null;
  @property(Label) public durationLabel: Label | null = null;
  @property(Label) public remainingLabel: Label | null = null;
  @property(Label) public offerDetailLabel: Label | null = null;
  @property(Label) public actionLabel: Label | null = null;
  @property(Label) public feedbackLabel: Label | null = null;
  @property(Node) public actionButton: Node | null = null;
  @property(Node) public dismissButton: Node | null = null;

  private actionPending = false;

  protected prepareOpen(): void { this.actionPending = false; }

  /** Mirrors the controller's pending command; reward and storage state stay with their owners. */
  public setActionPending(pending: boolean): void {
    this.actionPending = pending;
    if (this.isAvailable()) this.render();
  }

  public render(): void {
    const { page, feedback } = this._model;
    const offer = page.rows[0];
    const dismissLabel = this.dismissButton?.getComponentInChildren(Label);
    if (page.layout !== 'speed' || !page.speed || page.rows.length !== 1 || offer?.action !== 'ad-speed'
      || !this.titleLabel || !this.summaryLabel || !this.durationLabel || !this.remainingLabel
      || !this.offerDetailLabel || !this.actionLabel || !this.feedbackLabel || !this.actionButton || !this.dismissButton || !dismissLabel) {
      throw new Error('Speed popup binding is missing');
    }
    this.titleLabel.string = page.title;
    this.summaryLabel.string = page.summary;
    this.durationLabel.string = page.speed.durationText;
    this.remainingLabel.string = page.speed.remainingText;
    this.offerDetailLabel.string = offer.detail;
    this.actionLabel.string = this.actionPending ? '处理中' : offer.button;
    this.actionLabel.color = new Color('#FFF2CD');
    this.feedbackLabel.string = feedback;
    this.feedbackLabel.node.active = Boolean(feedback);
    const enabled = offer.enabled && !this.actionPending;
    this.dismissButton.getComponent(UITransform)!.height = 88;
    this.actionButton.getComponent(Sprite)!.color = new Color(enabled ? '#76A35C' : '#77818C');
    this.bind(this.actionButton, enabled, () => this.event.emit('action', offer.action));
    this.bind(this.dismissButton, !this.actionPending, () => this.event.emit('close'), pressed => {
      if (dismissLabel.isValid) dismissLabel.color = new Color(pressed ? '#FFDA78' : '#FFF2CD');
    });
    dismissLabel.string = this.actionPending ? '暂不可返回' : '返回';
    dismissLabel.color = new Color(this.actionPending ? '#D8DEE6' : '#FFF2CD');
  }
}
