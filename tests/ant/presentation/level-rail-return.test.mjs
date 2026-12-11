import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { DEFAULT_RAIL_LOOK } from '../../../assets/Colony/scripts/application/levelPresentationConfig.ts';
import { RollingNumber } from '../support/rollingNumberStub.mjs';

function fixture() {
  let now = 0, nextTimer = 0;
  const timers = new Map(), calls = [], motions = [];
  class UITransform {
    anchorX = 0.5;
    setContentSize(width, height) { Object.assign(this, { width, height }); }
    convertToWorldSpaceAR(point) { return point; }
    convertToNodeSpaceAR(point) { return { x: point.x + scroll.offset + viewport.getComponent(UITransform).width / 2 }; }
  }
  class Sprite { static SizeMode = { CUSTOM: 0 }; }
  class UIOpacity {}
  class Label {
    static Overflow = { SHRINK: 2 };
    static HorizontalAlign = { CENTER: 1 };
    static VerticalAlign = { CENTER: 1 };
  }
  class Graphics {
    clear() { this.fills = 0; } roundRect() {} fill() { this.fills++; }
    moveTo() {} lineTo() {} bezierCurveTo() {} close() {}
  }
  class Node {
    static EventType = { TOUCH_START: 'touch-start', TOUCH_END: 'touch-end', TOUCH_CANCEL: 'touch-cancel' };
    children = []; components = new Map(); events = new Map(); isValid = true;
    constructor(name) { this.name = name; }
    set parent(value) { this.owner = value; value.children.push(this); }
    get parent() { return this.owner; }
    getChildByName(name) { return this.children.find(child => child.name === name); }
    addComponent(type) { const component = new type(); component.node = this; this.components.set(type, component); return component; }
    getComponent(type) { return this.components.get(type); }
    getComponentInChildren(type) { return this.getComponent(type) ?? this.children.map(child => child.getComponentInChildren(type)).find(Boolean); }
    removeFromParent() { if (this.owner) this.owner.children = this.owner.children.filter(child => child !== this); this.owner = null; }
    setPosition(x, y) { this.position = { x, y }; } setSiblingIndex() {}
    on(event, fn, owner) { const handlers = this.events.get(event) ?? []; handlers.push(() => fn.call(owner)); this.events.set(event, handlers); }
    emit(event) { for (const handler of this.events.get(event) ?? []) handler(); }
    targetOff() { this.events.clear(); }
    destroy() { this.isValid = false; if (this.owner) this.owner.children = this.owner.children.filter(child => child !== this); }
  }
  class ScrollView {
    isValid = true; offset = 0;
    stopAutoScroll() { this.stops = (this.stops ?? 0) + 1; timers.delete(this.endTimer); }
    getScrollOffset() { return { x: -this.offset, y: 0 }; }
    isAutoScrolling() { return timers.has(this.endTimer); }
    scrollToOffset(offset, duration) {
      this.offset = offset.x; calls.push({ x: offset.x, duration, at: now }); this.node.emit('scrolling');
      if (!duration) this.node.emit('scroll-ended');
      else { this.endTimer = ++nextTimer; timers.set(this.endTimer, { fn: () => this.node.emit('scroll-ended'), at: now + duration * 1000 }); }
    }
  }
  class Vec2 { constructor(x, y) { Object.assign(this, { x, y }); } }
  const cc = { Node, UITransform, Sprite, UIOpacity, Label, Graphics, ScrollView, isValid: node => node.isValid,
    Color: class {}, Vec2, Vec3: Vec2,
    Tween: { stopAllByTarget(target) { for (const motion of motions) if (motion.target === target) motion.stopped = true; } },
    tween: target => ({ target, steps: [], to(seconds, values, options) { this.steps.push({ seconds, values, options }); return this; },
      call(done) { this.done = done; return this; }, start() { motions.push(this); return this; },
      draw(i, values = this.steps[i].values) { if (!this.stopped) { Object.assign(target, values); this.steps[i].options?.onUpdate?.(); } },
      finish() { if (!this.stopped) this.done?.(); },
    }),
  };
  const source = readFileSync(new URL('../../../assets/Colony/scripts/views/levelRailView.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  class Pool {
    items = [];
    constructor(config) { this.config = config; }
    get() { return this.items.pop() ?? this.config.createFunc(); }
    put(item) { this.items.push(this.config.resetFunc(item)); }
    clear() { this.config.clearFunc(this.items.splice(0)); }
    destroy() { this.clear(); }
  }
  runInNewContext(compiled, { exports, require: name => name === 'cc' ? cc : name === 'mk' ? { default: { ObjectPool: { Sync: Pool } } } : { DEFAULT_RAIL_LOOK, RollingNumber },
    setTimeout: (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, at: now + delay }); return id; }, clearTimeout: id => timers.delete(id),
  });
  function node(name, parent) { const result = new Node(name); result.addComponent(UITransform); if (parent) result.parent = parent; return result; }
  const root = node('Rail'), viewport = node('RailViewport', root), content = node('RailContent', viewport);
  viewport.getComponent(UITransform).setContentSize(562, 80);
  node('Levels', content); const strips = node('ThemeStrips', content);
  for (const theme of ['tropical-fruit', 'tropical-vegetable', 'orchard-fruit', 'root-vegetable', 'leafy-vegetable']) {
    for (const parent of [root, strips]) { const strip = node(`RailBackground-${theme}`, parent); strip.addComponent(Sprite); strip.addComponent(UIOpacity); }
  }
  const ink = {}, scroll = viewport.addComponent(ScrollView), rail = new exports.LevelRailView(root, ink);
  function advance(ms) {
    const end = now + ms;
    while (true) {
      const entry = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!entry) break;
      timers.delete(entry[0]); now = entry[1].at; entry[1].fn();
    }
    now = end;
  }
  function render(level) { rail.render(level, '水果', 'tropical-fruit', 100, 100); advance(0); calls.length = 0; }
  return { rail, viewport, content, scroll, calls, timers, advance, render, UITransform, Label, ink, motions };
}

