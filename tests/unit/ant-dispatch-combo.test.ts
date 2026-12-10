import assert from 'node:assert/strict';
import test from 'node:test';
import { DispatchComboManager } from '../../assets/Colony/scripts/application/dispatchCombo';

function dispatch(combo: DispatchComboManager, from: number, through: number, existing: 1 | 2 | 3 = 1): void {
  for (let i = from; i <= through; ++i) combo.recordDispatch(`cell-${i}`, existing);
}

test('only unique actual worker launches count; the 50th starts the default eight-second rush', () => {
  const combo = new DispatchComboManager();
  dispatch(combo, 1, 49);
  combo.recordDispatch('cell-2', 1);
  combo.recordDispatch('', 1);
  assert.equal(combo.snapshot().count, 49);
  assert.equal(combo.active, false);
  dispatch(combo, 50, 55);
  assert.deepEqual(combo.snapshot(), { count: 55, target: 110, milestone: 50, continuityMs: 2500, windowMs: 2500, durationMs: 8000, remainingMs: 8000, awards: 1 });
});

test('valid launches inside the window keep the streak; duplicates do not refresh it', () => {
  const combo = new DispatchComboManager(); dispatch(combo, 1, 47);
  combo.advance(2499);
  assert.equal(combo.snapshot().count, 47);
  dispatch(combo, 48, 48);
  combo.advance(2000); combo.recordDispatch('cell-48', 1); combo.advance(500);
  assert.equal(combo.snapshot().count, 0);
  assert.equal(combo.snapshot().continuityMs, 0);
  assert.equal(combo.recordDispatch('cell-48', 1), false, 'dedup survives streak breaks');
  dispatch(combo, 49, 52);
  assert.equal(combo.snapshot().count, 4);
  assert.equal(combo.active, false);
});

test('earned rush survives a broken streak through its fixed duration; a new streak starts at 50', () => {
  const combo = new DispatchComboManager(6000); dispatch(combo, 1, 110);
  combo.advance(2500);
  assert.equal(combo.snapshot().count, 0);
  assert.equal(combo.snapshot().target, 50);
  assert.equal(combo.snapshot().remainingMs, 3500);
  combo.advance(3499); assert.equal(combo.active, true);
  combo.advance(1); assert.equal(combo.active, false);
  dispatch(combo, 111, 159);
  assert.equal(combo.recordDispatch('cell-160', 1), true);
  assert.equal(combo.snapshot().count, 50);
  assert.equal(combo.snapshot().remainingMs, 6000);
});

test('50, then 60 more, then 70 more, then 80 more refresh one rush without stacking', () => {
  const combo = new DispatchComboManager(), seen = [];
  for (let i = 1; i <= 300; i++) {
    combo.advance(60);
    const crossed = combo.recordDispatch(`cell-${i}`, 1);
    if (crossed) { seen.push(i); assert.equal(combo.snapshot().remainingMs, 8000); }
  }
  assert.deepEqual(seen, [50, 110, 180, 260]);
  assert.equal(combo.snapshot().target, 350);
});

test('crossing a milestone in an existing speed mode is visible, advances the threshold, and is never deferred', () => {
  for (const existing of [2, 3] as const) {
    const combo = new DispatchComboManager();
    dispatch(combo, 1, 49);
    assert.equal(combo.recordDispatch('cell-50', existing), true);
    assert.equal(combo.snapshot().milestone, 50);
    dispatch(combo, 51, 109);
    assert.equal(combo.snapshot().count, 109);
    assert.equal(combo.active, false);
    dispatch(combo, 110, 110);
    assert.equal(combo.active, true);
  }
});

test('the sound ladder only counts actual awards and resets on the first true streak break', () => {
  const combo = new DispatchComboManager(); dispatch(combo, 1, 50);
  assert.equal(combo.snapshot().awards, 1);
  dispatch(combo, 51, 110, 2); assert.equal(combo.snapshot().awards, 1);
  dispatch(combo, 111, 180); assert.equal(combo.snapshot().awards, 2);
  dispatch(combo, 181, 260); assert.equal(combo.snapshot().awards, 3);
  combo.advance(2500); assert.equal(combo.snapshot().awards ?? 0, 0); assert.ok(combo.active);
  dispatch(combo, 261, 310); assert.equal(combo.snapshot().awards, 1);
});

test('takeover ends only the current rush, while failure clears and fences the whole attempt', () => {
  const combo = new DispatchComboManager();
  dispatch(combo, 1, 50); combo.endRush(); dispatch(combo, 51, 109);
  assert.equal(combo.active, false);
  dispatch(combo, 110, 110); assert.equal(combo.active, true);
  combo.fail();
  assert.equal(combo.active, false);
  assert.equal(combo.snapshot().count, 0);
  dispatch(combo, 111, 210);
  assert.equal(combo.snapshot().count, 0);
  const retry = new DispatchComboManager();
  assert.equal(retry.snapshot().count, 0);
  dispatch(retry, 1, 50);
  assert.equal(retry.active, true);
});
