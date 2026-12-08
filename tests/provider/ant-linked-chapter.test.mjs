import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ASYNC_PROFILES, checkAsyncFailureReference, checkAsyncReference } from '../../scripts/asyncDifficultyReplay.mjs';
import { proveNormalizedMinimum } from '../../scripts/levelDifficultySolver.mjs';

const runtime = JSON.parse(readFileSync(new URL('../../assets/Colony/config/runtime-levels.json', import.meta.url), 'utf8')).levels;
const chapter = [
  { level: 14, initial: 6, peak: 2, pair: [0, 1], trace: [0, 4, 8, 2, 6, 7, 5, 3, 9] },
  { level: 16, initial: 5, peak: 3, pair: [12, 13], trace: [12, 14, 15, 16, 17, 18, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
];
for (const entry of chapter) {
  test(`live Ant level ${entry.level}: whole linked pair fits and the reference clears with peak ${entry.peak}`, () => {
    const level = runtime[entry.level - 1];
    assert.equal(level.initialSlots ?? 5, entry.initial);
    assert.deepEqual(level.groups.flatMap((group, i) => group.linkId ? [i] : []), entry.pair);
    assert.equal(level.groups[entry.pair[0]].linkId, level.groups[entry.pair[1]].linkId);
    assert.equal(proveNormalizedMinimum(level, entry.peak).normalizedMinimum, entry.peak);
    checkAsyncReference(level, entry.trace, 'main', entry.peak);
  });
}

test('linked challenge retains a wrong-order failure at the regular five slots', () => {
  checkAsyncFailureReference(runtime[15], [0, 1, 2, 3, 4, 6, 7, 14, 15, 16, 17, 18], 'main',
    ASYNC_PROFILES.find(profile => profile.name === '60fps-compact'));
});
