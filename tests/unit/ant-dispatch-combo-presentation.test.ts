import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { RollingNumber } from '../ant/support/rollingNumberStub.mjs';

const compile = name => ts.transpile(readFileSync(new URL(`../../assets/Colony/scripts/presentation/${name}.ts`, import.meta.url), 'utf8'),
  { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 });
const compiled = compile('dispatchComboPresentation');
const screenCode = compile('speedBoostScreen');
const boltCode = compile('speedBolt');

function fixture(ink = null) {
  const animations = [], audio = [];
  class Vec3 {
    static ONE = new Vec3(1, 1, 1);
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { Object.assign(this, { x, y, z }); }
  }
  class Color { constructor(r, g, b, a = 255) { Object.assign(this, { hex: r, r, g, b, a }); } }
  class Graphics {
    points = []; clears = 0;
    clear() { this.points.length = 0; this.clears++; }
    roundRect() {} circle() {} stroke() {} fill() {} close() {}
    moveTo(x, y) { this.points.push([x, y]); }
    lineTo(x, y) { this.points.push([x, y]); }
  }
  class Label {
    static HorizontalAlign = { CENTER: 0 }; static VerticalAlign = { TOP: 0, CENTER: 1 }; static Overflow = { SHRINK: 0, NONE: 1 };
    updateRenderData() { this.node.getComponent(UITransform).setContentSize(this.string.length * 15, 38); }
  }
  class UITransform {
    get width() { return this.contentSize.width; }
    get height() { return this.contentSize.height; }
    setContentSize(width, height) { this.contentSize = { width, height }; }
    convertToNodeSpaceAR(point, out) { const { x, y, z } = this.node.worldPosition; out.set(point.x - x, point.y - y, point.z - z); }
  }
  class Texture2D {
    static PixelFormat = { RGBA8888: 0 };
    reset(info) { this.size = info.width; }
    uploadData(data) { this.pixels = data; }
    destroy() { this.destroyed = true; }
  }
  class SpriteFrame { destroy() { this.destroyed = true; } }
  class Sprite { static SizeMode = { CUSTOM: 0 }; color = new Color(255, 255, 255); get isValid() { return this.node.isValid; } }
  class Node {
    active = true; isValid = true; children = []; components = new Map();
    constructor(name) { this.name = name; }
    position = new Vec3(); scale = Vec3.ONE; worldScale = Vec3.ONE;
    set parent(owner) { this.owner = owner; owner.children.push(this); }
    get parent() { return this.owner; }
    getSiblingIndex() { return this.owner.children.indexOf(this); }
    setSiblingIndex(index) { this.owner.children.splice(this.getSiblingIndex(), 1); this.owner.children.splice(index, 0, this); }
    get worldPosition() {
      const p = this.owner?.worldPosition ?? new Vec3();
      return new Vec3(p.x + this.position.x, p.y + this.position.y, p.z + this.position.z);
    }
    addComponent(Type) { const value = new Type(); this.components.set(Type, value); value.node = this; return value; }
    getComponent(Type) { return this.components.get(Type); }
    getChildByName(name) { return this.children.find(node => node.name === name); }
    setPosition(x, y, z = 0) { this.position = x instanceof Vec3 ? new Vec3(x.x, x.y, x.z) : new Vec3(x, y, z); }
    setScale(x, y, z) { this.scale = x instanceof Vec3 ? x : new Vec3(x, y, z); }
    destroy() { this.isValid = false; for (const child of this.children) child.destroy(); }
  }
  const viewport = { width: 750, height: 1500 };
  class UIOpacity { opacity = 255; }
  const cc = { Node, Color, Graphics, Vec3, Label, UIOpacity, UITransform, Sprite, SpriteFrame, Texture2D,
    view: { getVisibleSize: () => viewport, getVisibleOrigin: () => ({ x: 0, y: 0 }) },
    Tween: { stopAllByTarget(target) { for (const a of animations) if (a.target === target) a.stopped = true; } },
    tween: target => ({ target, to() { return this; }, delay() { return this; },
      call(done) { this.done = done; return this; }, start() { animations.push(this); return this; },
      finish() { if (!this.stopped) this.done?.(); } }) };
  const screenExports = {}, boltExports = {}, exports = {};
  runInNewContext(screenCode, { exports: screenExports, require: () => cc });
  runInNewContext(boltCode, { exports: boltExports });
  runInNewContext(compiled, { exports, require: name => name === 'cc' ? cc
    : name === './speedBoostScreen' ? screenExports : name === './speedBolt' ? boltExports
    : name === './rollingNumber' ? { RollingNumber }
    : name === './colonyViews' ? { RUSH_TONE_NAMES: Array.from({ length: 6 }, (_, n) => `rush-step-${n + 1}`), RUSH_VOICE_NAMES: ['rush-great', 'rush-amazing', 'rush-incredible', 'rush-unbelievable'] }
    : { DISPATCH_RUSH_MULTIPLIER: 1.5 } });
  const play = new Node('Play'), hud = new Node('Hud'), board = new Node('Board'), scenery = new Node('BackgroundArt'), frame = new Node('BoardFrame');
  play.addComponent(UITransform);
  play.setPosition(375, 750);
  board.parent = play;
  scenery.parent = board;
  scenery.addComponent(UITransform);
  scenery.setPosition(0, 90);
  frame.parent = board;
  hud.parent = play;
  hud.setPosition(0, 640);
  const button = new Node('SpeedButton'); button.parent = hud; button.setPosition(-304, 32);
  const bolt = new Node('SpeedBolt'); bolt.parent = button; bolt.setPosition(-26, 0);
  const view = new exports.DispatchComboPresentation(hud, scenery, play, bolt, { play: name => audio.push(name), stop: () => audio.push('stop') }, ink);
  const root = hud.getChildByName('DispatchCombo'), badge = root.getChildByName('ComboBadge');
  const icon = badge.getChildByName('ComboIcon');
  return {
    view, root, badge, button, bolt, icon, flight: play.getChildByName('RushBoltFlight'), ring: icon.getChildByName('ComboRing').getComponent(Graphics),
    caption: () => `${badge.getChildByName('ComboCaption').getComponent(Label).string} ${badge.getChildByName('ComboSuffix').getComponent(Label).string}`,
    buttonGlow: button.getChildByName('RushButtonGlow').getComponent(UIOpacity),
    digits: badge.getChildByName('ComboCaption'), suffix: badge.getChildByName('ComboSuffix'), UITransform, Graphics, Label,
    play, frame, scenery, audio,
    render: (count, continuityMs, remainingMs = 0, rate = remainingMs > 0 ? 1.5 : 1, visualDeltaMs = 0, awards = 0) =>
      view.render({ count, milestone: count - count % 100, target: count - count % 100 + 100,
        windowMs: 2500, continuityMs, remainingMs, durationMs: 8000, awards }, rate, visualDeltaMs),
    badgeAnimation: () => animations.findLast(a => a.target === badge.getChildByName('ComboCaption')), animations, viewport,
    drift: () => scenery.getChildByName('SpeedBackgroundGlow')?.children.map(node => ({ node, sprite: node.getComponent(Sprite), size: node.getComponent(UITransform) })),
    screen: kind => {
      const node = kind === 'Wave' ? play.getChildByName('RushScreenWave') : scenery.getChildByName('SpeedBackgroundGlow');
      return node && { node, size: node.getComponent(UITransform).contentSize, sprite: node.getComponent(Sprite) };
    },
  };
}

