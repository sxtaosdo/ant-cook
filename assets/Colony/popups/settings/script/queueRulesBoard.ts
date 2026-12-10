import { Button, Color, Graphics, Label, Node, Sprite, SpriteFrame, sys, UITransform, view } from 'cc';
import mk from 'mk';
import { ColonyPopupMotion, hideAntModal, showAntModal } from '../../../scripts/presentation/popupMotion';
import type { GameColor } from '../../../scripts/gameModel';
import { colonyColor } from '../../../scripts/presentation/colonyColors';
import { drawMarketPlate, MARKET_CREAM, MARKET_HEADER_CLEARANCE, MARKET_INK, marketType, skinMarketClose, skinMarketDialog, skinMarketNode, skinMarketNotice } from '../../../scripts/presentation/marketSkin';

const ART = 'db://assets/Colony/art/toy-market/ui';
const FRAME_PATHS = {
  block: `${ART}/r07/number-card-neutral.png`, slot: `${ART}/r04/gameplay/empty-slot.png`,
  covered: `${ART}/r10/locked-chains-padlock.png`,
} as const;
type Frame = keyof typeof FRAME_PATHS;
type ExampleTile = { x?: number; y?: number; color?: GameColor; text?: string; covered?: boolean; locked?: boolean; slot?: true; cargo?: true };
type Example = { caption: string; tiles: readonly ExampleTile[]; linked?: true };
type Rule = { id: string; title: string; detail: string; before: Example; after: Example };

/** This is the player-facing inventory of queue rules; add a page whenever a new kind ships. */
export const QUEUE_RULES: readonly Rule[] = [
  { id: 'number', title: '普通方块', detail: '点选后占 1 个槽，数字是要搬的同色货物数量。\n蚂蚁先搬外侧够得到的货物。',
    before: { caption: '点选数字块', tiles: [{ color: 'leaf', text: '12' }] },
    after: { caption: '进入空槽', tiles: [{ color: 'leaf', text: '12', y: 12, slot: true },
      { color: 'leaf', x: -33, y: -79, cargo: true }, { color: 'leaf', y: -79, cargo: true }, { color: 'leaf', x: 33, y: -79, cargo: true }] } },
  { id: 'covered', title: '被挡住的方块', detail: '只能先取同列靠近槽位的方块。\n前面的出了队，后面的才可以选。',
    before: { caption: '还在后排', tiles: [{ color: 'leaf', text: '10', y: 55 }, { color: 'gold', text: '8', y: -54, covered: true }] },
    after: { caption: '前方已腾开', tiles: [{ color: 'gold', text: '8', y: 55 }] } },
  { id: 'mystery', title: '问号方块', detail: '排在后面时，颜色和数字都隐藏。\n到了队首才会揭晓。',
    before: { caption: '颜色和数量隐藏', tiles: [{ color: 'leaf', text: '10', y: 55 }, { text: '?', y: -54, covered: true }] },
    after: { caption: '到队首揭晓', tiles: [{ color: 'gold', text: '8', y: 55 }] } },
  { id: 'linked', title: '连体方块', detail: '整组一起入槽，不能被组外方块挡住。\n两块需要两个空槽，空槽不必相邻。',
    before: { caption: '连在一起', linked: true, tiles: [{ x: -55, color: 'leaf', text: '10' }, { x: 55, color: 'gold', text: '8' }] },
    after: { caption: '整组一起入槽', tiles: [{ x: -55, color: 'leaf', text: '10', slot: true }, { x: 55, color: 'gold', text: '8', slot: true }] } },
  { id: 'locked', title: '上锁方块', detail: '清掉棋盘上带对应「钥」标记的货物，\n方块才会解锁。',
    before: { caption: '找到对应的钥匙', tiles: [{ color: 'leaf', text: '12', y: 31, locked: true }, { color: 'gold', text: '钥', y: -71, cargo: true }] },
    after: { caption: '清掉钥匙后解锁', tiles: [{ color: 'leaf', text: '12', y: 31 }] } },
];

export function queueRuleIndex(page: number, direction: -1 | 1): number {
  return (page + direction + QUEUE_RULES.length) % QUEUE_RULES.length;
}

