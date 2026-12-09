import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { RollingNumber } from '../ant/support/rollingNumberStub.mjs';

function subject(path, globals) {
  const ast = ts.createSourceFile(path, readFileSync(new URL('../../' + path, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const cls = ast.statements.find(ts.isClassDeclaration);
  const printer = ts.createPrinter();
  const constants = ast.statements.filter(ts.isVariableStatement).filter(item => item.declarationList.declarations[0].name.getText(ast) === 'BAR_TOOLS');
  const printed = [...constants, cls].map(item => printer.printNode(ts.EmitHint.Unspecified, item, ast)).join('\n').replace(/export class \w+/, 'class Subject');
  const code = ts.transpileModule(printed + '; Subject', { compilerOptions: { target: ts.ScriptTarget.ES2022, experimentalDecorators: true } }).outputText;
  return vm.runInNewContext(code, { ccclass: () => v => v, property: () => () => {}, Promise, Error, console, ...globals });
}

test('all seven tools send separate badge and icon taps once after rebind', () => {
  class Button { static EventType = { CLICK: 'click' }; }
  const Subject = subject('assets/Colony/scripts/views/toolBarView.ts', { Button, Label: class {}, mk: { StaticViewBase: class {} } });
  const view = new Subject(), events = [];
  const node = () => ({ isValid: true, handlers: [], targetOff() { this.handlers = []; }, on(_, fn) { this.handlers.push(fn); }, click() { this.handlers.forEach(fn => fn()); } });
  for (const tool of ['trowel', 'slot', 'compass']) { view[tool + 'Button'] = { node: node() }; view[tool + 'Count'] = { node: node() }; }
  for (const tool of ['clip', 'lamp', 'rake', 'tray']) { view.extra.set(tool, { node: node() }); view.extraCounts.set(tool, { node: node() }); }
  const bind = () => view.bind((tool, details) => events.push([tool, details]));
  bind(); bind();
  const tools = ['trowel', 'swap', 'recall', 'clip', 'lamp', 'rake', 'tray'];
  for (const tool of tools) { view.count(tool).node.click(); view.button(tool).node.click(); }
  assert.deepEqual(events, tools.flatMap(tool => [[tool, true], [tool, false]]));
  view.onDestroy(); view.trowelCount.node.click(); view.extraCounts.get('tray').node.click(); assert.equal(events.length, 14);
});

test('actual currency animations start only on visibility edges and switch holds defer retraction', () => {
  let business = false, started = 0, stopped = 0, animation;
  class Vec3 { constructor(x, y, z) { Object.assign(this, { x, y, z }); } clone() { return new Vec3(this.x, this.y, this.z); } }
  class Button { static EventType = { CLICK: 'click' }; }
  class Widget {} class UITransform {}
  const Subject = subject('assets/Colony/scripts/views/currencyOverlayView.ts', { Node: class {}, Label: class {}, Button, Vec3,
    Widget, UITransform, sys: { getSafeAreaRect: () => ({ y: 0, height: 1334 }) }, view: { on() {}, off() {} },
    mk: { StaticViewBase: class {} }, MARKET_WALLET_TOP: 38, MARKET_PROFILE_TOP: 4, POPUP_MOTION_SECONDS: 0.24, RollingNumber, fitPopupWallet() {}, Tween: { stopAllByTarget() { stopped++; } },
    tween: target => ({ to(duration, props) { animation = { target, duration, props }; return this; },
      call(complete) { animation.complete = complete; return this; }, start() { started++; } }) });
  const view = new Subject();
  view.node = { getComponent: type => type === Widget ? { updateAlignment() {} } : { height: 1334, anchorY: 0.5,
    convertToWorldSpaceAR: p => new Vec3(p.x, p.y + 667, p.z), convertToNodeSpaceAR: p => new Vec3(p.x, p.y - 667, p.z) } };
  const barsWidget = { top: 0, enabled: true, isValid: true, updateAlignment() { view.bars.setPosition(0, 634.5 - this.top, 0); } };
  view.bars = { isValid: true, active: true, scale: new Vec3(0.65, 0.65, 1), getComponent: type => type === Widget ? barsWidget : { height: 100, anchorY: 0.5 },
    position: new Vec3(0, 548, 0), setPosition(x, y, z) { this.position = typeof x === 'object' ? x.clone() : new Vec3(x, y, z); } };
  view.profileStrip = { getComponent: () => ({ updateAlignment() {} }) };
  view.coins = {}; view.diamonds = {}; view.diamondButton = view.plusButton = { node: { isValid: true, targetOff() {}, on() {} } };
  view.hasBusinessPopup = () => business; view.bind({}, () => ({ coins: 40, diamonds: 30 }), () => {});
  view.lateUpdate(); assert.equal(started, 0);
  business = true; view.lateUpdate(); assert.equal(view.bars.position.y, 701.5); assert.equal(animation.props.position.y, 596.5);
  assert.equal(barsWidget.enabled, false);
  // Simulate WidgetManager's AFTER_UPDATE pass before the tween samples its start.
  if (barsWidget.enabled) barsWidget.updateAlignment();
  assert.equal(view.bars.position.y, 701.5);
  view.bars.setPosition(animation.props.position); animation.complete();
  assert.equal(barsWidget.enabled, true);
  for (let i = 0; i < 20; i++) view.lateUpdate(); assert.equal(started, 1);
  const release = view.holdDuringSwitch(); business = false; view.lateUpdate(); assert.equal(view.bars.active, true); assert.equal(started, 1);
  release(); view.lateUpdate(); assert.equal(view.bars.active, true); assert.equal(animation.props.position.y, 701.5);
  assert.equal(barsWidget.enabled, false); view.bars.setPosition(animation.props.position); animation.complete();
  assert.equal(view.bars.active, false); assert.equal(view.bars.position.y, 596.5);
  assert.equal(barsWidget.enabled, true);
  business = true; view.lateUpdate(); assert.equal(barsWidget.enabled, false);
  business = false; view.lateUpdate(); assert.equal(barsWidget.enabled, false);
  business = true; view.lateUpdate(); assert.equal(started, 5); view.onDestroy(); assert.ok(stopped >= 6);
  // MK may clear the referenced component node before the view's destroy callback.
  view.diamondButton = { node: null }; view.plusButton = null; view.bars = null;
  assert.doesNotThrow(() => view.onDestroy());
});
