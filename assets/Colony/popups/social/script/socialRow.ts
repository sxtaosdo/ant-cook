import { _decorator, Color, Component, instantiate, Label, Node, Sprite, UITransform } from 'cc';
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
  private readonly titleContinuations: Label[] = [];
  private readonly detailContinuations: Label[] = [];

  public render(card: DeepReadonly<SocialCard>, dialogue: boolean): void {
    if (!this.titleLabel || !this.detailLabel || !this.badgeLabel || !this.avatar || !this.initialLabel || !this.actionButton || !this.actionLabel) throw new Error('Social row binding is missing');
    this.detailLabel.fontSize = dialogue ? 28 : 24;
    this.detailLabel.lineHeight = dialogue ? 36 : 32;
    this.badgeLabel.string = card.badge;
    this.avatar.color = new Color(card.avatarColor); this.initialLabel.string = [...card.name][0] ?? '伙';
    this.actionLabel.string = card.button;
    this.actionButton.active = card.button.length > 0;

    const title = this.measure(this.titleLabel, this.titleContinuations, card.title);
    const detail = this.measure(this.detailLabel, this.detailContinuations, card.detail);
    const titleTop = 24;
    const detailTop = titleTop + Math.max(96, title.height) + 20;
    const row = this.node.getComponent(UITransform)!;
    row.height = Math.max(424, detailTop + detail.height + 24);
    const rowTop = row.height * (1 - row.anchorY);
    for (const [text, top] of [[title, titleTop], [detail, detailTop]] as const) {
      let y = rowTop - top;
      for (const part of text.parts) {
        this.position(part.label.node, y - part.height / 2);
        y -= part.height;
      }
    }
    this.position(this.avatar.node, rowTop - detailTop - 58);
    this.position(this.badgeLabel.node, rowTop - detailTop - 120);
    this.position(this.actionButton, rowTop - detailTop - 79);
  }

  private measure(label: Label, continuations: Label[], value: string) {
    // Creator caps each TTF canvas at 2048 px. Keep explicit line breaks across
    // labels so even a 60-unit message consisting mostly of newlines fits.
    const linesPerLabel = 24;
    const lines = value.split('\n');
    const parts: { label: Label; height: number }[] = [];
    let height = 0;
    for (let start = 0; start < lines.length; start += linesPerLabel) {
      const index = parts.length - 1;
      let part = label;
      if (index >= 0) {
        if (!continuations[index]) {
          const node = instantiate(label.node);
          node.name = `${label.node.name}Continuation`;
          node.parent = label.node.parent;
          continuations[index] = node.getComponent(Label)!;
        }
        part = continuations[index]!;
        part.node.active = true;
      }
      part.fontSize = label.fontSize;
      part.lineHeight = label.lineHeight;
      part.overflow = Label.Overflow.RESIZE_HEIGHT;
      part.string = lines.slice(start, start + linesPerLabel).join('\n');
      part.updateRenderData(true);
      const partHeight = Math.max(part.lineHeight, part.node.getComponent(UITransform)!.height);
      parts.push({ label: part, height: partHeight });
      height += partHeight;
    }
    for (const part of continuations.slice(parts.length - 1)) part.node.active = false;
    return { parts, height };
  }

  private position(node: Node, y: number): void {
    node.setPosition(node.position.x, y, node.position.z);
  }
}
