import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { checkHardNotice } from '../ant/support/hardNoticeFixture.ts';

// Exercise the current production classes; resource IO and node destruction are
// fixtures. Lease assertions verify calls/ownership, not Cocos deferred destruction.
function load(file, modules, extra = {}) {
  const source = readFileSync(new URL(`../../assets/Colony/scripts/presentation/${file}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  runInNewContext(compiled, { exports, require: name => modules[name] ?? {}, ...extra });
  return exports;
}

function pageFixture() {
  const names = ['boardView', 'slotView', 'hudView', 'toolBarView', 'loadingView', 'constructionView'];
  const modules = {}, classes = {};
  for (const name of names) {
    const key = `Colony${name[0].toUpperCase()}${name.slice(1)}`;
    const type = classes[name] = class {};
    modules[`../views/${name}`] = { [key]: type };
  }
  let finishLoad, created = 0, missing = false;
  const roots = [], released = [], leases = new Map();
  const prefab = {};
  modules.mk = { default: {
    asset: { get: (_path, _type, owner) => { assert.equal(owner, null); return new Promise(resolve => { finishLoad = resolve; }); } },
    Release: {
      release: async value => { released.push(value); },
      followRelease: (owner, value) => { assert.equal(value, prefab); leases.set(owner, value); },
    },
  } };
  modules['../colonyUtil'] = { ColonyUtil: { applyUiLayer() {} } };
  modules.cc = { instantiate: () => {
    created++;
    const node = { isValid: true, destroy() {
      this.isValid = false;
      if (leases.has(this)) { released.push(leases.get(this)); leases.delete(this); }
    }, setSiblingIndex() {},
      getComponentInChildren: type => missing ? null : { node, type }, getComponent: type => missing ? null : { node, type },
      getChildByName: name => ({ name }),
    };
    roots.push(node); return node;
  } };
  const session = { node: { isValid: true }, destroyed: false, popupRoot: { getSiblingIndex: () => 1 } };
  return { ...load('pageNodes', modules), session, roots, released, leases, prefab,
    release: () => finishLoad(prefab), get created() { return created; }, breakBindings: () => { missing = true; } };
}

test('page mount rejects stale navigation and destroyed owners before creating nodes', async () => {
  const fixture = pageFixture(); let current = true;
  const pending = fixture.mountPage(fixture.session, 'playRoot', () => current);
  current = false; fixture.release(); assert.equal(await pending, null); assert.equal(fixture.created, 0);
  assert.deepEqual(fixture.released, [fixture.prefab]); assert.equal(fixture.leases.size, 0);
  const destroyed = fixture.mountPage(fixture.session, 'loading', () => true);
  fixture.session.destroyed = true; fixture.release(); assert.equal(await destroyed, null); assert.equal(fixture.created, 0);
  assert.deepEqual(fixture.released, [fixture.prefab, fixture.prefab]); assert.equal(fixture.leases.size, 0);
});

test('play page remount uses fresh nodes and unmount clears every dynamic binding', async () => {
  const fixture = pageFixture();
  const first = fixture.mountPage(fixture.session, 'playRoot', () => true); fixture.release();
  const old = await first; assert.ok(fixture.session.boardView);
  assert.equal(fixture.leases.get(old), fixture.prefab);
  fixture.unmountPlay(fixture.session); assert.equal(old.isValid, false);
  assert.deepEqual(fixture.released, [fixture.prefab]); assert.equal(fixture.leases.size, 0);
  for (const key of ['playRoot', 'boardView', 'slotView', 'hudView', 'toolBarView', 'stackRoot', 'transportRoot']) assert.equal(fixture.session[key], null);
  const second = fixture.mountPage(fixture.session, 'playRoot', () => true); fixture.release();
  assert.notEqual(await second, old); assert.equal(fixture.created, 2);
  fixture.unmountPlay(fixture.session); fixture.unmountPlay(fixture.session);
  assert.equal(fixture.roots.filter(node => node.isValid).length, 0);
  assert.equal(fixture.leases.size, 0); assert.equal(fixture.released.length, 2);
});

test('missing dynamic page bindings destroy the orphan instead of leaving a blank mounted root', async () => {
  for (const page of ['playRoot', 'loading', 'construction']) {
    const fixture = pageFixture(); fixture.breakBindings();
    const pending = fixture.mountPage(fixture.session, page, () => true); fixture.release();
    await assert.rejects(pending, /缺少页面绑定/); assert.equal(fixture.roots[0].isValid, false);
    assert.equal(fixture.leases.size, 0); assert.deepEqual(fixture.released, [fixture.prefab]);
  }
});

test('failed new-page enter recovers home even after mount, while failed save preserves the old page', async () => {
  const { HomeState } = load('pageStates/homeState', {});
  const calls = [], messages = [];
  const session = { destroyed: false, playRoot: {}, constructionView: null,
    StateMachine: { changeState: async state => { calls.push(state); session.playRoot = null; session.constructionView = null; } },
    homeView: { setFeedback: message => messages.push(message) },
  };
  await HomeState.recover(session, 'save failed'); assert.equal(calls.length, 0); assert.ok(session.playRoot);
  await HomeState.recover(session, 'notice load failed', true); assert.equal(calls[0], HomeState); assert.deepEqual(messages, ['notice load failed']);
  session.constructionView = {};
  await HomeState.recover(session, 'construction binding failed', true); assert.equal(calls.length, 2); assert.equal(session.constructionView, null);
  session.destroyed = true;
  await HomeState.recover(session, 'scene gone', true); assert.equal(calls.length, 2);
});

test('hard-level notice starts synchronously, animates and cleans up on finish or exit', () => checkHardNotice(load));

function checkMosaicGap() {
  const geometry = load('boardGeometry', {});
  const { BoardPresentation } = load('boardPresentation', {
    './boardGeometry': geometry, './colonyColors': { colonyColor: color => color },
    './nodeFactory': { NodeFactory: class {
      pool() {}
      acquire(_pool, id, x, y, width, height) {
        return { id, x, y, width, height, scale: { x: 1, y: 1 }, getChildByName: () => null,
          setScale(a, b) { this.scale = { x: a, y: b }; } };
      }
      token() {}
    } },
  });
  for (const span of [28, 80]) {
    const cells = [0, 1, span - 1].map(column => ({ id: `cell-${column}`, color: 'leaf', row: 0, column }));
    const view = new BoardPresentation({}, {}, [], {}, {}, {}, () => {});
    const tileSpan = 504;
    const pixelSize = 2.5;
    view.setSquareTile({}, tileSpan, pixelSize);
    for (const _ of view.buildCells({ snapshot: { board: cells } })) { /* drain the builder */ }
    const expected = geometry.deriveBoardGeometry(cells, tileSpan);
    const first = view.cellNodes.get('cell-0'), next = view.cellNodes.get('cell-1');
    assert.equal(view.geometry.cellSize, expected.cellSize);
    assert.equal(first.x, expected.toPosition(0, 0).x); assert.equal(next.x, expected.toPosition(0, 1).x);
    assert.equal(first.width, first.height);
    assert.equal(first.width, expected.cellSize - Math.min(pixelSize, expected.cellSize / 4));
    view.renderExposure({ snapshot: { exposedCellIds: [first.id] } });
    assert.equal(first.scale.x, 1); assert.equal(first.scale.y, 1);
  }
}
test('mosaic faces leave a pixel of space without moving centers or swelling, capped on tiny tiles', checkMosaicGap);

function verifyGmBadgeGesture() {
  class Vec2 { constructor(x, y) { Object.assign(this, { x, y }); } static distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); } }
  class Vec3 { constructor(x, y, z) { Object.assign(this, { x, y, z }); } set(v) { Object.assign(this, v); } }
  const events = { TOUCH_START: 'start', TOUCH_MOVE: 'move', TOUCH_END: 'end', TOUCH_CANCEL: 'cancel' };
  const { ColonyGmButtonView } = load('../views/gmButtonView', { cc: {
    Component: class {}, Node: { EventType: events }, Vec2, Vec3, UITransform: class {},
    _decorator: { ccclass: () => type => type }, sys: { getSafeAreaRect: () => ({ x: -375, y: -667, width: 750, height: 1334 }) },
    view: { getVisibleSize: () => ({ height: 1334 }) },
  } });
  const view = new ColonyGmButtonView(), listeners = new Map();
  const transform = { width: 92, height: 78, convertToNodeSpaceAR: p => p };
  const node = { active: true, get activeInHierarchy() { return this.active; }, getComponent: () => transform,
    parent: { getComponent: () => transform }, position: new Vec3(0, 0, 0), scale: new Vec3(1, 1, 1),
    on: (kind, fn) => listeners.set(kind, fn), targetOff: () => listeners.clear(),
    setPosition(x, y, z) { this.position = new Vec3(x, y, z); }, isValid: true };
  view.node = node;
  view.autoBadge = { active: true, get activeInHierarchy() { return this.active; },
    getComponent: () => ({ width: 44, height: 40, convertToNodeSpaceAR: p => new Vec3(p.x - node.position.x + 30, p.y - node.position.y - 25, 0) }) };
  let opens = 0, toggles = 0, writes = 0;
  view.playGlyph = { active: false }; view.pauseGlyph = { active: false };
  view.setAutoEnabled(false);
  assert.equal(view.playGlyph.active, true); assert.equal(view.pauseGlyph.active, false);
  view.bind(true, () => opens++, { getItem: () => null, setItem: () => writes++ }, () => view.setAutoEnabled(++toggles % 2 === 1));
  const touch = (type, x, y) => listeners.get(type)({ getID: () => 1, getUILocation: () => new Vec2(x, y) });
  const tap = (x, y) => { touch('start', x, y); touch('end', x, y); };
  tap(0, 0); assert.equal(opens, 1); assert.equal(toggles, 0);
  touch('start', -30, 25); touch('move', -10, 45); touch('end', -10, 45);
  assert.equal(toggles, 0); assert.equal(writes, 1);
  tap(node.position.x - 30, node.position.y + 25);
  assert.equal(toggles, 1); assert.equal(opens, 1);
  assert.equal(view.playGlyph.active, false); assert.equal(view.pauseGlyph.active, true);
  tap(node.position.x - 30, node.position.y + 25);
  assert.equal(toggles, 2); assert.equal(opens, 1);
  assert.equal(view.playGlyph.active, true); assert.equal(view.pauseGlyph.active, false);
}
test('GM play and pause share the badge click; the GM body and drag still work', verifyGmBadgeGesture);

test('the dock slides once per automatic finish, not for manual 3×, and cancels on teardown', () => {
  const motions = [], widget = { isAlignVerticalCenter: true, verticalCenter: -535 };
  const cc = { Button: class {}, view: { getVisibleSize: () => ({ height: 1334 }) }, director: { on() {} }, Director: {}, game: { on() {} }, Game: {},
    _decorator: { ccclass: () => type => type, property: () => () => {} }, tween: target => ({
      to(duration, _goal, options) { Object.assign(this, { duration, options }); return this; },
      call(fn) { this.done = fn; return this; }, start() { motions.push(this); return this; }, stop() { this.stopped = true; },
      paint(progress) { target.progress = progress; this.options.onUpdate(); },
    }) };
  const { ColonyToolBarView } = load('../views/toolBarView', { cc, mk: { default: { StaticViewBase: class {} } } });
  const { SpeedBoostSession } = load('../application/speedBoost', {});
  const { SpeedBoostPresentation } = load('speedBoostPresentation', { cc, '../application/speedBoost': { SpeedBoostSession } });
  const fresh = () => {
    const node = { active: true, get activeInHierarchy() { return this.active; }, position: { x: 4, y: -535, z: 0 },
      getComponent: () => widget, setPosition(x, y, z) { this.position = { x, y, z }; } };
    const toolbar = new ColonyToolBarView(); toolbar.node = node;
    let cycle;
    let remainingMs = 3000;
    const progress = { readSpeedBoost: () => ({ day: 'today', remainingMs }),
      reserveSpeedBoost(ms) { remainingMs -= ms; return { day: 'today', ms }; }, refundSpeedBoost(_day, ms) { remainingMs += ms; } };
    const context = { generation: 1, StateMachine: { current: {} }, round: { id: 1 }, play: { snapshot: () => ({ result: 'PLAYING' }) },
      progress, hudView: { bind(fn) { cycle = fn; }, setSpeedBoost() {} } };
    const speed = new SpeedBoostPresentation(context, { setSpeedMultiplier() {} }, undefined, undefined, undefined, undefined, () => toolbar.stowForFinish());
    return { node, toolbar, speed, manual: () => cycle() };
  };
  const first = fresh(); first.manual(); first.manual();
  assert.equal(first.speed.evidence.multiplier, 3); assert.equal(motions.length, 0);
  first.speed.startFreeFinish(); first.speed.refreshBalance();
  assert.equal(motions.length, 1); assert.equal(motions[0].duration, .5); assert.equal(motions[0].options.easing, 'cubicInOut');
  motions[0].paint(.5); assert.ok(first.node.position.y < -535 && first.node.position.y > -667); assert.equal(first.node.active, true);
  assert.equal(first.node.position.y, widget.verticalCenter);
  motions[0].paint(1); motions[0].done(); assert.ok(first.node.position.y < -667); assert.equal(first.node.active, false);
  const retry = fresh(); assert.equal(retry.node.active, true); assert.equal(retry.node.position.y, -535);
  retry.speed.startFreeFinish(); retry.toolbar.onDestroy(); assert.equal(motions[1].stopped, true);
});

test('slot arrival keeps the two feedback beats without a dead wait; pool cancellation settles the animation', async () => {
  const animations = [], pooled = [];
  const stop = target => animations.filter(a => a.target === target).forEach(a => { a.stopped = true; });
  const pool = { put: node => { stop(node); pooled.push(node); } };
  const Vec3 = class { constructor(x, y, z) { Object.assign(this, { x, y, z }); } static ONE = { x: 1, y: 1, z: 1 }; };
  const { BoardPresentation } = load('boardPresentation', {
    cc: { Vec3, Tween: { stopAllByTarget: stop }, tween: target => {
      const actions = []; const animation = { target, actions,
        to: duration => { actions.push({ duration }); return animation; }, delay: duration => { actions.push({ duration }); return animation; },
        call: fn => { actions.push({ fn }); return animation; }, start: () => { animations.push(animation); return animation; },
        complete: () => { for (const action of actions) { if (animation.stopped) break; action.fn?.(); } },
      }; return animation;
    } }, './nodeFactory': { NodeFactory: class { pool() { return pool; } } },
  });
  const root = { parent: null, targetOff() {} }, slot = { isValid: true, position: { x: 0, y: 0 }, children: [], setScale() {}, setPosition() {}, getComponent: () => null };
  const board = new BoardPresentation({}, {}, [slot], {}, {}, root, () => {});
  board.slotNodes = [slot];
  let finished = false; const pulse = board.pulseSlot(0).then(() => { finished = true; });
  assert.deepEqual(animations[0].actions.slice(0, -1).map(a => a.duration), [0.09, 0.11]);
  assert.equal(finished, false); board.recycle(); await pulse; assert.equal(finished, true);
  const cell = { parent: {}, isValid: true }; board.cellNodes.set('cell', cell);
  const clearing = board.clearCell('cell'); animations.at(-1).complete(); await clearing;
  assert.ok(pooled.includes(cell)); assert.equal(board.animationWaits.size, 0);
});

test('the reserve tray mirrors the remaining count above a free slot without adding a slot token', () => {
  class Node {
    constructor(name) { this.name = name; }
    active = true; isValid = true; position = { x: 0, y: 0, z: 0 }; children = [];
    addComponent(Type) { return new Type(); }
    setPosition(x, y, z) { this.position = { x, y, z }; }
    setScale(x, y, z) { this.scale = { x, y, z }; }
    destroy() { this.isValid = false; }
  }
  const { BoardPresentation } = load('boardPresentation', {
    cc: { Node, Color: class { static WHITE = '#fff'; }, UITransform: class { setContentSize() {} },
      Graphics: class { roundRect() {} fill() {} } },
    './nodeFactory': { NodeFactory: class {
      pool() {} token() {} label(_text, parent) { return { node: Object.assign(new Node('Count'), { parent }), string: '' }; }
    } }, './rollingNumber': { RollingNumber: { write(label, value) { label.string = String(value); } } },
    './colonyColors': { colonyColor: color => color },
  });
  const slotRoot = new Node('SlotContent'), left = new Node('HoldingSlot1'), anchor = new Node('HoldingSlot2');
  left.setPosition(-280, 10, 0); anchor.setPosition(-168, 10, 0);
  const board = new BoardPresentation({}, slotRoot, [left, anchor], {}, {}, {}, () => {});
  const occupant = { stackId: 'order', color: 'red', remaining: 27 };
  const busy = { stackId: 'other', color: 'gold', remaining: 9 };
  board.slotNodes = [left, anchor]; board.displaySlots = [busy, null];
  board.slotTokens = [{ node: { active: true, isValid: true, parent: left }, label: { isValid: true }, ...busy }, null];
  board.renderStacks = board.renderExposure = () => {};
  board.applyQueueTool({ snapshot: { parked: occupant } });
  const shown = board.parkedStack;
  assert.equal(shown.root.parent, slotRoot); assert.equal(shown.token.parent, shown.root);
  assert.deepEqual(shown.token.scale, { x: .7, y: .7, z: 1 });
  assert.ok(left.position.x < shown.root.position.x && shown.root.position.x < anchor.position.x && shown.root.position.y > anchor.position.y);
  assert.equal(shown.label.string, '27'); assert.equal(board.displaySlots[1], null);
  const reduced = { ...occupant, remaining: 26 };
  board.displaySlots[0] = null;
  board.applyCounts([], { snapshot: { parked: reduced } });
  assert.equal(board.parkedStack, shown); assert.equal(shown.label.string, '26');
  assert.ok(shown.root.position.x < left.position.x);
  board.renderSlots = () => {};
  board.restoreParkedSlot({ snapshot: { slots: [reduced, null] } }, 0);
  assert.equal(shown.root.active, false); assert.equal(shown.root.isValid, false);
  assert.equal(board.parkedStack, null); assert.equal(board.displaySlots[0], reduced);
});

test('dynamic HUD and toolbar teardown tolerates child components already destroyed', () => {
  const cc = { Button: class {}, Label: class {}, isValid: (node, strict) => !strict || !node.destroying, Tween: { stopAllByTarget() {} }, view: { off() {} },
    _decorator: { ccclass: () => type => type, property: () => () => {} } };
  const mk = { default: { StaticViewBase: class {} } };
  const { LevelRailView } = load('../views/levelRailView', { cc });
  const rail = Object.create(LevelRailView.prototype);
  let destroyed = 0;
  Object.assign(rail, { scroll: { node: null }, viewport: { isValid: false, targetOff() { throw Error('Destroyed viewport'); } },
    node: { destroying: true, destroy() { destroyed++; } }, backgrounds: new Map(), fillState: {}, returnTimer: null, finishProgress: null });
  const { ColonyHudView } = load('../views/hudView', { cc, mk, './levelRailView': { LevelRailView } });
  const hud = Object.create(ColonyHudView.prototype);
  Object.assign(hud, { railRequest: 0, railView: rail, speedButton: { node: null }, boundNodes: new Set() });
  assert.doesNotThrow(() => hud.onDestroy());
  assert.equal(hud.railView, null); assert.equal(destroyed, 0, 'HUD parent already owns the child destroy');
  rail.disposed = false; rail.node.destroying = false;
  rail.dispose(); assert.equal(destroyed, 1, 'a separately disposed rail still destroys its own root');
  const { ColonyToolBarView } = load('../views/toolBarView', { cc, mk });
  const toolbar = new ColonyToolBarView();
  let released = 0;
  toolbar.inkFrames.push({ decRef() { released++; } });
  for (const key of ['trowelButton', 'slotButton', 'compassButton', 'trowelCount', 'slotCount', 'compassCount']) toolbar[key] = { node: null };
  assert.doesNotThrow(() => toolbar.onDestroy());
  assert.equal(released, 1, 'release the toolbar’s atlas slice even if its sprite is already destroyed');
  assert.equal(toolbar.inkFrames.length, 0);
});
