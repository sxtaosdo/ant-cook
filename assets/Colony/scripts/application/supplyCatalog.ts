export const STORED_TOOLS = ['trowel', 'compass', 'swap', 'recall', 'clip', 'lamp', 'rake', 'tray'] as const;
export type StoredTool = typeof STORED_TOOLS[number];
export type BundleItem = Readonly<{ tool: Exclude<StoredTool, 'compass'>; count: number }>;
export interface SupplyBundle {
  readonly id: string; readonly title: string; readonly currency: 'coins' | 'diamonds'; readonly price: number;
  readonly contents: readonly BundleItem[]; readonly bonus?: BundleItem;
}
const item = (tool: BundleItem['tool'], count = 1): BundleItem => ({ tool, count });
export const SUPPLY_BUNDLES: readonly SupplyBundle[] = [
  { id: 'mobile', title: '夜市机动箱', currency: 'diamonds', price: 100, contents: [item('trowel', 2), item('swap', 2)], bonus: item('recall', 2) },
  { id: 'start', title: '开工小铲包', currency: 'coins', price: 120, contents: [item('trowel', 3)] },
  { id: 'dispatch', title: '调度顺手包', currency: 'coins', price: 150, contents: [item('swap'), item('clip')] },
  { id: 'rescue', title: '救场随行包', currency: 'coins', price: 180, contents: [item('recall'), item('rake')] },
  { id: 'restock', title: '补货搭档包', currency: 'coins', price: 200, contents: [item('trowel', 2), item('clip')] },
];
export const DAILY_GIFT_DIAMONDS = 30;

/** Ant-local role labels and launch values, not shared character names or real-money SKUs. */
export const QUEENS = [
  { id: 'harbor', title: '港口蚁后', theme: 'tropical-fruit', habitat: '热带果港', unlockLevel: 12, carriage: '木推车', cartTrim: 'wood', portrait: 'assets/Colony/art/toy-market/ui/hard-level-queen.png', hardSupply: 1, rushMs: 8000, price: null },
  { id: 'greenhouse', title: '菜棚蚁后', theme: 'tropical-vegetable', habitat: '夏日菜棚', unlockLevel: 24, carriage: '竹篮棚车', cartTrim: 'basket', portrait: 'assets/Colony/art/toy-market/ui/greenhouse-queen.png', hardSupply: 1, rushMs: 10000, price: { currency: 'coins', amount: 900 } },
  { id: 'orchard', title: '果园蚁后', theme: 'orchard-fruit', habitat: '四季果园', unlockLevel: 36, carriage: '果框厢车', cartTrim: 'orchard', portrait: 'assets/Colony/art/toy-market/ui/orchard-queen.png', hardSupply: 2, rushMs: 6000, price: { currency: 'diamonds', amount: 150 } },
] as const;
export type QueenId = typeof QUEENS[number]['id'];
export type QueenCart = typeof QUEENS[number]['cartTrim'];
export const DEFAULT_QUEEN: QueenId = 'harbor';
export const queenFor = (id: unknown) => QUEENS.find(queen => queen.id === id);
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
