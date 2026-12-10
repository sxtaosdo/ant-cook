import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function load<T>(file: string, modules: Record<string, object>): T {
  const exports = {};
  const source = readFileSync(new URL(`../../assets/Colony/scripts/${file}.ts`, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true, useDefineForClassFields: false } }).outputText;
  runInNewContext(code, { exports, require: (name: string) => modules[name] ?? {} });
  return exports as T;
}
class Widget { isAlignVerticalCenter = true; verticalCenter = 0; }
class UITransform {
  constructor(public width: number, public height: number) {}
  setContentSize(size: { width: number; height: number } | number, height = 0) {
    this.width = typeof size === 'number' ? size : size.width;
    this.height = typeof size === 'number' ? height : size.height;
  }
}
type TestFrame = { originalSize: { width: number; height: number } };
class Sprite {
  static SizeMode = { CUSTOM: 0 };
  sizeMode = 1;
  private frame: TestFrame | null = null;
  constructor(private readonly box: UITransform) {}
  get spriteFrame() { return this.frame; }
  set spriteFrame(value: TestFrame | null) {
    this.frame = value;
    if (value && this.sizeMode !== Sprite.SizeMode.CUSTOM) this.box.setContentSize(value.originalSize);
  }
}
class Vec3 {
  constructor(public x = 0, public y = 0, public z = 0) {}
  clone() { return new Vec3(this.x, this.y, this.z); }
}
class TestNode {
  active = true;
  position = new Vec3();
  scale = new Vec3(1, 1, 1);
  widget = new Widget();
  sprite: Sprite;
  children: Record<string, TestNode> = {};
  constructor(public box = new UITransform(0, 0)) { this.sprite = new Sprite(box); }
  getComponent(type: unknown) { return type === Widget ? this.widget : type === Sprite ? this.sprite : type === UITransform ? this.box : null; }
  getChildByName(name: string) { return this.children[name] ?? null; }
  setPosition(x: number, y: number, z = 0) { this.position = new Vec3(x, y, z); }
  setScale(x: number, y: number, z: number) { this.scale = new Vec3(x, y, z); }
  setSiblingIndex() {}
}

function fixture(height: number, bottomInset = 0, leftInset = 0) {
  const origin = { x: 0, y: 0 }, width = 750;
  const view = { getVisibleSize: () => ({ width, height }), getVisibleOrigin: () => origin };
  const cc = { Widget, UITransform, Sprite, Vec3, Node: TestNode, view,
    sys: { getSafeAreaRect: () => ({ x: leftInset, y: bottomInset, width: width - leftInset, height: height - bottomInset }) },
    _decorator: { ccclass: () => (type: object) => type, property: () => () => {} } };
  const boardNode = new TestNode(), content = new TestNode(), frame = new TestNode(new UITransform(678, 686));
  const background = new TestNode(), hole = new TestNode();
  boardNode.setPosition(0, 0, 3);
  content.position.y = -90; content.widget.verticalCenter = -90; background.position.y = -90;
  boardNode.children = { BoardFrame: frame, BackgroundArt: background, AntHole: hole, ThemeMid: new TestNode(), ThemeNear: new TestNode() };
  const defaultPlate = { originalSize: { width: 1200, height: 1151 } };
  frame.sprite.spriteFrame = defaultPlate;
  frame.box.setContentSize({ width: 678, height: 686 });
  type BoardHarness = { node: TestNode; contentRoot: TestNode; onLoad(): void;
    setFirstLevelSkin(art: TestFrame, cover?: boolean, plate?: TestFrame, size?: { width: number; height: number }): void };
  const { ColonyBoardView } = load<{ ColonyBoardView: new () => BoardHarness }>('views/boardView', { cc, mk: { default: { StaticViewBase: class {} } } });
  const board = new ColonyBoardView(); board.node = boardNode; board.contentRoot = content; board.onLoad();
  const context = { boardView: board, slotView: { node: new TestNode() }, stackRoot: new TestNode(),
    toolBarView: { node: new TestNode() }, hudView: { node: new TestNode(), fitSafeArea() {} } };
  const { layoutPlay } = load<{ layoutPlay(session: typeof context): void }>('presentation/pageNodes', { cc });
  layoutPlay(context); layoutPlay(context);
  // Creator's Widgets reapply centering. Theme setup must not overwrite the new receiver transform.
  content.position.y = content.widget.verticalCenter;
  board.setFirstLevelSkin({ originalSize: { width: 750, height: 1667 } });
  return { ...context, cc, boardNode, content, frame, hole, background, defaultPlate };
}

test('swapping the plate in place keeps its layout and restores the original on the next round', () => {
  const f = fixture(1000);
  const art = { originalSize: { width: 750, height: 1667 } };
  const trial = { originalSize: f.defaultPlate.originalSize };
  const oldPosition = f.frame.position, oldScale = f.frame.scale;
  f.boardView.setFirstLevelSkin(art, false, trial);
  assert.equal(f.frame.sprite.spriteFrame, trial);
  assert.equal(f.frame.position, oldPosition);
  assert.equal(f.frame.scale, oldScale);
  assert.deepEqual([f.frame.box.width, f.frame.box.height], [678, 686]);
  f.boardView.setFirstLevelSkin(art, false, undefined, { width: 568, height: 674 });
  assert.deepEqual([f.frame.box.width, f.frame.box.height], [568, 674]);
  assert.equal(f.frame.position, oldPosition);
  assert.equal(f.frame.scale, oldScale);
  f.boardView.setFirstLevelSkin(art);
  assert.equal(f.frame.sprite.spriteFrame, f.defaultPlate);
  assert.deepEqual([f.frame.box.width, f.frame.box.height], [678, 686]);
});

