import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readAntMainDocument } from '../../scripts/antBundleConfig.ts';
import { createRequire } from 'node:module';
import test from 'node:test';
import { RuntimeLevelCatalog } from '../../assets/Colony/scripts/application/runtimeLevelCatalog.ts';
import { configForDraft } from '../../scripts/board-editor/groupsView.ts';
import { importDraft, rulesFor } from '../../scripts/board-editor/groupsCore.ts';
import { deriveBoardGeometry } from '../../assets/Colony/scripts/presentation/boardGeometry.ts';

const read = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
const source = readAntMainDocument();
const catalog = RuntimeLevelCatalog.parse(source);
const require = createRequire(import.meta.url);
const { ASYNC_PROFILES, replayAsync } = require('../../scripts/asyncDifficultyReplay.mjs');

for (const [index, id] of ['mango', 'fruit-stall', 'pineapple'].entries()) test(`runtime ${id}: exact normal draft clears in each timing profile`, () => {
  const level = catalog.levels[index]!;
  const master = read(`docs/design/ant-board-pairs/masters/0${index + 1}-${id}.json`);
  const draft = importDraft(read(`docs/design/ant-board-pairs/${id}-normal.draft.json`));
  const visual = level.mosaic!;
  assert.deepEqual(visual.grid, master.subject);
  for (const { row, column, color } of level.cells) {
    const key = visual.grid[row]![column]!;
    assert.equal(visual.tiles[key]?.color, master.palette[key].color);
    assert.equal(color, master.palette[key].color);
  }
  for (const color of new Set(level.cells.map(cell => cell.color))) {
    assert.ok(Object.keys(visual.tiles).some(key => master.palette[key].color === color && master.palette[key].hex === visual.stockColors[color]));
  }
  const compiled = configForDraft(draft);
  assert.deepEqual(level.cells, compiled.cells);
  assert.deepEqual(level.groups, compiled.groups);
  assert.equal(level.initialSlots, 5);
  const trace = rulesFor(draft).selectionOrder;
  assert.equal(trace.length, level.groups.length);
  for (const profile of ASYNC_PROFILES) {
    const result = replayAsync(level, trace, 'main', profile);
    assert.deepEqual([result.result, result.transported, result.external], ['SUCCESS', level.cells.length, true], profile.name);
  }
});

test('fixed grid gives identical positions and cell pitch to the normal silhouette and its full canvas', () => {
  const level = catalog.levels[0]!;
  const grid = { rows: level.rows, columns: level.columns, aspect: 48 / 42 };
  const board = level.cells.map(cell => ({ ...cell, cleared: false }));
  const corners = [{ ...board[0]!, row: 0, column: 0 }, { ...board[0]!, row: grid.rows - 1, column: grid.columns - 1 }];
  const normal = deriveBoardGeometry(board, 642, grid);
  const full = deriveBoardGeometry([...board, ...corners], 642, grid);
  assert.equal(normal.cellWidth, full.cellWidth);
  assert.equal(normal.cellSize, full.cellSize);
  assert.deepEqual([normal.minRow, normal.maxRow, normal.minColumn, normal.maxColumn], [0, 51, 0, 37]);
  for (const cell of board) assert.deepEqual(normal.toPosition(cell.row, cell.column), full.toPosition(cell.row, cell.column));
});

test('runtime parser rejects visual tiles that alter gameplay coverage or cargo identity', () => {
  const level = source.levels[0];
  const copy = () => ({ ...source, levels: [{ ...level, mosaic: structuredClone(level.mosaic) }, ...source.levels.slice(1)] });
  for (const [mutate, error] of [
    [(m: typeof level.mosaic) => { m.grid[0] = `D${m.grid[0].slice(1)}`; }, /货物位置/],
    [(m: typeof level.mosaic) => { m.tiles.D.color = 'berry'; }, /货物位置/],
    [(m: typeof level.mosaic) => { m.tiles.D.index = 64; }, /索引/],
    [(m: typeof level.mosaic) => { delete m.stockColors.charcoal; }, /不完整/],
  ] as const) {
    const bad = copy(); mutate(bad.levels[0]!.mosaic);
    assert.throws(() => RuntimeLevelCatalog.parse(bad), error);
  }
});
