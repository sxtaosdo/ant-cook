import { Color, Graphics, Node, tween, UITransform } from 'cc';
import { drawMarketDialog, drawMarketPlate } from '../../../scripts/presentation/marketSkin';

export type ResultIcon = 'check' | 'crate' | 'coin' | 'stall' | 'home' | 'next' | 'replay' | 'video';
const ink = '#5C3A2C';
export const RECEIPT_HERO_Y = 139, RECEIPT_TOTALS_Y = 354, RECEIPT_COIN_X = 75; // Y depths from the receipt's top.

export function receiptArt(parent: Node): Graphics {
  let layer = parent.getChildByName('TicketInk');
  if (!layer) {
    layer = new Node('TicketInk');
    layer.layer = parent.layer;
    layer.parent = parent;
    layer.addComponent(UITransform).setContentSize(0, 0);
    layer.setSiblingIndex(0);
  }
  const art = layer.getComponent(Graphics) ?? layer.addComponent(Graphics);
  art.clear();
  return art;
}

function box(g: Graphics, x: number, y: number, w: number, h: number, r: number, color: string): void {
  g.fillColor = new Color(color);
  g.roundRect(x - w / 2, y - h / 2, w, h, r);
  g.fill();
}

function disk(g: Graphics, x: number, y: number, radius: number, color: string): void {
  g.fillColor = new Color(color);
  g.circle(x, y, radius);
  g.fill();
}

function poly(g: Graphics, color: string, points: readonly number[]): void {
  g.fillColor = new Color(color);
  g.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) g.lineTo(points[i]!, points[i + 1]!);
  g.close(); g.fill();
}

function stroke(g: Graphics, color: string, width: number, points: readonly number[]): void {
  g.strokeColor = new Color(color); g.lineWidth = width;
  g.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) g.lineTo(points[i]!, points[i + 1]!);
  g.stroke();
}

export function resultIcon(g: Graphics, kind: ResultIcon, x: number, y: number, size = 1, color = ink): void {
  const p = (...points: number[]): number[] => points.map((n, i) => n * size + (i % 2 ? y : x));
  const line = (weight: number, ...points: number[]): void => stroke(g, color, weight * size, p(...points));
  switch (kind) {
    case 'check':
      line(5, -11, 0, -3, -8, 12, 10); break;
    case 'next':
      line(3.6, -12, 0, 11, 0); line(3.6, 3, 8, 11, 0, 3, -8); break;
    case 'home':
      poly(g, color, p(-13, -1, 0, 12, 13, -1, 9, -1, 9, -10, 3, -10, 3, -4, -3, -4, -3, -10, -9, -10, -9, -1)); break;
    case 'stall':
      box(g, x, y - 4 * size, 22 * size, 16 * size, 2 * size, color);
      box(g, x, y - 3 * size, 16 * size, 7 * size, 1 * size, color === '#FFF1CE' ? '#275A43' : '#F7EBD6');
      poly(g, color, p(-15, 3, -11, 11, 11, 11, 15, 3, 11, 0, 7, 2, 3, 0, -3, 2, -7, 0, -11, 2)); break;
    case 'replay':
      line(3.5, -9, 4, -4, 10, 4, 10, 10, 5, 10, -3, 5, -10, -4, -11, -10, -6);
      poly(g, color, p(-13, 1, -12, 11, -4, 3)); break;
    case 'crate':
      poly(g, '#BB7E40', p(-13, 7, -2, 13, 12, 8, 12, -7, 0, -13, -13, -8));
      poly(g, '#F5CF86', p(-13, 7, -2, 13, 12, 8, 0, 2));
      poly(g, '#DA9E53', p(0, 2, 12, 8, 12, -7, 0, -13));
      stroke(g, '#FFF0C7', 2.3 * size, p(-6, 10, 7, 5, 7, -1)); break;
    case 'coin':
      disk(g, x, y, 13 * size, '#AC671F'); disk(g, x, y + size, 10.9 * size, '#FFCB60');
      poly(g, '#FFF0A7', p(0, 8, 6, 1, 0, -6, -6, 1));
      poly(g, '#DE923A', p(0, 5, 3.5, 1, 0, -3.2, -3.5, 1)); break;
    case 'video':
      box(g, x, y, 26 * size, 18 * size, 4 * size, color);
      poly(g, '#F7EBD6', p(-3, 5, 5, 0, -3, -5)); break;
  }
}

