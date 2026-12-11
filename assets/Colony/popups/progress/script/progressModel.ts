import mk from 'mk';
import type { SpriteFrame } from 'cc';
import type { DailyBoard } from '../../../scripts/application/leaderboard/dailyLeaderboard';
import type { LeaderboardEntry } from '../../../scripts/application/leaderboard/leaderboard';
import type { SocialPage } from '../../../scripts/presentation/social/socialPresentation';
import type { PlayerProfileSnapshot } from '../../../scripts/application/playerProfile';
import type { ProductAccountProjection } from '../../../../shell/contracts';
import type { TrialTool } from '../../../scripts/gameModel';
import type { HandbookEmblem } from '../../../scripts/presentation/handbookContent';
import type { SupplyBundle } from '../../../scripts/application/supplyCatalog';

export interface ProgressRow {
  readonly title: string;
  readonly detail: string;
  readonly action: string;
  readonly button: string;
  readonly enabled: boolean;
  readonly toggle?: boolean;
  readonly stage?: number;
  readonly emblem?: HandbookEmblem;
  readonly rewardCoins?: number;
  readonly completion?: number;
  readonly decoration?: string;
  readonly itemId?: string;
  readonly count?: number;
  readonly kind?: 'stall' | 'produce' | 'decoration';
  readonly target?: number;
  readonly iconPath?: string;
  readonly cardStyle?: 'queen' | 'order' | 'heading';
  readonly portraitBackground?: string;
  readonly portraitFrame?: { resolve(): SpriteFrame | null };
  readonly bundleArt?: { resolve(): Promise<{ foreground?: SpriteFrame | null; background?: SpriteFrame | null }> };
  readonly eventEntry?: { resolve(): Promise<{ frame: SpriteFrame | null; detail: string } | undefined> };
  readonly costCurrency?: 'coins' | 'diamonds';
  readonly shopProduct?: { readonly kind?: 'diamonds'; readonly diamonds: number; readonly priceYuan?: number; readonly claimed: boolean; readonly image: 'diamonds-small' | 'diamonds-bag' | 'diamonds-chest' }
    | { readonly kind: 'tool'; readonly tool: 'trowel' | 'compass'; readonly stock: number; readonly coins: number; readonly claimed: boolean; readonly image: 'trowel' | 'compass' };
  readonly basketItems?: readonly { readonly id: string; readonly name: string; readonly count: number; readonly kind: 'stall' | 'produce' | 'decoration'; readonly target: number; readonly iconPath: string }[];
}

/** Coin-paying claim actions share a visible button glyph and a saved receipt origin. */
export function isCoinClaim(action: string): boolean {
  const [kind, tier] = action.split(':');
  if (kind === 'weekend') return tier === '0' || tier === '1';
  if (kind === 'season') return Number(tier) % 5 !== 0;
  return /^(signin$|(?:daily-task|newcomer|achievement|meal|return):)/.test(action);
}

export const DELIVERY_HANDBOOK_TABS = [
  { section: 'daily', title: '每日', node: 'TabDaily' },
  { section: 'achievements', title: '成就', node: 'TabThemes' },
  { section: 'collection', title: '收藏', node: 'TabMarket' },
] as const;
export type DeliveryHandbookTab = typeof DELIVERY_HANDBOOK_TABS[number]['section'];

export interface ToolPanelDetail {
  readonly kind: 'trowel' | 'compass' | 'slot' | TrialTool;
  readonly description: string;
  readonly status: string;
  readonly returning?: boolean;
}

export interface ProgressPage {
  readonly title: string;
  readonly summary: string;
  readonly rows: readonly ProgressRow[];
  readonly layout?: 'activities' | 'activity-detail' | 'confirm' | 'collection' | 'leaderboard' | 'social' | 'settings' | 'shop' | 'speed' | 'gm' | 'gm-levels';
  readonly speed?: { readonly durationText: string; readonly remainingText: string; readonly remainingSeconds: number };
  readonly tool?: ToolPanelDetail;
  readonly gmLevelPicker?: { readonly current: number; readonly count: number };
  readonly settings?: { readonly soundEnabled: boolean; readonly musicEnabled: boolean; readonly inRound: boolean; readonly version: string; readonly userId: string; readonly gmAvailable: boolean;
    readonly account?: ProductAccountProjection;
    readonly profile?: PlayerProfileSnapshot & { readonly avatarColor: string; readonly avatarColors: readonly string[] } };
  readonly leaderboard?: { readonly entries: readonly LeaderboardEntry[]; readonly self: LeaderboardEntry; readonly canVisit?: boolean;
    readonly mode?: 'total' | 'day'; readonly readDay?: () => DailyBoard };
  readonly social?: SocialPage;
  readonly showBack?: boolean;
  readonly activeTab?: DeliveryHandbookTab;
  readonly focusAction?: string;
  readonly shop?: {
    readonly bundles: readonly SupplyBundle[];
    readonly dailyAction: string;
    readonly dailyAvailable: boolean;
    readonly dailyClaimed: boolean;
    readonly legacyOffer: boolean;
    readonly topUp: { readonly title?: string; readonly price: number; readonly short: number } | null;
  };
}

/** The fixed speed popup has one video offer and a close action, without a generic back row. */
export interface SpeedProgressPage extends ProgressPage {
  readonly layout: 'speed';
  readonly speed: NonNullable<ProgressPage['speed']>;
  readonly rows: readonly [ProgressRow & { readonly action: 'ad-speed' }];
  readonly showBack: false;
}

/** 仅持有当前弹窗的投影，不持有玩家存档。 */
export class ProgressModel extends mk.MVCModelBase {
  public page: ProgressPage = { title: '', summary: '', rows: [] };
  public feedback = '';
}
