import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as config from '../../assets/Colony/scripts/application/levelCatalog.ts';
import { presentationBackgroundPath } from '../../assets/Colony/scripts/application/levelPresentationConfig.ts';

// Production presentation code runs here. Nodes, rendering and the Cocos clock are doubles.
function load(file, modules) {
  const source = readFileSync(new URL(`../../assets/Colony/scripts/presentation/${file}.ts`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, performance, require: name => modules[name] ?? {} });
  return exports;
}

function fixture(count = 9) {
  const animations = [], nodes = [], recycled = [], draws = new Set();
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); }
    clone() { return new Vec3(this.x, this.y, this.z); }
    static ZERO = new Vec3(); static ONE = new Vec3(1, 1, 1);
  }
  class Node {
    isValid = true; children = []; components = new Map(); position = new Vec3(); scale = Vec3.ONE.clone(); angle = 0;
    constructor(name) { this.name = name; nodes.push(this); }
    set parent(node) { this.owner = node; node.children.push(this); }
    get parent() { return this.owner; }
    setPosition(x, y, z = 0) { this.position = typeof x === 'object' ? x.clone() : new Vec3(x, y, z); }
    setScale(x, y, z = 1) { this.scale = typeof x === 'object' ? x.clone() : new Vec3(x, y, z); }
    getComponent(Type) { return this.components.get(Type) ?? null; }
    addComponent(Type) { const component = new Type(); this.components.set(Type, component); return component; }
    setSiblingIndex(index) { const siblings = this.owner.children; siblings.splice(siblings.indexOf(this), 1); siblings.splice(index, 0, this); }
    destroy() { assert.ok(this.isValid, 'destroy once'); this.isValid = false; this.owner?.children.splice(this.owner.children.indexOf(this), 1); }
    targetOff() {}
  }
  class UIOpacity { isValid = true; opacity = 255; }
  class UITransform { setContentSize() {} }
  class Graphics { ellipses = 0; ellipse() { this.ellipses++; } fill() {} circle() {} stroke() {} }
  class Sprite { static SizeMode = { CUSTOM: 0 }; }
  const cc = { Sprite, Node, Vec3, UIOpacity, UITransform, Graphics, Color: class {},
    Director: { EVENT_AFTER_DRAW: 'draw' }, director: { once: (_, fn) => draws.add(fn), off: (_, fn) => draws.delete(fn) },
    Tween: { stopAllByTarget(target) { for (const animation of animations) if (animation.target === target) animation.stopped = true; } },
    tween: target => {
      const animation = { target, to(duration, properties, options) { Object.assign(this, { duration, properties, options }); return this; },
        call(callback) { this.callback = callback; return this; }, start() { animations.push(this); return this; },
        advance(time) { if (this.stopped) return; if ('t' in this.properties) target.t = time * this.properties.t / this.duration; else target.time = time * this.properties.time / this.duration; this.options.onUpdate(); },
        complete() { if (this.stopped) return; this.advance(this.duration); this.callback(); } };
      return animation;
    },
  };
  const pool = { put(node) { recycled.push(node); }, destroy() {} };
  const { BoardPresentation } = load('boardPresentation', { cc, './nodeFactory': { NodeFactory: class { pool() { return pool; } dispose() {} } },
    './entrances/rippleCargoEntrance': load('entrances/rippleCargoEntrance', { cc }),
    './entrances/restockCargoEntrance': load('entrances/restockCargoEntrance', { cc }),
    './entrances/rowCargoEntrance': load('entrances/rowCargoEntrance', { cc }),
    './entrances/queenCargoEntrance': load('entrances/queenCargoEntrance', { cc }) });
  const root = new Node('board'), slots = new Node('slots'), stacks = new Node('stacks');
  const board = new BoardPresentation(root, slots, [], {}, {}, stacks, () => {});
  const span = Math.ceil(Math.sqrt(count));
  const cells = Array.from({ length: count }, (_, index) => {
    const node = new Node(`cell-${index}`); node.parent = root;
    node.setPosition(index % span * 18, Math.floor(index / span) * 18, index % 2);
    node.setScale(index % 2 ? 1.03 : 1, index % 2 ? 1.03 : 1, 1);
    board.cellNodes.set(node.name, node); return node;
  });
  board.geometryValue = { cellSize: 18, minRow: 0, maxRow: span - 1, minColumn: 0, maxColumn: span - 1,
    toPosition: (row, column) => ({ x: column * 18, y: row * 18 }) };
  const originals = cells.map(node => [node.position.clone(), node.scale.clone(), node.angle]);
  return { board, root, slots, stacks, cells, originals, animations, nodes, recycled, UIOpacity, Graphics, draws,
    frame() { for (const fn of draws) { draws.delete(fn); fn(); } } };
}

