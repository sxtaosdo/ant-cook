import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const path = new URL('../../assets/Colony/scripts/presentation/guidePresentation.ts', import.meta.url);
const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;

function setup() {
  const targets = [], writes = [];
  let callback, disposed = 0, skip = 0, unlocked = 1, state = 'pending';
  const stack = { name: 'stack-right', activeInHierarchy: true };
  class GuideView {
    constructor(_parent, _frame, target, dismiss) { targets.push(target); callback = dismiss; }
    dispose() { disposed++; }
  }
  const exports = {};
  vm.runInNewContext(code, { exports, require: () => ({ ColonyGuideView: GuideView }) });
  const board = { result: 'PLAYING', slots: [null], exposedCellIds: ['edge'], board: [{ id: 'edge', color: 'gold' }, { id: 'center', color: 'berry' }],
    stacks: [{ id: 'inner', accessible: true, color: 'berry' }, { id: 'mystery', mystery: true, accessible: true, color: 'gold' }, { id: 'right', accessible: true, color: 'gold' }] };
  const context = { generation: 1, round: { id: 'opening', mode: 'main', levelId: 1 }, playRoot: { activeInHierarchy: true },
    gm: { autoEnabled: false }, stackRoot: { getChildByName: n => n === stack.name ? stack : null },
    boardView: { node: { getChildByName: () => ({ activeInHierarchy: true }) } },
    play: { snapshot: () => board }, progress: { nextLevel: () => unlocked, readGuide: () => ({ status: state, segment: 2 }),
      finishPlayGuide: id => { writes.push(id); state = 'done'; }, skipGuide: () => { skip++; state = 'skipped'; } } };
  return { context, guide: new exports.GuidePresentation(context), board, targets, writes, stack,
    dismiss: () => callback(), disposed: () => disposed, skip: () => skip, setLevel: n => { unlocked = n; } };
}

test('one actionable first-board cue leaves after any accepted selection, and real release completes it silently', async () => {
  const f = setup(); f.guide.open(); f.guide.open();
  assert.deepEqual(f.targets, [f.stack]); assert.equal(f.guide.visible, true);
  f.guide.released('right'); assert.deepEqual(f.writes, []);
  f.guide.selected('inner'); // Another accepted move is not blocked by the highlighted recommendation.
  assert.equal(f.guide.visible, false); assert.equal(f.disposed(), 1);
  await f.guide.cancel(); // Opening settings retains only the observer while ants move.
  f.guide.open(); f.guide.selected('right'); f.guide.released('unknown');
  assert.deepEqual(f.writes, []); assert.deepEqual(f.targets, [f.stack]);
  f.guide.released('right'); f.guide.released('inner'); f.dismiss();
  assert.deepEqual(f.writes, ['opening']); assert.equal(f.disposed(), 1); assert.equal(f.skip(), 0);
});

test('no instructional cue on Home, returning archives, daily, GM auto, later boards or an invisible queue target', () => {
  const f = setup(); const round = f.context.round;
  f.context.round = null; f.guide.open();
  f.context.round = { ...round, mode: 'daily' }; f.guide.open();
  f.context.round = { ...round, levelId: 2 }; f.guide.open();
  f.context.round = round;
  f.context.gm.autoEnabled = true; f.guide.open(); f.context.gm.autoEnabled = false;
  f.setLevel(2); f.guide.open(); f.setLevel(1);
  f.stack.activeInHierarchy = false; f.guide.open();
  assert.equal(f.guide.visible, false); assert.deepEqual(f.targets, []);
});

test('resume an occupied tray without another instruction, and stale rounds cannot complete or dismiss the new guide', async () => {
  const f = setup(); f.board.slots = [{ stackId: 'right' }]; f.guide.open();
  assert.equal(f.guide.visible, false);
  f.context.generation++; f.guide.released('right'); assert.deepEqual(f.writes, []);
  f.board.slots = [null]; f.guide.open();
  f.context.generation++; f.dismiss(); assert.equal(f.skip(), 0);
  await f.guide.cancel(); assert.equal(f.disposed(), 1);
  f.guide.open(); f.dismiss(); assert.equal(f.skip(), 1); assert.equal(f.guide.visible, false);
  f.guide.open(); assert.equal(f.targets.length, 2);
});