test('current level left-aligns immediately including levels 1, 7 and 60', () => {
  for (const level of [1, 7, 60]) {
    const f = fixture(); f.render(level);
    const card = f.content.getChildByName('Levels').getChildByName(`Level${level}`);
    assert.equal(card.position.x - card.getComponent(f.UITransform).width / 2 - f.scroll.offset, 0);
    assert.ok(f.content.getComponent(f.UITransform).width >= f.scroll.offset + f.viewport.getComponent(f.UITransform).width);
  }
});

test('resizing a browsed window reanchors the same current card and preserves its progress endpoint', () => {
  const f = fixture(); f.render(60);
  const card = f.content.getChildByName('Levels').getChildByName('Level60'), endpoint = f.rail.target;
  f.rail.update(33); assert.equal(f.rail.targetRatio, 0.67);
  f.scroll.offset -= 100; f.viewport.emit('scroll-ended');
  for (const width of [170, 510]) {
    f.rail.resize(width);
    const cardWidth = card.getComponent(f.UITransform).width;
    assert.equal(f.viewport.getComponent(f.UITransform).width, width);
    assert.equal(card.position.x - cardWidth / 2 - f.scroll.offset, 0);
    assert.equal(cardWidth, Math.min(width, 218));
    assert.ok(f.content.getComponent(f.UITransform).width >= f.scroll.offset + width);
    assert.equal(f.rail.target, endpoint); assert.equal(f.rail.targetRatio, 0.67);
  }
  const calls = f.calls.length;
  f.advance(DEFAULT_RAIL_LOOK.returnDelayMs + DEFAULT_RAIL_LOOK.returnDurationMs);
  assert.equal(f.calls.length, calls);
});

test('only live completion pulses on the filled card; repeated updates and resize keep the same cue', async () => {
  const f = fixture(); f.render(7);
  f.rail.update(1);
  const before = f.motions.at(-1);
  assert.equal(before.steps.length, 1);
  before.draw(0); before.finish();
  f.rail.update(0);
  const motion = f.motions.at(-1), endpoint = f.rail.target;
  assert.equal(motion.steps.length, 2);
  assert.equal(motion.steps[1].seconds, 0.34);
  let settled = false;
  const wait = f.rail.waitForProgress().then(() => { settled = true; });
  motion.draw(0);
  assert.equal(f.rail.railFill.fills, 1);
  motion.draw(1, { fullCue: 0.3 });
  assert.equal(f.rail.railFill.fills, 4, 'card, highlight, two glints on the existing Graphics');
  await Promise.resolve(); assert.equal(settled, false);
  const count = f.motions.length;
  f.rail.update(0); f.rail.resize(170);
  assert.equal(f.motions.length, count); assert.equal(f.rail.target, endpoint);
  assert.equal(endpoint.position.x, 85);
  assert.equal(f.rail.railFill.fills, 4);
  motion.draw(1); motion.finish(); await wait;
  assert.equal(f.rail.railFill.fills, 1);
  f.rail.update(0); assert.equal(f.motions.length, count);
});

