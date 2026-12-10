import { _decorator, Button, Color, Component, Label, Node, Sprite, UITransform } from 'cc';
import { MARKET_INK, skinMarketNode } from '../../../scripts/presentation/marketSkin';
import type { SocialCard } from '../../../scripts/presentation/social/socialPresentation';
const { ccclass, property } = _decorator;
type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

@ccclass('ColonySocialRow')
export class ColonySocialRow extends Component {
  @property(Label) public titleLabel: Label | null = null;
  @property(Label) public detailLabel: Label | null = null;
  @property(Label) public badgeLabel: Label | null = null;
  @property(Sprite) public avatar: Sprite | null = null;
  @property(Label) public initialLabel: Label | null = null;
  @property(Node) public actionButton: Node | null = null;
  @property(Label) public actionLabel: Label | null = null;
  private heading: Node | null = null;
  public get headingButton(): Node | null { return this.heading?.getChildByName('ToggleHelp') ?? null; }

  public render(card: DeepReadonly<SocialCard>): void {
    if (!this.titleLabel || !this.detailLabel || !this.badgeLabel || !this.avatar || !this.initialLabel || !this.actionButton || !this.actionLabel) throw new Error('Social row binding is missing');
    const hasBadge = Boolean(card.badge);
    const inbox = Boolean(card.tone);
    const y = card.heading ? -19 : 0;
    this.titleLabel.string = card.title; this.detailLabel.string = card.detail; this.badgeLabel.string = card.badge;
    this.badgeLabel.node.active = hasBadge;
    // A fixed virtual row can carry a compact section heading above its card; reset every recycled field.
    const avatar = this.avatar.node;
    avatar.active = Boolean(card.name);
    avatar.setPosition(-239, (hasBadge ? 14 : 0) + y, 0);
    this.avatar.color = new Color(card.tone === 'claim' ? '#B47F2A' : card.avatarColor);
    this.initialLabel.string = [...card.name][0] ?? '';
    this.titleLabel.node.setPosition(inbox ? -59 : -42, inbox ? 23 + y : 48, 0);
    this.titleLabel.node.getComponent(UITransform)!.setContentSize(inbox ? 275 : 300, 38);
    this.titleLabel.isBold = card.tone === 'claim' || card.tone === 'help';
    this.detailLabel.node.setPosition(inbox ? -59 : -36, inbox ? -22 + y : -14, 0);
    this.detailLabel.node.getComponent(UITransform)!.setContentSize(inbox ? 275 : 312, inbox ? 40 : 78);
    this.detailLabel.enableWrapText = !inbox;
    this.actionButton.setPosition(inbox ? 194 : 206, inbox ? y : -7, 0);
    this.actionButton.getComponent(UITransform)!.setContentSize(inbox ? 154 : 130, inbox ? 66 : 58);
    this.actionLabel.node.getComponent(UITransform)!.setContentSize(inbox ? 146 : 130, 48);
    this.actionButton.active = Boolean(card.button);
    this.actionLabel.string = card.button;
    this.renderHeading(card.heading);
  }

  private renderHeading(heading: DeepReadonly<NonNullable<SocialCard['heading']>> | undefined): void {
    if (heading && !this.heading) {
      const root = this.heading = new Node('InboxHeading'); root.layer = this.node.layer; root.parent = this.node;
      const label = (parent: Node, name: string, x: number, width: number, size: number, center = false): Label => {
        const node = new Node(name); node.layer = root.layer; node.parent = parent; node.setPosition(x, 0, 0);
        node.addComponent(UITransform).setContentSize(width, 38);
        const text = node.addComponent(Label); text.fontSize = size; text.lineHeight = size + 5;
        text.verticalAlign = Label.VerticalAlign.CENTER; text.horizontalAlign = center ? Label.HorizontalAlign.CENTER : Label.HorizontalAlign.LEFT;
        text.color = new Color(MARKET_INK); return text;
      };
      label(root, 'HeadingTitle', -207, 154, 26).isBold = true;
      label(root, 'HeadingDetail', 10, 180, 20).color = new Color('#74573E');
      const button = new Node('ToggleHelp'); button.layer = root.layer; button.parent = root; button.setPosition(177, 0, 0);
      button.addComponent(UITransform).setContentSize(202, 43);
      button.addComponent(Button).transition = Button.Transition.SCALE;
      label(button, 'Text', 0, 188, 21, true).isBold = true;
      skinMarketNode(button, 'secondary', 11);
    }
    const root = this.heading;
    if (!root) return;
    root.active = Boolean(heading);
    if (!heading) return;
    root.setPosition(0, 58, 0);
    root.getChildByName('HeadingTitle')!.getComponent(Label)!.string = heading.title;
    const detail = root.getChildByName('HeadingDetail')!;
    // The footer already shows the count; give the expand affordance clear space on narrow screens.
    detail.active = !heading.toggle;
    detail.setPosition(188, 0, 0);
    detail.getComponent(Label)!.horizontalAlign = Label.HorizontalAlign.RIGHT;
    detail.getComponent(Label)!.string = heading.detail;
    const button = this.headingButton!;
    button.active = Boolean(heading.toggle);
    button.getChildByName('Text')!.getComponent(Label)!.string = heading.toggle ?? '';
  }
}