const MUTED = '#795B47';
const GREEN = '#275A43';
const LEAF = '#34765A';
const GOLD = '#E9C491';
const CARD_W = 600;
const STAGE_W = 578;
const STAGE_H = 384;

type Bind = (node: Node, enabled: boolean, action: () => void) => void;

function box(parent: Node, name: string, x: number, y: number, w: number, h: number): Node {
  const node = new Node(name); node.layer = parent.layer; node.parent = parent;
  node.setPosition(x, y, 0); node.addComponent(UITransform).setContentSize(w, h);
  return node;
}

function label(parent: Node, name: string, text: string, x: number, y: number, w: number, h: number,
  size: number, color: string = MARKET_INK, bold = true): Label {
  const node = box(parent, name, x, y, w, h), item = node.addComponent(Label);
  item.string = text; item.color = new Color(color); item.fontSize = size; item.lineHeight = size + 9;
  item.horizontalAlign = Label.HorizontalAlign.CENTER; item.verticalAlign = Label.VerticalAlign.CENTER;
  item.isBold = bold; item.overflow = Label.Overflow.SHRINK;
  item.enableWrapText = true;
  return item;
}

function button(parent: Node, name: string, text: string, x: number, y: number, w: number, h: number, primary = false): Label {
  const node = box(parent, name, x, y, w, h), input = node.addComponent(Button);
  input.transition = Button.Transition.SCALE;
  skinMarketNode(node, primary ? 'primary' : 'secondary', Math.min(25, h / 2));
  return label(node, 'Text', text, 0, 0, w - 10, h - 6, 30, primary ? MARKET_CREAM : MARKET_INK);
}

/** Settings keeps its original controls/owner; this adds a read-only route inside that modal. */
export function installQueueRulesEntry(root: Node): Node {
  const entry = button(root, 'RulesButton', '规则说明', 0, -18, 520, 86).node.parent!;
  entry.getChildByName('Text')!.setPosition(30, 0, 0);
  const badge = box(entry, 'Book', -176, 0, 54, 54).addComponent(Graphics);
  badge.fillColor = new Color(GREEN); badge.roundRect(-22, -19, 44, 38, 8); badge.fill();
  badge.strokeColor = new Color(MARKET_CREAM); badge.lineWidth = 3;
  for (const side of [-1, 1]) {
    badge.moveTo(0, -10); badge.lineTo(side * 13, -6); badge.lineTo(side * 13, 11); badge.lineTo(0, 7); badge.lineTo(0, -10);
  }
  badge.stroke();
  return entry;
}

/** Owns the artwork and resize listener only; no game or save writes. */
export class QueueRulesBoard {
  private readonly root: Node;
  private readonly title: Label;
  private readonly detail: Label;
  private readonly count: Label;
  private readonly previous: Label;
  private readonly next: Label;
  private readonly done: Label;
  private readonly close: Label;
  private readonly stage: Node;
  private example: Node | null = null;
  private page = 0;
  private frames: Partial<Record<Frame, SpriteFrame>> = {};
  private visible = false;

