import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function fixture() {
  class Node {
    children = []; active = true; isValid = true; components = new Map();
    constructor(name) { this.name = name; }
    set parent(owner) { this.owner = owner; owner.children.push(this); }
    get parent() { return this.owner; }
    setPosition(x, y) { this.position = { x, y }; }
    setScale(scale) { this.scale = scale; }
    addComponent(Type) { const value = new Type(); this.components.set(Type, value); value.node = this; return value; }
    getComponent(Type) { return this.components.get(Type); }
    getChildByName(name) { return this.children.find(child => child.name === name); }
    removeFromParent() { this.owner.children = this.owner.children.filter(node => node !== this); this.owner = null; }
    destroy() { this.isValid = false; }
  }
  class Graphics { fill() {} stroke() {} roundRect() {} moveTo() {} lineTo() {} close() {} ellipse() {} }
  class Label { static HorizontalAlign = { CENTER: 1 }; static VerticalAlign = { CENTER: 1 }; static Overflow = { SHRINK: 2 }; }
  class Button { static Transition = { SCALE: 2 }; }
  class UITransform { setContentSize(w, h) { this.width = w; this.height = h; } }
  class Sprite { static SizeMode = { CUSTOM: 0 }; }
  const listeners = new Set(), pending = [];
  const cc = { Node, Graphics, Label, Button, UITransform, Sprite, SpriteFrame: class {}, Color: class {},
    view: { getVisibleSize: () => ({ width: 640, height: 980 }), getVisibleOrigin: () => ({ x: 0, y: 0 }),
      on: (_event, fn) => listeners.add(fn), off: (_event, fn) => listeners.delete(fn) },
    sys: { getSafeAreaRect: () => ({ x: 15, y: 20, width: 610, height: 940 }) } };
  const modules = { cc, mk: { default: { asset: { get: () => new Promise(resolve => pending.push(resolve)) } } },
    '../../../scripts/presentation/marketSkin': {
      skinMarketNode() {}, drawMarketPlate() {}, skinMarketDialog() {}, skinMarketClose() {}, skinMarketNotice() {}, MARKET_HEADER_CLEARANCE: 116,
    },
    '../../../scripts/presentation/colonyColors': { colonyColor: () => new cc.Color() } };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../../assets/Colony/popups/settings/script/queueRulesBoard.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: name => modules[name] });
  const panel = new Node('Panel'), settings = new Node('SettingsRoot'); settings.parent = panel;
  const board = new exports.QueueRulesBoard(settings, (node, enabled, click) => { node.click = enabled ? click : undefined; });
  const root = panel.getChildByName('QueueRulesBoard');
  const field = (parent, name) => parent.getChildByName(name).getComponent(Label).string;
  return { ...exports, board, root, settings, listeners, pending, Node, UITransform, field,
    title: () => field(root.getChildByName('Ribbon'), 'RuleTitle'), next: () => root.getChildByName('NextRule').click() };
}

test('queue examples are consistent with the shipped rule kinds, including hidden count and atomic linked slots', () => {
  const { QUEUE_RULES } = fixture();
  const byId = new Map(QUEUE_RULES.map(rule => [rule.id, rule]));
  for (const kind of ['number', 'covered', 'mystery', 'linked', 'locked']) assert.ok(byId.has(kind));
  assert.equal(byId.size, QUEUE_RULES.length);
  const hidden = byId.get('mystery').before.tiles.find(tile => tile.text === '?');
  assert.equal(hidden.color, undefined);
  assert.equal(byId.get('mystery').after.tiles[0].text, '8');
  assert.ok(byId.get('linked').before.linked);
  assert.equal(byId.get('linked').after.tiles.filter(tile => tile.slot).length, 2);
  assert.ok(byId.get('locked').before.tiles.some(tile => tile.text === '钥' && tile.cargo));
});

test('settings shows one example at a time, can go back and exit, and does not retain visible art across reopening', async () => {
  const { QUEUE_RULES, board, root, settings, pending, listeners, field, title, next } = fixture();
  const stage = root.getChildByName('Illustration');
  board.show();
  assert.equal(settings.active, false); assert.equal(root.active, true); assert.equal(listeners.size, 1);
  assert.ok(root.scale < 1); assert.equal(title(), '普通方块');
  assert.equal(root.getChildByName('PreviousRule').active, false);
  for (let i = 1; i < QUEUE_RULES.length; i++) {
    next(); assert.equal(field(root, 'PageNumber'), `${i + 1} / ${QUEUE_RULES.length}`);
    assert.equal(title(), QUEUE_RULES[i].title);
    assert.equal(stage.children.filter(node => node.name.startsWith('Example-')).length, 1);
  }
  assert.equal(field(root.getChildByName('NextRule'), 'Text'), '从头查看');
  root.getChildByName('PreviousRule').click(); assert.equal(title(), QUEUE_RULES.at(-2).title);
  next(); next(); assert.equal(title(), QUEUE_RULES[0].title);
  root.getChildByName('RulesDone').click(); assert.equal(root.active, false); assert.equal(settings.active, true); assert.equal(listeners.size, 0);
  const before = stage.children.at(-1);
  pending.forEach(resolve => resolve({})); await Promise.resolve();
  assert.equal(stage.children.at(-1), before, 'late artwork does not repaint the hidden board');
  board.show(); assert.equal(field(root, 'PageNumber'), `1 / ${QUEUE_RULES.length}`);
  root.getChildByName('RulesClose').click(); assert.equal(settings.active, true); assert.equal(listeners.size, 0);
});

test('the new rules button fits above the existing Settings links without shrinking their tap height', () => {
  const { Node, UITransform, settings, installQueueRulesEntry } = fixture();
  const links = Array.from({ length: 4 }, (_, i) => { const node = new Node(`Link${i}`); node.parent = settings; node.addComponent(UITransform); return node; });
  const entry = installQueueRulesEntry(settings, links);
  assert.equal(entry.name, 'RulesButton');
  const rows = [entry, ...links];
  assert.ok(rows.every(row => row.getComponent(UITransform).height === 86));
  assert.ok(rows.slice(1).every((row, i) => rows[i].position.y - row.position.y >= 86));
  assert.ok(rows.at(-1).position.y - 43 > -486, 'reserve room for settings feedback and the version');
});
