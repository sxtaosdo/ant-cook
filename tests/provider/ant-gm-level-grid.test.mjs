import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../../assets/Colony/popups/progress/script/gmLevelGrid.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function fixture() {
  class Node {
    active = true; children = []; components = new Map();
    constructor(name) { this.name = name; }
    set parent(parent) { parent.children.push(this); }
    getChildByName(name) { return this.children.find(node => node.name === name); }
    setPosition(x, y) { this.position = { x, y }; }
    addComponent(Type) { const value = new Type(); this.components.set(Type, value); return value; }
    getComponent(Type) { return this.components.get(Type); }
  }
  class Scale { static Transition = { SCALE: 0 }; }
  class Color { constructor(hex) { this.hex = hex; } }
  class Graphics { clear() {} roundRect() {} fill() {} }
  class Label { static HorizontalAlign = { CENTER: 1 }; static VerticalAlign = { CENTER: 1 }; }
  class Mask { static Type = { GRAPHICS_RECT: 0 }; }
  class Vec2 { constructor(x, y) { Object.assign(this, { x, y }); } }
  class UITransform {
    setContentSize(width, height) { Object.assign(this, { width, height }); }
    setAnchorPoint() {}
  }
  class ScrollView {
    offset = 0; stops = 0;
    stopAutoScroll() { this.stops++; }
    scrollToOffset({ y }) { this.offset = y; }
  }
  const cc = { Node, Button: Scale, Color, Graphics, Label, Mask, Vec2, UITransform, ScrollView };
  const exports = {};
  runInNewContext(compiled, { exports, require: () => cc });
  const grid = new exports.GmLevelGrid(new Node('panel'), 60);
  const scroll = grid.node.getComponent(ScrollView), buttons = scroll.content.children;
  return { grid, scroll, buttons, Label, UITransform };
}

test('GM grid binds 1–60 in row-major sixes and can center even the first and last row', () => {
  const { grid, scroll, buttons, Label, UITransform } = fixture();
  assert.equal(scroll.horizontal, false); assert.equal(scroll.vertical, true); assert.equal(scroll.cancelInnerEvents, true);
  const bound = new Map();
  const bind = (node, level) => bound.set(level, node.getChildByName('Number').getComponent(Label));
  for (const current of [1, 27, 60]) {
    grid.show(current, true, bind);
    assert.equal(bound.size, 60);
    for (let level = 1; level <= 60; level++) assert.equal(bound.get(level).string, `${level}`);
    assert.equal(buttons.filter(n => n.position.y === buttons[current - 1].position.y).length, 6);
    assert.equal(buttons[current - 1].position.y + scroll.offset + grid.node.getComponent(UITransform).height / 2, 0);
    assert.deepEqual([...bound].filter(([, label]) => label.color.hex === '#FFF5DA').map(([n]) => n), [current]);
  }
  assert.equal(scroll.offset, scroll.content.getComponent(UITransform).height - grid.node.getComponent(UITransform).height);
  scroll.offset = 403;
  grid.show(60, false, bind);
  assert.equal(scroll.offset, 403, 'model refresh does not reset player scroll');
  grid.hide(); assert.equal(grid.node.active, false); assert.equal(scroll.stops, 4);
});

test('the GM input field and its serialized EditBox are absent from the progress prefab', () => {
  const prefab = JSON.parse(readFileSync(new URL('../../assets/Colony/popups/progress/progress.prefab', import.meta.url), 'utf8'));
  assert.ok(!prefab.some(node => node._name === 'GmLevelSelector' || node.__type__ === 'cc.EditBox'));
  const references = [];
  const visit = value => {
    if (!value || typeof value !== 'object') return;
    if ('__id__' in value) references.push(value.__id__);
    Object.values(value).forEach(visit);
  };
  visit(prefab);
  assert.ok(references.every(id => Number.isInteger(id) && id >= 0 && id < prefab.length));
});
