import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as transportCadence from '../../assets/Colony/scripts/application/transportCadence.ts';

function fixture() {
  const animations = [], pooled = [], drawCallbacks = new Set();
  const draw = () => [...drawCallbacks].forEach(callback => callback());
  class Node {
    isValid = true; active = true;
    constructor(name) { this.name = name; }
    set parent(node) { node.children.push(this); }
    addComponent() { return { setContentSize() {}, roundRect() {}, fill() {} }; }
  }
  class Vec3 {
    constructor(x = 0, y = 0, z = 1) { Object.assign(this, { x, y, z }); }
    clone() { return new Vec3(this.x, this.y, this.z); }
    static ONE = new Vec3(1, 1, 1);
  }
  const pool = { put(node) { pooled.push(node); node.active = false; node.scale = Vec3.ONE.clone(); node.setParent(null); } };
  const exports = {};
  const source = readFileSync(new URL('../../assets/Colony/scripts/presentation/boardPresentation.ts', import.meta.url), 'utf8');
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => name === './nodeFactory' ? { NodeFactory: class { pool() { return pool; } dispose() {} token(node, _color, frame) { node.frame = frame; } } }
      : name === './colonyColors' ? { colonyColor: color => color }
      : name === '../application/transportCadence' ? transportCadence
      : name === 'cc' ? { Vec3, Node, Sprite: class {}, UIOpacity: class {}, Color: { WHITE: {} }, Director: { EVENT_AFTER_DRAW: 'draw' },
        director: { on(_, cb) { drawCallbacks.add(cb); }, off(_, cb) { drawCallbacks.delete(cb); } }, Tween: { stopAllByTarget() {} }, tween: node => {
        const animation = { node, steps: [], callbacks: [], to(duration, values, options) { this.steps.push({ duration, values, options }); return this; },
          delay(seconds) { this.wait = seconds; return this; },
          call(callback) { this.callbacks.push(callback); this.complete = callback; return this; }, start() { animations.push(this); return this; } };
        return animation;
      } } : {} });
  const slot = { position: new Vec3(), children: [], setScale() {}, setPosition() {}, getComponent: () => null };
  const root = { parent: null, targetOff() {}, children: [] };
  const board = new exports.BoardPresentation({}, root, [slot], {}, {}, root, () => {});
  board.slotNodes = [slot];
  const token = { isValid: true, active: true, scale: Vec3.ONE.clone(), parent: null, children: [],
    getChildByName(name) { return this.children.find(node => node.name === name); }, worldPosition: new Vec3(33, -75, 0),
    setScale(value) { this.scale = value.clone(); }, getComponent() { return this.opacity ?? null; }, addComponent() { return this.opacity = { opacity: 255 }; }, setSiblingIndex() {},
    setParent(parent) { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = parent; parent?.children.push(this); } };
  token.setParent(slot);
  const label = { isValid: true, string: '1', node: { active: true } };
  const bind = id => { board.displaySlots[0] = { stackId: id, remaining: 1, color: 'leaf' };
    board.slotTokens[0] = { node: token, label, stackId: id, color: 'leaf', remaining: 1 }; };
  bind('old');
  board.renderSlots = board.renderStacks = board.renderExposure = () => {};
  const count = (id, orb, animate = true) => {
    const handoff = board.applyCounts([{ phase: 'COUNT', slotIndex: 0, stackId: id, remaining: 0 }], {}, orb);
    if (animate) draw();
    return handoff;
  };
  const release = (id, orb) => board.applyCounts([{ phase: 'RELEASE', slotIndex: 0, stackId: id, remaining: 0 }], {}, orb);
  return { draw, drawCallbacks, board, token, label, morphs: () => animations.filter(a => a.node === token), pooled, slot, root, bind, count, release };
}

test('zero flashes white for one draw, holds the normal block for one draw, then begins the morph', () => {
  const f = fixture(); f.count('old', {}, false);
  const flash = f.token.getChildByName('ZeroWhiteFrame');
  assert.equal(f.label.node.active, false);
  assert.equal(flash.active, true); assert.equal(f.morphs().length, 0);
  f.draw(); assert.equal(flash.active, false);
  assert.equal(f.token.scale.x, 1, 'the tween starts at the original size for the next rendered frame');
  assert.equal(f.morphs().length, 1); assert.equal(f.drawCallbacks.size, 0);
});

test('leaving before first draw cancels the flash and never starts the tween', async () => {
  const f = fixture(); const ready = f.count('old', {}, false).get('old');
  f.board.recycle(); f.draw(); f.draw();
  assert.equal(await ready, null); assert.equal(f.drawCallbacks.size, 0);
  assert.equal(f.token.getChildByName('ZeroWhiteFrame').active, false);
  assert.equal(f.morphs().length, 0);
});

