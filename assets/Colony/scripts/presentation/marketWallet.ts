import { Color, Graphics, Label, Node, sys, UITransform, view } from 'cc';

export const WALLET_WIDTH = 91;
export const WALLET_HEIGHT = 35;
export const WALLET_PITCH = 100;
export const COIN_ICON_CENTER = -29.5;
// The gem is baked into its 273 × 105 plate, at x=45 (capsule midpoint 136.5).
const DIAMOND_ICON_CENTER = -30.5;
const INK = '#203C3D';

/** Use the same safe-area scale in the page and in the independently mounted popup wallet. */
export function marketViewport() {
  const { width, height } = view.getVisibleSize(), origin = view.getVisibleOrigin();
  const safe = sys.getSafeAreaRect(false);
  const left = -width / 2 + Math.max(0, safe.x - origin.x);
  const right = width / 2 - Math.max(0, origin.x + width - safe.x - safe.width);
  const top = height / 2 - Math.max(0, origin.y + height - safe.y - safe.height);
  const bottom = -height / 2 + Math.max(0, safe.y - origin.y);
  const unit = Math.min((right - left) / 360, (top - bottom) / 625);
  return { width, height, left, right, top, bottom, unit };
}

/** Both prefabs use the same Home wallet sprites; this owns their type, sizing and shop mark. */
export function fitWalletCapsule(amount: Label, unit: number, shopMark?: Node): void {
  amount.node.parent!.getComponent(UITransform)!.setContentSize(WALLET_WIDTH * unit, WALLET_HEIGHT * unit);
  const diamond = Boolean(shopMark);
  amount.node.setPosition((diamond ? 3.5 : 10) * unit, 0, 0);
  amount.node.getComponent(UITransform)!.setContentSize((diamond ? 47 : 59) * unit, 30 * unit);
  amount.fontSize = 14 * unit;
  amount.lineHeight = 17 * unit;
  amount.useSystemFont = true;
  amount.fontFamily = 'Arial';
  amount.isBold = true;
  amount.color = new Color(INK);
  amount.horizontalAlign = Label.HorizontalAlign.CENTER;
  amount.verticalAlign = Label.VerticalAlign.CENTER;
  amount.overflow = Label.Overflow.SHRINK;
  amount.enableWrapText = false;
  if (!shopMark) return;
  shopMark.setPosition(33.5 * unit, 0, 0);
  shopMark.getComponent(UITransform)!.setContentSize(21 * unit, 28 * unit);
  // Separate the glyph renderer from the button's serialized legacy Sprite.
  let glyph = shopMark.getChildByName('WalletShopGlyph');
  if (!glyph) { glyph = new Node('WalletShopGlyph'); glyph.layer = shopMark.layer; glyph.parent = shopMark; }
  const art = glyph.getComponent(Graphics) ?? glyph.addComponent(Graphics);
  art.clear();
  art.fillColor = new Color('#D4EBE2'); art.circle(0, 0, 8.3 * unit); art.fill();
  art.strokeColor = new Color('#17695E'); art.lineWidth = 2.1 * unit; art.lineCap = Graphics.LineCap.ROUND;
  const arm = 3.8 * unit;
  art.moveTo(-arm, 0); art.lineTo(arm, 0); art.stroke();
  art.moveTo(0, -arm); art.lineTo(0, arm); art.stroke();
}

/** Popup-owned labels stay in their own animator; only the skin and dimensions are shared. */
export function fitPopupWallet(row: Node, coins: Label, diamonds: Label, shopMark: Node): void {
  const { unit } = marketViewport();
  if (!Number.isFinite(unit) || unit <= 0) return;
  row.getComponent(UITransform)!.setContentSize((WALLET_WIDTH + WALLET_PITCH) * unit, WALLET_HEIGHT * unit);
  fitWalletCapsule(coins, unit);
  fitWalletCapsule(diamonds, unit, shopMark);
  coins.node.parent!.setPosition(-WALLET_PITCH * unit / 2, 0, 0);
  diamonds.node.parent!.setPosition(WALLET_PITCH * unit / 2, 0, 0);
  // The receiving coin is a 64 px cutout of the 273 × 105 capsule, centered on the old mark.
  const icon = coins.node.parent!.getChildByName('WalletCoinIcon')!;
  icon.setPosition(COIN_ICON_CENTER * unit, (WALLET_HEIGHT / 210) * unit, 0);
  icon.getComponent(UITransform)!.setContentSize(64 / 3 * unit, 64 / 3 * unit);
  const capsule = diamonds.node.parent!;
  let diamondAnchor = capsule.getChildByName('WalletDiamondAnchor');
  if (!diamondAnchor) {
    diamondAnchor = new Node('WalletDiamondAnchor'); diamondAnchor.layer = capsule.layer; diamondAnchor.parent = capsule;
  }
  diamondAnchor.setPosition(DIAMOND_ICON_CENTER * unit, 0, 0);
}
