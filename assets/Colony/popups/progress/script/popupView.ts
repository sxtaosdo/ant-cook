import { BlockInputEvents, Button, Color, Director, director, EventTouch, Input, input, Node, Sprite, UITransform, view } from 'cc';
import mk from 'mk';
import { ProgressModel } from './progressModel';

const popupTouchSources = new WeakMap<Node, readonly Node[]>();

/** Register input targets outside the modal that already handle their own touches. */
export function registerPopupTouchSources(owner: Node, sources: readonly Node[]): () => void {
  popupTouchSources.set(owner, sources);
  return () => {
    if (popupTouchSources.get(owner) === sources) popupTouchSources.delete(owner);
  };
}

/** Observe touches in the modal, its wallet controls, and unclaimed global input. */
export function observePopupMultiTouch(root: Node, owner: object, cancel: () => void, activeBoundaries: readonly Node[] = []): () => void {
  let boundary: Node | null = null;
  let sources: readonly Node[] = [];
  for (let node: Node | null = root; node; node = node.parent) {
    if (node.getComponent(BlockInputEvents)?.enabledInHierarchy) boundary = node;
    sources = popupTouchSources.get(node) ?? sources;
  }
  const onStart = (event: EventTouch): void => {
    if (event.getAllTouches().length > 1) cancel();
  };
  const targets = new Set([...sources, ...activeBoundaries]);
  if (boundary) targets.add(boundary);
  for (const target of targets) {
    if (target.isValid) target.on(Node.EventType.TOUCH_START, onStart, owner, true);
  }
  input.on(Input.EventType.TOUCH_START, onStart, owner);
  return () => {
    for (const target of targets) {
      if (target.isValid) target.off(Node.EventType.TOUCH_START, onStart, owner, true);
    }
    input.off(Input.EventType.TOUCH_START, onStart, owner);
  };
}

export function resetPopupPress(button: Button): void {
  if (!button.isValid || !button.interactable) return;
  button.interactable = false;
  button.interactable = true;
}

/** Shared binding lifetime for Ant's projection-only MVC popups. */
export abstract class ColonyPopupView extends mk.MVCViewBase<ProgressModel> {
  private readonly bindings = new Map<Node, symbol>();
  private activeTouch: { node: Node; button: Button; id: number; restoreFeedback?: () => void } | null = null;
  private readonly tintFeedback = new WeakSet<Button>();
  private stopTouchObservation: (() => void) | null = null;
  private stopViewportObservation: (() => void) | null = null;
  private viewRoot: Node | null = null;
  protected revision = 0;

  public init(model?: ProgressModel): void {
    if (!model) throw new Error('Popup requires a model');
    this._model = model;
  }
  public open(): void {
    this.clearBindings();
    this.viewRoot = this.node;
    this.stopTouchObservation = observePopupMultiTouch(this.node, this, () => this.cancelTouch());
    this.event.off('action');
    this.event.off('close');
    this.prepareOpen();
    this.render();
  }
  protected prepareOpen(): void {}
  protected observeViewportLayout(layout: () => void): void {
    const apply = (): void => {
      if (this.isAvailable()) layout();
    };
    const resize = (): void => {
      this.cancelTouch();
      // The viewport event can precede the Canvas and Widget updates.
      director.off(Director.EVENT_BEFORE_DRAW, apply, this);
      director.once(Director.EVENT_BEFORE_DRAW, apply, this);
    };
    view.on('canvas-resize', resize, this);
    this.stopViewportObservation = () => {
      view.off('canvas-resize', resize, this);
      director.off(Director.EVENT_BEFORE_DRAW, apply, this);
    };
  }
  public isAvailable(): boolean { return this.valid && !!this.viewRoot?.isValid && this.viewRoot.activeInHierarchy; }
  public abstract render(): void;

