import type { Node, Sprite } from 'cc';
import type { CollectionFeedback } from '../scripts/presentation/constructionPresentation';

export type ResultPopupKind = 'success' | 'fail';
export type ResultPopupEvent = 'primary' | 'home';
export type ResultPopupAction = 'continue' | 'home';
export type CollectionSoundPhase = 'lift' | 'flight' | 'catch';

/** 打开结算弹窗时的种子数据。 */
export interface ResultPopupSeed {
  readonly level: number;
  readonly transported: number;
  readonly hasNextLevel: boolean;
  readonly coins?: number;
  readonly preview?: boolean;
  readonly daily?: boolean;
  readonly adAvailable?: boolean;
  readonly themeBoundary?: boolean;
  readonly activityTitle?: string;
  readonly activityExpired?: boolean;
  readonly collection?: CollectionFeedback;
}

export type SuccessReceiptRoute = 'next' | 'stall' | 'replay';

/** Opening or lighting a stall celebrates the delivery without interrupting the chapter. */
export function successReceiptRoute(seed: Pick<ResultPopupSeed, 'daily' | 'hasNextLevel' | 'themeBoundary' | 'collection' | 'activityTitle'>): SuccessReceiptRoute {
  if (seed.daily || seed.activityTitle) return 'replay';
  if (!seed.hasNextLevel || (seed.themeBoundary && seed.collection?.milestone === 'complete')) return 'stall';
  return 'next';
}

/** 结算弹窗导航回调合同。 */
export type ResultCoinReceipt = { target(): Sprite | null; layer?(): Node | null; release(): void; startSound?(): (() => void) | undefined };

export interface ResultPopupNav {
  readonly onContinue: () => void | Promise<void>;
  readonly onHome: () => void | Promise<void>;
  readonly onAd?: (present?: (amount: number, receipt: ResultCoinReceipt) => Promise<void>) => Promise<string>;
  readonly canAd?: () => boolean;
  readonly isAdPending?: () => boolean;
  readonly canNavigate?: () => boolean;
  readonly coinFlight?: ResultCoinReceipt;
  readonly onCollectionSound?: (phase: CollectionSoundPhase) => void;
  readonly onVictoryStamp?: () => void;
  readonly onFailureShown?: () => void;
}

/** 将结算弹窗按钮事件映射为页面导航动作。 */
export function resolveResultPopupAction(
  kind: ResultPopupKind,
  event: ResultPopupEvent,
  hasNextLevel: boolean,
  daily = false,
  visitStall = false,
): ResultPopupAction {
  if (event === 'home') return 'home';
  if (kind === 'fail') return 'continue';
  return daily || hasNextLevel || visitStall ? 'continue' : 'home';
}

/** 吞掉 MK UI「中断」错误，其它异常继续抛出。 */
export async function swallowMkInterrupt(task: Promise<void>): Promise<void> {
  try {
    await task;
  } catch (error) {
    if (error !== '中断') throw error;
  }
}
