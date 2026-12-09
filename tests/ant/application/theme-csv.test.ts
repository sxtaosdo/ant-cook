import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { compileThemeCsv } from '../../../scripts/compileThemeCsv.mjs';
import { MAX_DELIVERY_COUNT } from '../../../assets/Colony/scripts/application/levelCatalog';
import { OPERATIONAL_THEME_DATA } from '../../../assets/Colony/scripts/application/operationalThemeData';
import { LEGACY_COLLECTION_TARGETS } from '../../../assets/Colony/scripts/application/collectionObject';
import { readFileSync } from 'node:fs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

test('five theme CSV files deterministically compile to the checked-in runtime catalog', () => {
  const compiled = compileThemeCsv();
  assert.deepEqual(compiled, OPERATIONAL_THEME_DATA);
  assert.equal(compiled.themes.length, 5);
  assert.equal(compiled.levels.length, 60);
  assert.deepEqual(compiled.themes.map((theme) => theme.items.length), [12, 12, 12, 12, 12]);
  execFileSync(process.execPath, ['scripts/compileThemeCsv.mjs', '--check'], { cwd: root });
});

test('the refreshed mango lesson retains its identity and every theme follows its twelve-level collection sequence', () => {
  const { themes, levels } = compileThemeCsv();
  const first = levels[0];
  assert.equal(first!.boardRender, 'square');
  assert.equal(first!.sourceId, 'night-market-1/main/1');
  assert.equal(first!.rows, 28);
  assert.equal(first!.columns, 28);
  assert.equal(first!.targetItemId, 'mango');
  assert.equal(first!.cells.length, 433);
  assert.equal(first!.groups.length, 20);
  assert.ok(levels.every(level => level.boardRender === 'square'));
  for (const [index, theme] of themes.entries()) {
    const slice = levels.slice(index * 12, index * 12 + 12);
    assert.deepEqual(slice.map(level => level.targetItemId).sort(), theme.items.map(item => item.id).sort());
    assert.deepEqual(theme.items.map(item => item.target), Array(12).fill(1));
    for (const item of theme.items.filter(item => item.kind !== 'produce')) {
      const kind = item.id.slice(theme.id.length + 1);
      const prefix = index === 0 && ['stall', 'lantern'].includes(kind) ? 'themes/tropical-fruit/collection' : 'collection';
      assert.equal(item.iconPath, `assets/Colony/art/toy-market/${prefix}/${kind}-256.png`);
      assert.equal(item.boardPath, `assets/Colony/art/toy-market/${prefix}/${kind}-board.png`);
    }
  }
  assert.deepEqual(levels.map(level => level.sourceId), Array.from({ length: 60 }, (_, index) => `night-market-1/main/${index + 1}`));
});

test('the cutover archives old targets and preserves source, art environment and delivery capacity', () => {
  const live = JSON.parse(readFileSync(resolve(root, 'assets/Colony/config/runtime-levels.json'), 'utf8')).levels;
  const archive = JSON.parse(readFileSync(resolve(root, 'assets/Colony/config/collection-archive-v1.json'), 'utf8')).levels;
  const manifest = JSON.parse(readFileSync(resolve(root, 'docs/design/ant-restaurant/supply-art/manifest.json'), 'utf8'));
  assert.equal(archive.length, 20);
  for (const old of archive) {
    const replacement = live[old.level - 1];
    assert.equal(old.targetItemId, LEGACY_COLLECTION_TARGETS[old.level]);
    const item = manifest.stations.flatMap(station => station.items).find(item => item.level === old.level);
    assert.equal(replacement.targetItemId, item.id);
    for (const field of ['sourceId', 'shape', 'themeId', 'background', 'initialSlots', 'boardRender']) assert.deepEqual(replacement[field], old[field]);
    assert.equal(replacement.boardPath, `assets/Colony/art/toy-market/items/${item.id}-board.png`);
  }
  assert.equal(live[0].boardPath, 'assets/Colony/art/toy-market/items/mango-board.png');
  assert.equal(archive[0].boardPath, 'assets/Colony/art/toy-market/themes/tropical-fruit/variants/mango-half/items/mango-board.png');
});

test('later main boards still use detailed silhouettes', () => {
  for (const level of compileThemeCsv().levels.slice(1)) {
    assert.ok(level.rows >= 32 && level.rows <= 48);
    assert.ok(level.columns >= 32 && level.columns <= 48);
    const rows = level.cells.map(cell => cell.row);
    const columns = level.cells.map(cell => cell.column);
    const span = Math.max(Math.max(...rows) - Math.min(...rows) + 1, Math.max(...columns) - Math.min(...columns) + 1);
    assert.ok(span >= 21, level.sourceId);
    assert.ok(level.cells.length >= 450 && level.cells.length <= 1000, level.sourceId);
  }
});

test('the entire main catalog favors loads near 30 without treating that as a hard cap', () => {
  const { levels } = compileThemeCsv();
  const groups = levels.flatMap(level => level.groups);
  assert.equal(MAX_DELIVERY_COUNT, 99);
  assert.ok(groups.every(group => group.count >= 1 && group.count <= MAX_DELIVERY_COUNT));
  assert.ok(groups.filter(group => group.count >= 20 && group.count <= 40).length >= groups.length * 0.72);
  const loads = groups.map(group => group.count).sort((a, b) => a - b);
  const median = loads[Math.floor(loads.length / 2)]!;
  assert.ok(median >= 25 && median <= 35, `main group median: ${median}`);
});
