import { _decorator, Color, Label, tween, Tween, UIOpacity, UITransform, Vec3, view } from 'cc';
import { MARKET_INK, skinMarketNode } from '../../../scripts/presentation/marketSkin';
import mk from 'mk';
const { ccclass, property } = _decorator;

@ccclass('ColonyToastView')
export class ColonyToastView extends mk.ViewBase {
  @property(Label) public caption: Label | null = null;
  private revision = 0;
  private opacity: UIOpacity | null = null;
  private row = -1;
  public animate(text: string, complete: () => void): void {
    this.cancel();
    const revision = this.revision;
    if (!this.caption) throw new Error('Toast caption binding is missing');
    this.caption.string = text;
    const node = this.node;
    const span = Math.min(610, Math.max(270, 64 + [...text].length * 22));
    skinMarketNode(node, 'secondary', 18, span, 64);
    this.caption.color = new Color(MARKET_INK);
    this.caption.node.getComponent(UITransform)?.setContentSize(span - 28, 58);
    this.caption.overflow = Label.Overflow.SHRINK;
    const alpha = this.opacity ??= node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
    alpha.opacity = 0;
    node.setSiblingIndex(node.parent!.children.length - 1);
    tween(alpha).to(0.18, { opacity: 255 }, { easing: 'quadOut' })
      .delay(2).to(0.22, { opacity: 0 }, { easing: 'quadIn' })
      .call(() => { if (revision === this.revision && node.isValid) complete(); }).start();
  }
  public moveToRow(row: number): void {
    if (this.row === row) return;
    this.row = row;
    const { width, height } = view.getVisibleSize(), origin = view.getVisibleOrigin();
    const node = this.node, parent = node.parent?.getComponent(UITransform);
    const center = parent?.convertToNodeSpaceAR(new Vec3(origin.x + width / 2, origin.y + height / 2)) ?? new Vec3();
    const y = center.y + 80 * row;
    // A batch opened before the next frame has not been seen yet; start those rows already separated.
    if (!this.opacity?.opacity) node.setPosition(center.x, y - 24, 0);
    Tween.stopAllByTarget(node);
    tween(node).to(0.18, { position: new Vec3(center.x, y, 0) }, { easing: 'quadOut' }).start();
  }
  public cancel(): void {
    ++this.revision; this.row = -1;
    if (this.node?.isValid) Tween.stopAllByTarget(this.node);
    if (this.opacity?.isValid) { Tween.stopAllByTarget(this.opacity); this.opacity.opacity = 0; }
  }
  public close(): void { this.cancel(); }
  protected onDisable(): void { this.cancel(); }
  protected onDestroy(): void { this.cancel(); }
}
