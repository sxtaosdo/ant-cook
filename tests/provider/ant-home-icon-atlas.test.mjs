import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const assets = new URL('../../assets/Colony/', import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, assets), 'utf8'));
const icons = [
  ['LeaderboardButton', 'leaderboard-trophy', 1],
  ['SettingsButton', 'settings-gear', 163],
  ['ShopButton', 'shop-chest', 325],
];

test('Home binds one texture and leaves individual settings art available to the HUD', () => {
  const home = readJson('ui/home.prefab');
  const atlas = readJson('art/toy-market/ui/p4060-r01/p4060-r01-startup-ui.png.meta');
  const homeView = home.find((object) => Object.hasOwn(object, 'homeIconAtlas'));
  assert.deepEqual(homeView.homeIconAtlas, {
    __uuid__: atlas.subMetas['6c48a'].uuid,
    __expectedType__: 'cc.Texture2D',
  });
  for (const [button] of icons) {
    const glyph = home.find((object) => object._name === `Glyph-${button}`);
    const components = glyph._components.map(({ __id__ }) => home[__id__]);
    assert.equal(components.find((component) => component.__type__ === 'cc.Sprite')._spriteFrame, null);
    const { width, height } = components.find((component) => component.__type__ === 'cc.UITransform')._contentSize;
    assert.deepEqual([width, height], [64, 64]);
  }
  const settings = readJson('art/toy-market/ui/p4060-r01/settings-gear.png.meta');
  assert.ok(readJson('ui/hud.prefab').some((object) => object._spriteFrame?.__uuid__ === settings.subMetas.f9941.uuid));
  const guide = readJson('ui/guide/guide.prefab');
  const guideView = guide.find((object) => Object.hasOwn(object, 'controlsAtlas'));
  assert.deepEqual(guideView.controlsAtlas, homeView.homeIconAtlas);
  const polygons = guide.filter((object) => Object.hasOwn(object, '_trackNodeStartPosV3'));
  assert.equal(polygons.length, 4);
  for (const { _trackNodeStartPosV3 } of polygons) assert.deepEqual(_trackNodeStartPosV3, guideView.maskOrigin);
  const spriteOn = (name) => guide.find((object) => object._name === name)._components
    .map(({ __id__ }) => guide[__id__]).find((component) => component.__type__ === 'cc.Sprite');
  for (const name of ['GuideDim', 'GuidePanel', 'GuideNext', 'GuideSkip']) assert.equal(spriteOn(name)._spriteFrame, null);
  const previousPanel = readJson('art/toy-market/ui/r06/panel.png.meta').subMetas.f9941.uuid;
  assert.ok(readJson('popups/settings/prefab/settings.prefab').some((object) => object._spriteFrame?.__uuid__ === previousPanel));
});

test('Home keeps the original trim and releases only its derived frames', () => {
  const decorator = () => () => {};
  class SpriteFrame {
    destroyed = false;
    destroy() {
      assert.equal(this.destroyed, false);
      this.destroyed = true;
    }
  }
  const exports = {};
  const source = readFileSync(new URL('scripts/views/homeView.ts', assets), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
  }).outputText;
  runInNewContext(compiled, {
    exports,
    require: (path) => {
      if (path === 'mk') return { default: { StaticViewBase: class {} } };
      if (path !== 'cc') return {};
      return {
        _decorator: { ccclass: decorator, property: decorator },
        SpriteFrame,
        Rect: Array,
        Size: Array,
        Vec2: Array,
        UITransform: class {},
        isValid: (frame, strict) => strict && !frame.destroyed,
      };
    },
  });
  const view = new exports.ColonyHomeView();
  const sprites = new Map(icons.map(([button]) => [button, { spriteFrame: {} }]));
  view.node = {
    getChildByName: (button) => ({
      getChildByName: (name) => name === `Glyph-${button}` ? { getComponent: () => sprites.get(button) } : null,
      getComponent: () => null,
      setPosition() {},
      targetOff() {},
    }),
  };
  view.startButton = {};
  const previous = sprites.get('ShopButton').spriteFrame;
  view.onLoad();
  assert.equal(sprites.get('ShopButton').spriteFrame, previous);

  const texture = {};
  view.homeIconAtlas = texture;
  view.onLoad();
  for (const [button, sourceName, x] of icons) {
    const frame = sprites.get(button).spriteFrame;
    const { trimX, trimY, width, height, rawWidth, rawHeight, offsetX, offsetY } =
      readJson(`art/toy-market/ui/p4060-r01/${sourceName}.png.meta`).subMetas.f9941.userData;
    assert.equal(frame.texture, texture);
    assert.deepEqual(frame.rect, [x + trimX, 1 + trimY, width, height]);
    assert.deepEqual(frame.originalSize, [rawWidth, rawHeight]);
    assert.deepEqual(frame.offset, [offsetX, offsetY]);
    assert.equal(frame.packable, false);
  }
  sprites.get('SettingsButton').spriteFrame.destroy();
  view.onDestroy();
  view.onDestroy();
  assert.ok([...sprites.values()].every(({ spriteFrame }) => spriteFrame.destroyed));
});
