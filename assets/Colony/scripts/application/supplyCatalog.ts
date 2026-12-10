export const STORED_TOOLS = ['trowel', 'compass', 'swap', 'recall', 'clip', 'lamp', 'rake', 'tray'] as const;
export type StoredTool = typeof STORED_TOOLS[number];
export type BundleItem = Readonly<{ tool: Exclude<StoredTool, 'compass'>; count: number }>;
export interface SupplyBundle {
  readonly id: string; readonly title: string; readonly currency: 'coins' | 'diamonds'; readonly price: number;
  readonly contents: readonly BundleItem[]; readonly bonus: BundleItem;
}
const item = (tool: BundleItem['tool'], count = 1): BundleItem => ({ tool, count });
export const SUPPLY_BUNDLES: readonly SupplyBundle[] = [
  { id: 'mobile', title: '夜市机动箱', currency: 'diamonds', price: 30, contents: [item('trowel', 2), item('swap', 2)], bonus: item('recall', 2) },
  { id: 'start', title: '开工小铲包', currency: 'coins', price: 120, contents: [item('trowel', 3)], bonus: item('trowel') },
  { id: 'dispatch', title: '调度顺手包', currency: 'coins', price: 150, contents: [item('swap'), item('clip')], bonus: item('lamp') },
  { id: 'rescue', title: '救场随行包', currency: 'coins', price: 180, contents: [item('recall'), item('rake')], bonus: item('tray') },
  { id: 'restock', title: '补货搭档包', currency: 'coins', price: 200, contents: [item('trowel', 2), item('clip')], bonus: item('rake') },
];
export const DAILY_GIFT_DIAMONDS = 1;
export const dailyGiftId = (day: string): string => `shop-gift:${day}`;
export const BUNDLE_REQUEST = /^[a-z0-9-]{1,80}$/;
export interface BundleReceipt { readonly bundleId: string; readonly currency: SupplyBundle['currency']; readonly price: number; readonly giftSpent: number }
export interface BundleSave { giftDiamonds: number; legacyOffer: boolean; receipts: Record<string, BundleReceipt> }
export const freshBundleSave = (legacyOffer = false): BundleSave => ({ giftDiamonds: 0, legacyOffer, receipts: {} });

export function spendDiamonds(state: { diamonds: number; bundleShop: BundleSave }, price: number): number {
  if (state.diamonds < price) throw new Error('钻石不足');
  const fromGift = Math.min(state.bundleShop.giftDiamonds, price);
  state.diamonds -= price; state.bundleShop.giftDiamonds -= fromGift;
  return fromGift;
}
