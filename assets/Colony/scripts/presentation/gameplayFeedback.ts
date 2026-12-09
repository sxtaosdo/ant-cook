import type { GameColor, GameplayFeedback, SlotStackState } from '../gameModel';

/** Text-only projection of model facts, shared by the existing HUD and toast. */
export class GameplayFeedbackText {
  private static readonly colors: Readonly<Record<GameColor, string>> = {
    berry: '莓红', citrus: '柑橘', leaf: '叶绿', plum: '紫', blue: '蓝', cocoa: '棕',
    gold: '金', orange: '橙', yellow: '黄', white: '白', cream: '奶油', charcoal: '炭灰',
  };

  public static status(feedback: GameplayFeedback): string {
    const slots = `槽位 ${feedback.totalSlots - feedback.emptySlots}/${feedback.totalSlots}`;
    if (feedback.failureReason === 'slots') return `${slots} · 空槽不足，且无可运输颜色，无法继续`;
    if (feedback.failureReason === 'blocked') return `${slots} · 无可取数字组，且无可运输颜色，无法继续`;
    const colors = feedback.transportColors.map(color => this.colors[color]).join('、');
    return `${slots} · ${colors ? `可运 ${colors}` : feedback.pendingDeliveries > 0 ? '搬运中' : '暂无可运输颜色'}`;
  }

  public static retryAdvice(feedback: GameplayFeedback, slots: readonly (SlotStackState | null)[], lastStackIds: readonly string[]): string {
    if (!feedback.failureReason) return this.status(feedback);
    const recent = slots.find(slot => slot && lastStackIds.includes(slot.stackId));
    const stalled = recent ?? slots.find(slot => slot !== null);
    if (feedback.failureReason === 'blocked') return '没有能出发的数字组。\n重试时先搬外侧够得到的颜色。';
    const used = feedback.totalSlots - feedback.emptySlots;
    const cause = stalled ? `${this.colors[stalled.color]}还在占槽` : '槽里的颜色暂时搬不到';
    return `槽位 ${used}/${feedback.totalSlots} · ${cause}\n${feedback.emptySlots > 0 ? '重试时先腾出足够空槽，再派连组。' : '重试时先搬外侧能搬走的颜色。'}`;
  }

  public static selection(feedback: GameplayFeedback, explainLinkedShortage = false): string {
    const selection = feedback.selection;
    if (!selection) return '';
    switch (selection.reason) {
      case 'finished': return '本局已结束';
      case 'missing': return '数字组已不可用';
      case 'selected': return '这组已入槽';
      case 'locked': return '这组尚未解锁';
      case 'covered': return '先取走前方数字组；连体组需全部可取';
      case 'slots': return explainLinkedShortage && (selection.requiredSlots ?? 0) > 1
        ? `这组要 ${selection.requiredSlots} 槽，现在空 ${feedback.emptySlots} 槽` : '';
      default: return '';
    }
  }
}