test('the compact badge uses only streak time for its ring and disappears rather than showing zero', () => {
  const f = fixture();
  f.render(0, 0);
  assert.equal(f.badge.active, false);
  assert.equal(f.flight.active, false);
  f.render(37, 2500);
  assert.equal(f.badge.active, true);
  assert.equal(f.caption(), '37 Combo');
  assert.equal(f.ring.points.length, 49);
  f.render(37, 1250);
  assert.equal(f.ring.points.length, 25);
  f.render(37, 400);
  assert.equal(f.ring.strokeColor.hex, '#FFAA89');
  f.render(38, 2500);
  assert.equal(f.ring.points.length, 49, 'another launch refills the ring');
  f.render(0, 0);
  assert.equal(f.badge.active, false);
});

test('bitmap digits and suffix share a centered clip throughout combo badge relayouts', () => {
  for (const ink of [null, { uuid: 'play-hud-ink' }]) {
    const f = fixture(ink);
    for (const count of [9, 10, 37, 100, 101]) {
      f.render(count, 2500);
      const height = f.badge.getComponent(f.UITransform).height;
      assert.equal(height, 38);
      assert.equal(f.icon.position.y, 0);
      for (const node of [f.digits, f.suffix]) {
        assert.equal(node.position.y, 0);
        assert.equal(node.getComponent(f.Label).verticalAlign, ink ? f.Label.VerticalAlign.TOP : f.Label.VerticalAlign.CENTER);
        assert.equal(node.getComponent(f.UITransform).height, ink ? 35 : height);
      }
    }
  }
});

