import { _decorator, Component, Node, tween, UIOpacity } from 'cc';

export const POPUP_MOTION_SECONDS = 0.24;
const { ccclass } = _decorator;

/** A modal owns one tween clock. Cancellation restores authored scale/alpha and settles all waiters. */
@ccclass('ColonyPopupMotion')
export class ColonyPopupMotion extends Component {
  private cancel: (() => void) | null = null;
  private closing: Promise<void> | null = null;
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
  protected onDisable(): void { this.reset(); }
  protected onDestroy(): void { this.reset(); }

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

export function showAntModal(node: Node): void {
  (node.getComponent(ColonyPopupMotion) ?? node.addComponent(ColonyPopupMotion)).appear();
}
export function hideAntModal(node: Node | null | undefined): Promise<void> {
  return node?.isValid ? node.getComponent(ColonyPopupMotion)?.leave() ?? Promise.resolve() : Promise.resolve();
}