  public constructor(private readonly settings: Node, private readonly bind: Bind) {
    this.root = box(settings.parent!, 'QueueRulesBoard', 0, 0, 640, 1088);
    this.root.active = false;
    const banner = box(this.root, 'Ribbon', 0, 465, 448, 110), glow = banner.addComponent(Graphics);
    // Ant's ink/wood palette, laid out like the reference's standalone ribbon and large diagram.
    glow.fillColor = new Color('#204332');
    for (const side of [-1, 1]) {
      glow.moveTo(side * 198, 25); glow.lineTo(side * 244, 25); glow.lineTo(side * 231, -4);
      glow.lineTo(side * 244, -40); glow.lineTo(side * 198, -40); glow.close(); glow.fill();
    }
    drawMarketPlate(glow, 430, 104, 'primary', 18);
    label(banner, 'Eyebrow', '待选区 · 规则说明', 0, 27, 358, 30, 21, '#E9D3AF');
    this.title = label(banner, 'RuleTitle', '', 0, -15, 396, 51, 40, MARKET_CREAM);
    skinMarketDialog(this.root);
    this.close = button(this.root, 'RulesClose', '×', 284, 481, 68, 68);
    skinMarketClose(this.close.node.parent, 640, 1088);

    this.stage = box(this.root, 'Illustration', 0, 163, STAGE_W, STAGE_H);
    skinMarketNode(this.stage, 'paper', 34);
    const diagram = box(this.stage, 'IllustrationBackground', 0, 0, STAGE_W, STAGE_H).addComponent(Graphics);
    diagram.fillColor = new Color('#F4E5CD');
    diagram.roundRect(-266, -137, 223, 244, 22); diagram.roundRect(43, -137, 223, 244, 22); diagram.fill();
    diagram.fillColor = new Color(LEAF);
    diagram.roundRect(-25, -9, 36, 13, 6); diagram.fill();
    diagram.moveTo(4, 14); diagram.lineTo(28, -2); diagram.lineTo(4, -17); diagram.close(); diagram.fill();

    const paper = box(this.root, 'Explanation', 0, -115, CARD_W - 22, 126);
    this.detail = label(paper, 'RuleDetail', '', 0, 0, CARD_W - 48, 108, 24, MARKET_INK, false);
    marketType(this.title, 'page'); marketType(this.detail, 'body');
    skinMarketNotice(this.detail, CARD_W - 22, 126);
    this.previous = button(this.root, 'PreviousRule', '‹', -101, -222, 66, 60);
    const pagePlate = box(this.root, 'PagePlate', 0, -222, 106, 48).addComponent(Graphics);
    pagePlate.fillColor = new Color(50, 34, 26, 222);
    pagePlate.roundRect(-53, -24, 106, 48, 24); pagePlate.fill();
    this.count = label(this.root, 'PageNumber', '', 0, -222, 106, 48, 25, MARKET_CREAM);
    this.next = button(this.root, 'NextRule', '下一条', 0, -318, 302, 80, true);
    this.done = button(this.root, 'RulesDone', '我知道了', 0, -419, 302, 80);
    const tipPlate = box(this.root, 'TipPlate', 0, -499, 516, 48).addComponent(Graphics);
    tipPlate.fillColor = new Color(50, 34, 26, 222);
    tipPlate.roundRect(-258, -24, 516, 48, 24); tipPlate.fill();
    label(this.root, 'QueueTip', '先看棋盘外侧有哪些颜色，再决定选哪块。', 0, -499, 496, 40, 22, MARKET_CREAM, false);

    for (const [key, path] of Object.entries(FRAME_PATHS) as Array<[Frame, string]>) {
      void mk.asset.get(path, SpriteFrame, this.root).then(frame => {
        if (!this.root.isValid || !frame) return;
        this.frames[key] = frame;
        if (this.visible) this.drawExample();
      }).catch(() => { /* The diagrams have a matching Graphics fallback. */ });
    }
  }

  public show(): void {
    if (!this.root.isValid || this.visible) return;
    this.page = 0;
    this.settings.active = false;
    this.root.active = true;
    this.visible = true;
    this.fit(); view.on('canvas-resize', this.fit, this);
    this.render();
    showAntModal(this.root);
  }

  private async dismiss(): Promise<void> {
    if (this.visible) { await hideAntModal(this.root); this.hide(); }
  }

  public hide(): void {
    if (!this.visible) return;
    this.visible = false;
    view.off('canvas-resize', this.fit, this);
    if (this.root.isValid) this.root.active = false;
    if (this.settings.isValid) this.settings.active = true;
  }

  private readonly fit = (): void => {
    const { width, height } = view.getVisibleSize(), origin = view.getVisibleOrigin(), safe = sys.getSafeAreaRect(false);
    const left = Math.max(0, safe.x - origin.x), right = Math.max(0, origin.x + width - safe.x - safe.width);
    const top = Math.max(0, origin.y + height - safe.y - safe.height) + MARKET_HEADER_CLEARANCE;
    const bottom = Math.max(0, safe.y - origin.y);
    const scale = Math.max(0.1, Math.min(1, (width - left - right - 36) / 640, (height - top - bottom - 32) / 1088));
    this.root.getComponent(ColonyPopupMotion)?.reset();
    this.root.setScale(scale, scale, 1); this.root.setPosition((left - right) / 2, (bottom - top) / 2);
  };

