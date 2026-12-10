import { _decorator, Color, Label, Node, UITransform, view } from 'cc';
import { ColonyPopupView } from '../../progress/script/popupView';
import { ToolPanelHeader, TOOL_ACTION_Y, TOOL_PANEL_WIDTH } from '../../tool/script/toolPanelHeader';
import { fitMarketDialog, MARKET_CREAM, MARKET_INK, marketType, skinMarketClose, skinMarketDialog, skinMarketNode, skinMarketNotice } from '../../../scripts/presentation/marketSkin';

const TOOL_CONFIRM_HEIGHT = 569;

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
  private toolHeader: ToolPanelHeader | null = null;
  private restoreConfirmSize: (() => void) | null = null;

  private readonly fit = (): void => {
    if (this.node?.activeInHierarchy && this.restoreConfirmSize) fitMarketDialog(this.panel);
  };

  protected onLoad(): void { view.on('canvas-resize', this.fit, this); }
  protected onDestroy(): void { view.off('canvas-resize', this.fit, this); super.onDestroy(); }

  public render(): void {
    const { page, feedback } = this._model;
    const [confirm, cancel] = page.rows;
    if (page.layout !== 'confirm' || !confirm || (!page.tool && !cancel) || !this.panel || !this.titleLabel || !this.headingLabel
      || !this.detailLabel || !this.noticeLabel || !this.closeButton || !this.confirmButton || !this.cancelButton
      || !this.confirmLabel || !this.cancelLabel) throw new Error('Confirmation popup binding is missing');
    const panel = this.panel, primary = this.confirmButton, secondary = this.cancelButton;
    const size = panel.getComponent(UITransform)!;
    secondary.active = !page.tool;
    for (const label of [this.titleLabel, this.headingLabel, this.detailLabel]) label.node.active = !page.tool;
    this.noticeLabel.node.active = !page.tool && Boolean(feedback);
    skinMarketNotice(this.noticeLabel, 530, 52);
    if (page.tool) {
      if (!this.restoreConfirmSize) {
        const box = size.contentSize.clone(), pos = panel.position.clone(), scale = panel.scale.clone();
        const primaryPos = primary.position.clone(), secondaryPos = secondary.position.clone();
        this.restoreConfirmSize = () => {
          size.setContentSize(box); panel.setPosition(pos); panel.setScale(scale);
          primary.setPosition(primaryPos); secondary.setPosition(secondaryPos);
        };
      }
      size.setContentSize(TOOL_PANEL_WIDTH, TOOL_CONFIRM_HEIGHT);
      this.toolHeader ??= new ToolPanelHeader(panel);
      this.toolHeader.show(page.title, page.tool, TOOL_CONFIRM_HEIGHT, this.node, feedback);
      const actionY = feedback || page.tool.status ? TOOL_ACTION_Y : TOOL_ACTION_Y - 57;
      primary.setPosition(0, TOOL_CONFIRM_HEIGHT / 2 - actionY, 0);
      fitMarketDialog(panel);
    } else {
      this.restoreConfirmSize?.(); this.restoreConfirmSize = null;
      this.toolHeader?.hide();
      this.titleLabel.color = this.headingLabel.color = this.detailLabel.color = new Color(MARKET_INK);
      marketType(this.titleLabel, 'page');
      marketType(this.headingLabel, 'section');
      marketType(this.detailLabel, 'body');
      this.titleLabel.string = page.title;
      this.headingLabel.string = confirm.title;
      this.detailLabel.string = confirm.detail;
      this.noticeLabel.string = feedback;
    }
    skinMarketDialog(panel);
    skinMarketClose(this.closeButton, size.width, size.height);
    const primaryStyled = !page.tool || confirm.enabled;
    skinMarketNode(primary, primaryStyled ? 'primary' : 'secondary', 19);
    skinMarketNode(secondary, 'secondary', 19);
    this.cancelLabel.color = new Color(MARKET_INK);
    this.confirmLabel.color = new Color(primaryStyled ? MARKET_CREAM : MARKET_INK);
    this.confirmLabel.string = confirm.button;
    marketType(this.confirmLabel, 'button'); marketType(this.cancelLabel, 'button');
    this.cancelLabel.string = !page.tool && cancel ? cancel.button : '';
    this.bind(this.closeButton, true, () => this.event.emit('close'));
    this.bind(this.confirmButton, confirm.enabled, () => this.event.emit('action', confirm.action));
    this.bind(this.cancelButton, !page.tool && Boolean(cancel?.enabled), () => { if (cancel) this.event.emit('action', cancel.action); });
  }
}
