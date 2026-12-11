import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

const assets = fileURLToPath(new URL('../../assets/', import.meta.url));
const leaves = {
  themes: ['tropical-fruit', 'tropical-vegetable', 'orchard-fruit', 'root-vegetable', 'leafy-vegetable'],
  queens: ['harbor', 'greenhouse', 'orchard'],
  events: ['weekend-orders', 'weekend-aid', 'supply-season', 'lunch-aid', 'dinner-aid', 'supper-aid'],
};
const content = join(assets, 'AntContent');
const leafRoots = Object.entries(leaves).flatMap(([group, ids]) => ids.map(id => join(content, group, id)));
const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(item => {
  const p = join(dir, item.name);
  return item.isDirectory() ? files(p) : [p];
});
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const metaFiles = files(content).filter(path => path.endsWith('.meta'));
const leafUuids = new Set(metaFiles.flatMap(path => {
  const meta = json(path); return [meta.uuid, ...Object.values(meta.subMetas).map(sub => sub.uuid)];
}));

test('only the 14 content leaves are local bundles and every leaf has executable code and art', () => {
  for (const [group, ids] of Object.entries(leaves)) {
    assert.deepEqual(readdirSync(join(content, group), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort(), [...ids].sort());
    assert.notEqual(json(join(content, `${group}.meta`)).userData.isBundle, true);
    for (const id of ids) {
      const root = join(content, group, id);
      const meta = json(`${root}.meta`);
      assert.equal(meta.importer, 'directory');
      assert.equal(meta.userData.isBundle, true);
      assert.equal(meta.userData.bundleName, `ant-${group.slice(0, -1)}-${id}`);
      assert.equal(meta.userData.isSubpackage, false);
      assert.ok(!Object.values(meta.userData.isRemoteBundle).some(Boolean));
      const items = files(root);
      assert.ok(items.some(path => path.endsWith('.ts') && /registerAntContent\s*\(/.test(readFileSync(path, 'utf8'))), id);
      assert.ok(items.some(path => /\.(png|jpg|webp)$/i.test(path)), id);
    }
  }
  assert.notEqual(json(`${content}.meta`).userData.isBundle, true);
  const coreConfig = files(join(assets, 'Colony/config'));
  assert.ok(!coreConfig.some(path => /(?:runtime-levels|activity-boards|development-levels|levels\.csv)/.test(path)));
});

test('the core cannot import a leaf or serialize its assets; leaf scripts cannot import sideways', () => {
  for (const file of files(assets)) {
    if (/\.(prefab|scene)$/.test(file) && !file.startsWith(content + sep)) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/"__uuid__"\s*:\s*"([^"]+)"/g)) assert.ok(!leafUuids.has(match[1]), `${file}: ${match[1]}`);
    }
    if (!file.endsWith('.ts')) continue;
    const from = leafRoots.find(root => file.startsWith(root + sep));
    const info = ts.preProcessFile(readFileSync(file, 'utf8'), true, true);
    for (const { fileName } of info.importedFiles) {
      const destination = fileName.startsWith('db://assets/') ? join(assets, fileName.slice(12)) : resolve(dirname(file), fileName);
      if (!destination.startsWith(content + sep)) continue;
      assert.ok(from && destination.startsWith(from + sep), `${file} -> ${fileName}`);
    }
  }
});

test('shared pictures are not duplicated across Ant package boundaries', () => {
  const owners = new Map();
  for (const root of [join(assets, 'Colony'), ...leafRoots]) {
    for (const file of files(root).filter(path => /\.(png|jpg|webp)$/i.test(path))) {
      const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
      const previous = owners.get(digest);
      assert.ok(!previous || previous.root === root, `${file} also exists in ${previous?.file}`);
      owners.set(digest, { root, file });
    }
  }
});
