import type { ColonySceneBootstrap } from '../bootstrap/colonySceneBootstrap';
import { ColonyGuideView } from '../../ui/guide/guideView';

interface GuideRound {
  generation: number;
  roundId: string;
  seen: Set<string>;
  view: ColonyGuideView | null;
}

/** One focused first action. Ordinary transport and the real slot release teach the rest silently. */
export class GuidePresentation {
  private owner: GuideRound | null = null;
  public constructor(private readonly context: ColonySceneBootstrap) {}
  public get visible(): boolean { return Boolean(this.owner?.view); }

  public open(): void {
    const c = this.context, p = c.progress, round = c.round, board = c.play?.snapshot();
    const frame = c.boardView?.node.getChildByName('BoardFrame');
    if (this.owner && this.current(this.owner)) return;
    this.clear();
    if (c.destroyed || c.progressPopup || c.gm?.autoEnabled || round?.mode !== 'main' || round.levelId !== 1
      || p?.readGuide().status !== 'pending' || p.nextLevel() !== 1 || !board || board.result !== 'PLAYING'
      || !c.playRoot?.activeInHierarchy || !c.stackRoot || !frame?.activeInHierarchy) return;
    const owner: GuideRound = { generation: c.generation, roundId: round.id, seen: new Set(), view: null };
    for (const slot of board.slots) if (slot) owner.seen.add(slot.stackId);
    if (owner.seen.size) { this.owner = owner; return; }
    const exposed = new Set(board.exposedCellIds);
    const colors = new Set(board.board.filter(cell => exposed.has(cell.id)).map(cell => cell.color));
    const choice = board.stacks.find(stack => stack.accessible && !stack.selected && (!stack.mystery || stack.revealed) && colors.has(stack.color)
      && c.stackRoot!.getChildByName(`stack-${stack.id}`)?.activeInHierarchy);
    const target = choice && c.stackRoot.getChildByName(`stack-${choice.id}`);
    if (!target) return;
    owner.view = new ColonyGuideView(c.playRoot, frame, target, () => {
      if (!this.current(owner) || !owner.view) return;
      this.clear();
      try { p.skipGuide(); } catch { c.toast.show('引导设置未保存，下次进入可能再显示', 'guide-save'); }
    });
    this.owner = owner;
  }

  public selected(stackId: string): void {
    const owner = this.owner;
    if (!owner || !this.current(owner)) return;
    owner.seen.add(stackId);
    this.hide(owner);
  }

  public released(stackId: string): void {
    const owner = this.owner, c = this.context;
    if (!owner || !this.current(owner) || !owner.seen.has(stackId) || c.gm?.autoEnabled) return;
    this.clear();
    try { c.progress?.finishPlayGuide(owner.roundId); }
    catch { c.toast.show('引导进度未保存，仍可继续搬运', 'guide-save'); }
  }

  private current(owner: GuideRound): boolean {
    const c = this.context;
    return this.owner === owner && !c.destroyed && c.generation === owner.generation && c.round?.id === owner.roundId;
  }

  private hide(owner: GuideRound): void {
    owner.view?.dispose(); owner.view = null;
  }

  private clear(): void {
    const owner = this.owner; this.owner = null;
    if (owner) this.hide(owner);
  }

  public async cancel(): Promise<void> {
    const owner = this.owner;
    // A popup can hide the cue while ants keep moving. Retain only the same round's silent observer.
    if (owner?.seen.size && this.current(owner) && !this.context.gm?.autoEnabled) this.hide(owner);
    else this.clear();
  }
}
