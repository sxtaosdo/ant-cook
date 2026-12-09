import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

function* assets(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) yield* assets(url);
    else if (/\.(prefab|scene)$/.test(entry.name)) yield url;
  }
}

test('Ant prefab Buttons use the Creator 3.8.8 Scale transition and its default timing and zoom', () => {
  let buttons = 0;
  for (const file of assets(new URL('../../assets/Colony/', import.meta.url))) {
    for (const obj of JSON.parse(readFileSync(file, 'utf8'))) {
      if (obj.__type__ !== 'cc.Button') continue;
      buttons++;
      assert.deepEqual([obj._transition, obj._duration, obj._zoomScale], [3, 0.1, 1.2], String(file));
    }
  }
  assert.ok(buttons > 0);
});
