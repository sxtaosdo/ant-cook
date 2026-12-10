import { Color, Graphics, Label, Mask, Node, ScrollView, Sprite, sys, UITransform, Vec2, view } from 'cc';
import { MARKET_CREAM, MARKET_HEADER_CLEARANCE, MARKET_INK, MARKET_LAYOUT, marketType, skinMarketClose, skinMarketDialog, skinMarketNode, skinMarketNotice } from '../../../scripts/presentation/marketSkin';
import type { ColonySettingsView } from './settingsView';

const WIDTH = MARKET_LAYOUT.panelWidth, BODY = WIDTH - 2 * MARKET_LAYOUT.spacing.inset, HEADER = 102, INSET = 16;
const MUTED = '#795B47', LINE = '#DCC09C', GREEN = '#327457';
const resizeEvents = ['canvas-resize', 'design-resolution-changed'] as const;

function place(node: Node | null | undefined, x: number, y: number, w: number, h: number): void {
  if (!node) return;
  node.setPosition(x, y, 0);
  node.getComponent(UITransform)?.setContentSize(w, h);
}

function box(parent: Node, name: string): Node {
  const node = new Node(name);
  node.layer = parent.layer; node.parent = parent; node.addComponent(UITransform);
  return node;
}

function textStyle(label: Label, size: number, align: Label['horizontalAlign'], color = MARKET_INK, bold = false): void {
  label.fontSize = size; label.lineHeight = size + 6; label.color = new Color(color);
  label.horizontalAlign = align; label.verticalAlign = Label.VerticalAlign.CENTER;
  label.overflow = Label.Overflow.SHRINK; label.isBold = bold;
}

function text(parent: Node, name: string, caption: string, x: number, y: number, w: number, h: number, size: number,
  align = Label.HorizontalAlign.CENTER, color = MARKET_INK, bold = true): Label {
  const node = box(parent, name);
  place(node, x, y, w, h);
  const label = node.addComponent(Label);
  textStyle(label, size, align, color, bold); label.string = caption;
  return label;
}

function strokes(parent: Node, name: string, x: number, y: number, color = MARKET_INK, width = 3): Graphics {
  const node = box(parent, name);
  node.setPosition(x, y, 0);
  const g = node.addComponent(Graphics); g.strokeColor = new Color(color);
  g.lineWidth = width; g.lineCap = Graphics.LineCap.ROUND; g.lineJoin = Graphics.LineJoin.ROUND;
  return g;
}

/** Rehomes the authored controls without replacing the EditBox, Buttons or their event owners. */
export class SettingsLayout {
  private readonly scroller: ScrollView;
  private readonly clip: Node;
  private readonly content: Node;
  private readonly account: Node;
  private readonly audio: Node;
  private readonly round: Node;
  private readonly help: Node;
  private readonly footer: Node;
  private readonly title: Node;
  private readonly musicSwitch: Graphics;
  private readonly soundSwitch: Graphics;
  private bodyHeight = 0;
  private geometry = '';
  private listening = false;

