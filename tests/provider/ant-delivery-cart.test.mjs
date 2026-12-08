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
    set parent(parent) { parent.children.push(this); }
    setPosition(x,y,z) { this.position = new Vec3(x,y,z); }
    addComponent(Type) { const value = new Type(); this.components.set(Type,value); return value; }
    getComponent(Type) { return this.components.get(Type); }
    destroy() { this.isValid = false; }
  }
  class Graphics { clear() {} roundRect() {} fill() {} ellipse() {} stroke() {} moveTo() {} lineTo() {} close() {} }
  const cc = { Node, Graphics, Color: class {}, Vec3, UIOpacity: class {}, UITransform: class { setContentSize() {} },
    view: { getVisibleSize: () => ({ width: 750, height: 1334 }) },
    Tween: { stopAllByTarget(target) { for (const m of motions) if (m.target === target) m.stop(); } },
    tween: target => ({ target, to(duration, values) { Object.assign(this,{duration,values}); return this; },
      call(fn) { this.fn = fn; return this; }, start() { motions.push(this); }, stop() { this.stopped = true; },
      finish() { if (!this.stopped) { Object.assign(this.target,this.values); this.fn?.(); } },
    }),
  };
  const exports = {};
  runInNewContext(code, { exports, require: name => name === 'cc' ? cc : { colonyColor: color => color } });
  const anchor = new Node('Mouth'), dock = new Node('Visual');
  return { receiver: new exports[kind](new Node('Station'),anchor,dock), dock, anchor, motions };
}

test('cart admits exactly eight concurrent deliveries and sends each full cart right before replacing it from left', async () => {
  const f = fixture('CartReceiver'), start = f.receiver.enter();
  assert.ok(f.dock.position.x < -375); assert.equal(f.receiver.mouth,f.anchor.worldPosition);
  f.motions.at(-1).finish(); await start;
  assert.equal(f.dock.position.x,0);
  assert.deepEqual(await Promise.all(Array.from({ length:8 }, () => f.receiver.admit())), Array(8).fill(true));
  let ninth = false;
  const queue = f.receiver.admit().then(ok => { ninth = ok; });
  for (let n = 0; n < 8; n++) f.receiver.received('leaf');
  const leave = f.motions.at(-1); assert.ok(leave.values.position.x > 375); leave.finish(); await flush();
  assert.equal(ninth,false); assert.ok(f.dock.position.x < -375); assert.equal(f.dock.active,true);
  f.motions.at(-1).finish(); await queue; assert.equal(ninth,true);
  f.receiver.received('citrus'); const finish = f.receiver.finish(); await flush();
  assert.ok(f.motions.at(-1).values.position.x > 375); f.motions.at(-1).finish(); await finish;
  assert.equal(f.dock.active,false);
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
