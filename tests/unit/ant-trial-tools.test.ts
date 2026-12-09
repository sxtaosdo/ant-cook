import assert from 'node:assert/strict';
import test from 'node:test';
import { ColonyFlowModel } from '../../assets/Colony/scripts/gameModel';
import type { DevelopmentLevelConfig } from '../../assets/Colony/scripts/application/levelCatalog';

function rules(options: { linked?: boolean } = {}): ColonyFlowModel {
  const level: DevelopmentLevelConfig = {
    level: 1, sourceId: 'trial-tools', shape: 'PROVISIONAL_ORANGE_POP', rows: 3, columns: 3, initialSlots: 5,
    cells: Array.from({ length: 9 }, (_, n) => ({ id: `cell-${n}`, row: Math.floor(n / 3), column: n % 3,
      color: n === 0 || n === 4 ? 'blue' : 'berry', ...(n === 8 ? { keyId: 'food' } : {}) })),
    groups: [
      { id: 'blue', color: 'blue', pile: 0, depth: 0, count: 2, ...(options.linked ? { linkId: 'pair' } : {}) },
      { id: 'hidden', color: 'berry', pile: 0, depth: 1, count: 1, mystery: true },
      { id: 'berry', color: 'berry', pile: 1, depth: 0, count: 4 },
      { id: 'linked-peer', color: 'berry', pile: 2, depth: 0, count: 1, ...(options.linked ? { linkId: 'pair' } : {}) },
      { id: 'locked', color: 'berry', pile: 3, depth: 0, count: 1, lockId: 'food' },
    ],
  };
  return new ColonyFlowModel({ levels: [level] }, 'animation');
}

const stacks = (play: ColonyFlowModel) => Object.fromEntries(play.snapshot().stacks.map(item => [item.id, item]));

test('trial flag swaps real queue heads and their successors, without exposing hidden cargo or occupying a slot', () => {
  const play = rules(), before = play.snapshot(), key = play.planningKey();
  assert.deepEqual(play.swapTargets(), ['blue', 'berry', 'linked-peer']);
  assert.equal(play.swapHeads('blue', 'hidden'), false);
  assert.equal(play.swapHeads('blue', 'locked'), false);
  assert.equal(play.swapHeads('blue', 'blue'), false);
  assert.deepEqual(play.usedToolList(), []);
  assert.deepEqual(play.snapshot(), before);
  assert.equal(play.swapHeads('blue', 'berry'), true);
  assert.notEqual(play.planningKey(), key);
  assert.deepEqual(play.snapshot().board, before.board);
  assert.deepEqual(play.snapshot().slots, before.slots);
  const after = stacks(play);
  assert.equal(after.blue!.pile, 1);
  assert.equal(after.berry!.pile, 0);
  assert.equal(after.hidden!.revealed, undefined);
  assert.equal(play.swapHeads('blue', 'berry'), false);
  assert.deepEqual(play.usedToolList(), ['swap']);
  play.selectStack('blue');
  assert.equal(stacks(play).hidden!.accessible, false);
  play.selectStack('berry');
  assert.equal(stacks(play).hidden!.revealed, true);
  play.reset();
  assert.deepEqual(play.usedToolList(), []);
  assert.equal(stacks(play).blue!.pile, 0);
});

test('trial whistle returns only the remaining amount after all pickups have settled; re-selection cannot collect them twice', () => {
  const play = rules();
  assert.equal(play.recallSlot(0), false);
  play.selectStack('blue');
  assert.equal(play.canRecallSlot(0), false, 'still dispatchable');
  const delivery = play.dispatchOne().find(e => e.phase === 'SPAWN')!;
  assert.equal(delivery.cellId, 'cell-0');
  assert.equal(play.recallSlot(0), false, 'one cell already reserved');
  play.completeTransport(delivery.cellId!);
  assert.deepEqual(play.recallTargets(() => true), [], 'presenter can fence returning workers');
  const stopped = play.snapshot();
  assert.deepEqual(play.recallTargets(), [0]);
  assert.equal(play.recallSlot(0), true);
  assert.equal(play.snapshot().slots[0], null);
  assert.equal(stacks(play).blue!.count, 1);
  assert.equal(stacks(play).blue!.accessible, true);
  assert.equal(stacks(play).hidden!.accessible, false);
  assert.equal(stacks(play).hidden!.revealed, true, 'do not hide known cargo again');
  assert.equal(play.snapshot().transported, stopped.transported);
  assert.deepEqual(play.snapshot().board, stopped.board);
  assert.equal(play.lastEventList().some(event => ['INTERACT', 'SPAWN', 'RELEASE'].includes(event.phase)), false);
  play.selectStack('blue');
  assert.equal(play.snapshot().slots[0]?.remaining, 1);
  assert.equal(play.recallSlot(0), false, 'one use per attempt');
  assert.deepEqual(play.usedToolList(), ['recall']);
});

test('neither trial tool can detach one member of a linked order', () => {
  const play = rules({ linked: true });
  assert.deepEqual(play.swapTargets(), ['berry']);
  assert.equal(play.swapHeads('blue', 'berry'), false);
  play.selectStack('blue');
  const delivery = play.dispatchOne().find(e => e.phase === 'SPAWN')!;
  play.completeTransport(delivery.cellId!);
  assert.equal(play.recallSlot(0), false);
  assert.equal(play.snapshot().slots[0]?.stackId, 'blue');
  assert.deepEqual(play.usedToolList(), []);
});
