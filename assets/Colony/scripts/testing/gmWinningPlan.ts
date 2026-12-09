import type { ColonyFlowModel } from '../gameModel';

// Leave room under half a second for a frame, dry run and slot animation.
export const GM_ATTEMPT_MS = 180;
export interface GmWinningStep { readonly before: string; readonly after: string; readonly stackId: string }
export type GmSearchResult = { readonly kind: 'solved'; readonly plan: GmWinningStep[] }
  | { readonly kind: 'exhausted' | 'budget' | 'cancelled' };

const clock = (): number => globalThis.performance?.now() ?? Date.now();

/** Certify a full tool-free continuation before issuing any input. Browser search yields between branches. */
export async function findGmWinningPlan(model: ColonyFlowModel, current: () => boolean,
  yieldFrame: () => Promise<void> = async () => {}): Promise<GmSearchResult> {
  if (!model.selectionWaveSettled || !current()) return { kind: 'cancelled' };
  const states = new Set<string>();
  // The live main catalog lists each queue in certified selection order. Read the loaded board
  // rather than applying stale level-number overrides to rebuilt, archived, or sandbox boards.
  const rank = new Map(model.snapshot().stacks.map((group, index) => [group.id, index]));
  const deadline = clock() + 4500;
  let slice = clock(), interrupted: 'budget' | 'cancelled' | undefined;
  const stop = (): boolean => {
    if (!current()) interrupted = 'cancelled';
    else if (clock() >= deadline || states.size >= 6000) interrupted = 'budget';
    return Boolean(interrupted);
  };
  const visit = async (state: ColonyFlowModel, steps: GmWinningStep[]): Promise<GmWinningStep[] | null> => {
    if (stop()) return null;
    const before = state.planningKey();
    if (states.has(before)) return null;
    states.add(before);
    for (const stackId of state.planningChoices().sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity))) {
      if (clock() - slice > 12) { await yieldFrame(); slice = clock(); }
      if (stop()) return null;
      const child = state.projectSettledSelection(stackId), result = child.planningResult;
      if (result === 'FAIL') continue;
      const path = [...steps, { before, after: child.planningKey(), stackId }];
      if (result === 'SUCCESS') return path;
      const rest = await visit(child, path);
      if (rest) return rest;
    }
    return null;
  };
  const plan = await visit(model.copyForPlanning(), []);
  return plan ? { kind: 'solved', plan } : { kind: interrupted ?? 'exhausted' };
}

/** Look for a safe early launch without waiting for all older pickups. Do not mutate the real round. */
export function nextGmLaunch(model: ColonyFlowModel, plan: readonly GmWinningStep[], visible: (id: string) => boolean):
  { readonly stackId: string; readonly rest: GmWinningStep[] } | null {
  if (!plan.length) return null;
  const legal = new Set(model.planningChoices());
  if (!legal.size) return null;
  const first = plan[0]!;
  if (legal.has(first.stackId) && visible(first.stackId) && model.selectionWaveSettled && first.before === model.planningKey()) {
    return { stackId: first.stackId, rest: plan.slice(1) };
  }
  // Most overlaps reach exactly the same checkpoint without any tail replay. If they don't,
  // certify the remaining sequence on the new board. Bound each probe on the UI thread.
  const deadline = clock() + 92;
  const verifyTail = (state: ColonyFlowModel, tail: readonly GmWinningStep[]): GmWinningStep[] | null => {
    if (state.planningResult === 'SUCCESS') return [];
    let cursor = state;
    const certified: GmWinningStep[] = [];
    for (const step of tail) {
      if (cursor.planningResult !== 'PLAYING' || !cursor.planningChoices().includes(step.stackId) || clock() >= deadline) return null;
      const before = cursor.planningKey();
      if (before === step.before) {
        const suffix = tail.slice(certified.length);
        if (suffix.every((next, i) => !i || suffix[i - 1]!.after === next.before)) return [...certified, ...suffix];
      }
      cursor = cursor.projectSettledSelection(step.stackId);
      certified.push({ before, after: cursor.planningKey(), stackId: step.stackId });
      if (cursor.planningResult === 'SUCCESS') return certified;
    }
    return null;
  };
  for (const [index, step] of plan.entries()) {
    if (!legal.has(step.stackId) || !visible(step.stackId)) continue;
    if (clock() >= deadline) break;
    const outcome = model.projectSettledSelection(step.stackId);
    if (outcome.planningResult === 'FAIL') continue;
    const tail = plan.filter((_, i) => i !== index);
    const outcomeKey = outcome.planningKey();
    const rest = index === 0 && outcomeKey === first.after ? tail : verifyTail(outcome, tail);
    if (!rest) continue;
    const reversed = model.projectSettledSelection(step.stackId, true);
    if (reversed.planningResult === 'FAIL') continue;
    if (reversed.planningKey() === outcomeKey || verifyTail(reversed, rest)) return { stackId: step.stackId, rest };
  }
  return null;
}
