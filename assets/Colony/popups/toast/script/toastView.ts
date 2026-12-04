import { _decorator, Label, tween, Tween, UITransform, Vec3, view } from 'cc';
import mk from 'mk';
const { ccclass, property } = _decorator;
const TOAST_BOTTOM_MARGIN = 24;

@ccclass('ColonyToastView')
export class ColonyToastView extends mk.ViewBase {
  @property(Label) public caption: Label | null = null;
  private revision = 0;
  public animate(text: string, complete: () => void): void {
    const revision = ++this.revision;
    if (!this.caption) throw new Error('Toast caption binding is missing');
    this.caption.string = text;
    const node = this.node;
    Tween.stopAllByTarget(node);
    const parent = node.parent!;
    const parentTransform = parent.getComponent(UITransform);
    const { width, height } = view.getVisibleSize();
    const center = parentTransform
      ? parentTransform.convertToNodeSpaceAR(new Vec3(width / 2, height / 2, 0))
      : new Vec3();
    const shopOpen = parent.getComponentsInChildren('ColonyShopView').some(shop => shop.node.activeInHierarchy);
    const bottomY = center.y - height / 2;
    const halfHeight = node.getComponent(UITransform)!.height / 2;
    // The shop has a clear strip below its scroll area. Other screens can have controls there.
    const hidden = new Vec3(center.x, bottomY - (shopOpen ? halfHeight : 70), 0);
    const resting = shopOpen ? new Vec3(center.x, bottomY + halfHeight + TOAST_BOTTOM_MARGIN, 0) : center;
    const exit = shopOpen ? hidden : new Vec3(center.x, center.y + height / 2 + 70, 0);
    node.setPosition(hidden);
    node.setSiblingIndex(parent.children.length - 1);
    tween(node).to(0.3, { position: resting }, { easing: 'quadOut' })
      .delay(2).to(0.3, { position: exit }, { easing: 'quadIn' })
      .call(() => { if (revision === this.revision && node.isValid && node === this.node) complete(); }).start();
  }
  public cancel(): void { ++this.revision; if (this.node?.isValid) Tween.stopAllByTarget(this.node); }
  public close(): void { this.cancel(); }
  protected onDisable(): void { this.cancel(); }
  protected onDestroy(): void { this.cancel(); }
}