test('COUNT zero hides its number immediately; RELEASE opens the slot without an animation', async () => {
  const f = fixture(); const handoff = f.count('old').get('old');
  assert.equal(f.board.displaySlots[0].remaining, 0);
  assert.equal(f.label.node.active, false);
  assert.equal(f.label.string, '1', 'never write a visible zero');
  assert.equal(f.token.parent, f.root); assert.equal(f.board.slotTokens[0], null);
  assert.equal(f.pooled.length, 0); assert.equal(f.board.zeroExits.size, 1);
  f.release('old'); assert.equal(f.board.displaySlots[0], null);
  assert.equal(f.morphs().length, 1);
  assert.equal(f.morphs()[0].wait, undefined, 'the two drawn frames are not a fixed-duration tween delay');
  assert.ok(f.morphs()[0].steps[0].values.scale.x > 1.15);
  assert.equal(f.morphs()[0].steps[1].values.scale.x, 0);
  f.morphs()[0].complete(); f.morphs()[0].complete(); await handoff;
  assert.deepEqual(f.pooled, [f.token]); assert.equal(f.board.zeroExits.size, 0);
});

test('real launches pulse the block, throttle overlapping pulses, and zero immediately switches to the exit tween', () => {
  const f = fixture();
  f.board.playDispatchPulse(0, 'old'); f.board.playDispatchPulse(0, 'old');
  assert.equal(f.morphs().length, 1);
  assert.equal(f.morphs()[0].steps[0].values.scale.y, 0.84);
  f.token.setScale(f.morphs()[0].steps[0].values.scale);
  f.count('old', {});
  assert.equal(f.token.scale.y, 1);
  assert.equal(f.label.node.active, false);
  assert.equal(f.morphs()[1].wait, undefined);
  f.board.playDispatchPulse(0, 'old'); assert.equal(f.morphs().length, 2);
});

test('refilled slot and late release of an old stack cannot touch the new occupant', async () => {
  const f = fixture(); const handoff = f.count('old').get('old'); f.morphs()[0].complete(); await handoff;
  assert.equal(f.release('old').size, 0, 'takeoff must not trigger a second handoff');
  const newToken = { isValid: true }; f.board.displaySlots[0] = { stackId: 'new', remaining: 8, color: 'gold' };
  f.board.slotTokens[0] = { node: newToken, stackId: 'new' };
  f.release('old'); f.morphs()[0].complete();
  assert.equal(f.board.displaySlots[0].remaining, 8); assert.equal(f.board.slotTokens[0].node, newToken);
  assert.deepEqual(f.pooled, [f.token]); assert.equal(f.morphs().length, 1);
});

test('square hands off to the flight at the swap, with no stationary orb stage', async () => {
  const f = fixture(), orb = {};
  const ready = f.count('old', orb).get('old');
  let result; void ready.then(value => { result = value; });
  const animation = f.morphs()[0];
  assert.equal(f.label.node.active, false);
  assert.equal(animation.wait, undefined);
  const [grow, fold] = animation.steps;
  assert.equal(animation.steps.length, 2);
  assert.equal(grow.duration + fold.duration, 0.255);
  assert.ok(grow.values.scale.x > 1.15 && fold.values.scale.x < 1);
  assert.equal(fold.values.scale.x, transportCadence.SLOT_ORB_TAKEOFF_SCALE);
  assert.equal(grow.options.easing, 'cubicOut', 'quick growth softens approaching the peak');
  const scaleAt = (start, step, t) => start + (step.values.scale.x - start) * step.options.easing(t);
  assert.ok(grow.values.scale.x - scaleAt(grow.values.scale.x, fold, 0.1) < 0.01, 'the contraction leaves the peak softly');
  assert.equal(f.token.opacity.opacity, 255);
  assert.notEqual(f.token.frame, orb, 'only the flying sprite ever shows the orb');
  assert.equal(result, undefined);
  animation.complete();
  assert.deepEqual(await ready, f.token.worldPosition);
  assert.equal(f.board.displaySlots[0].remaining, 0, 'morphing never opens the slot');
  assert.deepEqual(f.pooled, [f.token]);
});

test('recycle cancels the visual lifetime and a stale completion cannot reclaim a reused node', async () => {
  const f = fixture(); const ready = f.count('old', {}).get('old'); const stale = f.morphs()[0].complete;
  f.board.recycle(); assert.deepEqual(f.pooled, [f.token]); assert.equal(await ready, null);
  f.token.active = true; f.label.node.active = true; f.token.setParent(f.slot); f.bind('new');
  assert.equal(f.label.node.active, true);
  stale(); assert.deepEqual(f.pooled, [f.token]); assert.equal(f.token.active, true);
  assert.equal(f.token.scale.x, 1); assert.equal(f.board.slotTokens[0].stackId, 'new');
  f.count('new'); stale(); assert.equal(f.board.zeroExits.size, 1);
  f.board.dispose(); f.morphs()[1].complete();
  assert.equal(f.pooled.length, 2); assert.equal(f.board.zeroExits.size, 0);
});