test('already-full render has no pulse, and reuse/dispose cancel the live cue and release progress waiters', async () => {
  const f = fixture();
  f.rail.render(7, '', 'tropical-fruit', 100, 0, true);
  const count = f.motions.length;
  f.rail.update(0); assert.equal(f.motions.length, count);
  assert.equal(f.rail.railFill.fills, 1);
  for (const action of [() => f.render(8), () => f.rail.dispose()]) {
    f.rail.render(7, '', 'tropical-fruit', 100, 100, true);
    f.rail.update(0);
    const wait = f.rail.waitForProgress(), motion = f.motions.at(-1);
    motion.draw(0); motion.draw(1, { fullCue: 0.5 });
    action(); await wait;
    assert.equal(motion.stopped, true); assert.equal(f.rail.fillState.fullCue, 0);
    motion.draw(1); motion.finish();
  }
});

test('neighboring cards keep their complete label only while it fits the rail', () => {
  const f = fixture(); f.render(7);
  const label = level => f.content.getChildByName('Levels').getChildByName(`Level${level}`).getChildByName('Title');
  const enabled = node => node.getComponent(f.Label).enabled;
  const current = f.content.getChildByName('Levels').getChildByName('Level7').getChildByName('Percent');
  assert.equal(current.getComponent(f.Label).fontSize, label(8).getComponent(f.Label).fontSize);
  assert.equal(current.getComponent(f.Label).font, f.ink);
  assert.equal(label(8).getComponent(f.Label).font, f.ink);
  assert.equal(current.position.y, label(8).position.y);
  assert.equal(enabled(label(8)), true);
  assert.equal(enabled(label(9)), false);
  f.viewport.emit('touch-start'); f.scroll.offset += 40; f.viewport.emit('scrolling');
  assert.equal(enabled(label(9)), true);
  f.viewport.emit('touch-end'); f.advance(DEFAULT_RAIL_LOOK.returnDelayMs + DEFAULT_RAIL_LOOK.returnDurationMs);
  assert.equal(enabled(label(9)), false);
});

test('release waits the full default delay; holding a stopped drag never returns', () => {
  const f = fixture(); f.render(7); const initial = f.scroll.offset;
  f.viewport.emit('touch-start'); f.scroll.offset += 200; f.viewport.emit('scrolling'); f.viewport.emit('scroll-ended');
  f.advance(1500); assert.equal(f.calls.length, 0);
  f.viewport.emit('touch-end'); f.advance(DEFAULT_RAIL_LOOK.returnDelayMs - 1); assert.equal(f.calls.length, 0);
  f.advance(1); assert.equal(f.calls.length, 1); assert.equal(f.calls[0].x, initial); assert.equal(f.calls[0].duration, DEFAULT_RAIL_LOOK.returnDurationMs / 1000);
  f.advance(2000); assert.equal(f.calls.length, 1);
});

test('new scrolling restarts the delay and re-touch interrupts a return', () => {
  const f = fixture(); f.render(7); const initial = f.scroll.offset;
  f.scroll.offset += 150; f.viewport.emit('scroll-ended'); f.advance(700);
  f.viewport.emit('scrolling'); f.advance(1000); assert.equal(f.calls.length, 0);
  f.viewport.emit('scroll-ended'); f.advance(DEFAULT_RAIL_LOOK.returnDelayMs); assert.equal(f.calls[0].x, initial);
  assert.equal(f.rail.returning, true); const stops = f.scroll.stops;
  f.viewport.emit('touch-start'); assert.equal(f.rail.returning, false); assert.equal(f.scroll.stops, stops + 1);
  f.advance(400); assert.equal(f.timers.has(f.scroll.endTimer), false);
});

test('cancelled touch returns, but rerender and dispose cancel callbacks for the old level', () => {
  const f = fixture(); f.render(7);
  f.viewport.emit('touch-start'); f.scroll.offset += 200; f.viewport.emit('touch-cancel'); f.advance(DEFAULT_RAIL_LOOK.returnDelayMs + DEFAULT_RAIL_LOOK.returnDurationMs); assert.equal(f.calls.length, 1);
  f.scroll.offset += 100; f.viewport.emit('scroll-ended'); f.render(60); f.advance(DEFAULT_RAIL_LOOK.returnDelayMs + 100); assert.equal(f.calls.length, 0);
  f.scroll.offset -= 100; f.viewport.emit('scroll-ended'); f.rail.dispose(); f.advance(DEFAULT_RAIL_LOOK.returnDelayMs + 100); assert.equal(f.calls.length, 0); assert.equal(f.timers.size, 0);
});

test('dispose cancels a return already in flight', () => {
  const f = fixture(); f.render(7); f.scroll.offset += 100;
  f.viewport.emit('scroll-ended'); f.advance(DEFAULT_RAIL_LOOK.returnDelayMs); assert.equal(f.rail.returning, true);
  f.rail.dispose(); assert.equal(f.timers.size, 0);
});
