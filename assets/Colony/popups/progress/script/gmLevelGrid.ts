import { Button, Color, Graphics, Label, Mask, Node, ScrollView, UITransform, Vec2 } from 'cc';

const COLS = 6;
const WIDTH = 584;
const HEIGHT = 528;
const STRIDE_X = 94;
const STRIDE_Y = 94;
const BUTTON_WIDTH = 82;
const BUTTON_HEIGHT = 75;
const ROW_CENTER = HEIGHT / 2;

/** Six sequential buttons per row. End padding lets even the first/last row reach the viewport center. */
export class GmLevelGrid {
  public readonly node = new Node('GmLevelGrid');
  private readonly scroll: ScrollView;
  private readonly buttons: Node[] = [];
  private marked = 0;

  public constructor(panel: Node, count: number) {
    const root = this.node;
    root.layer = panel.layer;
    root.parent = panel;
    root.addComponent(UITransform).setContentSize(WIDTH, HEIGHT);
    const scroll = this.scroll = root.addComponent(ScrollView);
    scroll.horizontal = false;
    scroll.vertical = true;
    scroll.cancelInnerEvents = true;
    const viewport = this.child(root, 'Viewport', WIDTH, HEIGHT);
    viewport.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    const rows = Math.ceil(count / COLS);
    const content = this.child(viewport, 'Content', WIDTH, HEIGHT + (rows - 1) * STRIDE_Y);
    content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
    content.setPosition(0, ROW_CENTER, 0);
    scroll.content = content;
    for (let i = 0; i < count; i++) {
      const level = i + 1;
      const node = this.child(content, `GmLevel${level}`, BUTTON_WIDTH, BUTTON_HEIGHT);
      node.setPosition((i % COLS - (COLS - 1) / 2) * STRIDE_X, -ROW_CENTER - Math.floor(i / COLS) * STRIDE_Y, 0);
      node.addComponent(Graphics);
      const button = node.addComponent(Button);
      button.transition = Button.Transition.SCALE;
      button.zoomScale = 0.94;
      const text = this.child(node, 'Number', BUTTON_WIDTH, BUTTON_HEIGHT).addComponent(Label);
      text.string = String(level);
      text.fontSize = 32;
      text.lineHeight = 38;
      text.isBold = true;
      text.horizontalAlign = Label.HorizontalAlign.CENTER;
      text.verticalAlign = Label.VerticalAlign.CENTER;
      this.paint(node, false);
      this.buttons.push(node);
    }
  }

  public hide(): void {
    if (!this.node.active) return;
    this.scroll.stopAutoScroll();
    this.node.active = false;
  }

  public show(current: number, recenter: boolean, bind: (button: Node, level: number) => void): void {
    this.node.active = true;
    const previous = this.buttons[this.marked - 1], next = this.buttons[current - 1];
    if (previous !== next) {
      if (previous) this.paint(previous, false);
      if (next) this.paint(next, true);
      this.marked = current;
    }
    if (recenter) {
      this.scroll.stopAutoScroll();
      this.scroll.scrollToOffset(new Vec2(0, Math.max(0, Math.floor((current - 1) / COLS)) * STRIDE_Y));
    }
    this.buttons.forEach((node, i) => bind(node, i + 1));
  }

  private child(parent: Node, name: string, width: number, height: number): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform).setContentSize(width, height);
    return node;
  }

  private paint(node: Node, current: boolean): void {
    const ink = node.getComponent(Graphics)!;
    ink.clear();
    ink.fillColor = new Color(current ? '#215A45' : '#C8A675');
    ink.roundRect(-BUTTON_WIDTH / 2, -BUTTON_HEIGHT / 2, BUTTON_WIDTH, BUTTON_HEIGHT, 14);
    ink.fill();
    ink.fillColor = new Color(current ? '#33775B' : '#FFF3D9');
    ink.roundRect(-BUTTON_WIDTH / 2 + 2, -BUTTON_HEIGHT / 2 + 4, BUTTON_WIDTH - 4, BUTTON_HEIGHT - 6, 12);
    ink.fill();
    node.getChildByName('Number')!.getComponent(Label)!.color = new Color(current ? '#FFF5DA' : '#68452F');
  }
}
