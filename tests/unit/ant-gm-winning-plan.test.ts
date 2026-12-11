import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChallengePool } from '../../assets/Colony/scripts/application/operationalLevels';
import { createOperationalCatalog } from '../../scripts/board-editor/operationalCatalog';
import { ColonyFlowModel } from '../../assets/Colony/scripts/gameModel';
import { findGmWinningPlan, GM_ATTEMPT_MS, nextGmLaunch } from '../../assets/Colony/scripts/testing/gmWinningPlan';

test('GM finds complete tool-free plans for the 60 main and 30 challenge boards without changing the input board', async () => {
  assert.ok(GM_ATTEMPT_MS < 500);
  for (const [catalog, main] of [[createOperationalCatalog(), true], [createChallengePool(), false]] as const) {
    for (const { level } of catalog.levels) {
      const model = new ColonyFlowModel(catalog, 'animation');
      model.reset(level);
      const before = model.snapshot();
      const result = await findGmWinningPlan(model, () => true);
      assert.ok(result.kind === 'solved' && result.plan.length, `${main ? 'main' : 'challenge'} ${level}`);
      const { plan } = result;
      assert.deepEqual(model.snapshot(), before);
      let fork = model;
      for (const step of plan) {
        assert.equal(fork.planningKey(), step.before);
        assert.equal(fork.feedback(step.stackId).selection?.reason ?? null, null);
        fork = fork.projectSettledSelection(step.stackId);
        assert.equal(fork.planningKey(), step.after);
      }
      assert.equal(fork.planningResult, 'SUCCESS');
      assert.deepEqual(fork.usedToolList(), []);
    }
  }
});

test('departing the round cancels the long search, while safe short lookahead fills an open slot during pickups', async () => {
  const model = new ColonyFlowModel(createOperationalCatalog(), 'animation');
  model.reset(1);
  const key = model.planningKey();
  assert.equal((await findGmWinningPlan(model, () => false)).kind, 'cancelled');
  assert.equal(model.planningKey(), key);
  const first = await findGmWinningPlan(model, () => true);
  assert.equal(first.kind, 'solved');
  model.selectStack(first.plan[0]!.stackId);
  model.dispatchReady();
  assert.equal(model.selectionWaveSettled, false);
  assert.equal((await findGmWinningPlan(model, () => true)).kind, 'cancelled');
  const before = model.snapshot();
  assert.ok(nextGmLaunch(model, first.plan.slice(1), () => true));
  assert.equal(nextGmLaunch(model, first.plan.slice(1), () => false), null);
  assert.deepEqual(model.snapshot(), before, 'speculative pickup and queue changes remain in the fork');
});

test('level 33 streams safe moves into free slots and finishes with no tool use', async () => {
  const model = new ColonyFlowModel(createOperationalCatalog(), 'animation');
  model.reset(33);
  const initial = await findGmWinningPlan(model, () => true);
  assert.equal(initial.kind, 'solved');
  let plan = initial.plan, overlapping = 0;
  let pickups: string[] = [];
  for (let tick = 0; model.planningResult === 'PLAYING' && tick < 1800; tick++) {
    if (tick % 3 === 0) {
      let next = nextGmLaunch(model, plan, () => true);
      if (!next && model.selectionWaveSettled) {
        const replanned = await findGmWinningPlan(model, () => true);
        assert.equal(replanned.kind, 'solved');
        plan = replanned.plan;
        next = nextGmLaunch(model, plan, () => true);
        assert.ok(next);
      }
      if (next) {
        if (!model.selectionWaveSettled) overlapping++;
        model.selectStack(next.stackId);
        plan = next.rest;
      }
    }
    const landed = tick % 2 ? pickups.shift() : pickups.pop();
    if (landed) model.completeTransport(landed);
    for (const move of model.dispatchReady().flat()) if (move.phase === 'MOVE') pickups.push(move.cellId!);
    if (tick % 2 === 1 && model.hasSettlingSlots) {
      model.snapshot().slots.forEach((slot, i) => { if (slot?.remaining === 0) model.finishSlotExit(i, slot.stackId); });
    }
  }
  assert.equal(model.planningResult, 'SUCCESS');
  assert.ok(overlapping >= 6);
  assert.deepEqual(model.usedToolList(), []);
});
