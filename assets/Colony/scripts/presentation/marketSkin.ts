import { Color, Graphics, Label, Node, Sprite, sys, UITransform, view, Widget } from 'cc';

export type MarketMaterial = 'paper' | 'primary' | 'secondary' | 'active';
export const MARKET_INK = '#4B3026';
export const MARKET_CREAM = '#FFF2D6';
export const MARKET_PROFILE_TOP = 4;
export const MARKET_WALLET_TOP = 38;
export const MARKET_HEADER_CLEARANCE = 116;
/** Ant design units (750-wide reference), shared by scrollable business surfaces. */
export const MARKET_LAYOUT = {
  spacing: { tight: 8, gap: 16, inset: 24, group: 32, section: 48 },
  type: { page: [44, 56], section: [32, 40], card: [28, 36], body: [24, 32], meta: [22, 30], button: [26, 32] },
  panelWidth: 698,
} as const;

export function marketType(label: Label, role: keyof typeof MARKET_LAYOUT.type): void {
  [label.fontSize, label.lineHeight] = MARKET_LAYOUT.type[role];
  label.isBold = role === 'page' || role === 'section' || role === 'card' || role === 'button';
}
const DIALOG_RADIUS = 36;
const MATERIALS: Record<MarketMaterial, readonly [line: string, fill: string]> = {
  paper: ['#D1A36E', '#FFF7E7'], primary: ['#164731', '#275A43'],
  secondary: ['#CBA97B', '#F7EBD6'], active: ['#36795C', '#D9EBD1'],
};

/** One quiet border, no gloss; use green fill for primary actions, mint for running state. */
export function drawMarketPlate(art: Graphics, w: number, h: number, material: MarketMaterial, radius: number): void {
  const [line, fill] = MATERIALS[material];
  art.fillColor = new Color(line);
  art.roundRect(-w / 2, -h / 2, w, h, radius); art.fill();
  art.fillColor = new Color(fill);
  art.roundRect(2 - w / 2, 2 - h / 2, w - 4, h - 4, Math.max(1, radius - 2)); art.fill();
}

/** Paint onto a child layer so existing hitboxes, labels, Widgets and actions remain untouched. */
export function skinMarketNode(target: Node | null | undefined, material: MarketMaterial, radius = 18, w?: number, h?: number): void {
  const bound = target?.getComponent?.(UITransform);
  const width = w ?? bound?.width ?? 0, height = h ?? bound?.height ?? 0;
  if (!target || width < 6 || height < 6) return;
  const sprite = target.getComponent(Sprite);
  if (sprite) sprite.enabled = false;
  let surface = target.getChildByName('MarketSurface');
  if (!surface) {
    surface = new Node('MarketSurface');
    surface.layer = target.layer; surface.parent = target;
    surface.addComponent(UITransform);
    surface.setSiblingIndex(0);
  }
  const art = surface.getComponent(Graphics) ?? surface.addComponent(Graphics);
  art.clear(); drawMarketPlate(art, width, height, material, radius);
}

export function drawMarketDialog(art: Graphics, width: number, height: number): void {
  drawMarketPlate(art, width, height, 'paper', DIALOG_RADIUS);
}

export function skinMarketDialog(panel: Node | null | undefined): void {
  skinMarketNode(panel, 'paper', DIALOG_RADIUS);
}

/** Fit tall centered panels below the popup wallet without changing layout or hitboxes within them. */
export function fitMarketDialog(panel: Node | null | undefined): void {
  const size = panel?.getComponent?.(UITransform);
  if (!panel || !size?.width || !size.height) return;
  const visible = view.getVisibleSize(), origin = view.getVisibleOrigin(), safe = sys.getSafeAreaRect(false);
  const top = visible.height / 2 - Math.max(0, origin.y + visible.height - safe.y - safe.height) - MARKET_HEADER_CLEARANCE;
  const bottom = -visible.height / 2 + Math.max(0, safe.y - origin.y) + 16;
  const scale = Math.min(1, (visible.width - 32) / size.width, (top - bottom) / size.height);
  if (!(scale > 0)) return;
  panel.setScale(scale, scale, 1);
  const half = size.height * scale / 2;
  panel.setPosition(0, Math.min(top - half, Math.max(bottom + half, 0)), 0);
}

/** Quiet inset for actionable hints and errors, drawn without replacing their text nodes. */
export function skinMarketNotice(label: Label | null | undefined, width?: number, height?: number): void {
  if (!label) return;
  const node = label.node, parent = node.parent;
  if (!parent) return;
  const size = node.getComponent(UITransform);
  if (!size) return;
  const w = width ?? size.width, h = height ?? size.height;
  if (w < 42 || h < 28) return;
  // A Label renders before its children; the plate must be a sibling behind the text.
  let surface = parent.getChildByName(`${node.name}NoticeSurface`);
  if (!surface) {
    surface = new Node(`${node.name}NoticeSurface`);
    surface.layer = node.layer; surface.parent = parent;
    surface.setSiblingIndex(node.getSiblingIndex());
    surface.addComponent(UITransform);
  }
  surface.active = node.active;
  surface.setPosition(node.position);
  const art = surface.getComponent(Graphics) ?? surface.addComponent(Graphics);
  art.clear(); drawMarketPlate(art, w, h, 'secondary', 18);
  size.setContentSize(w - 28, h - 6);
  label.color = new Color(MARKET_INK);
  label.overflow = Label.Overflow.SHRINK;
}

/** The same inset × for all standard popups; leave their Button owners and listeners intact. */
export function skinMarketClose(button: Node | null | undefined, width: number, height: number): void {
  skinMarketCorner(button, width / 2 - 51, height / 2 - 51, 'close');
}

export function skinMarketBack(button: Node | null | undefined, width: number, height: number): void {
  skinMarketCorner(button, 51 - width / 2, height / 2 - 51, 'back');
}

function skinMarketCorner(button: Node | null | undefined, x: number, y: number, icon: 'close' | 'back'): void {
  if (!button?.getComponent?.(UITransform)) return;
  const widget = button.getComponent(Widget);
  if (widget) widget.enabled = false;
  button.setPosition(x, y, 0);
  button.setSiblingIndex(button.parent!.children.length - 1);
  for (const child of button.children) if (child.name !== 'MarketSurface') child.active = false;
  skinMarketNode(button, 'secondary', 21, 64, 64);
  const art = button.getChildByName('MarketSurface')!.getComponent(Graphics)!;
  art.strokeColor = new Color(MARKET_INK);
  art.lineWidth = 5;
  art.lineCap = Graphics.LineCap.ROUND;
  if (icon === 'close') {
    art.moveTo(-9, -9); art.lineTo(9, 9); art.stroke();
    art.moveTo(-9, 9); art.lineTo(9, -9); art.stroke();
  } else {
    art.lineJoin = Graphics.LineJoin.ROUND;
    art.moveTo(5, 11); art.lineTo(-6, 0); art.lineTo(5, -11); art.stroke();
  }
}