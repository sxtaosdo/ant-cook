import { Color, Graphics, Node, Sprite, UITransform } from 'cc';

export type MarketMaterial = 'paper' | 'primary' | 'secondary' | 'active';
export const MARKET_INK = '#4B3026';
export const MARKET_CREAM = '#FFF2D6';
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