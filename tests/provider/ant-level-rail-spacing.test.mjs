import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { RollingNumber } from '../ant/support/rollingNumberStub.mjs';
import { DEFAULT_RAIL_LOOK } from '../../assets/Colony/scripts/application/levelCatalog.ts';

function layout(level, single = false, look) {
  class UITransform { setContentSize(width, height) { Object.assign(this, { width, height }); } }
  class Graphics {}
  class Label {}
  class Node {
    children = []; transform = new UITransform(); isValid = true;
    constructor(name) { this.name = name; }
    set parent(node) { node.children.push(this); }
    setPosition(x, y) { this.position = { x, y }; }
    getChildByName(name) { return this.children.find(node => node.name === name); }
    getComponent() { return this.transform; }
    addComponent(type) { return type === UITransform ? this.transform : new type(); }
  }
  const cc = { Node, UITransform, Graphics, Label, Color: class {}, Vec2: class { constructor(x, y) { Object.assign(this, { x, y }); } } };
  const exports = {}, timers = [];
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../assets/Colony/scripts/views/levelRailView.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: name => name === 'cc' ? cc : { RollingNumber, DEFAULT_RAIL_LOOK },
    setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {} });
  const rail = Object.create(exports.LevelRailView.prototype);
  const content = new Node('RailContent'), strips = new Node('ThemeStrips'); strips.parent = content;
  Object.assign(rail, { content, levels: new Node('Levels'), items: [], fillState: {}, disposed: false,
    backgrounds: new Map(['tropical-fruit', 'tropical-vegetable', 'orchard-fruit', 'root-vegetable', 'leafy-vegetable'].map(theme => [theme, { node: new Node(theme) }])),
    scroll: { isValid: true, stopAutoScroll() {}, scrollToOffset(value) { this.offset = value.x; } },
    cancelReturn() {}, stopProgress() {}, clearCards() { this.items.length = 0; }, setBackground() {}, drawProgress() {}, refreshVisibleCards() {},
    createCard(item) { const node = new Node(`Level${item.index}`); item.node = node; return node; },
  });
  rail.render(level, 'Food', 'tropical-fruit', 100, 100, single, look); timers.forEach(fn => fn());
  return { rail, pose: exports.railHandoffPose };
}

test('every main theme has padded artwork, a separate seam, and a reachable current card', () => {
  for (const themeGap of [40, 82, 120]) for (const level of [1, 7, 12, 13, 60]) {
    const { rail } = layout(level, false, { themeGap });
    assert.equal(rail.items.length, 60);
    for (let index = 1; index < rail.items.length; index++) {
      const previous = rail.items[index - 1], current = rail.items[index];
      assert.equal(current.left - previous.left - previous.width, index % 12 === 0 ? 42 + (themeGap - 28) / 2 : 20);
    }
    const strips = [...rail.backgrounds.values()].map(entry => entry.node);
    for (const [theme, strip] of strips.entries()) {
      const first = rail.items[theme * 12], last = rail.items[theme * 12 + 11];
      assert.equal(first.left - (strip.position.x - strip.transform.width / 2), 21);
      assert.equal(strip.position.x + strip.transform.width / 2 - (last.left + last.width), 21);
      const next = strips[theme + 1];
      if (next) assert.equal(next.position.x - next.transform.width / 2 - (strip.position.x + strip.transform.width / 2), (themeGap - 28) / 2);
    }
    const focus = rail.items[level - 1];
    assert.equal(focus.left + focus.width / 2 - rail.scroll.offset, 170);
    assert.ok(rail.scroll.offset >= 0);
    assert.equal(rail.railProgress.string, `LV ${level} · 0%`);
    rail.targetRatio = 1;
    rail.drawPercent();
    assert.equal(rail.railProgress.string, `LV ${level} · 100%`);
    assert.ok(rail.content.transform.width >= rail.scroll.offset + 340);
  }
});

test('single-level daily rail retains its one wide progress card', () => {
  const { rail } = layout(1, true);
  assert.equal(rail.items.length, 1); assert.equal(rail.items[0].width, 328); assert.equal(rail.scroll.offset, 0);
  assert.equal(rail.items[0].left + rail.items[0].width / 2, 170);
  assert.doesNotThrow(() => rail.playAdvance(1));
  assert.equal(rail.railProgress.string, '0%');
});

test('the handoff matches the stable clip at both ends without overlapping neighbors', () => {
  const { pose } = layout(2);
  const start = pose(-1), end = pose(2);
  assert.equal(start.oldLeft + start.width / 2, 0); assert.equal(start.width, 218); assert.equal(start.nextWidth, 64);
  assert.equal(end.nextLeft + end.nextWidth / 2, 0); assert.equal(end.nextWidth, 218);
  assert.ok(end.oldLeft + end.width < end.nextLeft);
  for (const gap of [20, 69]) {
    let previous = pose(0, gap).nextLeft;
    for (let i = 0; i <= 120; i++) {
      const frame = pose(i / 120, gap);
      assert.ok(frame.nextLeft <= previous);
      assert.ok(Math.abs(frame.nextLeft - frame.oldLeft - frame.width - gap) < 0.001);
      previous = frame.nextLeft;
    }
    assert.equal(pose(1, gap).nextLeft, -109);
  }
});
