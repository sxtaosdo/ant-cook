import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../../assets/Colony/scripts/presentation/delivery/receivers.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const flush = () => new Promise(resolve => setImmediate(resolve));
function fixture(kind) {
  const motions = [];
  class Vec3 { static ONE = new Vec3(1,1,1); constructor(x,y,z) { Object.assign(this,{x,y,z}); } }
  class Node {
    isValid = true; active = true; worldScale = Vec3.ONE; worldPosition = new Vec3(375,480,0); components = new Map(); children = [];
    constructor(name) { this.name = name; }
    get activeInHierarchy() { return this.active && this.isValid; }
    set parent(parent) { this.owner = parent; parent?.children.push(this); }
    get parent() { return this.owner; }
    setPosition(x,y,z) { this.position = new Vec3(x,y,z); }
    addComponent(Type) { const value = new Type(); this.components.set(Type,value); return value; }
    getComponent(Type) { return this.components.get(Type); }
    destroy() { this.isValid = false; }
  }
  class Graphics {
    rects = [];
    clear() { this.rects.length = 0; }
    roundRect(x,y,w,h) { this.rects.push({ x,y,w,h,color:this.fillColor }); }
    fill() {} ellipse() {} stroke() {} moveTo() {} lineTo() {} close() {}
  }
  const cc = { Node, Graphics, isValid: node => node.isValid, Color: class {}, Vec3, UIOpacity: class {}, UITransform: class { setContentSize() {} },
    view: { getVisibleSize: () => ({ width: 750, height: 1334 }) },
    Tween: { stopAllByTarget(target) { for (const m of motions) if (m.target === target) m.stop(); } },
    tween: target => ({ target, to(duration, values, options) { Object.assign(this,{duration,values,options}); return this; },
      call(fn) { this.fn = fn; return this; }, start() { this.from = this.target.position; motions.push(this); }, stop() { this.stopped = true; },
      finish() { if (!this.stopped && !this.done) { this.done = true; Object.assign(this.target,this.values); this.fn?.(); } },
    }),
  };
  const exports = {};
  runInNewContext(code, { exports, require: name => name === 'cc' ? cc : { colonyColor: color => color } });
  const anchor = new Node('Mouth'), dock = new Node('Visual'), station = new Node('Station');
  dock.parent = station;
  return { receiver: new exports[kind](station,anchor,dock), dock, anchor, motions, station, Graphics };
}

test('24 reservations stage the next empty cart early; three loaded tiers do not delay docking until the old car exits', async () => {
  const f = fixture('CartReceiver'), start = f.receiver.enter();
  assert.ok(f.dock.position.x < -375); assert.equal(f.receiver.mouth,f.anchor.worldPosition);
  f.motions[0].finish(); await start;
  for (let i = 0; i < 23; i++) assert.equal(await f.receiver.admit(), true);
  assert.equal(f.station.children.length, 1);
  assert.equal(await f.receiver.admit(), true);
  const approach = f.motions.at(-1), next = approach.target;
  assert.notEqual(next, f.dock);
  assert.ok(approach.from.x < -375 && approach.values.position.x < -150);
  const cargo = node => node.getComponent(f.Graphics).rects.filter(r => typeof r.color === 'string');
  assert.equal(cargo(f.dock).length, 0); assert.equal(cargo(next).length, 0);
  approach.finish();
  let admitted = false;
  const queue = f.receiver.admit().then(ok => { admitted = ok; });
  for (let n = 0; n < 23; n++) f.receiver.received('leaf');
  assert.equal(admitted, false); assert.equal(f.dock.position.x, 0);
  f.receiver.received('leaf');
  const [clear, dock] = f.motions.slice(-2);
  assert.equal(cargo(f.dock).length, 24);
  assert.equal(new Set(cargo(f.dock).filter(r => r.x === -38).map(r => r.y)).size, 3);
  assert.equal(cargo(next).length, 0);
  assert.equal(clear.target, f.dock); assert.equal(dock.target, next);
  assert.equal(clear.values.position.x, -dock.from.x);
  assert.equal(dock.values.position.x, 0);
  assert.equal(clear.duration, dock.duration); assert.equal(clear.options.easing, dock.options.easing);
  assert.ok(dock.duration <= 0.24);
  dock.finish(); await flush(); assert.equal(admitted, false);
  clear.finish(); await queue; assert.equal(admitted, true);
  const oldExit = f.motions.at(-1); assert.equal(oldExit.done, undefined); assert.ok(oldExit.values.position.x > 375);
  f.receiver.received('citrus'); assert.equal(cargo(next).length, 1);
  const finish = f.receiver.finish(); assert.equal(f.receiver.finish(), finish);
  await flush(); const finalExit = f.motions.at(-1);
  assert.equal(finalExit.target,next); assert.ok(finalExit.values.position.x > 375);
  let settled = false; void finish.then(() => { settled = true; });
  finalExit.finish(); await flush(); assert.equal(settled, false);
  oldExit.finish(); await finish;
  assert.equal(f.dock.active,false); assert.equal(next.isValid,false);
});

test('incomplete staging blends into the rightward exchange, and superseding a round releases both cars and all waiters', async () => {
  const f = fixture('CartReceiver'), start = f.receiver.enter(); f.motions[0].finish(); await start;
  for (let n = 0; n < 24; n++) assert.equal(await f.receiver.admit(), true);
  const stage = f.motions.at(-1), waiter = f.receiver.admit();
  for (let n = 0; n < 24; n++) f.receiver.received('leaf');
  const [clear, dock] = f.motions.slice(-2);
  assert.equal(stage.stopped, true);
  assert.ok(clear.values.position.x > clear.from.x && dock.values.position.x > dock.from.x);
  assert.ok(-dock.from.x >= clear.values.position.x && dock.duration <= 0.38);
  const finish = f.receiver.finish(); f.receiver.dispose();
  assert.equal(await waiter, false); await finish;
  assert.equal(clear.stopped,true); assert.equal(dock.stopped,true);
  assert.equal(dock.target.isValid,false); assert.equal(f.dock.active,false);
  assert.equal(f.receiver.mouth, null);
});

test('disposal drains waiters and in-flight motion; ordinary nest never takes a travel lock', async () => {
  const f = fixture('CartReceiver'), start=f.receiver.enter(), motion=f.motions[0], waiter=f.receiver.admit(); f.receiver.dispose();
  await start; assert.equal(await waiter,false); assert.ok(motion.stopped);
  const nest = fixture('HoleReceiver'); await nest.receiver.enter(); await nest.receiver.finish();
  assert.equal(await nest.receiver.admit(),true); assert.equal(nest.motions.length,0);
});

test('belt enters from left, sends cargo right, then waits for cargo before exiting right', async () => {
  const f = fixture('BeltReceiver'), start = f.receiver.enter(); assert.ok(f.dock.position.x < -375);
  f.motions.at(-1).finish(); await start;
  f.receiver.received('leaf'); const cargo = f.motions.at(-1);
  assert.equal(cargo.target.name,'BeltCrate'); assert.ok(cargo.target.position.x < 0 && cargo.values.position.x > 0);
  const finish = f.receiver.finish(); await flush(); assert.equal(f.motions.at(-1),cargo);
  cargo.finish(); await flush(); assert.equal(cargo.target.isValid,false);
  const exit = f.motions.at(-1); assert.ok(exit.values.position.x > 375); exit.finish(); await finish;
  assert.equal(f.dock.active,false);
});
