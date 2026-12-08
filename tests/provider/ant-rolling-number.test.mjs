import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../../assets/Colony/scripts/presentation/rollingNumber.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
}).outputText;

function fixture() {
  const animations = [];
  class Node {
    components = new Map(); children = []; active = true; isValid = true;
    constructor(name) { this.name = name; }
    get activeInHierarchy() { return this.active && (this.parentNode?.activeInHierarchy ?? true); }
    set parent(node) { this.parentNode = node; node.children.push(this); }
    addComponent(Class) { const value = new Class(); value.node = this; this.components.set(Class, value); return value; }
    getComponent(Class) { return this.components.get(Class); }
    setPosition(x,y,z) { this.position = {x,y,z}; }
    setScale(x,y,z) { this.scale = {x,y,z}; }
    destroy() { this.isValid = false; this.active = false; }
  }
  class Label {
    static VerticalAlign = { TOP: 0, CENTER: 1, BOTTOM: 2 }; static Overflow = { NONE: 0, SHRINK: 2, CLAMP: 1 };
    static HorizontalAlign = { LEFT: 0, CENTER: 1, RIGHT: 2 };
    enabled = true; isValid = true; fontSize = 26; lineHeight = 28; verticalAlign = 1; horizontalAlign = 1;
    updateRenderData() { this.node.getComponent(UITransform).width = this.string.length * 13; }
  }
  class Mask { static Type = { GRAPHICS_RECT: 0 }; }
  class UITransform {
    anchorX = 0.5; anchorY = 0.5;
    setContentSize(width,height) { Object.assign(this,{width,height}); }
  }
  class UIOpacity { opacity = 255; }
  const cc = { _decorator: { ccclass: () => value => value }, Component: class {}, Node, UITransform, Label, Mask, UIOpacity,
    tween: clock => ({ to(duration, _target, options) { Object.assign(this, { duration, options }); return this; },
      call(fn) { this.fn = fn; return this; }, start() { animations.push(this); }, stop() { this.stopped = true; },
      sample(t) { clock.t = t; if (!this.stopped) this.options.onUpdate(); }, finish() { this.sample(1); this.fn(); },
    }),
  };
  const exports = {};
  runInNewContext(code, { exports, require: () => cc });
  const Display = exports.RollingNumber, node = new Node('Readout');
  node.addComponent(UITransform).setContentSize(122, 38);
  const label = node.addComponent(Label);
  return { Display, node, label, animations, Mask, Label, cells: (from, to) => JSON.parse(JSON.stringify(exports.numberRollCells(from, to))),
    digits: () => node.children[0].children.filter(n => n.name.startsWith('Digit')),
    write: (value, options) => Display.write(label, value, options) };
}

test('numeric readout rolls up on increase, down on decrease, with an unchanged hitbox and a fixed clip', () => {
  const f = fixture(), format = n => `${n} Combo`;
  f.write(40,{format}); assert.equal(f.animations.length, 0);
  f.write(41,{format}); const [up] = f.animations, [window] = f.node.children;
  const [tens,unused,outgoing,incoming,suffix] = f.digits();
  assert.equal(f.label.string, '41 Combo'); assert.equal(f.label.enabled, false); assert.ok(window.getComponent(f.Mask));
  up.sample(0.5); assert.ok(outgoing.position.y > 0 && incoming.position.y < 0);
  assert.equal(Math.abs(tens.position.y),0); assert.equal(unused.active,false); assert.equal(Math.abs(suffix.position.y),0);
  assert.deepEqual([outgoing.getComponent(f.Label).string,incoming.getComponent(f.Label).string],['0','1']);
  up.finish(); assert.equal(window.active,false); assert.equal(f.label.enabled,true);
  f.write(40,{format}); const down = f.animations.at(-1); down.sample(0.5);
  assert.ok(outgoing.position.y < 0 && incoming.position.y > 0); assert.equal(f.node.children.length,1);
  down.finish(); assert.deepEqual(f.node.position,undefined); assert.equal(f.label.string,'40 Combo');
});

test('optional impact accents only the arriving changed digit and returns to its original scale', () => {
  const f = fixture(), opts = { impact: true, format: n => `${n} Combo` };
  f.write(20,opts); f.write(21,opts);
  const [tens,,outgoing,incoming,suffix] = f.digits();
  const [roll] = f.animations;
  roll.sample(0.69);
  assert.ok(incoming.scale.y > 1.2);
  assert.equal(outgoing.scale.y,1); assert.equal(tens.scale.y,1); assert.equal(suffix.scale.y,1);
  assert.equal(Math.abs(tens.position.y),0); assert.equal(Math.abs(suffix.position.y),0);
  roll.finish(); assert.equal(incoming.scale.y,1);
  f.write(19,opts); f.animations.at(-1).sample(0.69);
  assert.ok(f.digits().every(digit=>digit.scale.y===1));
});

test('rapid values coalesce and disable/reuse cancels without leaving ghost glyphs', () => {
  const f = fixture(), fast = { format: n => `${n} Combo`, duration: 0.12 };
  f.write(1,fast); f.write(2,fast);
  for (let i=3;i<=12;i++) f.write(i,fast);
  assert.equal(f.animations.length,1); assert.equal(f.label.string,'12 Combo');
  f.animations[0].finish(); assert.equal(f.animations.length,2); assert.equal(f.animations[1].duration,0.12);
  const [window] = f.node.children;
  assert.deepEqual(f.digits().map(n=>n.getComponent(f.Label).string),['','1','2','2',' Combo',' Combo']);
  f.node.active=false; f.node.getComponent(f.Display).onDisable();
  assert.equal(f.animations[1].stopped,true); assert.equal(window.active,false); assert.equal(f.label.enabled,true);
  f.node.active=true; f.write(8,{snap:true}); assert.equal(f.label.string,'8'); assert.equal(f.animations.length,2);
  f.animations[1].finish(); assert.equal(f.label.string,'8'); assert.equal(window.active,false);
  f.write(7); assert.deepEqual(f.digits().filter(n=>n.active).map(n=>n.getComponent(f.Label).string),['8','7']);
  f.node.getComponent(f.Display).onDestroy(); assert.equal(window.isValid,false); assert.equal(f.animations[2].stopped,true);
});

test('growing a number carries only changed places and timers keep their separators in place', () => {
  const { cells } = fixture();
  assert.deepEqual(cells('99','100').map(cell => [cell.from,cell.to]), [['','1'],['9','0'],['9','0']]);
  assert.deepEqual(cells('金币 729 / 900','金币 730 / 900').filter(cell=>cell.from!==cell.to), [{from:'2',to:'3'},{from:'9',to:'0'}]);
  assert.deepEqual(cells('1m:20s','1m:19s').filter(cell=>cell.from!==cell.to), [{from:'2',to:'1'},{from:'0',to:'9'}]);
});