  protected bind(node: Node, enabled: boolean, action: () => void, showPressed?: (pressed: boolean) => void): void {
    // A virtual list can reassign this node while a finger still owns its old row.
    if (this.activeTouch?.node === node) this.cancelTouch();
    const binding = Symbol();
    this.bindings.set(node, binding);
    node.targetOff(this);
    const button = node.getComponent(Button)!;
    const bounds = node.getComponent(UITransform)!;
    if (button.transition !== undefined && button.transition === Button.Transition.SCALE && button.target === node) {
      const icon = node.getChildByName('Icon');
      if (!node.getComponent(Sprite) && icon?.getComponent(Sprite)) {
        button.target = icon;
      } else {
        button.transition = Button.Transition.NONE;
        this.tintFeedback.add(button);
      }
    }
    button.disabledColor = new Color(224, 203, 171);
    button.interactable = enabled;
    const isCurrent = (): boolean => this.bindings.get(node) === binding;
    const available = (): boolean => isCurrent() && this.isAvailable()
      && button.interactable && node.activeInHierarchy;
    const matchesTouch = (event: EventTouch): boolean =>
      isCurrent() && this.activeTouch?.node === node && this.activeTouch.id === event.getID();
    const canActivate = (event: EventTouch): boolean => {
      const start = event.getStartLocation();
      const current = event.getLocation();
      return available() && bounds.hitTest(current, event.windowId)
        && Math.hypot(current.x - start.x, current.y - start.y) <= 10;
    };
    node.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
      if (!isCurrent()) return;
      this.cancelTouch();
      const id = event.getID();
      if (id !== null && event.getAllTouches().length === 1 && canActivate(event)) {
        const sprite = this.tintFeedback.has(button) ? node.getComponent(Sprite) : null;
        let restoreFeedback: (() => void) | undefined;
        if (showPressed) {
          showPressed(true);
          restoreFeedback = () => showPressed(false);
        } else if (sprite) {
          // Tint only the existing background so the hit box and label stay fixed.
          const normal = sprite.color.clone();
          const pressed = new Color(normal.r * 0.88, normal.g * 0.85, normal.b * 0.82, normal.a);
          sprite.color = pressed;
          restoreFeedback = () => {
            // A model refresh can already have painted a new selected or disabled state.
            if (sprite.isValid && sprite.color.equals(pressed)) sprite.color = normal;
          };
        }
        this.activeTouch = { node, button, id, restoreFeedback };
      } else {
        resetPopupPress(button);
      }
    }, this);
    node.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => {
      if (matchesTouch(event) && (event.getAllTouches().length > 1 || !canActivate(event))) this.cancelTouch();
    }, this);
    node.on(Node.EventType.TOUCH_CANCEL, (event: EventTouch) => {
      if (matchesTouch(event)) this.cancelTouch();
    }, this);
    node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      if (!matchesTouch(event)) return;
      if (event.getAllTouches().length !== 0 || !canActivate(event)) {
        this.cancelTouch();
        return;
      }
      this.activeTouch?.restoreFeedback?.();
      this.activeTouch = null;
      action();
    }, this);
    // Native Button.CLICK supplies the Button. The Preview bridge deliberately emits without it.
    node.on(Button.EventType.CLICK, (source?: Button) => {
      if (source === undefined && available()) action();
    }, this);
  }
  private cancelTouch(): void {
    const touch = this.activeTouch;
    this.activeTouch = null;
    if (touch) {
      touch.restoreFeedback?.();
      resetPopupPress(touch.button);
    }
  }
  private clearBindings(): void {
    // MK awaits parent hooks; Cocos may destruct fields before a child hook resumes.
    const nodes = this.bindings;
    if (!nodes) return;
    this.stopViewportObservation?.();
    this.stopViewportObservation = null;
    this.stopTouchObservation?.();
    this.stopTouchObservation = null;
    this.cancelTouch();
    this.revision++;
    this.viewRoot = null;
    for (const node of nodes.keys()) if (node.isValid) node.targetOff(this);
    nodes.clear();
  }
  public close(): void { this.clearBindings(); }
  public suspend(): void { this.clearBindings(); if (this.node?.isValid) this.node.active = false; }
  protected onDisable(): void { this.clearBindings(); }
  protected onDestroy(): void { this.clearBindings(); }
}
