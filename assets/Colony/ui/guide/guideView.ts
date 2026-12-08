import { Button, Color, Graphics, Label, Node, UITransform, Vec3, view } from 'cc';
import { MARKET_CREAM, MARKET_INK, skinMarketNode } from '../../scripts/presentation/marketSkin';

export type GuideBeat = 'choose' | 'carry' | 'free';
const COPY: Record<GuideBeat, string> = {
  choose: '点数字块，先选棋盘外侧有同色的',
  carry: '一块占一槽，数字到 0 才腾槽',
  free: '继续选同色，搬空棋盘就过关',
};

/** An inline coach: no modal Mask, and only its small dismiss button accepts input. */
export class ColonyGuideView {
  public readonly node: Node;
  private readonly band: Node;
  private readonly halo: Graphics;
  private readonly title: Label;
  private readonly dismiss: Label;
  private target: Node | null = null;
  public constructor(private readonly parent: Node, private readonly frame: Node, onDismiss: () => void) {
    this.node = this.box(parent, 'GameplayGuide', 0, 0);
    this.halo = this.box(this.node, 'CoachOutline', 0, 0).addComponent(Graphics);
    this.band = this.box(this.node, 'CoachStrip', 570, 64);
    skinMarketNode(this.band, 'paper', 17);
    this.title = this.text(this.band, 'CoachInstruction', -51, 440, 28, MARKET_INK);
    const button = this.box(this.band, 'CoachDismiss', 104, 52);
    button.setPosition(223, 0, 0);
    button.addComponent(Button).transition = Button.Transition.NONE;
    skinMarketNode(button, 'primary', 14);
    this.dismiss = this.text(button, 'CoachDismissText', 0, 98, 21, MARKET_CREAM);
    button.on(Button.EventType.CLICK, onDismiss, this);
    view.on('canvas-resize', this.layout, this);
  }
  public show(beat: GuideBeat, target: Node | null): void {
    this.node.name = `GameplayGuide-${beat}`;
    this.target = target;
    this.title.string = COPY[beat];
    this.dismiss.string = beat === 'free' ? '知道了' : '跳过';
    this.layout();
  }
  public dispose(): void {
    view.off('canvas-resize', this.layout, this);
    this.dismiss.node.parent?.targetOff(this);
    if (this.node.isValid) { this.node.active = false; this.node.destroy(); }
  }

  private readonly layout = (): void => {
    if (!this.node.isValid || !this.frame.isValid) return;
    const parentSpace = this.parent.getComponent(UITransform)!;
    const frameSpace = this.frame.getComponent(UITransform)!;
    // The first board reserves an empty rim above the mango. Keep the copy there,
    // outside the moving queue and away from the slot and hand-off animations.
    const rim = parentSpace.convertToNodeSpaceAR(frameSpace.convertToWorldSpaceAR(new Vec3(0, (1 - frameSpace.anchorY) * frameSpace.height)));
    this.band.setPosition(rim.x, rim.y - 58, 0);
    this.halo.clear();
    const highlight = this.target;
    const size = highlight?.getComponent(UITransform);
    if (!highlight?.activeInHierarchy || !size) return;
    const at = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(highlight.worldPosition);
    const w = size.width * highlight.worldScale.x / this.node.worldScale.x + 10;
    const h = size.height * highlight.worldScale.y / this.node.worldScale.y + 10;
    this.halo.lineWidth = 5;
    this.halo.strokeColor = new Color('#FFE694');
    this.halo.roundRect(at.x - w / 2, at.y - h / 2, w, h, 16); this.halo.stroke();
  };

  private box(parent: Node, name: string, width: number, height: number): Node {
    const node = new Node(name); node.layer = parent.layer; node.parent = parent;
    node.addComponent(UITransform).setContentSize(width, height);
    return node;
  }
  private text(parent: Node, name: string, x: number, width: number, size: number, tint: string): Label {
    const node = this.box(parent, name, width, 44); node.setPosition(x, 0, 0);
    const label = node.addComponent(Label); label.fontSize = size; label.lineHeight = 31; label.color = new Color(tint);
    label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK; label.enableWrapText = false;
    return label;
  }
}