  public constructor(private readonly root: Node, private readonly frame: Node, private readonly bindings: ColonySettingsView, rule: Node) {
    this.title = root.getChildByName('Title')!;
    const heading = this.title.getComponent(Label)!;
    textStyle(heading, 44, Label.HorizontalAlign.CENTER, MARKET_INK, true);
    marketType(heading, 'page');
    const scrollNode = box(root, 'SettingsScroll');
    this.scroller = scrollNode.addComponent(ScrollView);
    this.scroller.horizontal = false; this.scroller.elastic = false; this.scroller.cancelInnerEvents = true;
    this.clip = box(scrollNode, 'Viewport');
    this.clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    this.content = box(this.clip, 'Content');
    this.content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
    this.scroller.content = this.content;
    // The prefab's Controls Layout and artwork stay serialized for compatibility, but don't drive the new rows.
    if (bindings.controlsLayout) bindings.controlsLayout.enabled = false;
    this.account = this.group('AccountGroup', '账号与资料');
    const card = box(this.account, 'AccountCard');
    place(card, 0, -132, BODY, 184); skinMarketNode(card, 'secondary', 22);
    this.adopt(card, bindings.avatarButton, -222, 41, 78, 78);
    this.adopt(card, bindings.profileInitial?.node, 0, 0, 72, 68, bindings.avatarButton);
    const edit = bindings.nicknameEdit;
    if (edit) {
      this.adopt(card, edit.node, -29, 41, 242, 74);
      skinMarketNode(edit.node, 'paper', 16);
      for (const label of [edit.textLabel, edit.placeholderLabel]) if (label) textStyle(label, 27, Label.HorizontalAlign.LEFT);
      const pen = strokes(card, 'Pencil', 113, 41, MUTED, 2.6);
      pen.moveTo(-8, -8); pen.lineTo(-5, 1); pen.lineTo(5, 11); pen.lineTo(11, 5); pen.lineTo(1, -5); pen.close(); pen.stroke();
    }
    this.adopt(card, bindings.accountActionButton, 207, 41, 126, 76);
    if (bindings.accountActionButton) skinMarketNode(bindings.accountActionButton, 'paper', 16);
    this.labelIn(bindings.accountActionLabel, 0, 0, 114, 64, 26, Label.HorizontalAlign.CENTER, MARKET_INK, true);
    this.adopt(card, bindings.accountStatusLabel?.node, 0, -22, 520, 40);
    this.labelIn(bindings.accountStatusLabel, 0, -22, 520, 40, 23, Label.HorizontalAlign.LEFT);
    const accountDivider = strokes(card, 'AccountDivider', 0, -49, LINE, 2);
    accountDivider.moveTo(-260, 0); accountDivider.lineTo(260, 0); accountDivider.stroke();
    this.adopt(card, bindings.userIdLabel?.node, -130, -68, 260, 34);
    this.labelIn(bindings.userIdLabel, -130, -68, 260, 34, 21, Label.HorizontalAlign.LEFT);
    this.adopt(card, bindings.registeredLabel?.node, 129, -68, 262, 34);
    this.labelIn(bindings.registeredLabel, 129, -68, 262, 34, 21, Label.HorizontalAlign.RIGHT);
    this.adopt(this.content, bindings.noticeLabel?.node, 0, 0, BODY, 58);

    this.audio = this.group('AudioGroup', '声音');
    this.musicSwitch = this.audioRow(bindings.musicButton!, -145, true);
    this.soundSwitch = this.audioRow(bindings.soundButton!, 145, false);
    this.round = this.group('RoundGroup', '本局操作');
    this.command(this.round, bindings.homeButton!, -145, -84, '返回首页');
    this.command(this.round, bindings.restartButton!, 145, -84, '重新开始');
    this.help = this.group('HelpGroup', '帮助');
    this.link(this.help, rule, -84);
    this.link(this.help, bindings.feedbackButton!, -173);
    this.footer = box(this.content, 'SettingsFooter');
    this.legal(bindings.agreementButton!, -128);
    this.legal(bindings.privacyButton!, 128);
    text(this.footer, 'LegalSeparator', '·', 0, -40, 22, 30, 22, Label.HorizontalAlign.CENTER, MUTED, false);
    this.adopt(this.footer, bindings.versionLabel?.node, 0, -91, 420, 32);
    this.labelIn(bindings.versionLabel, 0, -91, 420, 32, 20, Label.HorizontalAlign.CENTER);
  }

  public open(): void {
    this.geometry = '';
    this.scroller.stopAutoScroll();
    this.content.setPosition(0, this.clip.getComponent(UITransform)!.height / 2, 0);
    if (this.listening) return;
    this.listening = true;
    for (const event of resizeEvents) view.on(event, this.fit, this);
  }

  public close(): void {
    if (!this.listening) return;
    this.listening = false;
    if (this.scroller.isValid) this.scroller.stopAutoScroll();
    for (const event of resizeEvents) view.off(event, this.fit, this);
  }

