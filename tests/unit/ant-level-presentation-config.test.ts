import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DEFAULT_PRESENTATION, parseLevelPresentation, resolveLevelPresentation } from '../../assets/Colony/scripts/application/levelCatalog.ts';
import { RuntimeLevelCatalog } from '../../assets/Colony/scripts/application/runtimeLevelCatalog.ts';

const existing = JSON.parse(readFileSync(new URL('../../assets/Colony/config/runtime-levels.json', import.meta.url), 'utf8'));
test('presentation is optional and never rewrites board, target or group data', () => {
  const base = RuntimeLevelCatalog.parse(existing);
  const next = RuntimeLevelCatalog.parse({ ...existing, presentation: {
    ...DEFAULT_PRESENTATION, themes: { 'orchard-fruit': { entrance: 'rows-top-down', gameBackground: 'leafy-vegetable' } },
    levels: { '25': { delivery: 'belt', transport: 'grid-origin' } }, rail: { themeGap: 90 },
  } });
  assert.deepEqual(next.levels, base.levels);
  const chosen = resolveLevelPresentation(next.presentation, 25, 'orchard-fruit');
  assert.deepEqual(chosen, { entrance: 'rows-top-down', nextEntrance: 'restock', gameBackground: 'leafy-vegetable', delivery: 'belt', transport: 'grid-origin' });
  assert.equal(resolveLevelPresentation(next.presentation, 26, 'orchard-fruit').delivery, 'cart');
  assert.equal(resolveLevelPresentation(next.presentation, 25).delivery, 'hole', 'daily ignores main overrides');
  assert.equal(resolveLevelPresentation(next.presentation, 25).transport, 'slot-origin');
  assert.equal(resolveLevelPresentation(undefined, 1, 'tropical-fruit').delivery, 'hole');
});

test('presentation rejects paths, unexpected fields, invalid version and out-of-range numbers', () => {
  for (const change of [
    { schema: 'unknown' }, { levels: { '0': { delivery: 'cart' } } }, { levels: { '61': {} } },
    { themes: { fake: { entrance: 'restock' } } }, { themes: null },
    { levels: { '1': { transport: 'random-target' } } }, { levels: { '1': { gameBackground: '../random/path' } } },
    { levels: { '1': { extra: 2 } } }, { rail: { themeGap: 300 } }, { rail: { returnDurationMs: 350.5 } },
    { rail: { returnDelayMs: '2000' } }, { targetItemId: 'another-item' },
  ]) assert.throws(() => parseLevelPresentation({ ...DEFAULT_PRESENTATION, ...change }));
});