  private flip(direction: -1 | 1): void {
    if (!this.visible) return;
    this.page = queueRuleIndex(this.page, direction); this.render();
  }

  private render(): void {
    const rule = QUEUE_RULES[this.page]!;
    this.title.string = rule.title; this.detail.string = rule.detail;
    this.count.string = `${this.page + 1} / ${QUEUE_RULES.length}`;
    this.next.string = this.page + 1 < QUEUE_RULES.length ? '下一条' : '从头查看';
    this.previous.node.parent!.active = this.page > 0;
    this.bind(this.previous.node.parent!, this.page > 0, () => this.flip(-1));
    this.bind(this.next.node.parent!, true, () => this.flip(1));
    this.bind(this.done.node.parent!, true, () => { void this.dismiss(); });
    this.bind(this.close.node.parent!, true, () => { void this.dismiss(); });
    this.drawExample();
  }

  private drawExample(): void {
    if (this.example?.isValid) { this.example.removeFromParent(); this.example.destroy(); }
    const rule = QUEUE_RULES[this.page]!;
    this.example = box(this.stage, `Example-${rule.id}`, 0, 0, STAGE_W, STAGE_H);
    this.drawSide(rule.before, -154); this.drawSide(rule.after, 154);
  }

  private drawSide(side: Example, x: number): void {
    const root = box(this.example!, 'ExampleSide', x, -11, 222, 286);
    label(root, 'Caption', side.caption, 0, 158, 220, 45, 25, MUTED);
    for (const item of side.tiles) this.drawTile(root, item, side.linked ? 91 : 104);
    if (side.linked) {
      const link = box(root, 'LinkedChain', 0, 0, 70, 24).addComponent(Graphics);
      for (const [color, width] of [[MARKET_INK, 7], [GOLD, 4]] as const) {
        link.strokeColor = new Color(color); link.lineWidth = width;
        for (const center of [-14, 0, 14]) link.ellipse(center, 0, 10, center ? 5 : 3);
        link.stroke();
      }
    }
  }

  private drawTile(parent: Node, item: ExampleTile, size: number): void {
    const tile = box(parent, 'Tile', item.x ?? 0, item.y ?? 0, size, size);
    const color = item.color ? colonyColor(item.color) : new Color('#6D777A');
    if (item.slot) this.sprite(tile, 'Slot', 'slot', 0, 0, size + 15, size, new Color('#FFFFFF'));
    const span = item.cargo ? item.text ? 48 : 26 : item.slot ? size * 0.75 : size;
    this.sprite(tile, 'Token', 'block', 0, 0, span, span, color);
    if (item.text) {
      const ink = item.color === 'gold' || item.color === 'yellow' ? '#493F53' : '#FFFFFF';
      label(tile, 'Number', item.text, 0, 2, span - 4, span * 0.78, item.cargo ? 27 : 39, ink);
    }
    if (item.covered || item.locked) this.sprite(tile, 'BlockedBadge', 'covered', 0, -34, 27, 27, new Color('#FFFFFF'));
    if (item.locked) {
      const marker = label(tile, 'LockBadge', '锁', 32, 32, 28, 29, 21, '#FFFFFF');
      marker.enableOutline = true; marker.outlineColor = new Color('#3B2A22'); marker.outlineWidth = 2;
    }
  }

  private sprite(parent: Node, name: string, key: Frame, x: number, y: number, w: number, h: number, tint: Color): void {
    const node = box(parent, name, x, y, w, h), frame = this.frames[key];
    if (frame) {
      const sprite = node.addComponent(Sprite); sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.spriteFrame = frame; sprite.color = tint;
      return;
    }
    const art = node.addComponent(Graphics);
    if (key === 'slot') drawMarketPlate(art, w, h, 'secondary', 16);
    else {
      art.fillColor = key === 'covered' ? new Color('#60859A') : tint;
      art.roundRect(-w / 2, -h / 2, w, h, Math.min(w / 4, 17)); art.fill();
    }
  }
}
