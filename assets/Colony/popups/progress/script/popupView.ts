import { Button, Color, EventTouch, Node, Toggle } from 'cc';
import mk from 'mk';
import { ProgressModel } from './progressModel';
import { hideAntModal, showAntModal } from '../../../scripts/presentation/popupMotion';

/** Shared binding lifetime for Ant's projection-only MVC popups. */
export abstract class ColonyPopupView extends mk.MVCViewBase<ProgressModel> {
  private readonly boundNodes = new Set<Node>();
  private viewRoot: Node | null = null;
  protected revision = 0;

  public init(model?: ProgressModel): void {
    if (!model) throw new Error('Popup requires a model');
    this._model = model;
  }
  public open(): void {
    this.clearBindings();
    this.viewRoot = this.node;
    this.event.off('action');
    this.event.off('close');
    this.prepareOpen();
    this.render();
    if (this.animateModal) showAntModal(this.node, { sharedBackdrop: true, fullScreen: this.fullScreen });
  }
  protected get animateModal(): boolean { return true; }
  protected get fullScreen(): boolean { return false; }
  public animateExit(): Promise<void> { return this.animateModal && !this.fullScreen ? hideAntModal(this.node) : Promise.resolve(); }
  protected lateClose(): Promise<void> { return this.animateExit(); }
  protected prepareOpen(): void {}
  public isAvailable(): boolean { return this.valid && !!this.viewRoot?.isValid && this.viewRoot.activeInHierarchy; }
  public abstract render(): void;

  protected bind(node: Node, enabled: boolean, action: () => void): void {
    const button = node.getComponent(Button)!;
    button.disabledColor = new Color(224, 203, 171);
    button.interactable = enabled;
    this.bindGesture(node, Button.EventType.CLICK, accepted => { if (enabled && accepted) action(); });
  }
  protected bindToggle(toggle: Toggle, checked: boolean, enabled: boolean, action: () => void): void {
    toggle.setIsCheckedWithoutNotify(checked);
    toggle.interactable = enabled;
    this.bindGesture(toggle.node, Toggle.EventType.TOGGLE, accepted => {
      const changed = toggle.isChecked !== checked;
      // An ignored, failed or asynchronous command must not leave the recycled control out of sync with its model.
      toggle.setIsCheckedWithoutNotify(checked);
      if (changed && enabled && accepted) action();
    });
  }
  private bindGesture(node: Node, eventType: string, dispatch: (accepted: boolean) => void): void {
    this.boundNodes.add(node);
    node.targetOff(this);
    let dragged = false;
    node.on(Node.EventType.TOUCH_START, () => { dragged = false; }, this);
    node.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => {
      const start = event.getStartLocation(), current = event.getLocation();
      if (Math.hypot(current.x - start.x, current.y - start.y) > 10) dragged = true;
    }, this);
    node.on(eventType, () => dispatch(!dragged && this.isAvailable() && node.activeInHierarchy), this);
  }
  protected unbind(node: Node): void {
    if (node.isValid) node.targetOff(this);
    this.boundNodes.delete(node);
  }
  private clearBindings(): void {
    // MK awaits parent hooks; Cocos may destruct fields before a child hook resumes.
    const nodes = this.boundNodes;
    if (!nodes) return;
    this.revision++;
    this.viewRoot = null;
    for (const node of nodes) if (node.isValid) node.targetOff(this);
    nodes.clear();
  }
  public close(): void { this.clearBindings(); }
  public suspend(): void { this.clearBindings(); if (this.node?.isValid) this.node.active = false; }
  protected onDisable(): void { this.clearBindings(); }
  protected onDestroy(): void { this.clearBindings(); }
}
