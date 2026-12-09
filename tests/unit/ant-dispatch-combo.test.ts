import assert from 'node:assert/strict';
import test from 'node:test';
import { DispatchComboManager } from '../../assets/Colony/scripts/application/dispatchCombo';

function dispatch(combo: DispatchComboManager, from: number, through: number, existing: 1 | 2 | 3 = 1): void {
  for (let i = from; i <= through; ++i) combo.recordDispatch(`cell-${i}`, existing);
}

test('only unique actual worker launches count; the hundredth starts an automatic eight-second rush', () => {
  const combo = new DispatchComboManager();
  dispatch(combo, 1, 99);
  combo.recordDispatch('cell-2', 1);
  combo.recordDispatch('', 1);
  assert.equal(combo.snapshot().count, 99);
  assert.equal(combo.active, false);
  dispatch(combo, 100, 105);
  assert.deepEqual(combo.snapshot(), { count: 105, target: 100, continuityMs: 2500, windowMs: 2500, durationMs: 8000, remainingMs: 8000, awards: 1 });
});

test('valid launches inside the window keep the streak; duplicates do not refresh it', () => {
  const combo = new DispatchComboManager(); dispatch(combo, 1, 97);
  combo.advance(2499);
  assert.equal(combo.snapshot().count, 97);
  dispatch(combo, 98, 98);
  combo.advance(2000);
  combo.recordDispatch('cell-98', 1);
  combo.advance(500);
  assert.equal(combo.snapshot().count, 0);
  assert.equal(combo.snapshot().continuityMs, 0);
  assert.equal(combo.recordDispatch('cell-98', 1), false, 'dedup survives streak breaks');
  dispatch(combo, 99, 102);
  assert.equal(combo.snapshot().count, 4);
  assert.equal(combo.active, false);
});

test('earned rush survives a broken streak only through its fixed eight seconds, then a new streak can earn it', () => {
  const combo = new DispatchComboManager(); dispatch(combo, 1, 100);
  combo.advance(2500);
  assert.equal(combo.snapshot().count, 0);
  assert.equal(combo.snapshot().remainingMs, 5500);
  combo.advance(5499);
  assert.equal(combo.active, true);
  combo.advance(1);
  assert.equal(combo.active, false);
  dispatch(combo, 101, 199);
  assert.equal(combo.recordDispatch('cell-200', 1), true);
  assert.equal(combo.snapshot().count, 100);
});

test('a continuous 200 and 300 refresh the rush to 8 seconds without stacking', () => {
  const combo = new DispatchComboManager(); dispatch(combo, 1, 100);
  for (let i = 101; i <= 300; i++) {
    combo.advance(60);
    const crossed = combo.recordDispatch(`cell-${i}`, 1);
    assert.equal(crossed, i % 100 === 0);
    if (crossed) assert.equal(combo.snapshot().remainingMs, 8000);
  }
  assert.equal(combo.snapshot().count, 300);
});

test('crossing 100 during either existing speed mode is visible but never deferred', () => {
  for (const existing of [2, 3] as const) {
    const combo = new DispatchComboManager();
    dispatch(combo, 1, 99);
    assert.equal(combo.recordDispatch('cell-100', existing), true);
    dispatch(combo, 101, 199);
    assert.equal(combo.snapshot().count, 199);
    assert.equal(combo.active, false);
    dispatch(combo, 200, 200);
    assert.equal(combo.active, true);
  }
});

test('the sound ladder counts only actual awards and resets on the first true streak break', () => {
  const combo = new DispatchComboManager(); dispatch(combo, 1, 100);
  assert.equal(combo.snapshot().awards, 1);
  dispatch(combo, 101, 200, 2); assert.equal(combo.snapshot().awards, 1);
  dispatch(combo, 201, 300); assert.equal(combo.snapshot().awards, 2);
  dispatch(combo, 301, 400); assert.equal(combo.snapshot().awards, 3);
  combo.advance(2500); assert.equal(combo.snapshot().awards ?? 0, 0); assert.ok(combo.active);
  dispatch(combo, 401, 500); assert.equal(combo.snapshot().awards, 1);
});

test('takeover ends only the current rush, while failure clears and fences the whole attempt', () => {
  const combo = new DispatchComboManager();
  dispatch(combo, 1, 100); combo.endRush(); dispatch(combo, 101, 199);
  assert.equal(combo.active, false);
  dispatch(combo, 200, 200); assert.equal(combo.active, true);
  combo.fail();
  assert.equal(combo.active, false);
  assert.equal(combo.snapshot().count, 0);
  dispatch(combo, 201, 300);
  assert.equal(combo.snapshot().count, 0);
  const retry = new DispatchComboManager();
  assert.equal(retry.snapshot().count, 0);
  dispatch(retry, 1, 100);
  assert.equal(retry.active, true);
});