function assertRestored(f) {
  for (const [index, node] of f.cells.entries()) {
    assert.deepEqual(node.position, f.originals[index][0]); assert.deepEqual(node.scale, f.originals[index][1]);
    assert.equal(node.angle, f.originals[index][2]); assert.equal(node.getComponent(f.UIOpacity).opacity, 255);
  }
  assert.equal(f.slots.getComponent(f.UIOpacity).opacity, 255);
  assert.equal(f.stacks.getComponent(f.UIOpacity)?.opacity ?? 255, 255);
  assert.equal(f.nodes.filter(node => node.name.startsWith('BoardArrival') && node.isValid).length, 0);
}

test('new board rises in a center-out wave, falls and restores exact exposed-cell geometry', async () => {
  const f = fixture(), finished = f.board.animateEntrance();
  assert.equal(f.animations.length, 1); assert.equal(f.animations[0].duration, 1.18);
  assert.ok(f.cells.every(node => node.getComponent(f.UIOpacity).opacity === 0));
  const center = f.cells[4], corner = f.cells[0];
  f.animations[0].advance(0.20);
  assert.ok(center.position.y > f.originals[4][0].y + 25); assert.equal(corner.position.y, f.originals[0][0].y);
  f.animations[0].advance(0.56);
  assert.ok(center.position.y < f.originals[4][0].y + 30);
  assert.ok(corner.position.y > f.originals[0][0].y + 25);
  f.animations[0].advance(0.66);
  assert.ok(center.scale.x > center.scale.y, 'landing squash follows the fall');
  f.animations[0].complete(); await finished; assertRestored(f);
});

test('recycle cancels an unfinished entrance and settles its waiter before pooling cells', async () => {
  const f = fixture(), finished = f.board.animateEntrance();
  f.animations[0].advance(0.45); f.board.recycle(); await finished;
  assertRestored(f); assert.equal(f.recycled.length, 9); assert.equal(f.board.cellNodes.size, 0);
  assert.ok(f.animations[0].stopped); f.animations[0].advance(0.70); assertRestored(f);
});

test('replacement and disposal never retain an old clock, duplicate effects or hidden controls', async () => {
  const f = fixture(), first = f.board.animateEntrance();
  f.animations[0].advance(0.3);
  const second = f.board.animateEntrance(); await first;
  assert.equal(f.nodes.filter(node => node.name.startsWith('BoardArrival') && node.isValid).length, 2);
  assert.equal(f.animations.filter(animation => !animation.stopped).length, 1);
  f.board.dispose(); f.board.dispose(); await second; assertRestored(f);
  await f.board.animateEntrance(); assert.equal(f.animations.length, 2);
});

test('large rectangular bead boards still use one clock and coalesce contiguous shadows', async () => {
  const f = fixture(1444);
  const pitch = f.board.geometryValue.cellSize * 48 / 42;
  f.board.geometryValue.cellWidth = pitch;
  f.cells.forEach((node, index) => {
    node.setPosition(index % 38 * pitch, node.position.y, node.position.z);
    f.originals[index][0] = node.position.clone();
  });
  const finished = f.board.animateEntrance();
  assert.equal(f.animations.length, 1); assert.equal(f.nodes.length, 1449);
  const shadows = f.nodes.find(node => node.name === 'BoardArrivalShadows');
  assert.equal(shadows.getComponent(f.Graphics).ellipses, 38, 'dense runs tessellate once per row');
  for (const time of [0.05, 0.38, 0.64, 0.89, 1.15]) {
    f.animations[0].advance(time);
    for (const node of f.cells) assert.ok(Number.isFinite(node.position.y) && node.scale.x > 0 && node.scale.y > 0);
  }
  f.animations[0].complete(); await finished; assertRestored(f);
});

test('dense initial mounting is time-sliced and cancels without restoring over a replacement', async () => {
  const f = fixture(0), read = { snapshot: { board: new Array(680), slots: [] } };
  let built = 0, finished = 0;
  f.board.buildCells = function* () { for (let i = 0; i < read.snapshot.board.length; i++) { built++; yield; } };
  f.board.finishBoard = () => { finished++; };
  const one = f.board.resetForEntrance(read, () => true), curtain = f.root.getComponent(f.UIOpacity);
  assert.ok(built > 0 && built <= 160); assert.equal(f.draws.size, 1); assert.equal(curtain.opacity, 0);
  f.frame(); await Promise.resolve();
  assert.ok(built > 160 && built <= 320); assert.equal(finished, 0);
  f.board.recycle(); const two = f.board.resetForEntrance(read, () => true);
  await one; assert.equal(f.draws.size, 1); assert.equal(curtain.opacity, 0);
  while (f.draws.size) { f.frame(); await Promise.resolve(); }
  await two; assert.equal(curtain.opacity, 255); assert.equal(finished, 1);
});