function verifyPlayLanes(height: number, bottomInset = 0, leftInset = 0) {
  const f = fixture(height, bottomInset, leftInset);
  const frameCenter = f.boardNode.position.y + f.frame.position.y;
  const halfFrame = f.frame.scale.y * f.frame.box.height / 2;
  const holeY = f.boardNode.position.y + f.hole.position.y, holeHalf = 32 * f.hole.scale.y;
  const slotY = f.slotView.node.position.y, queueY = f.stackRoot.position.y, dockY = f.toolBarView.node.position.y;
  assert.ok(frameCenter + halfFrame <= height / 2 - 178 + 1e-6, 'the rim leaves room for the combo and speed clock');
  assert.ok(frameCenter - halfFrame > holeY + holeHalf, 'receiver stays below the rim');
  assert.ok(holeY - holeHalf > slotY + 43, 'receiver stays above the rack');
  assert.ok(slotY - 47 > queueY + 50 * f.stackRoot.scale.y, 'rack clears the queue heads');
  assert.ok(queueY - 258 * f.stackRoot.scale.y > dockY + 44, 'resting queue clears all tools');
  assert.ok(dockY - 73 >= -height / 2 + bottomInset, 'dock art and buttons remain above the safe edge');
  assert.ok((750 - f.frame.box.width * f.frame.scale.x) / 2 >= leftInset + 16 - 1e-6);
  assert.equal(f.boardNode.position.y, f.boardNode.widget.verticalCenter);
  assert.equal(f.boardNode.position.z, 3);
  assert.equal(f.content.scale.x, f.content.scale.y);
  assert.equal(f.frame.scale.x, f.content.scale.x);
  assert.ok(Math.abs(f.content.position.y + 90 * f.content.scale.y - f.frame.position.y) < 1e-9, 'grid stays centered inside the frame');
  assert.equal(f.boardNode.position.y + f.background.position.y, 0, 'fullscreen art remains centered');
  return f;
}

for (const height of [1000, 1180, 1334, 1600, 1800]) test(`board, receiver and controls have separate lanes at height ${height}`, () => {
  verifyPlayLanes(height);
});
test('play layout respects a bottom and side safe inset', () => { verifyPlayLanes(1110, 22, 36); });

function verifyLoweredPlayGroup() {
  const cases = [
    { height: 1625, boardTop: 683.365, mouth: -86.365, slot: -211.5, queue: -351.5, dock: -720.5 },
    { height: 1000, boardTop: 399, mouth: -31.92, slot: -102.4, queue: -192.4, dock: -423 },
  ];
  for (const prior of cases) {
    const f = verifyPlayLanes(prior.height);
    assert.ok(f.boardNode.position.y + f.frame.position.y + f.frame.box.height * f.frame.scale.y / 2 < prior.boardTop - 40);
    assert.ok(f.boardNode.position.y + f.hole.position.y < prior.mouth);
    assert.ok(f.slotView.node.position.y < prior.slot);
    assert.ok(f.stackRoot.position.y < prior.queue);
    assert.equal(f.toolBarView.node.position.y, prior.dock, 'dock is stationary');
    if (prior.height > 1600) assert.ok(f.frame.scale.x > 1.04, 'a tall screen retains the board width');
  }
}
test('the board, receiver, rack and queue move down on tall and short screens without shifting the dock', verifyLoweredPlayGroup);

function verifyBoardCoordinateProjection() {
  const f = fixture(1625), point = new Vec3(31, -14, 0);
  const { TransportPresentation } = load<{ TransportPresentation: { prototype: object } }>('presentation/transportPresentation', { cc: f.cc });
  type TransportHarness = { boardRoot: object; root: object; boardToTransport(local: Vec3): Vec3 };
  const transport: TransportHarness = Object.create(TransportPresentation.prototype);
  const { x: scale, y: scaleY } = f.content.scale;
  const y = f.boardNode.position.y + f.content.position.y;
  const contentSpace = {
    convertToWorldSpaceAR: (local: Vec3) => new Vec3(local.x * scale, y + local.y * scaleY, local.z),
    convertToNodeSpaceAR: (world: Vec3) => new Vec3(world.x / scale, (world.y - y) / scaleY, world.z),
  };
  transport.boardRoot = { getComponent: () => contentSpace };
  transport.root = { getComponent: () => ({ convertToNodeSpaceAR: (world: Vec3) => world }) };
  const world = contentSpace.convertToWorldSpaceAR(point);
  assert.deepEqual(transport.boardToTransport(point), world);
  const hitLocal = contentSpace.convertToNodeSpaceAR(world);
  assert.ok(Math.abs(hitLocal.x - point.x) < 1e-9 && Math.abs(hitLocal.y - point.y) < 1e-9);
}
test('board world positions and transport conversion share the scaled grid', verifyBoardCoordinateProjection);
