// Offline prototype only: exports candidate boards to stdout, never replaces production content or saves.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseRuntimeLevels } from '../assets/Colony/scripts/application/levelCatalog.ts';
import { ASYNC_PROFILES, checkAsyncReference, replayAsync } from './asyncDifficultyReplay.mjs';

const fromHere = path => new URL(path, import.meta.url);
const source = fromHere('../assets/Colony/config/runtime-levels.json');
const art = fromHere('../docs/design/ant-restaurant/supply-art/manifest.json');
const read = url => JSON.parse(readFileSync(url, 'utf8'));
const SIDE = 34; // 32x32 grid plus one accessible cell beyond each edge.
const key = (row, column) => (row + 1) * SIDE + column + 1;
const neighbors = Array.from({ length: SIDE ** 2 }, (_, pos) => {
  const row = Math.floor(pos / SIDE), column = pos % SIDE;
  return [row > 0 && pos - SIDE, row < SIDE - 1 && pos + SIDE, column > 0 && pos - 1, column < SIDE - 1 && pos + 1]
    .filter(n => n !== false);
});

/** A deterministic starter queue: peel the largest monochrome region that can reach the edge. */
function queueFor(cells, columns) {
  const remaining = new Map(cells.map(cell => [key(cell.row, cell.column), cell.color]));
  const colors = [...new Set(remaining.values())].sort();
  assert.equal(colors.length, 7);
  const groups = [];
  while (remaining.size) {
    let best = [];
    for (const color of colors) {
      const visit = [0], seen = new Set(visit), run = [];
      for (let i = 0; i < visit.length; i++) {
        for (const next of neighbors[visit[i]]) {
          const kind = remaining.get(next);
          if (seen.has(next) || (kind && kind !== color)) continue;
          seen.add(next); visit.push(next);
          if (kind === color) run.push(next);
        }
      }
      if (run.length > best.length) best = run;
    }
    assert.ok(best.length > 0, 'No exterior cells');
    const i = groups.length;
    groups.push({ id: `supply-${i}`, color: remaining.get(best[0]), count: best.length, pile: i % columns, depth: Math.floor(i / columns) });
    for (const pos of best) remaining.delete(pos);
  }
  return groups;
}

export function buildSupplyStationsPreview() {
  const input = read(source);
  const live = parseRuntimeLevels(input);
  const manifest = read(art);
  assert.equal(manifest.stations.length, 5);
  assert.equal(new Set(manifest.stations.flatMap(s => s.items.map(i => i.id))).size, 60);
  for (const station of manifest.stations) {
    assert.equal(station.items.length, 12);
    assert.deepEqual(['produce', 'stall', 'kit'].map(kind => station.items.filter(i => i.kind === kind).length), [8, 1, 3]);
  }
  const grids = JSON.parse(execFileSync('python3', [fileURLToPath(fromHere('./prepareAntSupplyArt.py')), '--cells'], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }));
  assert.equal(grids.length, live.levels.length);
  const levels = grids.map(({ level, cells, themeId, itemId }, index) => {
    const prior = live.levels[index];
    assert.equal(level, prior.level);
    assert.equal(themeId, prior.themeId);
    const queueColumns = prior.queueColumns ?? 5;
    return { level, sourceId: `supply-preview-v1/main/${level}`, shape: prior.shape, themeId, targetItemId: itemId,
      rows: 32, columns: 32, cells, groups: queueFor(cells, queueColumns), queueColumns, initialSlots: prior.initialSlots ?? 5 };
  });
  const candidate = { ...input, levels };
  return { candidate, manifest, parsed: parseRuntimeLevels(candidate) };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const mode = process.argv[2];
  if (process.argv.length !== 3 || !['--check', '--check-all-timings', '--export'].includes(mode)) {
    throw new Error('Use --check, --check-all-timings, or --export (preview only; JSON goes to stdout).');
  }
  const { candidate, parsed } = buildSupplyStationsPreview();
  if (mode === '--export') console.log(JSON.stringify(candidate));
  else {
    const timings = mode === '--check-all-timings';
    for (const board of parsed.levels) {
      const trace = board.groups.map((_, index) => index);
      if (timings) checkAsyncReference(board, trace, 'main', 1);
      else {
        const result = replayAsync(board, trace, 'main', ASYNC_PROFILES[1]);
        assert.equal(result.result, 'SUCCESS', `LV ${board.level}`);
        assert.equal(result.peak, 1, `LV ${board.level}: stable prototype witness`);
        assert.equal(result.transported, board.cells.length);
        assert.ok(result.external, `LV ${board.level}: enclosure`);
      }
    }
    console.log(`5 stations / 60 exclusive targets / 60 isolated boards passed ${timings ? 'all 8 reference profiles' : 'route-compact'}; not a production difficulty or migration check`);
  }
}