test('restock presents lower cargo first and cancellation restores the exact page geometry', async () => {
  const f = fixture();
  f.board.geometryValue.toPosition = (row, column) => ({ x: column * 18, y: (2 - row) * 18 });
  const work = f.board.animateEntrance('restock'), motion = f.animations[0];
  assert.equal(motion.duration, 0.4);
  motion.advance(0.09);
  assert.ok(f.cells[0].getComponent(f.UIOpacity).opacity > 100);
  assert.equal(f.cells[8].getComponent(f.UIOpacity).opacity, 0);
  f.board.recycle(); await work;
  assert.ok(motion.stopped);
  for (const [i, cell] of f.cells.entries()) {
    assert.deepEqual(cell.position, f.originals[i][0]);
    assert.equal(cell.getComponent(f.UIOpacity).opacity, 255);
  }
});

test('row entrance reveals upper cargo first and restores poses when interrupted', async () => {
  const f = fixture();
  f.board.geometryValue.toPosition = (row, column) => ({ x: column * 18, y: (2 - row) * 18 });
  const work = f.board.animateEntrance('rows-top-down'), motion = f.animations[0];
  motion.advance(0.11);
  assert.ok(f.cells[8].getComponent(f.UIOpacity).opacity > 150);
  assert.equal(f.cells[0].getComponent(f.UIOpacity).opacity, 0);
  f.board.recycle(); await work;
  assert.ok(motion.stopped);
  for (const [i, cell] of f.cells.entries()) {
    assert.deepEqual(cell.position, f.originals[i][0]);
    assert.equal(cell.getComponent(f.UIOpacity).opacity, 255);
  }
});

test('the queen opens the outside columns before the middle, only after landing', async () => {
  const f = fixture();
  let land;
  const entrance = f.board.animateEntrance('restock', new Promise(resolve => { land = resolve; }));
  const [left, middle, right] = f.cells, alpha = node => node.getComponent(f.UIOpacity).opacity;
  assert.equal(f.animations.length, 0); assert.ok(f.cells.every(node => alpha(node) === 0));
  land(true); await Promise.resolve();
  assert.equal(f.animations.length, 1);
  f.animations[0].advance(.13);
  assert.ok(alpha(left) > 0 && alpha(right) > 0); assert.equal(alpha(middle), 0);
  assert.ok(left.position.x < f.originals[0][0].x && right.position.x > f.originals[2][0].x);
  assert.equal(f.nodes.length, 12, 'no layer, mask or effect node per tile');
  f.animations[0].complete(); await entrance;
  for (const [i, node] of f.cells.entries()) {
    assert.deepEqual(node.position, f.originals[i][0]); assert.deepEqual(node.scale, f.originals[i][1]);
    assert.equal(alpha(node), 255);
  }
});

test('skipped or retired queens cannot hide tiles or start a stale entrance', async () => {
  const f = fixture();
  const alpha = node => node.getComponent(f.UIOpacity).opacity;
  await f.board.animateEntrance('ripple', Promise.resolve(false));
  assert.ok(f.cells.every(node => alpha(node) === 255));
  let land;
  const retired = f.board.animateEntrance('ripple', new Promise(resolve => { land = resolve; }));
  f.board.recycle(); await retired; land(true); await Promise.resolve();
  assert.equal(f.animations.length, 0); assert.ok(f.cells.every(node => alpha(node) === 255));
});

test('recycling during the queen sweep restores partial tile poses and stops its clock', async () => {
  const f = fixture(), work = f.board.animateEntrance('ripple', Promise.resolve(true));
  await Promise.resolve(); const motion = f.animations[0];
  motion.advance(.18); f.board.recycle(); await work;
  assert.ok(motion.stopped);
  for (const [i, node] of f.cells.entries()) {
    assert.equal(node.getComponent(f.UIOpacity).opacity, 255);
    assert.deepEqual(node.position, f.originals[i][0]); assert.deepEqual(node.scale, f.originals[i][1]);
  }
});

test('empty boards complete immediately without allocating animation nodes', async () => {
  const f = fixture(0); await f.board.animateEntrance();
  assert.equal(f.animations.length, 0); assert.equal(f.nodes.length, 3);
});

