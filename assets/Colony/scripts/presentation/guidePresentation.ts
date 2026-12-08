import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import { ColonyGuideView } from '../../ui/guide/guideView';

/** Teach on the actual first board, using accepted inputs and the real slot-release event. */
export class GuidePresentation {
  private active: { view: ColonyGuideView; generation: number; roundId: string; seen: Set<string>; timer?: ReturnType<typeof setTimeout> } | null = null;
  public constructor(private readonly context: ColonySceneBootstrap) {}
  public get visible(): boolean { return this.active !== null; }

  public open(): void {
    const c = this.context, p = c.progress, round = c.round, board = c.play?.snapshot();
    const frame = c.boardView?.node.getChildByName('BoardFrame');
    if (this.active || c.destroyed || c.progressPopup || c.gm?.autoEnabled || round?.mode !== 'main' || round.levelId !== 1
      || p?.readGuide().status !== 'pending' || p.nextLevel() !== 1 || !board || board.result !== 'PLAYING' || !c.playRoot?.activeInHierarchy
      || !c.stackRoot || !frame?.activeInHierarchy || !c.slotView?.slots[0]) return;
    const owner = { generation: c.generation, roundId: round.id, seen: new Set<string>(), view: new ColonyGuideView(c.playRoot, frame, () => {
      if (!this.current(owner)) return;
      if (!this.active?.timer) {
        try { p.skipGuide(); } catch { c.toast.show('引导设置未保存，下次进入可能再显示', 'guide-save'); }
      }
      void this.cancel();
    }) };
    this.active = owner;
    board.slots.forEach((slot, index) => { if (slot) this.selected(slot.stackId, index); });
    if (owner.seen.size) return;
    const exposed = new Set(board.exposedCellIds);
    const colors = new Set(board.board.filter(cell => exposed.has(cell.id)).map(cell => cell.color));
    const choice = board.stacks.find(stack => stack.accessible && !stack.selected && (!stack.mystery || stack.revealed) && colors.has(stack.color));
    owner.view.show('choose', choice ? c.stackRoot.getChildByName(`stack-${choice.id}`) : null);
  }

  public selected(stackId: string, slot: number): void {
    const owner = this.active;
    if (!owner || !this.current(owner) || owner.timer) return;
    if (!owner.seen.size) owner.view.show('carry', this.context.slotView?.slots[slot] ?? null);
    owner.seen.add(stackId);
  }

  public released(stackId: string, slot: number): void {
    const owner = this.active;
    if (!owner || !this.current(owner) || !owner.seen.has(stackId) || owner.timer) return;
    const c = this.context;
    owner.view.show('free', c.slotView?.slots[slot] ?? null);
    owner.timer = setTimeout(() => { if (this.current(owner)) void this.cancel(); }, 3600);
    try { c.progress?.finishPlayGuide(owner.roundId); }
    catch { c.toast.show('引导进度未保存，仍可继续搬运', 'guide-save'); }
  }

  private current(owner: NonNullable<GuidePresentation['active']>): boolean {
    const c = this.context;
    return this.active === owner && !c.destroyed && c.generation === owner.generation && c.round?.id === owner.roundId;
  }

  public async cancel(): Promise<void> {
    const owner = this.active; this.active = null;
    if (!owner) return;
    if (owner.timer) clearTimeout(owner.timer);
    owner.view.dispose();
  }
}
