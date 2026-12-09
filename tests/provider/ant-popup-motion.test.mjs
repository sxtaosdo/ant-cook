import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function setup() {
  const motions = [], exports = {};
  const opacity = { opacity: 238, isValid: true };
  const xyz = (x, y, z) => ({ x, y, z, clone: () => xyz(x, y, z) });
  const node = { activeInHierarchy: true, isValid: true, scale: xyz(.78, .78, 1), getComponent: () => opacity,
    setScale(x, y, z) { this.scale = typeof x === 'number' ? xyz(x, y, z) : x.clone(); } };
  const cc = { _decorator: { ccclass: () => c => c }, Component: class {}, UIOpacity: class {},
    tween: clock => ({ to(duration, _end, options) { Object.assign(this,{duration,options}); return this; }, call(fn) { this.done = fn; return this; },
      start() { motions.push(this); return this; }, stop() { this.stopped = true; },
      sample(t) { clock.t = t; this.options.onUpdate(); if (t === 1) this.done(); } }) };
  const code = readFileSync(new URL('../../assets/Colony/scripts/presentation/popupMotion.ts', import.meta.url), 'utf8');
  runInNewContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true } }).outputText,
    { exports, require: () => cc });
  const motion = new exports.ColonyPopupMotion(); motion.node = node;
  return { motion, motions, node, opacity, api: exports, cc };
}

test('0.24-second modal entrance overshoots an authored scale; exit fades/shrinks and stays hidden until pooling', async () => {
  const { motion, motions, node, opacity } = setup();
  motion.appear(); const enter = motions.at(-1);
  assert.equal(enter.duration,.24); assert.ok(node.scale.x<.78); assert.equal(opacity.opacity,0);
  enter.sample(.52); assert.ok(node.scale.x>.78); assert.ok(opacity.opacity>120&&opacity.opacity<238);
  enter.sample(1); assert.equal(node.scale.x,.78); assert.equal(opacity.opacity,238);
  const exited = motion.leave(); assert.equal(motion.leave(),exited);
  const exit = motions.at(-1); assert.equal(exit.duration,.24); assert.equal(motion.exiting,true);
  exit.sample(.65); assert.ok(node.scale.x<.78&&opacity.opacity<238);
  exit.sample(1); await exited; assert.equal(opacity.opacity,0);
  motion.onDisable(); assert.equal(opacity.opacity,238); assert.equal(node.scale.x,.78); assert.equal(motion.exiting,false);
});

test('closing midway reverses from the visible frame and disabling retires the waiter instead of stranding close', async () => {
  const { motion, motions, node, opacity } = setup();
  motion.appear(); motions[0].sample(.2);
  const active = [node.scale.x, opacity.opacity];
  const exit = motion.leave(); assert.deepEqual([node.scale.x, opacity.opacity],active); assert.ok(motions[0].stopped);
  motion.onDisable(); await exit;
  assert.ok(motions[1].stopped); assert.equal(opacity.opacity,238);
  motion.appear(); assert.equal(opacity.opacity,0); motions.at(-1).sample(1);
  assert.equal(opacity.opacity,238); assert.equal(node.scale.x,.78);
});

test('a single input-blocking backdrop survives the viewless gap and resizes; fullscreen never starts a tween', async () => {
  const { api, cc, motions, node, opacity } = setup();
  class Node {
    isValid = true; active = true; components = new Map(); children = [];
    constructor(name) { this.name = name; }
    set parent(value) { this._parent = value; value.children.push(this); }
    get parent() { return this._parent; }
    setSiblingIndex(index) { this.index = index; }
    setPosition() {}
    addComponent(Class) { const component = new Class(); this.components.set(Class, component); return component; }
    getComponent(Class) { return this.components.get(Class); }
    on(_event, draw) { this.resize = draw; }
    static EventType = { SIZE_CHANGED: 'size' };
  }
  Object.assign(cc, { Node, Sprite: class {}, BlockInputEvents: class {}, UITransform: class {
    setContentSize(width, height) { Object.assign(this, { width, height }); }
  }, Graphics: class { clear() {} rect(...rect) { this.bounds = rect; } fill() {} } });
  const root = new Node('PopupRoot'), size = root.addComponent(cc.UITransform);
  Object.assign(size, { width: 750, height: 1600, anchorX: .5, anchorY: .5 });
  const mount = alpha => {
    const view = new Node('modal');
    view.parent = root;
    const mask = new Node('遮罩'); view.children.push(mask);
    const sprite = mask.addComponent(cc.Sprite);
    Object.assign(sprite, { enabled: true, isValid: true, color: { clone: () => ({ a: alpha }) } });
    const motion = view.addComponent(api.ColonyPopupMotion);
    Object.assign(view, { activeInHierarchy: true, scale: node.scale, setScale: node.setScale });
    view.components.set(cc.UIOpacity, { ...opacity }); motion.node = view;
    return { view, sprite, motion };
  };
  const old = mount(150);
  api.showAntModal(old.view, { sharedBackdrop: true });
  assert.equal(old.sprite.enabled, false); assert.equal(motions.length, 1);
  const shade = root.children.find(child => child.name === 'AntPopupBackdrop');
  const art = shade.getComponent(cc.Graphics);
  assert.equal(shade.index, 0); assert.ok(shade.getComponent(cc.BlockInputEvents));
  assert.equal(art.fillColor.a, 150);
  const release = api.holdAntPopupBackdrop(root);
  old.motion.onDisable(); assert.equal(old.sprite.enabled, true); assert.equal(shade.active, true);
  size.height = 1000; root.resize(); assert.deepEqual(art.bounds, [-375, -500, 750, 1000]);
  const shop = mount(180);
  api.showAntModal(shop.view, { sharedBackdrop: true, fullScreen: true });
  assert.equal(shop.sprite.enabled, false); assert.equal(motions.length, 1);
  assert.equal(root.children.filter(child => child.name === 'AntPopupBackdrop').length, 1);
  release(); assert.equal(shade.active, true); assert.equal(art.fillColor.a, 180);
  shop.motion.onDestroy(); assert.equal(shade.active, false); assert.equal(api.holdAntPopupBackdrop(root), undefined);
});
