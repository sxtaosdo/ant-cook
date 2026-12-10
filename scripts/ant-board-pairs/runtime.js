// Stage the approved normal drafts for the runtime parser. The caller reviews the result before promotion.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RuntimeLevelCatalog } from '../../assets/Colony/scripts/application/runtimeLevelCatalog.ts';
import { importDraft } from '../board-editor/groupsCore.ts';
import { configForDraft } from '../board-editor/groupsView.ts';

const [baseline, atlasData, out] = process.argv.slice(2);
assert.ok(baseline && atlasData && out, 'node --import tsx scripts/ant-board-pairs/runtime.js BASELINE_CATALOG PAIR_MOSAICS OUTPUT');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const before = read(baseline), mosaics = read(atlasData);
const drafts = new URL('../../docs/design/ant-board-pairs/', import.meta.url);
RuntimeLevelCatalog.parse(before);
const patched = { ...before, levels: [...before.levels], weekendMango: before.weekendMango ?? before.levels[0] };
for (const [number, id, target] of [[1, 'mango', 'mango'], [2, 'fruit-stall', 'tropical-fruit-stall'], [3, 'pineapple', 'pineapple']]) {
  const draft = importDraft(read(fileURLToPath(new URL(`${id}-normal.draft.json`, drafts))));
  assert.equal(draft.targetLevel, number);
  const level = before.levels[draft.targetLevel - 1];
  assert.equal(level.targetItemId, target);
  const { rows, columns, cells, groups, initialSlots, queueColumns } = configForDraft(draft);
  patched.levels[draft.targetLevel - 1] = { ...level, rows, columns, cells, groups, initialSlots, queueColumns: queueColumns ?? 5, mosaic: mosaics[id] };
}
RuntimeLevelCatalog.parse(patched);
// One compact line per level keeps future changes reviewable without inflating each cell to seven lines.
const { levels, weekendMango, ...rest } = patched;
writeFileSync(out, `${JSON.stringify(rest).slice(0, -1)},\n"levels":[\n${levels.map(level => JSON.stringify(level)).join(',\n')}\n],\n"weekendMango":${JSON.stringify(weekendMango)}\n}\n`, { flag: 'wx' });
