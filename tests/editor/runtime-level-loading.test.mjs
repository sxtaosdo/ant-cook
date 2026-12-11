import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { RuntimeLevelCatalog } from '../../assets/Colony/scripts/application/runtimeLevelCatalog.ts';
import { parseAntParameters } from '../../assets/Colony/scripts/application/antParameters.ts';
import { ColonyFlowModel } from '../../assets/Colony/scripts/gameModel.ts';
import { createOperationalCatalog } from '../../scripts/board-editor/operationalCatalog.ts';
import { readAntMainDocument, readAntOrderDocument } from '../../scripts/antBundleConfig.ts';
import { configForDraft, basicExample, prepareDraft } from '../../scripts/board-editor/groupsView.ts';

const raw = path => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
const source = readFileSync(new URL('../../assets/Colony/scripts/presentation/mainContentLoading.ts', import.meta.url), 'utf8');
const index = raw('assets/Colony/config/level-index.json');
const fruit = raw('assets/AntContent/themes/tropical-fruit/config/levels.json');
const seeded = readAntMainDocument();
function fixture({ preview = true, missing = '', downloadError = null } = {}) {
  let current = structuredClone(fruit); const calls = [], optionsSeen = [];
  class JsonAsset { constructor(json, uuid) { this.json = json; this.uuid = uuid; } }
  const modules = {
    cc: { JsonAsset, assetManager: { loadAny(request, options, callback) {
      optionsSeen.push({request, options}); callback(downloadError, new JsonAsset(request.uuid.endsWith('level-index.json') ? index : current, request.uuid));
    } } },
    'cc/env': { PREVIEW: preview },
    '../application/runtimeLevelCatalog': { RuntimeLevelCatalog, LEVEL_INDEX_PATH: 'assets/Colony/config/level-index.json' },
    '../application/operationalLevels': { themeForLevel: () => ({theme:{id:'tropical-fruit'}}) },
    './contentBundles': {
      async loadAntContent(kind,id) { calls.push(`${kind}:${id}`); return {levels:'config/levels.json'}; },
      contentAssetPath: (_, path) => path,
      contentAsset: async (path) => { calls.push(path); return missing && path.includes(missing) ? null : new JsonAsset(path.endsWith('level-index.json') ? index : fruit,path); },
    },
  };
  const api = {}, compiled = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  runInNewContext(compiled,{exports:api,require:name=>modules[name]??{}});
  const session = () => ({destroyed:false,node:{},catalog:null,play:null});
  return {api,calls,optionsSeen,session,setCurrent:value=>{current=value;}};
}

test('only main Lv1–3 change from the CSV baseline; all weekend boards remain independent', () => {
  const before = RuntimeLevelCatalog.parse({ schema: seeded.schema, levels: createOperationalCatalog().levels });
  const current = RuntimeLevelCatalog.parse(seeded);
  assert.deepEqual(current.levels.slice(3), before.levels.slice(3));
  const parameters = parseAntParameters(raw('assets/Colony/config/game-parameters.json'));
  const activity = readAntOrderDocument(parameters.activities.orders.entries);
  const boards = RuntimeLevelCatalog.parseActivityBoards(activity, parameters.activities.orders.entries);
  for (const level of [1, 14, 19]) assert.deepEqual(RuntimeLevelCatalog.forWeekendOrder(current, level, boards).levels[level - 1], before.levels[level - 1]);
  const sparse = RuntimeLevelCatalog.parseIndex(index);
  assert.deepEqual(RuntimeLevelCatalog.forWeekendOrder(sparse, 14, boards).levels[13], before.levels[13]);
  assert.equal(sparse.levels[13], undefined);
  assert.deepEqual(current.levels.slice(0, 3).map(l => [l.columns, l.rows, l.cells.length, l.groups.length]), [
    [38, 52, 938, 34], [38, 52, 1018, 32], [38, 52, 1020, 29],
  ]);
});
test('cold load reads only the index; Preview reload revalidates the selected theme JSON', async () => {
  const f=fixture(), first=f.session(); await f.api.loadMainIndex(first);
  assert.deepEqual(f.calls,['assets/Colony/config/level-index.json']); assert.equal(first.catalog.levels.filter(Boolean).length,0);
  await f.api.loadMainLevel(first,7);
  assert.equal(first.catalog.levels.filter(Boolean).length,12); assert.equal(first.catalog.levels[12],undefined);
  assert.equal(new ColonyFlowModel(first.catalog,'animation',7).currentLevel,7);
  const changed=structuredClone(fruit), gameplay=configForDraft(prepareDraft(basicExample(),false));
  const { rows, columns, cells, groups, queueColumns } = gameplay;
  changed.levels[6]={...changed.levels[6],rows,columns,cells,groups,queueColumns}; f.setCurrent(changed);
  const second=f.session(); await f.api.loadMainIndex(second); await f.api.loadMainLevel(second,7);
  assert.notEqual(second.catalog.levels[6].cells.length,first.catalog.levels[6].cells.length);
  assert.equal(second.catalog.levels[6].cells.length,gameplay.cells.length);
  await f.api.loadMainLevel(second,8); // No mid-session hot swaps or repeat downloads.
  assert.equal(f.calls.filter(p=>p==='config/levels.json').length,2);
  for(const {options} of f.optionsSeen) {assert.equal(options.reloadAsset,true);assert.equal(options.cacheAsset,false);assert.equal(options.xhrHeader['Cache-Control'],'no-cache');}
});
test('wrong theme, wrong identity, and missing files cannot populate the catalog', async () => {
  const f=fixture({missing:'levels.json'}), s=f.session(); await f.api.loadMainIndex(s);
  await assert.rejects(f.api.loadMainLevel(s,1),/关卡JSON未加载/); assert.equal(s.catalog.levels.filter(Boolean).length,0);
  assert.throws(()=>RuntimeLevelCatalog.appendTheme(s.catalog,fruit,'root-vegetable'),/主题分片/);
  const invalid=structuredClone(fruit); invalid.levels[0].sourceId='renamed/1';
  assert.throws(()=>RuntimeLevelCatalog.appendTheme(s.catalog,invalid,'tropical-fruit'),/身份/);
  assert.equal(s.catalog.levels.filter(Boolean).length,0);
});
test('the built game uses packaged JSON and abandoned scenes never acquire a board', async()=>{
  const f=fixture({preview:false}), s=f.session();await f.api.loadMainIndex(s);await f.api.loadMainLevel(s,1);assert.equal(f.optionsSeen.length,0);
  const dead=f.session();dead.destroyed=true;await f.api.loadMainIndex(dead);assert.equal(dead.catalog,null);
  const failure=fixture({downloadError:new Error('offline')}), s2=failure.session();
  await assert.rejects(failure.api.loadMainIndex(s2),/关卡JSON加载失败/);assert.equal(s2.catalog,null);
});
