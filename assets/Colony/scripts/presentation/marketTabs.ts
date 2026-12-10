import { Button, Color, Graphics, Label, Node, UITransform } from 'cc';
import { MARKET_CREAM, MARKET_INK, MARKET_LAYOUT, marketType, skinMarketNode } from './marketSkin';

type MarketTabIcon = 'daily' | 'events' | 'achievements' | 'collection' | 'leaderboard' | 'social';
type MarketTab = { node: Node; title: string; icon: MarketTabIcon; selected: boolean };

/** The same plate, selected ink, type and icon rhythm across market dialogs. */
export function layoutMarketTabs(root: Node, width: number, tabs: readonly MarketTab[]): void {
  skinMarketNode(root, 'secondary', 24, width, 88);
  const pitch = (width - 22) / tabs.length;
  tabs.forEach(({ node, title, icon, selected }, index) => {
    const ink = selected ? MARKET_CREAM : '#68523C';
    node.setPosition((index - (tabs.length - 1) / 2) * pitch, 0, 0);
    node.getComponent(UITransform)!.setContentSize(pitch - 6, 68);
    const button = node.getComponent(Button);
    if (button) button.transition = Button.Transition.SCALE;
    skinMarketNode(node, selected ? 'primary' : 'paper', 17);
    const text = node.getChildByName('Text')!;
    const iconX = -(title.length * 25 + 12) / 2;
    text.setPosition(18, 0, 0);
    text.getComponent(UITransform)!.setContentSize(Math.min(pitch - 50, title.length * 25 + 13), 44);
    const heading = text.getComponent(Label)!;
    heading.string = title; marketType(heading, 'button');
    heading.isBold = selected; heading.color = new Color(ink);
    let glyph = node.getChildByName('TabIcon');
    if (!glyph) { glyph = new Node('TabIcon'); glyph.layer = node.layer; glyph.parent = node; }
    glyph.setPosition(iconX, 0, 0);
    drawIcon(glyph.getComponent(Graphics) ?? glyph.addComponent(Graphics), icon, ink);
  });
}

/** Text-only subtabs share a track, type and selected state across both community pages. */
export function layoutMarketSubtabs(root: Node, nodes: readonly Node[], selected: number): void {
  const width = MARKET_LAYOUT.panelWidth - 2 * MARKET_LAYOUT.spacing.inset;
  const pitch = (width - MARKET_LAYOUT.spacing.gap) / nodes.length;
  root.getComponent(UITransform)!.setContentSize(width, 70);
  skinMarketNode(root, 'secondary', 20);
  nodes.forEach((node, index) => {
    const active = index === selected;
    const x = (index - (nodes.length - 1) / 2) * pitch;
    node.setPosition(x, 0, 0);
    node.getComponent(UITransform)!.setContentSize(pitch - 10, 58);
    node.getComponent(Button)!.transition = Button.Transition.SCALE;
    skinMarketNode(node, active ? 'primary' : 'paper', 15);
    const text = node.getChildByName('Text')!;
    text.setPosition(0, 0, 0);
    text.getComponent(UITransform)!.setContentSize(pitch - 22, 46);
    const label = text.getComponent(Label)!;
    marketType(label, 'button');
    label.isBold = active; label.color = new Color(active ? MARKET_CREAM : MARKET_INK);
  });
}

function drawIcon(art: Graphics, tab: MarketTabIcon, color: string): void {
  const path = (...p: number[]): void => {
    art.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) art.lineTo(p[i]!, p[i + 1]!);
    art.stroke();
  };
  art.clear(); art.strokeColor = new Color(color); art.lineWidth = 3;
  art.lineCap = Graphics.LineCap.ROUND; art.lineJoin = Graphics.LineJoin.ROUND;
  switch (tab) {
    case 'daily':
      art.roundRect(-13, -12, 26, 23, 4); art.stroke();
      path(-12, 4, 12, 4); path(-6, 14, -6, 8); path(6, 14, 6, 8);
      path(-5, -3, -1, -7, 6, 0); break;
    case 'events':
      path(-10, -13, -10, 13, -2, 13, 4, 9, 12, 11, 12, -2, 4, -4, -2, 0, -10, 0); break;
    case 'achievements':
      art.circle(0, 4, 9); art.stroke();
      path(-7, -3, -10, -14, -3, -11, 0, -14, 3, -11, 10, -14, 7, -3);
      path(-4, 4, -1, 1, 4, 7); break;
    case 'collection':
      path(-13, 4, 13, 4, 9, -11, -9, -11, -13, 4); path(-8, 4, -3, 12); path(8, 4, 3, 12);
      path(-4, 0, -3, -6); path(4, 0, 3, -6); break;
    case 'leaderboard':
      path(-13, -11, -13, 1, -5, 1, -5, -11); path(-5, -11, -5, 11, 5, 11, 5, -11);
      path(5, -11, 5, -3, 13, -3, 13, -11); path(-13, -11, 13, -11); break;
    case 'social':
      art.circle(-5, 6, 5); art.circle(8, 7, 4); art.stroke();
      path(-14, -10, -13, -4, -9, -2, 0, -2, 4, -5, 4, -10); path(6, -1, 11, -1, 15, -5, 15, -9); break;
  }
}
