import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function subject(path, globals) {
  const ast = ts.createSourceFile(path, readFileSync(new URL('../../' + path, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const cls = ast.statements.find(ts.isClassDeclaration);
  const printer = ts.createPrinter();
  const helpers = ast.statements.filter(ts.isFunctionDeclaration).map(node =>
    printer.printNode(ts.EmitHint.Unspecified, node, ast).replace(/^export /m, ''));
  const printed = [...helpers, printer.printNode(ts.EmitHint.Unspecified, cls, ast)
    .replace(/export (?:abstract )?class \w+/, 'class Subject')].join('\n');
  const code = ts.transpileModule(printed + '; Subject', { compilerOptions: { target: ts.ScriptTarget.ES2022, experimentalDecorators: true } }).outputText;
  return vm.runInNewContext(code, { ccclass: () => v => v, property: () => () => {}, Promise, Error, console, ...globals });
}

test('shared popup ignores disabled, dragged, recycled and closed actions across rebinds', () => {
  class Button { static EventType = { CLICK: 'click' }; }
  class Node {
    static EventType = { TOUCH_START: 'start', TOUCH_MOVE: 'move', TOUCH_END: 'end', TOUCH_CANCEL: 'cancel' };
  }
  class UITransform {}
  const Subject = subject('assets/Colony/popups/progress/script/popupView.ts', {
    Button, Node, UITransform, Color: class {}, mk: { MVCViewBase: class {} },
  });
  const view = new Subject();
  const button = new Button();
  const callbacks = new Map();
  const node = {
    activeInHierarchy: true,
    isValid: true,
    targetOff() { callbacks.clear(); },
    getComponent(type) {
      return type === Button ? button : { hitTest: ({ x }) => x >= 0 && x <= 88 };
    },
    on(event, callback) { callbacks.set(event, callback); },
  };
  view.valid = true;
  view.viewRoot = node;
  let actions = 0;
  const action = () => { actions++; };
  const touch = (type, x = 5, count = 1) => callbacks.get(type)({
    getID: () => 1,
    getAllTouches: () => Array(count),
    getStartLocation: () => ({ x: 5, y: 0 }),
    getLocation: () => ({ x, y: 0 }),
  });
  const release = () => {
    callbacks.get('click')(button);
    touch('end', 5, 0);
  };
  view.bind(node, false, action);
  callbacks.get('click')();
  assert.equal(actions, 0);
  view.bind(node, true, action);
  touch('start');
  touch('move', 17);
  release();
  touch('start');
  touch('move', -4);
  touch('move', 5);
  release();
  touch('start');
  touch('start', 5, 2);
  release();
  assert.equal(actions, 0);
  touch('start');
  release();
  assert.equal(actions, 1);
  touch('start');
  const oldClick = callbacks.get('click');
  view.bind(node, true, action);
  view.bind(node, true, action);
  oldClick();
  release();
  assert.equal(actions, 1);
  touch('start');
  release();
  assert.equal(actions, 2);
  view.close();
  assert.equal(callbacks.size, 0);
});

test('recycled shop cards show affordability and purchase state for both stored tools', () => {
  const Subject = subject('assets/Colony/popups/shop/script/shopRow.ts', {
    Color: class { constructor(hex) { this.hex = hex; } }, Component: class {}, Label: class {}, Node: class {},
    Sprite: class {}, SpriteFrame: class {},
  });
  const card = new Subject();
  Object.assign(card, {
    quantityLabel: {}, nameLabel: {}, statusLabel: {}, productImage: {}, actionButton: {},
    actionImage: { grayscale: false }, actionLabel: {}, smallFrame: {}, bagFrame: {}, chestFrame: {},
    trowelFrame: {}, compassFrame: {},
  });
  for (const tool of ['trowel', 'compass']) {
    const render = (enabled, claimed) => card.render({
      title: tool, button: claimed ? '已购买' : '价格',
      shopProduct: { kind: 'tool', stock: 1, tool, claimed }, enabled,
    });
    render(false, false);
    assert.equal(card.statusLabel.string, '金币不足');
    assert.equal(card.actionImage.color.hex, '#D8DEE6');
    assert.equal(card.actionLabel.color.hex, '#211710');
    assert.equal(card.actionImage.grayscale, false);
    render(true, false);
    assert.equal(card.statusLabel.string, '永久库存 · 免费次数优先');
    assert.equal(card.actionImage.color.hex, '#FFFFFF');
    assert.equal(card.actionImage.grayscale, false);
    render(false, true);
    assert.equal(card.statusLabel.string, '已购买，重新打开可再购');
    assert.equal(card.actionImage.color.hex, '#D8DEE6');
    assert.equal(card.actionLabel.color.hex, '#211710');
    assert.equal(card.actionImage.grayscale, false);
  }
});

test('actual guide keeps an eligible segment visible until its Continue callback', async () => {
  let scheduled, next, writes = 0;
  const step = { ready: true, unload() {} };
  const view = { node: { active: false }, steps: [step], feedback: {}, next: {}, stop() {}, validate() {},
    show(...args) { next = args[6]; }, refreshHole() {}, schedule(fn) { scheduled = fn; } };
  const node = { getComponent: () => view, setPosition() {}, destroy() {} };
  view.node = node;
  class GuideManage { regis(steps) { this.steps = steps; } async run() { this.steps[0].activate(); } }
  const Subject = subject('assets/Colony/scripts/presentation/guidePresentation.ts', { Prefab: class {}, Node: class {}, ColonyGuideView: class {}, instantiate: () => node,
    ColonyUtil: { applyUiLayer() {} }, mk: { GuideManage, asset: { get: async () => ({}) }, Release: { followRelease() {} } } });
  const context = { generation: 1, destroyed: false, popupRoot: {}, playRoot: { activeInHierarchy: true }, round: { mode: 'main', id: 'r' },
    stackRoot: { getChildByName: () => ({}) }, play: { snapshot: () => ({ transported: 1, stacks: [{ accessible: true, id: 1 }] }) },
    progress: { socialAvailable: () => false, readGuide: () => ({ status: 'pending', segment: 0 }), canAdvanceGuide: () => true, advanceGuide() { writes++; } } };
  const guide = new Subject(context); guide.open('play'); await guide.mounting;
  for (let i = 0; i < 40; i++) scheduled();
  assert.equal(writes, 0); assert.equal(node.active, true); assert.equal(view.next.interactable, true);
  next(); await guide.closing; assert.equal(writes, 1); assert.equal(node.active, false);
});

test('actual tool count binds a separate popup route, retaining icon use across rebinds', () => {
  class Button { static EventType = { CLICK: 'click' }; }
  const Subject = subject('assets/Colony/scripts/views/toolBarView.ts', { Button, Label: class {}, mk: { StaticViewBase: class {} } });
  const view = new Subject(), events = [];
  const node = () => ({ handlers: [], targetOff() { this.handlers = []; }, on(_, fn) { this.handlers.push(fn); }, click() { this.handlers.forEach(fn => fn()); } });
  for (const tool of ['trowel', 'slot', 'compass']) { view[tool + 'Button'] = { node: node() }; view[tool + 'Count'] = { node: node() }; }
  const bind = () => view.bind(tool => events.push('use:' + tool), tool => events.push('popup:' + tool));
  bind(); bind();
  for (const tool of ['trowel', 'slot', 'compass']) { view[tool + 'Count'].node.click(); view[tool + 'Button'].node.click(); }
  assert.deepEqual(events, ['popup:trowel', 'use:trowel', 'popup:slot', 'use:slot', 'popup:compass', 'use:compass']);
  view.onDestroy(); view.trowelCount.node.click(); assert.equal(events.length, 6);
});

test('actual currency animations start only on visibility edges and switch holds defer retraction', () => {
  let business = false, started = 0, stopped = 0, animation;
  let touchSources, unregistered = 0;
  class Vec3 { constructor(x, y, z) { Object.assign(this, { x, y, z }); } clone() { return new Vec3(this.x, this.y, this.z); } }
  class Button { static Transition = { COLOR: 1 }; }
  class Color {}
  class Node {
    static EventType = { TOUCH_START: 'start', TOUCH_MOVE: 'move', TOUCH_CANCEL: 'cancel', TOUCH_END: 'end' };
  }
  class Widget {} class UITransform {}
  const Subject = subject('assets/Colony/scripts/views/currencyOverlayView.ts', { Node, Label: class {}, Button, Vec3, Color,
    Widget, UITransform, sys: { getSafeAreaRect: () => ({ y: 0, height: 1334 }) }, view: { on() {}, off() {} },
    registerPopupTouchSources(owner, nodes) { touchSources = { owner, nodes }; return () => { unregistered++; }; },
    observePopupMultiTouch: () => () => {},
    mk: { StaticViewBase: class {} }, Tween: { stopAllByTarget() { stopped++; } },
    tween: target => ({ to(duration, props) { animation = { target, duration, props }; return this; },
      call(complete) { animation.complete = complete; return this; }, start() { started++; } }) });
  const view = new Subject();
  view.node = { getComponent: type => type === Widget ? { updateAlignment() {} } : { height: 1334, anchorY: 0.5,
    convertToWorldSpaceAR: p => new Vec3(p.x, p.y + 667, p.z), convertToNodeSpaceAR: p => new Vec3(p.x, p.y - 667, p.z) } };
  const barsWidget = { top: 0, enabled: true, isValid: true, updateAlignment() { view.bars.setPosition(0, 634.5 - this.top, 0); } };
  view.bars = { isValid: true, active: true, scale: new Vec3(0.65, 0.65, 1), getComponent: type => type === Widget ? barsWidget : { height: 100, anchorY: 0.5 },
    position: new Vec3(0, 548, 0), setPosition(x, y, z) { this.position = typeof x === 'object' ? x.clone() : new Vec3(x, y, z); } };
  view.profileStrip = { getComponent: () => ({ updateAlignment() {} }) };
  view.coins = {}; view.diamonds = {}; view.diamondButton = view.plusButton = {
    node: { isValid: true, getComponent() { return { height: 136, anchorY: 88 / 136 }; }, targetOff() {}, on() {} },
  };
  const popupOwner = {};
  view.hasBusinessPopup = () => business; view.bind(popupOwner, () => ({ coins: 40, diamonds: 30 }), () => {});
  assert.equal(touchSources.owner, popupOwner);
  assert.equal(touchSources.nodes[0], view.diamondButton.node);
  assert.equal(touchSources.nodes[1], view.plusButton.node);
  view.lateUpdate(); assert.equal(started, 0);
  business = true; view.lateUpdate(); assert.equal(view.bars.position.y, 711.5); assert.equal(animation.props.position.y, 611.5);
  assert.equal(barsWidget.enabled, false);
  // Simulate WidgetManager's AFTER_UPDATE pass before the tween samples its start.
  if (barsWidget.enabled) barsWidget.updateAlignment();
  assert.equal(view.bars.position.y, 711.5);
  view.bars.setPosition(animation.props.position); animation.complete();
  assert.equal(barsWidget.enabled, true);
  for (let i = 0; i < 20; i++) view.lateUpdate(); assert.equal(started, 1);
  const release = view.holdDuringSwitch(); business = false; view.lateUpdate(); assert.equal(view.bars.active, true); assert.equal(started, 1);
  release(); view.lateUpdate(); assert.equal(view.bars.active, true); assert.equal(animation.props.position.y, 711.5);
  assert.equal(barsWidget.enabled, false); view.bars.setPosition(animation.props.position); animation.complete();
  assert.equal(view.bars.active, false); assert.equal(view.bars.position.y, 611.5);
  assert.equal(barsWidget.enabled, true);
  business = true; view.lateUpdate(); assert.equal(barsWidget.enabled, false);
  business = false; view.lateUpdate(); assert.equal(barsWidget.enabled, false);
  business = true; view.lateUpdate(); assert.equal(started, 5); view.onDestroy(); assert.ok(stopped >= 6);
  // MK may clear the referenced component node before the view's destroy callback.
  view.diamondButton = { node: null }; view.plusButton = null; view.bars = null;
  assert.doesNotThrow(() => view.onDestroy());
  assert.equal(unregistered, 1);
});
