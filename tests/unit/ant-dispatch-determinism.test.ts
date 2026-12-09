import assert from 'node:assert/strict';
import test from 'node:test';
import { ColonyFlowModel } from '../../assets/Colony/scripts/gameModel';
import type { DevelopmentLevelCatalog } from '../../assets/Colony/scripts/application/levelCatalog';

// Development behavior only: this file makes no claim about Food Hunt's original target order.
function catalog(reverseBottom = false): DevelopmentLevelCatalog {
  const right = { id: 'right', row: 2, column: 2, color: 'white' as const };
  const left = { id: 'left', row: 2, column: 0, color: 'white' as const };
  const top = { id: 'top', row: 0, column: 1, color: 'white' as const };
  return { levels: [{ level: 1, sourceId: 'isolated-current-dispatch-order', shape: 'NIGHT_MARKET', rows: 3, columns: 3,
    cells: reverseBottom ? [left, top, right] : [right, top, left],
    groups: [{ id: 'white', color: 'white', count: 3, pile: 0, depth: 0 }],
  }] };
}
function state(model: ColonyFlowModel) {
  return { snapshot: model.snapshot(), events: model.lastEventList(), dispatch: model.lastDispatchRoundList(),
    tools: model.usedToolList(), suggested: model.suggestedStack() };
}
function replay(model: ColonyFlowModel) {
  model.reset(1);
  const trace: unknown[] = [state(model)];
  model.selectStack('white'); trace.push(state(model));
  const targets: string[] = [];
  for (let index = 0; index < 3; index++) {
    const move = model.dispatchOne().find(event => event.phase === 'MOVE');
    assert.ok(move?.cellId); targets.push(move.cellId);
    trace.push(state(model));
  }
  assert.equal(new Set(targets).size, 3, 'Pending reservations must select distinct cells');
  assert.equal(model.snapshot().result, 'PLAYING');
  for (const id of targets) { model.completeTransport(id); trace.push(state(model)); }
  assert.equal(model.snapshot().result, 'SUCCESS');
  assert.equal(model.snapshot().transported, 3);
  assert.equal(model.snapshot().slots.filter(Boolean).length, 0);
  return { targets, trace };
}

test('current same-color policy uses bottom row first and configured same-row order, rather than column order', () => {
  assert.deepEqual(replay(new ColonyFlowModel(catalog())).targets, ['right', 'left', 'top']);
  assert.deepEqual(replay(new ColonyFlowModel(catalog(true))).targets, ['left', 'right', 'top']);
});

test('identical command traces are deterministic across fresh models and reset after partial or completed transport', () => {
  const expected = replay(new ColonyFlowModel(catalog()));
  for (let iteration = 0; iteration < 3; iteration++) {
    const model = new ColonyFlowModel(catalog());
    assert.deepEqual(replay(model), expected);
    model.reset(1); model.selectStack('white'); model.dispatchOne();
    assert.deepEqual(replay(model), expected, 'Reset must discard prior reservations and exposure cache');
    assert.deepEqual(replay(model), expected, 'A completed prior round must not affect the next replay');
  }
});

test('duplicate selected-group input is rejected without altering a pending dispatch, count, events or tools', () => {
  const model = new ColonyFlowModel(catalog()); model.selectStack('white');
  const target = model.dispatchOne().find(event => event.phase === 'MOVE')!.cellId!;
  const before = state(model);
  for (let index = 0; index < 3; index++) {
    assert.throws(() => model.selectStack('white'), /already selected/);
    assert.deepEqual(state(model), before);
  }
  assert.equal(model.completeTransport(target).filter(event => event.phase === 'INTERACT').length, 1);
  const after = model.snapshot();
  model.completeTransport(target);
  assert.deepEqual(model.snapshot(), after, 'Duplicate delivery cannot transport another cell or decrement again');
});