test('milestone pops once, while the shared bolt and glow survive the streak', () => {
  const f = fixture();
  f.render(100, 2500, 8000);
  assert.equal(f.caption(), '100 Combo!');
  assert.deepEqual(f.root.children.map(c => c.name), ['ComboBadge']);
  assert.equal(f.flight.getComponent(f.Graphics).points.length, 6);
  assert.equal(f.digits.scale.y, 0.88);
  assert.equal(f.badge.scale.y, 1);
  const right = f.badge.getComponent(f.UITransform).contentSize.width / 2;
  const textRight = f.suffix.position.x + f.suffix.getComponent(f.UITransform).contentSize.width / 2;
  assert.ok(right - textRight >= 10, 'Combo! has real padding inside the plate');
  const icon = f.badge.getChildByName('ComboIcon');
  assert.equal(icon.position.x - icon.getComponent(f.UITransform).width / 2 + right, right - textRight, 'the visible row is centered');
  assert.equal(f.flight.active, true);
  assert.deepEqual(f.flight.worldPosition, f.icon.worldPosition);
  assert.equal(f.frame.children.length, 0, 'no bonus outline on the board UI');
  const ringClears = f.ring.clears;
  f.render(101, 2500, 7000);
  assert.equal(f.ring.clears, ringClears, 'rush time is not part of the ring');
  f.badgeAnimation().finish();
  assert.equal(f.caption(), '101 Combo');
  f.render(200, 2500, 8000);
  assert.equal(f.caption(), '200 Combo!');
  const stale = f.badgeAnimation();
  f.render(0, 0, 5500);
  assert.equal(f.badge.active, false);
  assert.equal(f.flight.active, false);
  assert.equal(f.buttonGlow.node.active, true);
  assert.equal(stale.stopped, true);
  f.render(1, 2500, 3400);
  stale.finish();
  assert.equal(f.caption(), '1 Combo');
  f.render(1, 900, 0);
  assert.equal(f.buttonGlow.node.active, false);
  assert.equal(f.badge.active, true);
});

test('one complete cue at landing; natural completion survives a streak break or speed takeover', () => {
  const f = fixture();
  const sounds = ['rush-step-1', 'rush-step-2', 'rush-great', 'rush-amazing', 'rush-incredible', 'rush-unbelievable', 'rush-step-6'];
  const calls = ['Great!', 'Amazing!', 'Incredible!', 'Unbelievable!'];
  for (let step = 1; step <= sounds.length; step++) {
    f.render(step * 100, 2500, 8000, 1.5, 0, step);
    assert.deepEqual(f.audio, sounds.slice(0, step - 1), 'silent takeoff');
    f.render(step * 100 + 1, 2450, 7735, 1.5, 0, step);
    assert.deepEqual(f.audio, sounds.slice(0, step));
    assert.match(f.caption(), /Combo!/);
    f.render(step * 100 + 2, 2250, 7550, 1.5, 0, step);
    if (calls[step - 3]) assert.ok(!f.caption().endsWith(calls[step - 3]), 'the longer note plays alone');
    f.render(step * 100 + 2, 2200, 7330, 1.5, 0, step);
    if (calls[step - 3]) assert.ok(f.caption().endsWith(calls[step - 3]), 'caption follows the recorded voice onset');
    f.render(0, 0, 7260, 1.5, 0, step);
    f.render(0, 0, 0, 2, 0, step);
    assert.deepEqual(f.audio, sounds.slice(0, step), 'clear graphics without cutting the tail');
  }
  f.render(800, 2500, 8000, 1.5, 0, 3);
  f.render(800, 2300, 7700, 2, 0, 3);
  f.render(801, 2100, 7500, 1.5, 0, 3);
  assert.deepEqual(f.audio, sounds, 'takeover before impact never starts a late cue');
  f.view.hush();
  assert.equal(f.audio.at(-1), 'stop', 'background, failure or departure still interrupts');
});

