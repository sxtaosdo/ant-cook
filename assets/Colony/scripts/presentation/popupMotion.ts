import { _decorator, BlockInputEvents, Color, Component, Graphics, Node, Sprite, tween, UIOpacity, UITransform } from 'cc';

export const POPUP_MOTION_SECONDS = 0.24;
const { ccclass } = _decorator;

/** A modal owns one tween clock. Cancellation restores authored scale/alpha and settles all waiters. */
@ccclass('ColonyPopupMotion')
export class ColonyPopupMotion extends Component {
  private cancel: (() => void) | null = null;
  private closing: Promise<void> | null = null;
  private releaseBackdrop?: () => void;
  public get exiting(): boolean { return this.closing !== null; }

  public appear(): void {
    this.reset();
    void this.play(false);
  }
  public leave(): Promise<void> {
    if (!this.node?.activeInHierarchy) return Promise.resolve();
    return this.closing ??= this.play(true);
  }
  public reset(): void { this.cancel?.(); this.closing = null; }
  public ownBackdrop(): void {
    this.releaseBackdrop?.();
    const parent = this.node.parent;
    const mask = this.node.children.find(child => ['遮罩', 'Mask', 'SpeedMask'].includes(child.name))?.getComponent(Sprite);
    if (!parent?.getComponent(UITransform) || !mask?.enabled) return;
    const release = retainBackdrop(parent, mask.color.clone());
    mask.enabled = false;
    this.releaseBackdrop = () => {
      if (mask.isValid) mask.enabled = true;
      release(); this.releaseBackdrop = undefined;
    };
  }
  public suspendModal(): void { this.releaseBackdrop?.(); this.reset(); }
  protected onDisable(): void { this.suspendModal(); }
  protected onDestroy(): void { this.onDisable(); }

  private play(exit: boolean): Promise<void> {
    const node = this.node;
    const inProgressScale = node.scale.clone();
    const opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
    const inProgressAlpha = opacity.opacity, interrupted = this.cancel !== null;
    this.cancel?.();
    const scale = node.scale.clone(), alpha = opacity.opacity;
    const from = exit ? interrupted ? inProgressScale.x / scale.x : 1 : 0.89;
    const startAlpha = exit ? interrupted ? inProgressAlpha : alpha : 0;
    const clock = { t: 0 };
    return new Promise(resolve => {
      const draw = (): void => {
        if (!node.isValid || !opacity.isValid) { finish(true); return; }
        const t = clock.t;
        const ease = 1 - (1 - t) ** 3;
        const zoom = exit ? from + (0.89 - from) * t * t
          : from + (1 - from) * ease + 0.055 * Math.sin(Math.PI * t) ** 2;
        node.setScale(scale.x * zoom, scale.y * zoom, scale.z);
        opacity.opacity = Math.round(exit ? startAlpha * (1 - t) : alpha * ease);
      };
      const finish = (restore: boolean): void => {
        motion.stop();
        if (!restore && exit) {
          // Keep the last transparent frame until MK disables or recycles the View.
          resolve(); return;
        }
        if (node.isValid) node.setScale(scale);
        if (opacity.isValid) opacity.opacity = alpha;
        this.cancel = null;
        resolve();
      };
      const motion = tween(clock).to(POPUP_MOTION_SECONDS, { t: 1 }, { onUpdate: draw }).call(() => finish(false));
      this.cancel = () => finish(true);
      draw(); motion.start();
    });
  }
}

// A single viewport-sized dimmer lives outside the animated view. A switch can
// keep it alive while neither view is mounted, without compositing two masks.
const backdrops = new WeakMap<Node, { readonly active: boolean; retain(color?: Color): () => void }>();
function retainBackdrop(parent: Node, color: Color): () => void {
  let backdrop = backdrops.get(parent);
  if (!backdrop) {
    const bounds = parent.getComponent(UITransform)!;
    const shade = new Node('AntPopupBackdrop');
    shade.layer = parent.layer;
    shade.active = false;
    shade.parent = parent;
    shade.setSiblingIndex(0);
    const area = shade.addComponent(UITransform);
    const art = shade.addComponent(Graphics);
    shade.addComponent(BlockInputEvents);
    let tint = color;
    const owners = new Map<symbol, Color | undefined>();
    const draw = (): void => {
      if (!shade.active) return;
      const { width, height, anchorX, anchorY } = bounds;
      shade.setPosition((.5 - anchorX) * width, (.5 - anchorY) * height);
      area.setContentSize(width, height);
      art.clear(); art.fillColor = tint;
      art.rect(-width / 2, -height / 2, width, height); art.fill();
    };
    parent.on(Node.EventType.SIZE_CHANGED, draw);
    backdrop = { get active() { return shade.isValid && shade.active; }, retain(nextColor) {
      const key = Symbol();
      owners.set(key, nextColor);
      if (nextColor) tint = nextColor;
      shade.active = true;
      draw();
      return () => {
        if (!owners.delete(key) || !shade.isValid) return;
        shade.active = owners.size > 0;
        if (!shade.active) return;
        for (const c of owners.values()) if (c) tint = c;
        draw();
      };
    } };
    backdrops.set(parent, backdrop);
  }
  return backdrop.retain(color);
}

/** Hold only an existing modal backdrop during replacement, not after final dismissal. */
export function holdAntPopupBackdrop(parent: Node | null): (() => void) | undefined {
  const backdrop = parent?.isValid ? backdrops.get(parent) : undefined;
  return backdrop?.active ? backdrop.retain() : undefined;
}

export function showAntModal(node: Node, options?: { sharedBackdrop: boolean; fullScreen?: boolean }): void {
  const motion = node.getComponent(ColonyPopupMotion) ?? node.addComponent(ColonyPopupMotion);
  if (options?.sharedBackdrop) motion.ownBackdrop();
  if (!options?.fullScreen) motion.appear();
}
export function hideAntModal(node: Node | null | undefined): Promise<void> {
  return node?.isValid ? node.getComponent(ColonyPopupMotion)?.leave() ?? Promise.resolve() : Promise.resolve();
}
