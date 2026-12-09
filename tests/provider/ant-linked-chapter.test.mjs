import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ASYNC_PROFILES, checkAsyncFailureReference, checkAsyncReference } from '../../scripts/asyncDifficultyReplay.mjs';
import { proveNormalizedMinimum } from '../../scripts/levelDifficultySolver.mjs';

const runtime = JSON.parse(readFileSync(new URL('../../assets/Colony/config/runtime-levels.json', import.meta.url), 'utf8')).levels;
const evidence = JSON.parse(readFileSync(new URL('../../scripts/levelDifficultyEvidence.json', import.meta.url), 'utf8'));
const chapter = [
  { level: 14, initial: 6, peak: 2, atEntry: true },
  { level: 16, initial: 5, peak: 3, atEntry: false },
];
for (const entry of chapter) {
  test(`live Ant level ${entry.level}: whole linked pair fits and the reference clears with peak ${entry.peak}`, () => {
    const level = runtime[entry.level - 1];
    assert.equal(level.initialSlots ?? 5, entry.initial);
    const pair = level.groups.filter(group => group.linkId);
    assert.equal(pair.length, 2);
    assert.ok(pair.every(group => group.linkId === 'paired-cargo'));
    assert.notEqual(pair[0].pile, pair[1].pile);
    if (entry.atEntry) assert.ok(pair.every(group => group.depth === 0));
    assert.equal(proveNormalizedMinimum(level, entry.peak).normalizedMinimum, entry.peak);
    checkAsyncReference(level, evidence.find(item => item.level === entry.level).upperTrace, 'main', entry.peak);
  });
}

test('linked challenge retains a wrong-order failure at the regular five slots', () => {
  const level = runtime[15], entry = evidence.find(item => item.level === 16);
  const profile = ASYNC_PROFILES.find(profile => profile.name === entry.asyncBadProfile);
  assert.equal(level.initialSlots ?? 5, 5);
  assert.ok(entry.asyncBadTrace.length && (!entry.asyncBadProfile || profile));
  checkAsyncFailureReference(level, entry.asyncBadTrace, 'main', profile);
});
