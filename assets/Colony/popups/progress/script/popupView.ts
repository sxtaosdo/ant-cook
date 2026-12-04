import { Button, Color, EventTouch, Node, UITransform } from 'cc';
import mk from 'mk';
import { ProgressModel } from './progressModel';

type PopupTouch = { phase: 'idle' | 'pressed' | 'blocked' };

/** Shared binding lifetime for Ant's projection-only MVC popups. */
export abstract class ColonyPopupView extends mk.MVCViewBase<ProgressModel> {
  private readonly boundNodes = new Set<Node>();
  private readonly touches = new WeakMap<Node, PopupTouch>();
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
  }
  protected prepareOpen(): void {}
  public isAvailable(): boolean { return this.valid && !!this.viewRoot?.isValid && this.viewRoot.activeInHierarchy; }
  public abstract render(): void;

  protected bind(node: Node, enabled: boolean, action: () => void): void {
    this.boundNodes.add(node);
    node.targetOff(this);
    const button = node.getComponent(Button)!;
    button.disabledColor = new Color(224, 203, 171);
    button.interactable = enabled;
    const previous = this.touches.get(node);
    // A virtual list can assign a different row before the old touch ends.
    const touch: PopupTouch = { phase: previous && previous.phase !== 'idle' ? 'blocked' : 'idle' };
    this.touches.set(node, touch);
    node.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
      touch.phase = event && event.getAllTouches().length > 1 ? 'blocked' : 'pressed';
    }, this);
    node.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => {
      if (touch.phase !== 'pressed') return;
      const start = event.getStartLocation(), current = event.getLocation();
      const bounds = node.getComponent(UITransform)!;
      // Button can report CLICK after leaving and re-entering its hit area.
      if (!bounds.hitTest(current, event.windowId) || Math.hypot(current.x - start.x, current.y - start.y) > 10) {
        touch.phase = 'blocked';
      }
    }, this);
    node.on(Button.EventType.CLICK, () => {
      if (!this.isAvailable() || touch.phase === 'blocked' || this.touches.get(node) !== touch) return;
      touch.phase = 'idle';
      if (button.interactable && node.activeInHierarchy) action();
    }, this);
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
