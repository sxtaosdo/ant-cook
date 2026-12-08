import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as cadence from '../../assets/Colony/scripts/application/transportCadence.ts';

function load(name, modules = {}) {
  const source = readFileSync(new URL(`../../assets/Colony/scripts/presentation/${name}.ts`, import.meta.url), 'utf8');
  const exports = {};
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  runInNewContext(compiled.outputText, { exports, require: key => modules[key] ?? {} });
  return exports;
}
function defer() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const move = { phase: 'MOVE', cellId: 'cell-1', stackId: 'stack-1', color: 'leaf' };
const zero = { phase: 'COUNT', remaining: 0, slotIndex: 0, stackId: 'stack-1' };
const release = { phase: 'RELEASE', slotIndex: 0, stackId: 'stack-1' };
const pickup = { phase: 'INTERACT', cellId: 'cell-1', stackId: 'stack-1' };
const color = {}, orb = {}, end = { isValid: true };

function fixture() {
  const flights = [], progress = [];
  class IconFlight {
    fly(...args) { const land = defer(); flights.push({ args, land }); return { finished: land.promise }; }
    dispose() { for (const f of flights) f.land.resolve('cancelled'); }
  }
  const hud = { node: {}, progressTarget: () => end, updateLevelRail: value => progress.push(value), waitForProgress: async () => {} };
  const { CollectionFlightPresentation } = load('collectionFlightPresentation', {
    './collectionFlightLedger': load('collectionFlightLedger'), './colonyColors': { colonyColor: () => color }, './iconFlight': { IconFlight },
    '../application/transportCadence': cadence,
  });
  const presentation = new CollectionFlightPresentation(hud, { orb }, 20, () => assert.fail('should use morph origin'));
  return { presentation, flights, progress };
}

test('one original flight starts only after the morph and credits progress once on landing', async () => {
  const f = fixture(), morph = defer(), origin = { x: 67, y: 321, z: 0 };
  const handoffs = new Map([['stack-1', morph.promise]]);
  f.presentation.accept([move, zero], handoffs);
  f.presentation.accept([pickup, release]);
  f.presentation.accept([pickup, release], handoffs);
  let drained = false;
  const drainedPromise = f.presentation.drain().then(() => { drained = true; });
  await tick(); assert.equal(drained, false); assert.deepEqual(f.flights, []);
  morph.resolve(origin);
  await tick(); assert.equal(drained, false); assert.deepEqual(f.progress, []);
  assert.equal(f.flights.length, 1); assert.deepEqual(f.flights[0].args.slice(0, 6), [origin, end, orb, 1, 450, color]);
  const { size, endScale, scaleTiming } = f.flights[0].args[6];
  assert.equal(size, cadence.SLOT_TOKEN_DIAMETER * cadence.SLOT_ORB_TAKEOFF_SCALE);
  assert.equal(size * endScale, cadence.SLOT_ORB_DIAMETER);
  assert.equal(scaleTiming.durationMs, 135);
  const dt = 0.0005, peak = cadence.SLOT_ZERO_PEAK, fold = cadence.SLOT_ORB_TAKEOFF_SCALE;
  const before = peak + (fold - peak) * cadence.slotContraction((1 - dt / cadence.SLOT_ZERO_FOLD_S) * cadence.SLOT_ZERO_SWAP) / cadence.SLOT_ZERO_BLEND;
  const after = fold + (cadence.SLOT_ORB_DIAMETER / cadence.SLOT_TOKEN_DIAMETER - fold) * scaleTiming.easing(dt / cadence.SLOT_ZERO_ORB_S);
  assert.ok(fold < before && after < fold && Math.abs((fold - before) - (after - fold)) < 0.0001);
  f.flights[0].land.resolve('completed');
  await drainedPromise; assert.deepEqual(f.progress, [19]);
});

test('takeoff releases the slot immediately, then a late pickup credits the original order exactly once', async () => {
  const f = fixture(), morph = defer(), origin = { x: 67, y: 321, z: 0 }, released = [];
  f.presentation.accept([move, zero], new Map([['stack-1', morph.promise]]), (index, id) => {
    released.push([index, id]); f.presentation.accept([release]);
  });
  morph.resolve(origin);
  await tick(); assert.equal(f.flights.length, 1); assert.deepEqual(released, [[0, 'stack-1']]);
  f.presentation.accept([release, pickup, pickup]);
  await tick(); assert.deepEqual(f.progress, [], 'reuse and real pickups can precede rail arrival');
  f.flights[0].land.resolve('completed');
  await f.presentation.drain();
  assert.deepEqual(f.progress, [19]); assert.equal(f.flights.length, 1);
});

test('leaving during morph cannot spawn flight or credit the next HUD', async () => {
  const f = fixture(), morph = defer();
  f.presentation.accept([move, zero], new Map([['stack-1', morph.promise]]), () => assert.fail('disposed round cannot release'));
  f.presentation.dispose();
  morph.resolve({ x: 71, y: 0, z: 0 });
  await f.presentation.drain(); assert.deepEqual(f.flights, []); assert.deepEqual(f.progress, []);
});
