import { _decorator, Button, Color, Label, Node, UITransform, view } from 'cc';
import mk from 'mk';
import { hideAntModal, showAntModal } from '../../../scripts/presentation/popupMotion';
import { ToolModel } from './toolModel';
import { ToolPanelHeader, TOOL_ACTION_Y, TOOL_PANEL_WIDTH, layoutToolLabel } from './toolPanelHeader';
import { fitMarketDialog, MARKET_CREAM, MARKET_INK, skinMarketClose, skinMarketDialog, skinMarketNode } from '../../../scripts/presentation/marketSkin';

const { ccclass, property } = _decorator;
const OPTION_HEIGHT = 77;
const OPTION_PITCH = 91;

@ccclass('ColonyToolView')
export class ColonyToolView extends mk.MVCViewBase<ToolModel> {
  private readonly boundNodes = new Set<Node>();
  private viewRoot: Node | null = null;
  private header: ToolPanelHeader | null = null;
  @property(Node)
  public panel: Node | null = null;

  public init(model?: ToolModel): void {
    if (!model) throw new Error('Tool popup requires a model');
    this._model = model;
  }

  public open(): void {
    this.clearBindings();
    this.viewRoot = this.node;
    this.event.off('action');
    this.event.off('close');
    this.node.getChildByName('Mask')?.setSiblingIndex(0);
    this.render();
    showAntModal(this.node, { sharedBackdrop: true });
  }

  public isAvailable(): boolean { return this.valid && !!this.viewRoot?.isValid && this.viewRoot.activeInHierarchy; }

  public render(): void {
    const panel = this.panel ?? this.node.getChildByName('Panel');
    const { page, feedback } = this._model;
    if (!panel || !page.tool) throw new Error('Tool panel binding is missing');
    const actionCount = Math.min(4, page.rows.length);
    const actionY = feedback || page.tool.status ? TOOL_ACTION_Y : TOOL_ACTION_Y - 57;
    const height = actionCount ? actionY + 65 + OPTION_PITCH * (Math.ceil(actionCount / 2) - 1) : 472;
    panel.getComponent(UITransform)!.setContentSize(TOOL_PANEL_WIDTH, height);
    for (const name of ['Title', 'Icon', 'Description', 'Status']) panel.getChildByName(name)!.active = false;
    skinMarketDialog(panel);
    this.header ??= new ToolPanelHeader(panel);
    this.header.show(page.title, page.tool, height, this.node, feedback);
    skinMarketClose(panel.getChildByName('Close'), TOOL_PANEL_WIDTH, height);
    fitMarketDialog(panel);
    for (let index = 0; index < 4; index += 1) {
      const option = panel.getChildByName(`Option${index}`)!;
      const row = page.rows[index];
      option.active = Boolean(row);
      if (!row) continue;
      const solo = index === actionCount - 1 && index % 2 === 0;
      const width = solo ? 286 : 254;
      option.setPosition(solo ? 0 : index % 2 === 0 ? -137 : 137, height / 2 - actionY - Math.floor(index / 2) * OPTION_PITCH, 0);
      option.getComponent(UITransform)!.setContentSize(width, OPTION_HEIGHT);
      const label = option.getComponentInChildren(Label)!;
      layoutToolLabel(label, row.button, width - 18, 35, 26, row.detail ? 13 : 0, true);
      label.color = new Color(row.enabled ? MARKET_CREAM : MARKET_INK);
      let hint = option.getChildByName('OfferDetail');
      if (!hint && row.detail) {
        hint = new Node('OfferDetail'); hint.layer = option.layer; hint.parent = option;
        hint.addComponent(UITransform); hint.addComponent(Label);
      }
      if (hint) {
        hint.active = Boolean(row.detail);
        layoutToolLabel(hint.getComponent(Label)!, row.detail, width - 18, 31, 21, -16);
        hint.getComponent(Label)!.color = new Color(row.enabled ? '#DBE9C9' : '#775B47');
      }
      skinMarketNode(option, row.enabled ? 'primary' : 'secondary', 21);
      this.bind(option, row.enabled, () => this.event.emit('action', row.action));
    }
    this.bind(panel.getChildByName('Close')!, true, () => this.event.emit('close'));
  }

  private bind(node: Node, enabled: boolean, action: () => void): void {
    this.boundNodes.add(node);
    node.targetOff(this);
    node.getComponent(Button)!.interactable = enabled;
    node.on(Button.EventType.CLICK, () => { if (this.isAvailable() && node.activeInHierarchy) action(); }, this);
  }
  /** Cleanup keeps ownership; this button only retries cleanup, never gameplay. */
  public showCleanupRetry(retry: () => Promise<void>): boolean {
    const root = this.node, panel = this.panel ?? root?.getChildByName('Panel');
    if (!root?.isValid || !root.activeInHierarchy || !panel) return false;
    this.clearBindings();
    this.header?.showStatus('关闭未完成 · 点击右上角重试关闭');
    for (let index = 0; index < 4; index++) panel.getChildByName(`Option${index}`)!.active = false;
    const close = panel.getChildByName('Close')!;
    close.getComponent(Button)!.interactable = true;
    this.boundNodes.add(close);
    let running = false;
    close.on(Button.EventType.CLICK, () => {
      if (running || !root.isValid || !root.activeInHierarchy) return;
      running = true;
      void retry().catch(() => { if (root.isValid) this.header?.showStatus('关闭仍未完成 · 点击右上角重试'); })
        .finally(() => { running = false; });
    }, this);
    return true;
  }
  private clearBindings(): void {
    this.viewRoot = null;
    for (const node of this.boundNodes) if (node.isValid) node.targetOff(this);
    this.boundNodes.clear();
  }
  public close(): void { this.clearBindings(); }
  protected lateClose(): Promise<void> { return hideAntModal(this.node); }
  private readonly fit = (): void => {
    if (this.node?.activeInHierarchy) fitMarketDialog(this.panel ?? this.node.getChildByName('Panel'));
  };
  protected onLoad(): void { view.on('canvas-resize', this.fit, this); }
  protected onDisable(): void { this.clearBindings(); }
  protected onDestroy(): void { view.off('canvas-resize', this.fit, this); this.clearBindings(); }
}