  public renderAccountAction(enabled: boolean): void {
    const button = this.bindings.accountActionButton, label = this.bindings.accountActionLabel;
    skinMarketNode(button, enabled ? 'primary' : 'secondary', 16);
    if (label) label.color = new Color(enabled ? MARKET_CREAM : MUTED);
  }

  public render(inRound: boolean, music: boolean, sound: boolean, feedback: boolean): void {
    let y = 0;
    const stack = (group: Node, height: number): void => { group.setPosition(0, -y, 0); y += height; };
    stack(this.account, 238);
    if (feedback) {
      this.bindings.noticeLabel!.node.setPosition(0, -y - 24, 0);
      skinMarketNotice(this.bindings.noticeLabel, BODY, 58);
      y += 67;
    } else if (this.bindings.noticeLabel) skinMarketNotice(this.bindings.noticeLabel, BODY, 58);
    stack(this.audio, 149);
    this.round.active = inRound;
    if (inRound) stack(this.round, 149);
    stack(this.help, 218);
    stack(this.footer, 115);
    this.bodyHeight = y;
    this.paintSwitch(this.musicSwitch, music); this.paintSwitch(this.soundSwitch, sound);
    this.fit();
  }

  private readonly fit = (): void => {
    if (!this.root.isValid || !this.bodyHeight) return;
    const { width, height } = view.getVisibleSize(), origin = view.getVisibleOrigin(), safe = sys.getSafeAreaRect(false);
    const left = Math.max(0, safe.x - origin.x), right = Math.max(0, origin.x + width - safe.x - safe.width);
    const top = Math.max(0, origin.y + height - safe.y - safe.height) + MARKET_HEADER_CLEARANCE;
    const bottom = Math.max(0, safe.y - origin.y) + 18;
    const scale = Math.min(1, (width - left - right - 32) / WIDTH);
    if (scale <= 0 || height - top - bottom < scale * (HEADER + 64)) return;
    const panelHeight = Math.min(HEADER + this.bodyHeight + INSET, (height - top - bottom) / scale);
    const clipHeight = panelHeight - HEADER - INSET;
    const key = [scale, panelHeight, clipHeight, this.bodyHeight, top, bottom, left, right, height].join(':');
    if (key === this.geometry) return;
    const offset = this.geometry ? Math.max(0, this.scroller.getScrollOffset().y) : 0;
    this.geometry = key;
    const half = panelHeight * scale / 2;
    this.root.setScale(scale, scale, 1);
    place(this.root, (left - right) / 2, Math.min(height / 2 - top - half, Math.max(-height / 2 + bottom + half, 0)), WIDTH, panelHeight);
    place(this.frame, 0, 0, WIDTH, panelHeight); skinMarketDialog(this.frame);
    place(this.title, 0, panelHeight / 2 - 51, 420, 66);
    skinMarketClose(this.bindings.closeButton, WIDTH, panelHeight);
    place(this.scroller.node, 0, panelHeight / 2 - HEADER - clipHeight / 2, BODY + 16, clipHeight);
    place(this.clip, 0, 0, BODY + 16, clipHeight);
    const contentHeight = Math.max(this.bodyHeight, clipHeight);
    this.content.getComponent(UITransform)!.setContentSize(BODY + 16, contentHeight);
    this.scroller.vertical = this.bodyHeight > clipHeight;
    this.scroller.stopAutoScroll();
    this.content.setPosition(0, clipHeight / 2, 0);
    if (offset) this.scroller.scrollToOffset(new Vec2(0, Math.min(offset, contentHeight - clipHeight)));
  };

  private group(name: string, caption: string): Node {
    const group = box(this.content, name);
    marketType(text(group, 'Heading', caption, 0, -17, BODY, 40, 32, Label.HorizontalAlign.LEFT, MUTED), 'section');
    return group;
  }

