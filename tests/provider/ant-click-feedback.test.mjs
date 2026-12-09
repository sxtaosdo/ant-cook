import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { RollingNumber } from '../ant/support/rollingNumberStub.mjs';

function load(path, modules) {
  const source = readFileSync(new URL(`../../assets/Colony/scripts/${path}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022, experimentalDecorators: true, useDefineForClassFields: false } }).outputText;
  const exports = {};
  runInNewContext(compiled, { exports, require: name => modules[name] ?? (name.endsWith('/rollingNumber') ? { RollingNumber }
    : name.endsWith('/marketSkin') ? { skinMarketNode() {} } : {}) });
  return exports;
}

test('free and normal speed remove timed text after a timed boost; expiration clamps at zero', () => {
  const decorator = () => () => {};
  const { ColonyHudView } = load('views/hudView', {
    cc: { _decorator: { ccclass: decorator, property: decorator } },
    mk: { default: { StaticViewBase: class {} } },
  });
  const hud = new ColonyHudView();
  hud.speedText = { string: '' }; hud.speedTime = { string: '' }; hud.speedTimePlate = { active: false };
  hud.setSpeedBoost(2, 65000); assert.equal(hud.speedTime.string, '1:05'); assert.equal(hud.speedTimePlate.active, true);
  hud.setSpeedBoost(1.5, 8000, 'rush'); assert.equal(hud.speedText.string, '1.5×');
  assert.equal(hud.speedTime.string, '0:08'); assert.equal(hud.speedTimePlate.active, true);
  hud.setSpeedBoost(1.5, 2001, 'rush'); assert.equal(hud.speedTime.string, '0:03');
  hud.setSpeedBoost(3, 65000, 'freeFinish'); assert.equal(hud.speedText.string, '3×');
  assert.equal(hud.speedTime.string, ''); assert.equal(hud.speedTimePlate.active, false);
  hud.setSpeedBoost(2, -100); assert.equal(hud.speedTime.string, '0:00');
  hud.setSpeedBoost(1, 1000); assert.equal(hud.speedTime.string, ''); assert.equal(hud.speedTimePlate.active, false);
});

test('all three header buttons share their drawn and touch height in both speed states', () => {
  const decorator = () => () => {}, plates = [];
  const node = name => ({ name, setPosition(x, y) { this.position = { x, y }; }, getChildByName() {},
    getComponent() { return { setContentSize() {} }; } });
  const { ColonyHudView } = load('views/hudView', {
    cc: { _decorator: { ccclass: decorator, property: decorator }, UITransform: class {}, Widget: class {}, Color: class {}, view: { on() {} } },
    mk: { default: { StaticViewBase: class {} } },
    '../presentation/marketSkin': { skinMarketNode: (node, material, _radius, w, h) => plates.push([node.name, material, w, h]) },
  });
  const hud = new ColonyHudView();
  const button = name => {
    const bounds = { height: 72 };
    return { node: { ...node(name), getComponent: () => bounds }, bounds };
  };
  hud.speedButton = button('speed'); hud.settingsButton = button('settings'); hud.leaderboardButton = button('rank');
  Object.assign(hud, { levelLabel: {}, topBarRoot: {}, levelRailMount: {}, coinLabel: {}, diamondLabel: {},
    speedText: { node: node('rate') }, speedTime: { node: node('time') }, speedTimePlate: node('timer') });
  hud.onLoad(); hud.setSpeedBoost(1, 0); hud.setSpeedBoost(2, 120000);
  assert.deepEqual([hud.speedButton, hud.settingsButton, hud.leaderboardButton].map(b => b.bounds.height), [94, 94, 94]);
  assert.deepEqual(plates.filter(([name]) => name !== 'timer'), [
    ['settings', 'secondary', 76, 68], ['rank', 'secondary', 76, 68], ['speed', 'secondary', 100, 68], ['speed', 'active', 100, 68],
  ]);
});

function playFixture() {
  const popups = [], shakes = [], used = [], selections = [];
  const { PlayState } = load('presentation/pageStates/playState', {
    '../hardLevelNotice': { HardLevelNotice: class {} },
    '../gameplayFeedback': load('presentation/gameplayFeedback', {}),
    '../progressPresentation': { ProgressPresentation: { open: async (context, page) => { popups.push(page); context.inputLocked = true; } } },
  });
  const state = new PlayState();
  const snapshot = { slots: [{ stackId: 'a' }], stacks: [], level: 1, result: 'PLAYING' };
  state.context = { destroyed: false, inputLocked: false, generation: 1, app: { error: null },
    StateMachine: { current: state },
    play: { snapshot: () => snapshot, planningResult: 'PLAYING', usedToolList: () => used, freeToolCount: tool => Number(!used.includes(tool)), lastEventList: () => [],
      feedback: () => ({ totalSlots: snapshot.slots.length, emptySlots: snapshot.slots.filter(slot => slot === null).length,
        transportColors: [], pendingDeliveries: 0, failureReason: null,
        selection: { reason: snapshot.slots.includes(null) ? null : 'slots', requiredSlots: 1 } }),
      lastDispatchRoundList: () => [], suggestedStack: () => null,
      selectStack: id => { selections.push(id); throw Error('stop after command boundary'); },
      useExtraSlot: () => { if (used.includes('slot')) throw Error('used'); used.push('slot'); } },
    hudView: { setFeedback() {} }, toast: { show() {} }, toolBarView: { setUsed() {} },
  };
  state.board = { shakeStack: id => shakes.push(id), addExtraSlot() {} };
  state.playSound = async () => {};
  return { state, snapshot, popups, shakes, used, selections };
}

test('full slots reject repeated clicks before selecting, moving or settling', async () => {
  const f = playFixture();
  await f.state.tapStack('first'); await f.state.tapStack('second');
  assert.deepEqual(f.shakes, ['first', 'second']); assert.deepEqual(f.selections, []);
  f.snapshot.slots.push(null); await f.state.tapStack('third'); assert.deepEqual(f.selections, ['third']);
  f.snapshot.slots[1] = { stackId: 'new' }; await f.state.tapStack('fourth');
  assert.deepEqual(f.selections, ['third']); assert.deepEqual(f.shakes, ['first', 'second', 'fourth']);
});

test('with stock, the badge uses the detail route once; used tools open details even from the icon', async () => {
  const f = playFixture();
  await Promise.all([f.state.tapTool('trowel', true), f.state.tapTool('trowel', true)]);
  assert.deepEqual(f.used, []); assert.deepEqual(f.popups, ['tool-trowel']);
  f.used.push('trowel'); f.state.context.inputLocked = false; await f.state.tapTool('trowel');
  assert.deepEqual(f.popups, ['tool-trowel', 'tool-trowel']);
  f.state.context.inputLocked = true; await f.state.tapTool('trowel'); assert.equal(f.popups.length, 2);
  f.state.context.inputLocked = false; f.state.context.destroyed = true;
  await f.state.tapTool('trowel'); assert.deepEqual(f.used, ['trowel']);
});
