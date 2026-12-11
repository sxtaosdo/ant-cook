import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { themeForLevel } from '../../assets/Colony/scripts/application/operationalLevels.ts';
import { createOperationalCatalog } from '../../scripts/board-editor/operationalCatalog.ts';
import { readAntMainDocument } from '../../scripts/antBundleConfig.ts';
import { MAX_DELIVERY_COUNT, type DevelopmentLevelCatalog } from '../../assets/Colony/scripts/application/levelCatalog.ts';

import { contentSourcePath } from '../../assets/Colony/scripts/application/contentLayout.ts';
const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root));
const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');

test('the CSV baseline retains the checked-in import evidence and current collectible identities for all levels', () => {
  const evidence = JSON.parse(read('scripts/antCollectibleBoardEvidence.json').toString('utf8'));
  const runtime = readAntMainDocument() as DevelopmentLevelCatalog;
  assert.equal(evidence.schema, 'ant-collectible-board-import-v1');
  assert.deepEqual(evidence.levels.map((entry: { level: number }) => entry.level), Array.from({ length: 60 }, (_, i) => i + 1));
  const baseline = createOperationalCatalog().levels;
  assert.deepEqual(runtime.levels.slice(3), baseline.slice(3));
  for (const level of baseline) {
    const promoted = runtime.levels[level.level - 1]!;
    assert.deepEqual([promoted.sourceId, promoted.themeId, promoted.targetItemId], [level.sourceId, level.themeId, level.targetItemId]);
    const item = themeForLevel(level.level)!.item;
    const entry = evidence.levels[level.level - 1];
    assert.equal(entry.itemId, item.id, level.sourceId);
    assert.equal(entry.image, item.iconPath, level.sourceId);
    assert.equal(entry.imageSha256, sha(read(contentSourcePath(item.iconPath))), level.sourceId);
    assert.deepEqual([entry.rows, entry.columns, entry.cells], [level.rows, level.columns, level.cells.length], level.sourceId);
    assert.ok(entry.cells > entry.previousCells, level.sourceId);
    assert.equal(entry.boardSha256, sha(JSON.stringify(level.cells.map(({ row, column, color }) => [row, column, color]))), level.sourceId);
    assert.equal(entry.maxGroup, Math.max(...level.groups.map(group => group.count)), level.sourceId);
    assert.ok(entry.maxGroup <= MAX_DELIVERY_COUNT, level.sourceId);
  }
});
