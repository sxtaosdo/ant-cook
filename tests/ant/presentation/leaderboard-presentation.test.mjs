import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { PlayerProgress } from '../../../assets/Colony/scripts/application/playerProgress.ts';
import { leaderboardTestConfig, socialTestConfig } from '../support/leaderboardTestConfig.ts';

// Execute the actual projection while stubbing Cocos/MK imports that are unused by read().
const source = readFileSync(new URL('../../../assets/Colony/scripts/presentation/progressPresentation.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)(() => ({}), module, module.exports);
const { ProgressPresentation } = module.exports;

test('opening the leaderboard projection across midnight or clock rollback never writes the save', () => {
  let now = Date.parse('2026-11-01T23:59:00+08:00');
  const memory = new Map(); let writes = 0;
  const storage = { read:key=>memory.get(key)??null, write(key,value) { writes++; memory.set(key,value); } };
  const openProgress = () => new PlayerProgress(storage, {now:()=>now}, leaderboardTestConfig, socialTestConfig);
  const progress = openProgress();
  for (const level of [1, 1, 2, 3]) progress.settleRound(progress.startRound(level).id, 'SUCCESS', 100);
  const saved = [...memory.entries()]; const previousWrites = writes;
  const presentation = new ProgressPresentation({progress}, 'leaderboard');
  const originalEntries = presentation.read().leaderboard.entries;
  assert.equal(presentation.read().leaderboard.readDay().day, progress.readDailyLeaderboard(0).day);
  for (const offset of [2 * 60000, -86400000]) {
    now += offset;
    const page = presentation.read();
    assert.equal(page.layout, 'leaderboard'); assert.equal(page.leaderboard.mode, 'day'); assert.equal(page.leaderboard.entries.length, 51);
    assert.equal(page.summary, '');
    assert.equal(page.leaderboard.self.cleared, 3);
    assert.deepEqual(page.leaderboard.entries, originalEntries);
    assert.equal(writes, previousWrites); assert.deepEqual([...memory.entries()], saved);
  }
  now += 86400000;
  assert.equal(openProgress().snapshot().leaderboard.lastGrowthDay, '2026-11-02');
});