function themeFixture(getAsset = async () => ({})) {
  let releaseEntrance, owns = true;
  const node = { isValid: true }, component = () => ({ isValid: true, node });
  const board = { geometry: {}, async resetForEntrance() {}, setCountFont() {}, setSquareTile() {}, setMosaic() {}, setStackTile() {}, setStackChain() {},
    setQueueInputAllowed() {}, playBottomBlockEntrance: async () => {},
    animateEntrance: () => new Promise(resolve => { releaseEntrance = resolve; }) };
  const hud = { ...component(), clearTheme() {}, async showLevelRail() {}, setFirstLevelSkin() {}, setDailyChallenge() {}, setResources() {}, setFeedback() {}, setThemeCollected() {} };
  const session = { generation: 1, destroyed: false, isValid: true, node, round: { mode: 'main' }, inputLocked: true,
    boardView: { ...component(), mosaicPixelSize: 2, setFirstLevelSkin() {}, setThemeLayers() {} }, hudView: hud,
    slotView: { ...component(), setFirstLevelSkin() {} }, toolBarView: { ...component(), setFirstLevelSkin() {} },
    playRoot: node, stackRoot: node, transportRoot: node };
  const { prepareThemePresentation } = load('themePresentation', { mk: { default: { asset: { get: getAsset } } },
    './contentBundles': { contentAsset: getAsset, loadThemeBackdrop: id => getAsset(`${id}/far.png`) },
    '../application/contentRegistry': { registeredAntContent: () => undefined },
    './boardPresentation': { MOSAIC_ASPECT: 48 / 42 }, './boardGeometry': load('boardGeometry', {}),
    '../application/levelPresentationConfig': { ...config, presentationBackgroundPath } });
  return { session, board, prepareThemePresentation,
    read: { currentLevel: 2, snapshot: { board: [{}], remainingCells: 1 } },
    transport: { setSquareTile() {}, setPuzzle() {}, setBoardGeometry() {}, prepareWorkers() {} }, owns: () => owns,
    replace() { owns = false; session.generation++; }, release() { releaseEntrance(); },
    async waitUntilAnimating() { for (let i = 0; i < 32 && !releaseEntrance; i++) await Promise.resolve(); assert.ok(releaseEntrance); } };
}

test('theme projection keeps input locked through the entire entrance before allowing selection', async () => {
  const f = themeFixture();
  const pending = f.prepareThemePresentation(f.session, f.board, f.transport, f.read, null, f.owns);
  await f.waitUntilAnimating(); assert.equal(f.session.inputLocked, true);
  f.release(); await pending; assert.equal(f.session.inputLocked, true, 'the PlayState coordinates the entrance and warning before unlocking');
});

test('a cancelled old level never unlocks the replacement page after its entrance finishes', async () => {
  const f = themeFixture();
  const steps = [];
  const animate = f.board.animateEntrance;
  f.board.animateEntrance = restock => { steps.push(['cargo', restock]); return animate(); };
  f.board.playBottomBlockEntrance = async (level, _frame, delay) => { steps.push(['queue', level, delay]); };
  const pending = f.prepareThemePresentation(f.session, f.board, f.transport, f.read, null, f.owns, () => steps.push(['release']));
  await f.waitUntilAnimating();
  assert.deepEqual(steps, [['cargo','restock'], ['queue',2,0.13], ['release']]);
  f.replace(); f.release(); await pending;
  assert.equal(f.session.inputLocked, true);
});

for (const [mode, level, unavailable, trial] of [
  ['main', 1, false, false], ['main', 45, false, true], ['main', 2, false, false],
  ['daily', 45, false, false], ['weekend-order', 1, false, false], ['main', 45, true, false],
]) test(`board skin: ${mode} Lv${level}${unavailable ? ' falls back when the plate is missing' : ''}`, async () => {
  const requested = [];
  const f = themeFixture(async path => {
    const file = path.split('/').at(-1);
    requested.push(file);
    return unavailable && file === 'bead-board.png' ? null : file;
  });
  f.session.round.mode = mode;
  f.read.currentLevel = level;
  let tile, plate, carried;
  f.board.setSquareTile = (...args) => { tile = args; };
  f.session.boardView.setFirstLevelSkin = (_scenery, _cover, frame) => { plate = frame; };
  f.transport.setSquareTile = frame => { carried = frame; };
  f.board.animateEntrance = async () => {};
  await f.prepareThemePresentation(f.session, f.board, f.transport, f.read, null, f.owns);
  assert.deepEqual(tile, trial ? ['bead-cell.png', 584, 0] : ['mosaic-cell.png', mode === 'main' && level === 2 ? 544 : 584, 2]);
  assert.equal(plate, trial ? 'bead-board.png' : undefined);
  assert.equal(carried, 'cargo-cell.png');
  assert.equal(requested.filter(name => name.startsWith('bead-')).length, trial || unavailable ? 2 : 0);
});