test('badge fits digit count and visible suffix without reserving room for earned speed', () => {
  const f = fixture(), size = () => f.badge.getComponent(f.UITransform).width;
  f.render(9, 2500); const single = size();
  f.render(10, 2500); const double = size();
  f.render(100, 2500, 8000); const milestone = size();
  assert.ok(single < double && double < milestone);
  assert.equal(f.badge.position.x, 0);
  f.badgeAnimation().finish(); assert.ok(size() < milestone);
  f.render(0, 0, 5500); assert.equal(f.buttonGlow.node.parent, f.button);
});

test('the traveling bolt lands on the shared button and pulses without affecting the button hitbox', () => {
  const f = fixture();
  f.render(100, 2500, 8000, 2);
  assert.equal(f.flight.active, false, 'a manual boost masks the award');
  f.render(0, 0);
  f.render(100, 2500, 8000);
  const start = f.flight.worldPosition;
  f.render(101, 2500, 7870);
  assert.ok(f.flight.worldPosition.x < start.x && f.flight.worldPosition.x > f.bolt.worldPosition.x);
  assert.ok(f.flight.worldPosition.y > start.y);
  assert.equal(f.bolt.scale.x, 1);
  assert.equal(f.buttonGlow.node.active, false);
  assert.equal(f.screen('Wave'), undefined, 'no ripple before landing');
  f.button.setPosition(-298, 37);
  f.render(105, 2500, 7741);
  assert.ok(Math.hypot(f.flight.worldPosition.x - f.bolt.worldPosition.x, f.flight.worldPosition.y - f.bolt.worldPosition.y) < 1);
  f.render(105, 2500, 7740);
  assert.equal(f.flight.active, false);
  assert.deepEqual(f.buttonGlow.node.worldPosition, f.bolt.worldPosition);
  f.render(108, 2500, 7651);
  assert.ok(f.bolt.scale.x > 1, 'icon is already growing before the screen cue');
  assert.equal(f.screen('Wave'), undefined, 'no ripple before the bolt reaches peak scale');
  f.render(108, 2500, 7650);
  assert.equal(f.screen('Wave').node.active, true);
  const peak = f.bolt.scale.x;
  assert.ok(Math.abs(peak - 1.42) < 1e-9 && f.buttonGlow.opacity >= 170);
  f.render(108, 2500, 7649);
  assert.ok(f.bolt.scale.x < peak);
  f.render(0, 0, 5185);
  const dim = f.bolt.scale.x;
  f.render(0, 0, 4625);
  assert.ok(f.bolt.scale.x - dim >= 0.19, 'pulse remains visible after the streak ends');
  assert.equal(f.button.scale.x, 1);
  f.render(200, 2500, 8000);
  f.render(205, 2500, 7650);
  assert.equal(f.bolt.scale.x, peak, 'refresh restarts the local impact');
  f.render(205, 2500, 0, 2);
  assert.equal(f.buttonGlow.node.active, false);
  assert.equal(f.buttonGlow.opacity, 0);
  assert.equal(f.bolt.scale.x, 1);
});

