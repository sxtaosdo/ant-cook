import { Button, Color, Graphics, Label, Node, UITransform, Vec3, view } from 'cc';
import { MARKET_CREAM, MARKET_INK, skinMarketNode } from '../../scripts/presentation/marketSkin';

/** A single fixed instruction and a mark on a real, playable block. No timed messages or input curtain. */
export class ColonyGuideView {
  public readonly node: Node;
  private readonly band: Node;
  private readonly marker: Node;
  private readonly dismiss: Node;

  public constructor(private readonly parent: Node, private readonly frame: Node, target: Node, onDismiss: () => void) {
    this.node = this.box(parent, 'GameplayGuide-choose', 0, 0);
    this.band = this.box(this.node, 'CoachStrip', 538, 64);
    skinMarketNode(this.band, 'paper', 17);
    this.text(this.band, 'CoachInstruction', '点亮框方块，开始搬运', -47, 386, 28, MARKET_INK);
    this.dismiss = this.box(this.band, 'CoachDismiss', 104, 52);
    this.dismiss.setPosition(205, 0, 0);
    this.dismiss.addComponent(Button).transition = Button.Transition.SCALE;
    skinMarketNode(this.dismiss, 'secondary', 14);
    this.text(this.dismiss, 'CoachDismissText', '跳过', 0, 98, 21, MARKET_INK);
    this.dismiss.on(Button.EventType.CLICK, onDismiss, this);

    // Attach the highlight to the block so scroll and the native Button press keep them together.
    this.marker = this.box(target, 'CoachOutline', 0, 0);
    const size = target.getComponent(UITransform)!;
    const w = size.width - 4, h = size.height - 4, g = this.marker.addComponent(Graphics);
    for (const [tint, width] of [['#563421', 9], ['#FFE694', 4]] as const) {
      g.strokeColor = new Color(tint); g.lineWidth = width;
      g.roundRect(-w / 2, -h / 2, w, h, 16); g.stroke();
    }
    g.fillColor = new Color(MARKET_CREAM);
    g.moveTo(-10, h / 2 + 13); g.lineTo(10, h / 2 + 13); g.lineTo(0, h / 2 + 2); g.close(); g.fill();
    for (const event of ['canvas-resize', 'design-resolution-changed']) view.on(event, this.layout, this);
    this.layout();
  }

  public dispose(): void {
    for (const event of ['canvas-resize', 'design-resolution-changed']) view.off(event, this.layout, this);
    if (this.dismiss.isValid) this.dismiss.targetOff(this);
    for (const node of [this.marker, this.node]) if (node.isValid) {
      node.active = false; node.removeFromParent(); node.destroy();
    }
  }

  private readonly layout = (): void => {
    if (!this.node.isValid || !this.frame.isValid) return;
    const parentSpace = this.parent.getComponent(UITransform)!;
    const frameSpace = this.frame.getComponent(UITransform)!;
    const rim = parentSpace.convertToNodeSpaceAR(frameSpace.convertToWorldSpaceAR(new Vec3(0, (1 - frameSpace.anchorY) * frameSpace.height)));
    // The strip belongs above the rim; on a short screen an inset would cover the fruit silhouette.
    this.band.setPosition(rim.x, rim.y + 38, 0);
  };

  private box(parent: Node, name: string, width: number, height: number): Node {
    const node = new Node(name); node.layer = parent.layer; node.parent = parent;
    node.addComponent(UITransform).setContentSize(width, height);
    return node;
  }
  private text(parent: Node, name: string, copy: string, x: number, width: number, size: number, tint: string): void {
    const node = this.box(parent, name, width, 44); node.setPosition(x, 0, 0);
    const label = node.addComponent(Label); label.string = copy; label.fontSize = size; label.lineHeight = 34; label.color = new Color(tint);
    label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK; label.enableWrapText = false;
  }
}