  private adopt(parent: Node, node: Node | null | undefined, x: number, y: number, w: number, h: number, override?: Node | null): void {
    if (!node) return;
    node.parent = override ?? parent; place(node, x, y, w, h);
  }

  private labelIn(label: Label | null | undefined, x: number, y: number, w: number, h: number, size: number,
    align: Label['horizontalAlign'], color = MUTED, bold = false): void {
    if (!label) return;
    place(label.node, x, y, w, h); textStyle(label, size, align, color, bold);
  }

  private audioRow(node: Node, x: number, music: boolean): Graphics {
    this.adopt(this.audio, node, x, -84, 276, 82);
    const icon = node.getChildByName('Icon'); if (icon) icon.active = false;
    skinMarketNode(node, 'secondary', 18);
    const g = strokes(node, 'SettingIcon', -74, 0, GREEN, 4);
    if (music) {
      g.moveTo(-4, -10); g.lineTo(-4, 15); g.lineTo(14, 20); g.lineTo(14, -6);
      g.moveTo(-4, 7); g.lineTo(14, 12); g.stroke();
      g.fillColor = new Color(GREEN); g.ellipse(-10, -10, 8, 5); g.ellipse(8, -6, 8, 5); g.fill();
    } else {
      g.moveTo(-18, -6); g.lineTo(-11, -6); g.lineTo(1, -15); g.lineTo(1, 15);
      g.lineTo(-11, 6); g.lineTo(-18, 6); g.close();
      g.moveTo(9, -8); g.quadraticCurveTo(17, 0, 9, 8);
      g.moveTo(16, -14); g.quadraticCurveTo(28, 0, 16, 14); g.stroke();
    }
    return strokes(node, 'Switch', 58, 0);
  }

  private paintSwitch(g: Graphics, enabled: boolean): void {
    g.clear(); g.fillColor = new Color(enabled ? GREEN : '#BCA888');
    g.roundRect(-46, -23, 92, 46, 23); g.fill();
    g.fillColor = new Color('#FFF7E7'); g.circle(enabled ? 23 : -23, 0, 17); g.fill();
    g.strokeColor = new Color('#FFF7E7'); g.lineWidth = 3;
    if (enabled) { g.moveTo(-30, 0); g.lineTo(-23, -6); g.lineTo(-12, 7); }
    else { g.moveTo(16, 0); g.lineTo(30, 0); }
    g.stroke();
  }

  private command(parent: Node, node: Node, x: number, y: number, caption: string): void {
    this.adopt(parent, node, x, y, 276, 82); skinMarketNode(node, 'secondary', 18);
    place(node.getChildByName('Icon'), -81, 0, 50, 50);
    const legacyText = node.getChildByName('Text'); if (legacyText) legacyText.active = false;
    text(node, 'RoundActionCaption', caption, 23, 0, 159, 57, 27);
  }

  private link(parent: Node, node: Node, y: number): void {
    this.adopt(parent, node, 0, y, BODY, 82); skinMarketNode(node, 'secondary', 18);
    place(node.getChildByName('Icon'), -234, 0, 47, 47);
    node.getChildByName('Book')?.setPosition(-234, 0, 0);
    this.labelIn(node.getChildByName('Text')?.getComponent(Label), -30, 0, 353, 56, 29, Label.HorizontalAlign.LEFT, MARKET_INK, true);
    const g = strokes(node, 'Arrow', 235, 0, MUTED, 4);
    g.moveTo(-5, -11); g.lineTo(6, 0); g.lineTo(-5, 11); g.stroke();
  }

  private legal(node: Node, x: number): void {
    this.adopt(this.footer, node, x, -42, 218, 76);
    const icon = node.getChildByName('Icon'); if (icon) icon.active = false;
    const sprite = node.getComponent(Sprite); if (sprite) sprite.enabled = false;
    this.labelIn(node.getChildByName('Text')?.getComponent(Label), 0, 0, 210, 58, 24, Label.HorizontalAlign.CENTER, MUTED, true);
  }
}