test('at the bounce peak, rush expands from the button to a viewport corner, then lights only a soft screen border', () => {
  const f = fixture();
  f.render(100, 2500, 8000);
  f.render(100, 2150, 7650);
  const wave = f.screen('Wave'), glow = f.screen('Glow');
  assert.deepEqual(wave.node.worldPosition, f.bolt.worldPosition);
  assert.equal(wave.node.owner, f.play, 'only the transient ring retains its original foreground layer');
  assert.equal(glow.node.owner, f.scenery);
  const { x, y, z } = glow.node.worldPosition;
  assert.deepEqual([x, y, z], [375, 750, 0]);
  assert.equal(wave.node.active, true);
  assert.equal(glow.node.active, false);
  const radius = () => f.screen('Wave').size.width / 2 * 0.88;
  const edge = Math.hypot(750 - f.bolt.worldPosition.x, f.bolt.worldPosition.y);
  const radii = [radius()];
  for (const ms of [145, 290, 435]) {
    f.render(100, 2150 - ms, 7650 - ms);
    radii.push(radius());
  }
  const steps = radii.slice(1).map((value, index) => value - radii[index]);
  assert.ok(steps[0] > 0 && steps[1] > steps[0] && steps[2] > steps[1], 'the ring accelerates over equal time intervals');
  f.render(100, 1571, 7071);
  assert.ok(edge - radius() > 0 && edge - radius() < edge * 0.004, 'at 579 ms the ring is about to reach the corner');
  assert.equal(wave.node.active, true);
  assert.equal(glow.node.active, false);
  f.render(100, 1570, 7070);
  assert.equal(wave.node.active, false, 'the sweep still ends at 580 ms');
  f.render(100, 1350, 6850);
  assert.equal(wave.node.active, false);
  assert.equal(glow.node.active, true);
  assert.deepEqual(glow.size, { width: 750, height: 1500 });
  const texture = glow.sprite.spriteFrame.texture;
  const opacity = (x, y) => texture.pixels[(y * texture.size + x) * 4 + 3];
  for (const x of [16, 64, 111]) for (const y of [16, 64, 111]) assert.equal(opacity(x, y), 0, 'no tint in the interior');
  assert.ok(opacity(0, 64) > 80);
  assert.ok(opacity(0, 0) > opacity(0, 64));
  for (const kind of ['Wave', 'Glow']) {
    const { r, g, b } = f.screen(kind).sprite.color;
    assert.ok(g > b && b > r, 'the rush effect uses cool mint, not yellow');
  }
  f.viewport.height = 1626;
  f.render(0, 0, 5500);
  assert.equal(f.badge.active, false);
  assert.equal(glow.node.active, true, 'breaking the streak does not end the glow');
  assert.equal(f.screen('Glow').size.height, 1626);
  const steady = glow.sprite.color.a;
  f.render(0, 0, 140);
  assert.ok(glow.sprite.color.a < steady);
  f.render(0, 0);
  assert.equal(glow.node.active, false);
});

test('a refreshed boost replays one wave without removing or stacking the existing glow', () => {
  const f = fixture();
  f.render(100, 2500, 8000);
  f.render(100, 2150, 7650);
  f.render(170, 2500, 4400);
  const glow = f.screen('Glow'), wave = f.screen('Wave');
  const steady = glow.sprite.color.a;
  f.render(200, 2500, 8000);
  assert.equal(f.flight.active, true);
  assert.equal(wave.node.active, false);
  assert.equal(glow.sprite.color.a, steady);
  f.render(200, 2200, 7700);
  assert.equal(wave.node.active, false);
  assert.equal(glow.sprite.color.a, steady);
  f.render(200, 2150, 7650);
  assert.equal(wave.node.active, true);
  assert.equal(glow.sprite.color.a, steady);
  assert.equal(f.screen('Glow').node, glow.node);
  f.render(200, 2480, 0, 2); // Manual speed takes over while the wave is still running.
  assert.equal(wave.node.active, false);
  assert.equal(glow.node.active, true, 'replace the color immediately; do not go through a blank frame');
  assert.equal(glow.sprite.color.g, 188);
  f.render(200, 2480);
  assert.equal(glow.node.active, false);
  const frame = glow.sprite.spriteFrame;
  f.view.dispose();
  assert.equal(glow.node.isValid, false);
  assert.equal(wave.node.isValid, false);
  assert.equal(frame.destroyed, true);
  assert.equal(frame.texture.destroyed, true);
});

test('manual takeover, background/reset and disposal can cancel an undelivered bolt without a late ripple', () => {
  const manual = fixture();
  manual.render(100, 2500, 8000);
  manual.render(105, 2500, 7920);
  assert.ok(manual.flight.active);
  manual.render(105, 2500, 0, 2);
  manual.render(105, 2400, 0, 2, 500);
  assert.equal(manual.flight.active, false);
  assert.equal(manual.screen('Wave'), undefined);
  assert.equal(manual.buttonGlow.node.active, false);
  assert.equal(manual.bolt.scale.x, 1);
  const hidden = fixture();
  hidden.render(100, 2500, 8000);
  hidden.render(0, 0);
  assert.equal(hidden.flight.active, false);
  hidden.render(100, 2500, 8000);
  hidden.view.dispose();
  assert.equal(hidden.flight.isValid, false);
  assert.equal(hidden.buttonGlow.node.isValid, false);
  assert.equal(hidden.bolt.scale.x, 1);
});

