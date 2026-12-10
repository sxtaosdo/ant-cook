import { _decorator, Color, Component, Graphics, Label, Node, Sprite, UITransform } from 'cc';
import { MARKET_CREAM, MARKET_INK, marketType } from '../../../scripts/presentation/marketSkin';
import { drawReceiptCoin } from '../../resultSuccess/script/resultCoinFlight';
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
  private body: Node | null = null;
  private heading: Node | null = null;
  private coinMark: Node | null = null;
  private coinAmount: Label | null = null;
  public rewardOrigin(): Readonly<Node['worldPosition']> | undefined {
    return this.coinMark?.activeInHierarchy ? this.coinMark.worldPosition.clone() : undefined;
  }

  public cardBody(): Node {
    if (this.body) return this.body;
    // The list owns the row and heading. Only the card art and controls move/fade on a help exit.
    const children = [...this.node.children];
    const body = this.body = new Node('CardBody');
    body.layer = this.node.layer; body.parent = this.node;
    for (const child of children) if (child !== this.heading) child.parent = body;
    return body;
  }

  public render(card: DeepReadonly<SocialCard>): void {
    if (!this.titleLabel || !this.detailLabel || !this.badgeLabel || !this.avatar || !this.initialLabel || !this.actionButton || !this.actionLabel) throw new Error('Social row binding is missing');
    const hasBadge = Boolean(card.badge);
    const inbox = Boolean(card.tone);
    this.titleLabel.string = card.title; this.detailLabel.string = card.detail; this.badgeLabel.string = card.badge;
    this.badgeLabel.node.active = hasBadge;
    const extra = Math.max(0, (this.node.getComponent(UITransform)!.width - 570) / 2);
    marketType(this.titleLabel, 'card'); marketType(this.detailLabel, 'meta'); marketType(this.actionLabel, 'button');
    // A fixed virtual row can carry a compact section heading above its card; reset every recycled field.
    const avatar = this.avatar.node;
    avatar.active = Boolean(card.name);
    avatar.setPosition(-239 - extra, hasBadge ? 14 : 0, 0);
    this.avatar.color = new Color(card.tone === 'claim' ? '#B47F2A' : card.avatarColor);
    this.initialLabel.string = [...card.name][0] ?? '';
    this.titleLabel.node.setPosition(inbox ? -59 : -42, inbox ? 23 : 48, 0);
    this.titleLabel.node.getComponent(UITransform)!.setContentSize((inbox ? 275 : 300) + 2 * extra, 38);
    this.badgeLabel.node.setPosition(-230 - extra, -48, 0);
    this.detailLabel.node.setPosition(inbox ? -59 : -36, inbox ? -22 : -14, 0);
    this.detailLabel.node.getComponent(UITransform)!.setContentSize((inbox ? 275 : 312) + 2 * extra, inbox ? 40 : 78);
    this.detailLabel.enableWrapText = !inbox;
    this.actionButton.setPosition((inbox ? 194 : 206) + extra, inbox ? 0 : -7, 0);
    this.actionButton.getComponent(UITransform)!.setContentSize(inbox ? 154 : 130, inbox ? 66 : 58);
    this.actionLabel.node.setPosition(card.coinReward ? -43 : 0, 0, 0);
    this.actionLabel.node.getComponent(UITransform)!.setContentSize(card.coinReward ? 64 : inbox ? 146 : 130, 48);
    this.actionButton.active = Boolean(card.button);
    this.actionLabel.string = card.button;
    this.renderReward(card.coinReward, card.enabled);
    this.renderHeading(card.heading);
  }

  private renderHeading(heading: DeepReadonly<NonNullable<SocialCard['heading']>> | undefined): void {
    if (heading && !this.heading) {
      const root = this.heading = new Node('InboxHeading'); root.layer = this.node.layer; root.parent = this.node;
      marketType(this.makeLabel(root, 'HeadingTitle', -207, 170, 32), 'section');
      const detail = this.makeLabel(root, 'HeadingDetail', 188, 180, 20);
      detail.horizontalAlign = Label.HorizontalAlign.RIGHT; detail.color = new Color('#74573E');
    }
    const root = this.heading;
    if (!root) return;
    root.active = Boolean(heading);
    if (!heading) return;
    root.setPosition(0, 58, 0);
    const extra = Math.max(0, (this.node.getComponent(UITransform)!.width - 570) / 2);
    const title = root.getChildByName('HeadingTitle')!, detail = root.getChildByName('HeadingDetail')!;
    title.setPosition(-192 - extra, 0, 0); detail.setPosition(188 + extra, 0, 0);
    title.getComponent(Label)!.string = heading.title;
    detail.getComponent(Label)!.string = heading.detail;
  }

  private renderReward(coins: number | undefined, enabled: boolean): void {
    if (coins && !this.coinMark) {
      const button = this.actionButton!, coin = this.coinMark = new Node('HelpCoinIcon');
      coin.layer = button.layer; coin.parent = button; coin.setPosition(6, 0, 0); coin.setScale(.65, .65, 1);
      coin.addComponent(UITransform).setContentSize(34, 34);
      drawReceiptCoin(coin.addComponent(Graphics));
      this.coinAmount = this.makeLabel(button, 'HelpCoinAmount', 48, 56, 23);
      this.coinAmount.horizontalAlign = Label.HorizontalAlign.CENTER; this.coinAmount.isBold = true;
    }
    if (!this.coinMark || !this.coinAmount) return;
    this.coinMark.active = this.coinAmount.node.active = Boolean(coins);
    this.coinAmount.string = coins ? `+${coins}` : '';
    this.coinAmount.color = new Color(enabled ? MARKET_CREAM : '#89684E');
  }

  private makeLabel(parent: Node, name: string, x: number, width: number, size: number): Label {
    const node = new Node(name); node.layer = parent.layer; node.parent = parent; node.setPosition(x, 0, 0);
    node.addComponent(UITransform).setContentSize(width, 38);
    const text = node.addComponent(Label); text.fontSize = size; text.lineHeight = size + 5;
    text.verticalAlign = Label.VerticalAlign.CENTER; text.horizontalAlign = Label.HorizontalAlign.LEFT;
    text.color = new Color(MARKET_INK); return text;
  }
}
