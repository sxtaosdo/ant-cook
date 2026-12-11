import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const project = path => readFileSync(new URL(`../../${path}`, import.meta.url));
const art = `assets/Colony/art/toy-market/ui/r07/play-hud-ink`;
const source = name => project(`assets/Colony/scripts/${name}.ts`).toString();

test('the single HUD bitmap page covers the live captions and leaves the tool sprites intact', () => {
  const font = project(`${art}.fnt`).toString();
  const png = project(`${art}.png`);
  assert.match(font, /scaleW=512 scaleH=512 pages=1/);
  assert.match(font, /page id=0 file="play-hud-ink.png"/);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [512, 512]);
  const glyphs = new Map([...font.matchAll(/^char id=(\d+) x=(\d+) y=(\d+) width=(\d+) height=(\d+).*?xadvance=(\d+) page=0 /gm)]
    .map(([, id, x, y, w, h, advance]) => [String.fromCodePoint(Number(id)), [x, y, w, h, advance].map(Number)]));
  assert.equal(glyphs.size, Number(font.match(/chars count=(\d+)/)[1]));
  for (const [glyph, [x, y, w, h]] of glyphs) {
    assert.ok(x + w <= 512 && y + h <= 400, `${glyph} overlaps the tool-art rows`);
  }
  assert.equal(new Set([...`0123456789`].map(digit => glyphs.get(digit)?.[4])).size, 1, 'stable digit width while rolling');
  const toolbar = source('views/toolBarView');
  const combo = source('presentation/dispatchComboPresentation');
  const words = [...(toolbar.match(/const HINT = \{[^\n]+/)?.[0] ?? '').matchAll(/'([^']+)'/g),
    ...(combo.match(/const PRAISE = \[[^\n]+/)?.[0] ?? '').matchAll(/'([^']+)'/g)];
  assert.equal(words.length, 10);
  for (const char of `0123456789v0.3.0 LV 60 · 100% ✓ 1.5× 0:09 5 / 5 ＋ 奖励 2 Combo!再选一个亮框列头${words.map(w => w[1]).join('')}`) {
    assert.ok(glyphs.has(char), `missing HUD glyph ${JSON.stringify(char)}`);
  }
  const image = JSON.parse(project(`${art}.png.meta`));
  const importedFont = JSON.parse(project(`${art}.fnt.meta`));
  assert.equal(importedFont.userData.textureUuid, image.uuid, 'Creator imports the font against the shared PNG');
});