test('accelerated scenery breathes gently without moving the opaque edges or lighting the transparent center', () => {
  const f = fixture();
  f.render(0, 0, 0, 2);
  const { node, sprite } = f.screen('Glow'), texture = sprite.spriteFrame.texture;
  const start = sprite.color.a;
  f.render(0, 0, 0, 2, 1800);
  const low = sprite.color.a;
  assert.ok(low > start * 0.82 && low < start * 0.86);
  f.render(0, 0, 0, 2, 1800);
  assert.equal(sprite.color.a, start);
  assert.equal(f.screen('Glow').node, node);
  assert.equal(sprite.spriteFrame.texture, texture);
  assert.equal(texture.pixels[((texture.size / 2) * texture.size + texture.size / 2) * 4 + 3], 0);
  f.render(0, 0);
  assert.equal(node.active, false);
  f.render(0, 0, 0, 2);
  assert.equal(sprite.color.a, start, 'a new boost starts at the original hue and intensity');
});

test('speed drifts along all four edge lanes, reuses one soft mask, and cleans up with the base', () => {
  const f = fixture();
  f.render(0, 0, 0, 2, 160);
  const edges = f.drift(), owner = f.screen('Glow').node;
  assert.equal(edges.length, 4);
  assert.ok(edges.every(e => e.node.owner === owner));
  assert.deepEqual([...edges.map(e => e.node.angle)], [0, 180, -90, 90]);
  const frame = edges[0].sprite.spriteFrame, texture = frame.texture;
  assert.ok(edges.every(e => e.sprite.spriteFrame === frame));
  const px = (x, y) => texture.pixels[(y * texture.size + x) * 4 + 3];
  assert.ok(px(0, 64) > 180 && px(127, 64) === 0, 'mask fades inward, not across the middle');
  assert.equal(px(0, 0), 0, 'no hard line at the start or end of a band');
  const left = edges[0].node.position, top = edges[2].node.position;
  f.render(0, 0, 0, 2, 480);
  assert.equal(edges[0].node.position.x, left.x);
  assert.ok(edges[0].node.position.y - left.y > 160);
  assert.equal(edges[2].node.position.y, top.y);
  assert.ok(Math.abs(edges[2].node.position.x - top.x) > 80);
  f.viewport.height = 1626;
  f.render(0, 0, 0, 3);
  assert.equal(edges[0].size.height, 1626 * 0.48);
  assert.equal(edges[0].sprite.spriteFrame, frame);
  assert.equal(f.screen('Wave'), undefined);
  f.render(0, 0);
  assert.ok(edges.every(e => !e.node.active));
  f.view.dispose();
  assert.ok(edges.every(e => !e.node.isValid));
  assert.equal(frame.destroyed, true);
  assert.equal(texture.destroyed, true);
});

test('manual or finish speed immediately reuses the scenery gradient but never allocates a wave', () => {
  const f = fixture();
  f.render(100, 2500, 0, 2);
  assert.equal(f.caption(), '100 Combo!');
  assert.equal(f.flight.active, false);
  const leaf = f.screen('Glow');
  assert.ok(leaf.node.active);
  assert.equal(leaf.node.owner, f.scenery);
  assert.equal(f.screen('Wave'), undefined);
  const leafColor = leaf.sprite.color;
  f.render(103, 2500, 0, 3);
  const deep = f.screen('Glow');
  assert.equal(deep.node, leaf.node);
  assert.ok(deep.node.active);
  assert.ok(deep.sprite.color.a > leafColor.a && deep.sprite.color.g < leafColor.g);
  assert.equal(f.screen('Wave'), undefined);
  f.render(0, 0);
  assert.equal(deep.node.active, false);
  f.view.dispose();
  assert.equal(f.badgeAnimation().stopped, true);
  assert.equal(f.root.isValid, false);
  assert.equal(deep.node.isValid, false);
});
