import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const path = new URL('../../assets/Colony/scripts/presentation/guidePresentation.ts', import.meta.url);
const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;

function setup() {
  const beats = [], writes = [];
  let callback, timer, cleared = 0, disposed = 0, skip = 0, unlocked = 1, state = 'pending';
  const stack = { name: 'stack-right' }, slot = {};
  class GuideView {
    constructor(_parent, _frame, dismiss) { callback = dismiss; }
    show(beat, target) { beats.push([beat, target]); }
    dispose() { disposed++; }
  }
  const exports = {};
  vm.runInNewContext(code, { exports, require: () => ({ ColonyGuideView: GuideView }),
    setTimeout: fn => { timer = fn; return 1; }, clearTimeout: () => cleared++ });
  const board = { result: 'PLAYING', slots: [null], exposedCellIds: ['edge'], board: [{ id: 'edge', color: 'gold' }, { id: 'center', color: 'berry' }],
    stacks: [{ id: 'covered', accessible: true, color: 'berry' }, { id: 'mystery', mystery: true, accessible: true, color: 'gold' }, { id: 'right', accessible: true, color: 'gold' }] };
  const context = { generation: 1, round: { id: 'opening', mode: 'main', levelId: 1 }, playRoot: { activeInHierarchy: true },
    gm: { autoEnabled: false }, slotView: { slots: [slot] }, stackRoot: { getChildByName: n => n === stack.name ? stack : null },
    boardView: { node: { getChildByName: () => ({ activeInHierarchy: true }) } },
    play: { snapshot: () => board }, progress: { nextLevel: () => unlocked, readGuide: () => ({ status: state, segment: 2 }),
      finishPlayGuide: id => { writes.push(id); state = 'done'; }, skipGuide: () => { skip++; state = 'skipped'; } } };
  return { context, guide: new exports.GuidePresentation(context), board, beats, writes, slot, stack,
    dismiss: () => callback(), elapsed: () => timer(), disposed: () => disposed, cleared: () => cleared, skip: () => skip, setLevel: n => { unlocked = n; } };
}

test('first board shows a usable color hint, advances on acceptance and only teaches reuse at real slot release', () => {
  const f = setup(); f.guide.open(); f.guide.open();
  assert.deepEqual(f.beats, [['choose', f.stack]]);
  f.guide.released('right', 0);
  assert.equal(f.writes.length, 0);
  f.guide.selected('right', 0);
  f.guide.selected('other', 0);
  f.guide.released('not-selected', 0);
  assert.deepEqual(f.beats, [['choose', f.stack], ['carry', f.slot]]);
  // If the first selected block gets stuck, another selected block can teach release.
  f.guide.released('other', 0); f.guide.released('right', 0);
  assert.deepEqual(f.beats.at(-1), ['free', f.slot]);
  assert.deepEqual(f.writes, ['opening']);
  f.dismiss(); assert.equal(f.disposed(), 1); assert.equal(f.skip(), 0); assert.equal(f.cleared(), 1);
  f.elapsed(); assert.equal(f.disposed(), 1);
});

test('no tutorial on Home, returning archives, daily, GM auto or later boards', () => {
  const f = setup();
  const round = f.context.round;
  f.context.round = null; f.guide.open(); assert.equal(f.guide.visible, false);
  f.context.round = { ...round, mode: 'daily' }; f.guide.open(); assert.equal(f.guide.visible, false);
  f.context.round = { ...round, levelId: 2 }; f.guide.open(); assert.equal(f.guide.visible, false);
  f.context.round = round;
  f.context.gm.autoEnabled = true; f.guide.open(); assert.equal(f.guide.visible, false);
  f.context.gm.autoEnabled = false;
  f.setLevel(2); f.guide.open(); assert.equal(f.guide.visible, false);
  assert.deepEqual(f.beats, []);
});

test('resume existing slot after modal; stale generations cannot dismiss or complete a new guide', async () => {
  const f = setup(); f.board.slots = [{ stackId: 'right' }]; f.guide.open();
  assert.deepEqual(f.beats, [['carry', f.slot]]);
  f.context.generation++; f.dismiss(); f.guide.released('right', 0);
  assert.equal(f.skip(), 0); assert.equal(f.writes.length, 0);
  await f.guide.cancel(); assert.equal(f.disposed(), 1);
  f.guide.open(); f.dismiss(); assert.equal(f.skip(), 1); assert.equal(f.guide.visible, false);
  f.guide.open(); assert.equal(f.guide.visible, false);
});
