// Review/editor drafts only; never reads or writes player progress or the live catalog.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GAME_COLORS } from '../../assets/Colony/scripts/application/levelCatalog.ts';
import { checkWitnessReferences, draftDocument, importDraft, rulesFor } from '../board-editor/groupsCore.ts';
import { ASYNC_PROFILES, replayAsync } from '../asyncDifficultyReplay.mjs';
import { createSolver } from '../levelDifficultySolver.mjs';

/** Select inventory from reachable edges in bottom-first, row-major tie order. */
function stock(rows, columns, cells) {
  const stride = columns + 2, size = (rows + 2) * stride;
  const field = new Array(size).fill(null), edge = new Uint8Array(size);
  for (const { row, column, color } of cells) field[(row + 1) * stride + column + 1] = color;
  const all = cells.map(({ row, column }) => (row + 1) * stride + column + 1).sort((a, b) =>
    Math.floor(b / stride) - Math.floor(a / stride) || a - b);
  const around = i => [i >= stride ? i - stride : -1, i + stride < size ? i + stride : -1,
    i % stride > 0 ? i - 1 : -1, i % stride < stride - 1 ? i + 1 : -1];
  function connect(first) {
    const queue = [first]; edge[first] = 1;
    for (let i = 0; i < queue.length; i++) {
      for (const at of around(queue[i])) if (at >= 0 && !edge[at] && !field[at]) {
        edge[at] = 1;
        queue.push(at);
      }
    }
  }
  connect(0);
  const remaining = new Map();
  for (const { color } of cells) remaining.set(color, (remaining.get(color) ?? 0) + 1);
  const exposed = i => around(i).some(n => n >= 0 && edge[n]);
  return {
    remaining,
    visible() {
      const counts = new Map();
      for (const i of all) if (field[i] && exposed(i)) counts.set(field[i], (counts.get(field[i]) ?? 0) + 1);
      return counts;
    },
    take(color) {
      const i = all.find(i => field[i] === color && exposed(i));
      if (i === undefined) return false;
      field[i] = null; connect(i);
      remaining.set(color, remaining.get(color) - 1);
      return true;
    },
  };
}

function design(master, grid, mode, goal) {
  const rows = grid.length, columns = grid[0].length;
  const boardCells = grid.map(row => [...row].map(k => {
    if (k === '.') return '.';
    const index = GAME_COLORS.indexOf(master.palette[k]?.color);
    assert.ok(index >= 0, `Missing game family for ${k}`);
    return String.fromCharCode(65 + index);
  }).join('')).join('/');
  const cells = grid.flatMap((row, r) => [...row].flatMap((k, c) => k === '.' ? [] :
    [{ id: `cell-${r}-${c}`, row: r, column: c, color: master.palette[k].color }]));
  const board = stock(rows, columns, cells), reserved = new Map();
  const orders = [], waiting = [], depths = [0, 0, 0, 0, 0];
  function enqueue(color, count, lane = orders.length % depths.length) {
    const group = { id: `g-${orders.length + 1}`, color, count, pile: lane, depth: depths[lane]++ };
    orders.push(group);
    return { color, remaining: count };
  }
  const start = board.visible();
  if (mode === 'challenge') for (const color of master.challengeInterior ?? []) {
    assert.equal(start.get(color) ?? 0, 0, `Challenge waiting color ${color} must start sheltered from the outside`);
    assert.ok(!reserved.has(color) && (board.remaining.get(color) ?? 0) >= 20 && waiting.length < 3,
      `Invalid interior demand: ${color}`);
    reserved.set(color, 20);
    waiting.push(enqueue(color, 20));
  }
  const traps = orders.length;
  let last = null;
  while ([...board.remaining.values()].some(count => count > 0)) {
    const visible = [...board.visible()].map(([color, count]) => ({ color,
      size: Math.min(count, board.remaining.get(color) - (reserved.get(color) ?? 0)) }));
    const order = visible.filter(({ size }) => size > 0).sort((a, b) =>
      (Math.min(goal, b.size) - (b.color === last ? 5 : 0)) - (Math.min(goal, a.size) - (a.color === last ? 5 : 0))
      || GAME_COLORS.indexOf(a.color) - GAME_COLORS.indexOf(b.color))[0];
    assert.ok(order, 'No reachable cargo; revise the authored board or its blocked heads');
    const target = Math.min(goal, order.size);
    // Keep producer lanes available while early interior demand is still waiting.
    const lane = waiting.length > 0 ? traps + (orders.length - traps) % (depths.length - traps) : undefined;
    const working = enqueue(order.color, target, lane);
    last = order.color;
    waiting.push(working);
    let moved;
    do {
      moved = false;
      for (const slot of waiting) {
        if (slot.remaining > 0 && board.take(slot.color)) {
          moved = true;
          slot.remaining--;
          if (slot !== working) reserved.set(slot.color, reserved.get(slot.color) - 1);
        }
      }
    } while (moved);
    assert.equal(working.remaining, 0, 'An opening order must finish before the next selection');
    for (let i = waiting.length - 1; i >= 0; i--) if (!waiting[i].remaining) waiting.splice(i, 1);
  }
  assert.equal(waiting.length, 0);
  const raw = { schema: 'colony-level-draft-v2', board: { schema: 'colony-board-v1', rows, columns, boardCells },
    targetLevel: master.targetLevel, queueColumns: 5, groups: orders,
    cellOrder: cells.map(c => `${c.row}.${c.column}`), cellKeys: {}, selectionOrder: orders.map(g => g.id) };
  const draft = importDraft(raw);
  checkWitnessReferences(draft);
  const rules = rulesFor(draft);
  return { draft: draftDocument(draft), rules, traps, level: { level: master.targetLevel, initialSlots: rules.initialSlots,
    sourceId: `paired-review/${master.id}/${mode}`, shape: 'NIGHT_MARKET', rows, columns, queueColumns: 5, cells, groups: orders } };
}

