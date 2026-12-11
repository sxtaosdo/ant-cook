import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ANT, parseAntParameters } from '../../assets/Colony/scripts/application/antParameters';
import { RuntimeLevelCatalog } from '../../assets/Colony/scripts/application/runtimeLevelCatalog';

const root = fileURLToPath(new URL('../../', import.meta.url));
import { readAntOrderDocument } from '../../scripts/antBundleConfig.ts';
const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../../assets/Colony/config/${name}.json`, import.meta.url), 'utf8'));

test('deployed Ant JSON fails closed with invalid enums, ranges, duplicate identities or unknown keys', () => {
  const bad: [string, (raw: any) => void][] = [
    ['schema', raw => raw.schema = 'v2'],
    ['queens', raw => raw.queens[1].portrait = '../secrets.png'],
    ['queens', raw => raw.queens[0].id = raw.queens[1].id],
    ['activities.orders', raw => raw.activities.orders.coinCount = 4],
    ['activities.season', raw => raw.activities.season.startDay = '2026-02-31'],
    ['activities.weekend', raw => raw.activities.weekend.tiers[0].target = 16],
    ['dailyTasks', raw => raw.dailyTasks[0].target = 6],
    ['rewards.returnVisit', raw => raw.rewards.returnVisit.tiers[1].wins = 1],
    ['shop', raw => raw.shop.executable = 'anything'],
  ];
  for (const [field, change] of bad) {
    const raw = fixture('game-parameters'); change(raw);
    assert.throws(() => parseAntParameters(raw), error => String(error).includes(field));
  }
  assert.ok(Object.isFrozen(ANT.queens[1]!.price));
});

test('three independent board references must all be present and match their stable order number', () => {
  const entries = ANT.activities.orders.entries, raw = readAntOrderDocument(entries);
  const boards = RuntimeLevelCatalog.parseActivityBoards(raw, entries);
  assert.deepEqual([...boards.values()].map(b => b.cells.length), [433, 612, 793]);
  raw.boards['harbor-v1'].level = 14;
  assert.throws(() => RuntimeLevelCatalog.parseActivityBoards(raw, entries), /Level index/);
  assert.throws(() => RuntimeLevelCatalog.parseActivityBoards(raw,
    entries.map(o => ({ ...o, boardId: 'harbor-v1' }))), /一对一/);
});

test('a separately loaded JSON snapshot drives real gates, schedule, prices, rewards and combo', () => {
  // The child represents a new game boot; the current process must never hot-swap its snapshot.
  execFileSync(process.execPath, ['--loader', './tests/ts-loader.mjs', '--input-type=module', '-'], {
    cwd: root, encoding: 'utf8', timeout: 12000, input: `
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseAntParameters, installAntParameters} from './assets/Colony/scripts/application/antParameters.ts';
import {PlayerProgress} from './assets/Colony/scripts/application/playerProgress.ts';
import {visibleActivityWindows} from './assets/Colony/scripts/application/timedActivities.ts';
import {DispatchComboManager} from './assets/Colony/scripts/application/dispatchCombo.ts';
import {leaderboardTestConfig,socialTestConfig} from './tests/ant/support/leaderboardTestConfig.ts';
const cfg = JSON.parse(readFileSync('assets/Colony/config/game-parameters.json','utf8'));
cfg.activities.minClears = 2;
cfg.activities.weekend.startWeekday = 6;
cfg.activities.weekend.days = 2;
cfg.activities.orders.coins = 37;
cfg.rewards.firstClear.mainCoins = 77;
cfg.queens[1].price.amount = 66;
cfg.gameplay.combo.first = 2;
installAntParameters(parseAntParameters(cfg));
const saturday = Date.parse('2026-12-12T10:00:00+08:00');
const friday = saturday - 86400000;
assert.ok(!visibleActivityWindows(friday).some(w=>w.id==='weekend'));
assert.equal(visibleActivityWindows(saturday).find(w=>w.id==='weekend').day, '2026-12-12');
const mem = new Map(), save = {read:k=>mem.get(k)??null,write:(k,v)=>mem.set(k,v)};
const p = new PlayerProgress(save,{now:()=>saturday},leaderboardTestConfig,socialTestConfig);
assert.equal(p.availability().events,false);
for(let level=1;level<=24;level++) {
 const result=p.settleRound(p.startRound(level).id,'SUCCESS',1);
 if(level===1) assert.equal(result.coins,77);
 if(level===2) assert.equal(p.availability().events,true);
}
const order = p.startWeekendOrder(1,'2026-12-12');
assert.equal(p.settleRound(order.id,'SUCCESS',1).coins,37);
assert.equal(p.settleRound(order.id,'SUCCESS',1).coins,0);
const coins = p.wallet().coins;
p.buyQueen('greenhouse','coins');
assert.equal(coins-p.wallet().coins,66);
const reopened = new PlayerProgress(save,{now:()=>saturday},leaderboardTestConfig,socialTestConfig);
assert.ok(reopened.queenRoster().owned.includes('greenhouse'));
const combo = new DispatchComboManager();
combo.recordDispatch('a',1); combo.recordDispatch('b',1);
assert.equal(combo.active,true);
cfg.rewards.firstClear.mainCoins = 17;
assert.throws(()=>installAntParameters(parseAntParameters(cfg)),/需重启/);
` });
});
