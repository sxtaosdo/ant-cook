import { _decorator, Label, Node, tween, Tween, UIOpacity, UITransform, Vec3, view } from 'cc';
import mk from 'mk';
const { ccclass, property } = _decorator;
const TOAST_BOTTOM_MARGIN = 24;
const COMMUNITY_TOAST_HEIGHT = 72;
const COMMUNITY_TOAST_MARGIN = 16;

@ccclass('ColonyToastView')
export class ColonyToastView extends mk.ViewBase {
  @property(Label) public caption: Label | null = null;
  private revision = 0;
  private speedPopup: Node | null = null;
  private opacity: UIOpacity | null = null;

  private hideSpeedToast(): void {
    // Dismissing the modal reveals the game toolbar behind this strip in the same frame.
    this.opacity!.opacity = 0;
    this.unbindSpeedPopup();
  }

  private unbindSpeedPopup(): void {
    const popup = this.speedPopup;
    this.speedPopup = null;
    if (!popup?.isValid) return;
    popup.off(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, this.hideSpeedToast, this);
    popup.off(Node.EventType.NODE_DESTROYED, this.hideSpeedToast, this);
  }

  public animate(text: string, complete: () => void): void {
    const revision = ++this.revision;
    this.unbindSpeedPopup();
    if (this.opacity) this.opacity.opacity = 255;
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
    const communityOpen = parent.getComponentsInChildren('ColonyCommunityView')
      .some(community => community.node.activeInHierarchy);
    const speed = parent.getComponentsInChildren('ColonySpeedView').find(popup => popup.node.activeInHierarchy);
    const transform = node.getComponent(UITransform)!;
    const captionTransform = this.caption.node.getComponent(UITransform)!;
    transform.height = communityOpen ? COMMUNITY_TOAST_HEIGHT : 100;
    captionTransform.height = communityOpen ? 48 : 88;
    const bottomY = center.y - height / 2;
    const topY = center.y + height / 2;
    const halfHeight = transform.height / 2;
    let hidden = new Vec3(center.x, bottomY - 70, 0);
    let resting = center;
    let exit = new Vec3(center.x, topY + 70, 0);
    if (communityOpen) {
      // The wallet occupies the top of the community popup. Use the strip below its panel.
      hidden = new Vec3(center.x, bottomY - halfHeight, 0);
      resting = new Vec3(center.x, bottomY + halfHeight + COMMUNITY_TOAST_MARGIN, 0);
      exit = hidden;
    } else if (shopOpen || speed) {
      if (speed && !shopOpen) {
        this.speedPopup = speed.node;
        this.opacity ??= node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
        speed.node.once(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, this.hideSpeedToast, this);
        speed.node.once(Node.EventType.NODE_DESTROYED, this.hideSpeedToast, this);
      }
      hidden = new Vec3(center.x, bottomY - halfHeight, 0);
      resting = new Vec3(center.x, bottomY + halfHeight + TOAST_BOTTOM_MARGIN, 0);
      exit = hidden;
    }
    node.setPosition(hidden);
    node.setSiblingIndex(parent.children.length - 1);
    tween(node).to(0.3, { position: resting }, { easing: 'quadOut' })
      .delay(2).to(0.3, { position: exit }, { easing: 'quadIn' })
      .call(() => { if (revision === this.revision && node.isValid && node === this.node) complete(); }).start();
  }
  public cancel(): void {
    ++this.revision;
    this.unbindSpeedPopup();
    if (this.node?.isValid) Tween.stopAllByTarget(this.node);
  }
  public close(): void { this.cancel(); }
  protected onDisable(): void { this.cancel(); }
  protected onDestroy(): void { this.cancel(); }
}