/** Try the same producer sequence, holding back interior orders until they can finish. */
function holdInterior(level, primary, traps) {
  const solver = createSolver(level, level.initialSlots);
  let state = solver.initial;
  const deferred = new Set(primary.slice(0, traps)), result = [];
  const moveFor = index => {
    const move = solver.choose(state, level.groups[index].pile);
    return move?.group === index ? move : null;
  };
  function use(move) {
    state = move.state;
    result.push(move.group);
    deferred.delete(move.group);
  }
  for (const index of primary.slice(traps)) {
    for (const next of deferred) {
      const move = moveFor(next);
      if (move && !move.state.slots.some(s => s?.group === next)) use(move);
    }
    let move = moveFor(index);
    if (!move) {
      const pending = [...deferred].find(i => level.groups[i].pile === level.groups[index].pile);
      if (pending === undefined) return null;
      const prerequisite = moveFor(pending);
      if (!prerequisite) return null;
      use(prerequisite);
      move = moveFor(index);
    }
    if (!move) return null;
    use(move);
  }
  for (const next of deferred) {
    const move = moveFor(next);
    if (!move) return null;
    use(move);
  }
  return state.active === 0n ? result : null;
}

function verify(layout, mode) {
  const { level, rules, traps } = layout;
  const primary = rules.selectionOrder;
  const safer = mode === 'challenge' && traps ? holdInterior(level, primary, traps) : null;
  if (traps) {
    assert.ok(safer && safer[0] >= traps, 'No distinct feeder-first branch; revisit the waiting orders');
    const pressure = replayAsync(level, primary.slice(0, traps), 'main');
    assert.equal(pressure.transported, 0);
    assert.equal(pressure.slots.filter(Boolean).length, traps);
  }
  return (safer ? [primary, safer] : [primary]).map(trace => {
    const results = ASYNC_PROFILES.map(profile => {
      const result = replayAsync(level, trace, 'main', profile);
      assert.deepEqual([result.result, result.transported, result.external], ['SUCCESS', level.cells.length, true],
        `${mode} ${level.sourceId} ${profile.name}`);
      return { profile: profile.name, peak: result.peak };
    });
    return { selectionOrder: trace.map(i => level.groups[i].id), results };
  });
}

const [out, ...sources] = process.argv.slice(2);
assert.ok(out && sources.length, 'node --import tsx scripts/ant-board-pairs/drafts.js RENDER_OUTPUT MASTER...');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const write = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
for (const path of sources) {
  const master = read(path);
  assert.match(master.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.equal(master.schema, 'ant-board-pair-v1');
  const grids = read(join(out, `${master.id}-visual.json`));
  assert.deepEqual(grids.normal, master.subject);
  assert.equal(grids.challenge.length, grids.normal.length);
  for (const [y, row] of grids.normal.entries()) {
    const full = grids.challenge[y];
    assert.equal(row.length, full.length);
    assert.ok(!full.includes('.') && [...row].every((k, x) => k === '.' || k === full[x]), 'Only previously empty cells may be filled');
  }
  const evidence = {};
  for (const mode of ['normal', 'challenge']) {
    const layout = design(master, grids[mode], mode, mode === 'normal' ? 44 : 52);
    const traces = verify(layout, mode);
    const choice = traces.at(-1);
    layout.draft.selectionOrder = choice.selectionOrder;
    checkWitnessReferences(importDraft(layout.draft));
    write(join(out, `${master.id}-${mode}.draft.json`), layout.draft);
    const { cells, groups, initialSlots } = layout.level;
    const colors = Object.fromEntries(GAME_COLORS.flatMap(color => {
      const n = cells.filter(cell => cell.color === color).length;
      return n ? [[color, n]] : [];
    }));
    evidence[mode] = { cells: cells.length, groups: groups.length, initialSlots, colors, opening: groups.slice(0, 5),
      initiallyBlocked: groups.slice(0, layout.traps).map(g => g.id), traces };
    console.log(master.id, mode, cells.length, groups.length, traces.map(t => Math.max(...t.results.map(r => r.peak))));
  }
  write(join(out, `${master.id}-evidence.json`), evidence);
}
