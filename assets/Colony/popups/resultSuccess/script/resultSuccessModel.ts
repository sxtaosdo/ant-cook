import mk from 'mk';
import type { CollectionFeedback } from '../../../scripts/presentation/constructionPresentation';
import type { SuccessReceiptRoute } from '../../resultPopupNav';

/** 胜利结算 Model：关卡、运送数、是否有下一关。 */
export class ResultSuccessModel extends mk.MVCModelBase {
  public level = 0;
  public transported = 0;
  public hasNextLevel = false;
  public coins = 0;
  public preview = false;
  public rewardText = '';
  public adPending = false;
  public daily = false;
  public activityTitle?: string;
  public activityExpired = false;
  public adAvailable = false;
  public route: SuccessReceiptRoute = 'next';
  public collection: CollectionFeedback | undefined;
  public onVictoryStamp?: () => void;
}
