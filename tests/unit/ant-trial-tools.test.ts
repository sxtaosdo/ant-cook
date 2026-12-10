import assert from 'node:assert/strict';
import test from 'node:test';
import { ColonyFlowModel } from '../../assets/Colony/scripts/gameModel';
import type { DevelopmentLevelConfig } from '../../assets/Colony/scripts/application/levelCatalog';

function rules(options: { linked?: boolean; knownNext?: boolean } = {}): ColonyFlowModel {
  const level: DevelopmentLevelConfig = {
    level: 1, sourceId: 'trial-tools', shape: 'PROVISIONAL_ORANGE_POP', rows: 3, columns: 3, initialSlots: 5,
    cells: Array.from({ length: 9 }, (_, n) => ({ id: `cell-${n}`, row: Math.floor(n / 3), column: n % 3,
      color: n === 0 || n === 4 ? 'blue' : 'berry', ...(n === 8 ? { keyId: 'food' } : {}) })),
    groups: [
      { id: 'blue', color: 'blue', pile: 0, depth: 0, count: 2, ...(options.linked ? { linkId: 'pair' } : {}) },
      { id: 'hidden', color: 'berry', pile: 0, depth: 1, count: 1, ...(!options.knownNext ? { mystery: true } : {}) },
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

test('clip takes only the known second block into a real empty slot and leaves the head in place', () => {
  const hidden = rules(); assert.equal(hidden.clipStack('hidden'), false); assert.deepEqual(hidden.usedToolList(), []);
  const linked = rules({ linked: true, knownNext: true }); assert.equal(linked.clipStack('hidden'), false);
  const play = rules({ knownNext: true });
  assert.deepEqual(play.clipTargets(), ['hidden']); assert.equal(play.clipStack('blue'), false);
  assert.equal(play.clipStack('hidden'), true); assert.equal(play.snapshot().slots[0]?.stackId, 'hidden');
  assert.ok(stacks(play).blue?.accessible); assert.deepEqual(play.usedToolList(), ['clip']);
  assert.deepEqual(play.clipTargets(), []);
});

test('lamp is advisory; rake clears up to three adjoining outer cargo tiles, never keys or reservations', () => {
  const play = rules(); const before = play.snapshot(); const hint = play.useLamp();
  assert.equal(hint?.stackId, 'blue'); assert.deepEqual(hint?.cells, ['cell-0']);
  assert.deepEqual(play.snapshot(), before); assert.equal(play.useLamp(), null);
  play.selectStack('blue'); const held = play.dispatchOne().find(event => event.phase === 'SPAWN')!.cellId!;
  assert.equal(play.rakeCargo(held), false); assert.equal(play.rakeCargo('cell-8'), false);
  assert.equal(play.rakeCargo('cell-4'), false);
  assert.equal(play.rakeCargo('cell-1'), true);
  const removed = play.lastEventList().filter(e => e.phase === 'INTERACT');
  assert.ok(removed.length >= 1 && removed.length <= 3);
  assert.ok(removed.every(e => e.color === 'berry' && e.cellId !== 'cell-8'));
  assert.equal(play.snapshot().board.find(c => c.id === held)?.cleared, false);
  assert.equal(play.rakeCargo('cell-6'), false);
  assert.equal(play.completeTransport(held).some(e => e.phase === 'INTERACT'), true);
});

test('the reserve tray parks a stopped singleton exactly once and cannot dispatch or duplicate its cargo', () => {
  const play = rules(); play.selectStack('blue');
  const out = play.dispatchOne().find(e => e.phase === 'SPAWN')!;
  assert.equal(play.parkSlot(0), false);
  play.completeTransport(out.cellId!);
  assert.deepEqual(play.trayTargets(() => true), []);
  const before = play.snapshot();
  assert.equal(play.parkSlot(0), true); assert.equal(play.snapshot().slots[0], null);
  assert.deepEqual(play.snapshot().parked, before.slots[0]);
  assert.deepEqual(play.snapshot().board, before.board); assert.deepEqual(play.dispatchOne(), []);
  assert.equal(play.returnParkedSlot(), true); assert.equal(play.returnParkedSlot(), false);
  assert.deepEqual(play.snapshot().slots[0], before.slots[0]); assert.equal(play.parkSlot(0), false);
  play.reset(); assert.equal(play.snapshot().parked, undefined); assert.deepEqual(play.usedToolList(), []);
});

test('hard bonus grants one free use only and preserves the shovel inventory path', () => {
  const play = rules();
  assert.ok(!play.hardSupplyPool().includes('clip'), 'cannot roll a structurally unavailable clip');
  assert.ok(play.hardSupplyPool().includes('recall'), 'whistle can apply later even though slots start empty');
  assert.equal(play.grantHardSupply('trowel'), true);
  assert.equal(play.grantHardSupply('swap'), false);
  assert.equal(play.freeToolCount('trowel'), 2);
  assert.equal(play.freeToolCount('swap'), 1);
  play.useTrowel(); assert.equal(play.freeToolCount('trowel'), 1); assert.equal(play.canUseExtraSupply('trowel'), false);
  play.useTrowel(); assert.equal(play.freeToolCount('trowel'), 0); assert.throws(() => play.useTrowel());
  assert.equal(play.canUseExtraSupply('trowel'), true); play.useExtraSupply('trowel');
  assert.equal(play.freeToolCount('trowel'), 0); assert.equal(play.canUseExtraSupply('trowel'), false);
  assert.equal(play.snapshot().transported, 3); assert.deepEqual(play.usedToolList(), ['trowel']);
  play.reset(); assert.equal(play.freeToolCount('trowel'), 1);
});

test('the orchard queen rolls one tool type and adds two uses without expanding the stored supply path', () => {
  const play = rules();
  assert.equal(play.grantHardSupply('trowel', 2), true);
  assert.equal(play.grantHardSupply('trowel', 2), false);
  assert.equal(play.freeToolCount('swap'), 1);
  for (const left of [2, 1, 0]) { play.useTrowel(); assert.equal(play.freeToolCount('trowel'), left); }
  assert.throws(() => play.useTrowel());
  assert.deepEqual(play.usedToolList(), ['trowel']);
  play.reset(); assert.equal(play.freeToolCount('trowel'), 1);
});

test('a bonus tray never replaces a parked order; returning it is not another use', () => {
  const play = rules(); assert.equal(play.grantHardSupply('tray'), true);
  play.selectStack('blue'); play.completeTransport(play.dispatchOne().find(e => e.phase === 'SPAWN')!.cellId!);
  assert.equal(play.parkSlot(0), true);
  assert.equal(play.parkSlot(0), false); assert.deepEqual(play.trayTargets(), []); assert.equal(play.freeToolCount('tray'), 1);
  assert.equal(play.returnParkedSlot(), true); assert.equal(play.freeToolCount('tray'), 1);
  assert.equal(play.parkSlot(0), true); assert.equal(play.returnParkedSlot(), true); assert.equal(play.freeToolCount('tray'), 0);
  assert.equal(play.parkSlot(0), false);
});