for (const [mode, missing, legacy, expected] of [
  ['main', false, false, true], ['main', true, false, true], ['main', false, true, false],
  ['daily', false, false, false], ['weekend-order', false, false, false],
]) test(`main mosaic isolation: ${mode}, missing ${missing}, legacy ${legacy}`, async () => {
  const requests = [], atlas = {};
  const f = themeFixture(async path => {
    const file = path.split('/').at(-1);
    requests.push(file);
    return file === 'pair-beads.png' ? (missing ? null : atlas) : file;
  });
  const mosaic = { grid: Array.from({ length: 52 }, () => '.'.repeat(38)) };
  f.session.catalog = { levels: [{ mosaic }] };
  f.session.round = { mode, legacyCollection: legacy };
  f.read.currentLevel = 1;
  const mosaics = [];
  let span, plate;
  f.board.setMosaic = (...args) => mosaics.push(args);
  f.board.setSquareTile = (_frame, size) => { span = size; };
  f.session.boardView.setFirstLevelSkin = (_frame, _cover, _trial, size) => { plate = size; };
  f.board.animateEntrance = async () => {};
  await f.prepareThemePresentation(f.session, f.board, f.transport, f.read, null, f.owns);
  assert.equal(requests.includes('pair-beads.png'), expected);
  assert.equal(span, expected ? 642 : 584);
  assert.equal(plate?.height, expected ? 674 : undefined);
  assert.deepEqual(mosaics, expected ? [[mosaic, missing ? null : atlas]] : []);
});

for (const [level, frame, expected] of [[1, {}, 0.24], [2, {}, 0.51], [2, null, 0.24]]) {
  test(`bottom entrance level ${level}, ant ${Boolean(frame)} restores visible nodes only`, async () => {
    const f = fixture();
    const visible = f.cells.slice(0, 3);
    visible.forEach((node, index) => {
      node.active = index < 2; node.setPosition(index * 100, 0, 2);
      f.board.stackNodes.set(node.name, node);
    });
    const pending = f.board.playBottomBlockEntrance(level, frame);
    assert.ok(Math.abs(f.animations[0].duration - expected) < 1e-9);
    assert.equal(visible[2].position.y, 0, 'hidden queue is untouched');
    assert.equal(visible[0].position.y, level === 2 && frame ? -70 : -30);
    f.animations[0].advance(0.10);
    assert.ok(visible[0].position.y > visible[1].position.y, 'left column leads');
    f.animations[0].complete(); await pending;
    for (const node of visible.slice(0, 2)) {
      assert.equal(node.position.y, 0); assert.equal(node.position.z, 2);
      assert.equal(node.getComponent(f.UIOpacity).opacity, 255);
    }
    assert.equal(f.nodes.filter(node => node.name === 'BottomArrivalAnt' && node.isValid).length, 0);
  });
}
test('restocking delays the first queue card without adding a full entrance after the board', async () => {
  const f = fixture();
  for (const node of f.cells.slice(0, 5)) { node.active = true; node.setPosition(f.board.stackNodes.size * 100, 0, 0); f.board.stackNodes.set(node.name, node); }
  const work = f.board.playBottomBlockEntrance(2, {}, 0.13), clock = f.animations[0];
  assert.ok(clock.duration > 0.59 && clock.duration < 0.62);
  clock.advance(0.12);
  assert.equal(f.cells[0].getComponent(f.UIOpacity).opacity, 0);
  clock.advance(0.18);
  assert.ok(f.cells[0].getComponent(f.UIOpacity).opacity > 0);
  clock.complete(); await work;
});
test('bottom cancellation restores before reuse and stale clock cannot move nodes', async () => {
  const f = fixture(); const node = f.cells[0]; node.active = true;
  f.board.stackNodes.set('first', node);
  const pending = f.board.playBottomBlockEntrance(2, {});
  f.animations[0].advance(0.12); f.board.cancelBottomEntrance(); await pending;
  assert.equal(node.position.y, 0);
  node.setPosition(300, 400); f.animations[0].advance(0.25);
  assert.equal(node.position.y, 400);
  assert.equal(f.nodes.filter(node => node.name === 'BottomArrivalAnt' && node.isValid).length, 0);
});
