import { QUEENS, type QueenId } from './antParameters';
export { DAILY_GIFT_DIAMONDS, QUEENS, SUPPLY_BUNDLES, type QueenCart, type QueenId } from './antParameters';

export const STORED_TOOLS = ['trowel', 'compass', 'swap', 'recall', 'clip', 'lamp', 'rake', 'tray'] as const;
export type StoredTool = typeof STORED_TOOLS[number];
export type BundleItem = Readonly<{ tool: Exclude<StoredTool, 'compass'>; count: number }>;
export interface SupplyBundle {
  readonly id: string; readonly title: string; readonly currency: 'coins' | 'diamonds'; readonly price: number;
  readonly contents: readonly BundleItem[]; readonly bonus?: BundleItem;
}
export const DEFAULT_QUEEN: QueenId = 'harbor';
export const queenFor = (id: unknown) => QUEENS.find(queen => queen.id === id);
export const dailyGiftId = (day: string): string => `shop-gift:${day}`;
export const BUNDLE_REQUEST = /^[a-z0-9-]{1,80}$/;
export interface BundleReceipt { readonly bundleId: string; readonly currency: SupplyBundle['currency']; readonly price: number; readonly giftSpent: number }
export interface BundleSave { giftDiamonds: number; legacyOffer: boolean; receipts: Record<string, BundleReceipt> }
export const freshBundleSave = (legacyOffer = false): BundleSave => ({ giftDiamonds: 0, legacyOffer, receipts: {} });

export function spendDiamonds(state: { diamonds: number; bundleShop: BundleSave }, price: number): number {
  if (state.diamonds < price) throw new Error('钻石不足');
  const fromGift = Math.min(state.diamonds, price, state.bundleShop.giftDiamonds);
  state.diamonds -= price; state.bundleShop.giftDiamonds -= fromGift;
  return fromGift;
}
