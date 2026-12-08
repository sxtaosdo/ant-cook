import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseRuntimeLevels } from '../assets/Colony/scripts/application/levelCatalog.ts';
import { themeForLevel } from '../assets/Colony/scripts/application/operationalLevels.ts';
import { checkAsyncReference } from './asyncDifficultyReplay.mjs';

const source = new URL('../assets/Colony/config/runtime-levels.json', import.meta.url);
const sample = new URL('../docs/design/ant-restaurant/fruit-harbor/', import.meta.url);
const json = file => JSON.parse(readFileSync(file, 'utf8'));

/** Produces an isolated *board* candidate. The preview manifest/art are not injected into live saves. */
export function buildRestaurantChapterPreview() {
  const raw = json(source);
  const sourceLevels = parseRuntimeLevels(raw).levels;
  const data = json(new URL('manifest.json', sample));
  const drafts = json(new URL('boards.json', sample));
  assert.equal(data.schema, 'ant-restaurant-chapter-preview-v1');
  assert.equal(data.saveCompatibility, 'isolated-preview-only');
  assert.equal(data.items.length, 12);
  assert.equal(new Set(data.items.map(item => item.id)).size, 12);
  assert.equal(data.items.filter(item => item.kind === 'produce').length, 8);
  assert.equal(data.items.filter(item => item.kind === 'stall').length, 1);
  assert.equal(data.items.filter(item => item.kind === 'decoration').length, 3);
  assert.equal(drafts.length, 4);
  const levels = [...raw.levels];
  for (const [index, item] of data.items.entries()) {
    const level = index + 1;
    assert.equal(item.level, level);
    const old = themeForLevel(level);
    assert.equal(old.theme.id, data.themeId);
    if (!item.art) {
      assert.equal(old.item.id, item.id, `Stale existing target: ${level}`);
      assert.equal(old.item.kind, item.kind);
      continue;
    }
    assert.match(item.art, /^[a-z-]+$/);
    const draft = drafts.find(entry => entry.level === level);
    assert.ok(draft && draft.item === item.id && level >= 7 && level <= 10);
    assert.equal(draft.mask.length, 32);
    assert.ok(draft.mask.every(line => /^[.A-Z]{32}$/.test(line)));
    assert.equal(new Set(draft.trace).size, draft.groups.length);
    assert.equal(draft.trace.length, draft.groups.length);
    for (const [size, suffix] of [[256, '-256.png'], [480, '-board.png']]) {
      const png = readFileSync(new URL(`${item.art}${suffix}`, sample));
      assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(png[25], 6, 'Candidate art must have an alpha channel');
      assert.equal(Math.max(png.readUInt32BE(16), png.readUInt32BE(20)), size);
    }
    const cells = draft.mask.flatMap((line, row) => [...line].flatMap((symbol, column) => symbol === '.' ? [] : [{
      id: `cell-${row}-${column}`, row, column, color: draft.palette[symbol.charCodeAt(0) - 65],
    }]));
    const previous = sourceLevels[index];
    levels[index] = {
      level, sourceId: `restaurant-preview-v1/main/${level}`, shape: previous.shape,
      themeId: data.themeId, targetItemId: item.id,
      columns: 32, rows: 32, cells, groups: draft.groups,
      ...(previous.initialSlots === undefined ? {} : { initialSlots: previous.initialSlots }),
    };
  }
  const candidate = { ...raw, levels };
  const parsed = parseRuntimeLevels(candidate);
  for (const { level, trace } of drafts) {
    const config = parsed.levels[level - 1];
    checkAsyncReference(config, trace, 'main', config.initialSlots ?? 5);
  }
  return { candidate, manifest: data };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const option = process.argv[2];
  if (process.argv.length !== 3 || !['--check', '--export'].includes(option)) {
    throw new Error('Use --check or --export (candidate JSON to stdout; no project writes).');
  }
  const { candidate, manifest } = buildRestaurantChapterPreview();
  console.log(option === '--export' ? JSON.stringify(candidate)
    : `${manifest.title}: 12 exclusive items, 4 alternative boards with replay witnesses; no production writes`);
}