export function drawResultTicket(g: Graphics, height: number, coinReward: boolean): void {
  const top = height / 2, hero = top - RECEIPT_HERO_Y, totals = top - RECEIPT_TOTALS_Y;
  drawMarketDialog(g, 574, height);
  box(g, 0, top - 131, 542, 234, 32, '#FFF0D8');
  disk(g, 0, hero, 100, '#FADDA3');
  disk(g, 0, hero, 94, '#FFF5DF');
  disk(g, 0, hero, 84, '#F9E5BF');
  box(g, 0, totals, 478, 80, 22, '#F4E7D0');
  for (let x = -235; x <= 235; x += 14) disk(g, x, totals - 57, 1.65, '#DEC6A4');
  if (coinReward) stroke(g, '#DCC3A0', 2, [0, totals - 24, 0, totals + 24]);
  resultIcon(g, 'crate', coinReward ? -172 : -68, totals, 1.45);
  if (coinReward) resultIcon(g, 'coin', RECEIPT_COIN_X, totals, 1.45);
}

/** Animate the existing printed stars, out of phase, behind the item and text. */
export function playReceiptStars(panel: Node, heroY: number): () => void {
  const layer = new Node('ReceiptStars');
  layer.layer = panel.layer;
  layer.parent = panel;
  layer.setSiblingIndex(1); // Above the paper ink, below the receipt content.
  const positions = [[-160, 20, 12], [147, 39, 10], [124, -60, 7], [-124, -52, 6]] as const;
  const stars = positions.map(([x, y, s]) => {
    const node = new Node('ReceiptStar');
    node.layer = panel.layer;
    node.parent = layer;
    node.setPosition(x, heroY + y, 0);
    node.addComponent(UITransform);
    const art = node.addComponent(Graphics);
    poly(art, '#DAA455', [0, s, s / 3, s / 3, s, 0, s / 3, -s / 3, 0, -s, -s / 3, -s / 3, -s, 0, -s / 3, s / 3]);
    return node;
  });
  const clock = { t: 0 };
  const draw = (): void => {
    stars.forEach((node, i) => {
      const pulse = Math.sin(Math.PI * (clock.t + i * 0.29)) ** 4;
      const scale = 0.84 + 0.25 * pulse;
      node.setScale(scale, scale, 1);
    });
  };
  draw();
  const motion = tween(clock).to(3.8, { t: 1 }, { onUpdate: draw })
    .call(() => { clock.t = 0; }).union().repeatForever().start();
  return () => {
    motion.stop();
    if (layer.isValid) { layer.active = false; layer.destroy(); }
  };
}

export function drawResultSeal(g: Graphics, check: Graphics, withItem: boolean): void {
  const x = withItem ? 71 : 0, y = withItem ? -61 : 0;
  disk(g, x, y, withItem ? 32 : 59, '#FEF5E1');
  disk(g, x, y, withItem ? 26 : 50, '#245641');
  disk(g, x, y + 2, withItem ? 23 : 46, '#347455');
  check.node.setPosition(x, y, 0);
  resultIcon(check, 'check', 0, 0, withItem ? 1.11 : 2.45, '#FFF4D3');
}

export function drawCollectionPill(g: Graphics): void {
  box(g, 0, 0, 145, 41, 19, '#E9EBD6');
  resultIcon(g, 'stall', -44, 0, 0.95, '#5C6244');
}

export function drawResultButton(g: Graphics, width: number, height: number, kind: ResultIcon, primary: boolean, iconX = primary ? -78 : 0): void {
  drawMarketPlate(g, width, height, primary ? 'primary' : 'secondary', Math.min(24, height / 2));
  resultIcon(g, kind, iconX, 0, primary ? 1.38 : 1.35, primary ? '#FFF1CE' : ink);
}
