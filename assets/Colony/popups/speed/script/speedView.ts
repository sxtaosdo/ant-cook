import { _decorator, Color, Label, Node, UITransform } from 'cc';
import { ColonyPopupView } from '../../progress/script/popupView';
import { RollingNumber } from '../../../scripts/presentation/rollingNumber';
import { fitMarketDialog, MARKET_CREAM, MARKET_INK, marketType, skinMarketClose, skinMarketDialog, skinMarketNode, skinMarketNotice } from '../../../scripts/presentation/marketSkin';

const { ccclass, property } = _decorator;

/** Dedicated offer cards sit inside the common dialog chrome. */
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

  protected prepareOpen(): void {
    this.actionPending = false;
    const panel = this.dismissButton?.parent;
    const size = panel?.getComponent(UITransform);
    if (!panel || !size) return;
    size.setContentSize(680, 860);
    const title = panel.getChildByName('SpeedTitlePlaque');
    if (title) {
      title.setPosition(0, 330, 0);
      skinMarketNode(title, 'paper', 20, 475, 84);
    }
    skinMarketNode(panel.getChildByName('SpeedDailyInfoCard'), 'secondary', 22);
    skinMarketNode(panel.getChildByName('SpeedBalanceCard'), 'secondary', 22);
    skinMarketNode(panel.getChildByName('SpeedFreeAdCard'), 'paper', 22);
    skinMarketDialog(panel);
    fitMarketDialog(panel);
    skinMarketClose(this.dismissButton, size.width, size.height);
  }

  /** Mirrors the controller's pending command; reward and storage state stay with their owners. */
  public setActionPending(pending: boolean): void {
    this.actionPending = pending;
    if (this.isAvailable()) this.render();
  }

  public render(): void {
    const { page, feedback } = this._model;
    const offer = page.rows[0];
    if (page.layout !== 'speed' || !page.speed || page.rows.length !== 1 || offer?.action !== 'ad-speed'
      || !this.titleLabel || !this.summaryLabel || !this.durationLabel || !this.remainingLabel
      || !this.offerDetailLabel || !this.actionLabel || !this.feedbackLabel || !this.actionButton || !this.dismissButton) {
      throw new Error('Speed popup binding is missing');
    }
    for (const label of [this.titleLabel, this.summaryLabel, this.durationLabel, this.remainingLabel, this.offerDetailLabel]) label.color = new Color(MARKET_INK);
    marketType(this.titleLabel, 'page'); marketType(this.summaryLabel, 'body');
    marketType(this.durationLabel, 'section'); marketType(this.offerDetailLabel, 'body');
    marketType(this.actionLabel, 'button');
    this.titleLabel.string = page.title;
    this.summaryLabel.string = page.summary;
    this.durationLabel.string = page.speed.durationText;
    RollingNumber.write(this.remainingLabel, page.speed.remainingSeconds, { format: () => page.speed!.remainingText });
    this.offerDetailLabel.string = offer.detail;
    this.actionLabel.string = this.actionPending ? '处理中' : offer.button;
    const enabled = offer.enabled && !this.actionPending;
    skinMarketNode(this.actionButton, enabled ? 'primary' : 'secondary', 19);
    this.actionLabel.color = new Color(enabled ? MARKET_CREAM : MARKET_INK);
    this.feedbackLabel.string = feedback;
    this.feedbackLabel.node.active = Boolean(feedback);
    skinMarketNotice(this.feedbackLabel, 586, 64);
    this.bind(this.actionButton, enabled, () => this.event.emit('action', offer.action));
    this.bind(this.dismissButton, !this.actionPending, () => this.event.emit('close'));
  }
}