test('animation completion frees the matching zero slot even with old ants in flight', () => {
  const level = catalog().levels[0]!;
  const model = new ColonyFlowModel({ levels: [{ ...level, groups: [
    { id: 'old', color: 'white', count: 1, pile: 0, depth: 0 },
    { id: 'new', color: 'white', count: 2, pile: 1, depth: 0 },
  ] }] }, 'animation');
  model.selectStack('old');
  const old = model.dispatchReady().flat().find(e => e.phase === 'MOVE')!.cellId!;
  assert.equal(model.snapshot().slots[0]?.remaining, 0);
  assert.equal(model.hasSettlingSlots, true);
  assert.deepEqual(model.finishSlotExit(0, 'wrong'), []);
  assert.deepEqual(model.finishSlotExit(0, 'old').map(e => e.phase), ['RELEASE']);
  assert.equal(model.snapshot().slots[0], null);
  assert.equal(model.feedback().pendingDeliveries, 1);
  model.selectStack('new');
  const next = [0, 1].map(() => model.dispatchReady().flat().find(e => e.phase === 'MOVE')!.cellId!);
  assert.deepEqual(model.finishSlotExit(0, 'old'), []);
  assert.ok(!model.completeTransport(old).some(e => e.phase === 'RELEASE'));
  for (const id of next) assert.ok(!model.completeTransport(id).some(e => e.phase === 'RELEASE'));
  assert.equal(model.snapshot().slots[0]?.stackId, 'new');
  assert.equal(model.snapshot().result, 'PLAYING', 'a final animation cannot be interrupted by settlement');
  assert.deepEqual(model.finishSlotExit(0, 'new').map(e => e.phase), ['RELEASE', 'SUCCESS']);
  assert.equal(model.snapshot().transported, 3);
});

test('exterior scan opens a connected cavity only after pickup, preserves order and handles the 80×80 rim', () => {
  const cells = [
    { id: 'inside', row: 77, column: 77, color: 'white' as const },
    { id: 'left', row: 77, column: 75, color: 'white' as const },
    { id: 'door', row: 79, column: 77, color: 'berry' as const },
    { id: 'top', row: 75, column: 77, color: 'white' as const },
    { id: 'right', row: 77, column: 79, color: 'white' as const },
    { id: 'bounds', row: 0, column: 0, color: 'white' as const },
    // Close the diagonals and the four sides of the pocket.
    ...[[75,76],[75,78],[76,75],[76,79],[78,75],[78,79],[79,76],[79,78],
      [75,75],[75,79],[79,75],[79,79]].map(([row,column], i) => ({ id: `rim-${i}`, row: row!, column: column!, color: 'white' as const })),
  ];
  const model = new ColonyFlowModel({ levels: [{ ...catalog().levels[0]!, rows: 80, columns: 80, cells,
    groups: [{ id: 'door', color: 'berry', count: 1, pile: 0, depth: 0 },
      { id: 'rest', color: 'white', count: cells.length - 1, pile: 1, depth: 0 }] }] });
  const exposed = () => model.snapshot().exposedCellIds;
  assert.deepEqual(exposed(), cells.slice(1).map(cell => cell.id));
  model.selectStack('door');
  assert.equal(model.dispatchOne().find(event => event.phase === 'MOVE')?.cellId, 'door');
  assert.deepEqual(exposed(), cells.filter(cell => cell.id !== 'inside' && cell.id !== 'door').map(cell => cell.id));
  const events = model.completeTransport('door');
  assert.equal(events.find(event => event.phase === 'REVEAL')?.cellId, 'inside');
  assert.deepEqual(exposed(), cells.filter(cell => cell.id !== 'door').map(cell => cell.id));
  model.reset(1);
  assert.ok(!exposed().includes('inside'));
});

test('a shovel zero also waits for its slot exit, even without any dispatched ant', () => {
  const level = catalog().levels[0]!;
  const model = new ColonyFlowModel({ levels: [{ ...level, cells: level.cells.slice(0, 1),
    groups: [{ id: 'white', color: 'white', count: 1, pile: 0, depth: 0 }],
  }] }, 'animation');
  model.selectStack('white');
  assert.deepEqual(model.useTrowel().map(e => e.phase), ['INTERACT', 'COUNT']);
  assert.equal(model.snapshot().result, 'PLAYING');
  assert.deepEqual(model.finishSlotExit(0, 'white').map(e => e.phase), ['RELEASE', 'SUCCESS']);
});
