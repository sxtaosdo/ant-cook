import assert from 'node:assert/strict';
import test from 'node:test';
import { boardRoute, smoothBoardRoute, transportWaypoints, type BoardRoutePoint } from '../../../assets/Colony/scripts/application/boardRoute';

test('all small obstacle boards choose minimum distance then minimum turns', () => {
  const bounds = { minRow: 0, maxRow: 2, minColumn: 0, maxColumn: 2 };
  const start = { row: 3, column: 1 }, target = { row: 0, column: 1 };
  const candidates = Array.from({ length: 9 }, (_, id) => `${Math.floor(id / 3)}:${id % 3}`).filter(key => key !== '0:1');
  const directions = [[-1, 0], [0, -1], [0, 1], [1, 0]];
  for (let mask = 0; mask < 256; mask += 1) {
    const occupied = new Set(candidates.filter((_, bit) => mask & (1 << bit)));
    // Independent direction-state search compares the lexicographic cost.
    const queue = [{ row: start.row, column: start.column, direction: -1, distance: 0, turns: 0 }];
    const visited = new Set<string>();
    let expected: { distance: number; turns: number } | undefined;
    while (queue.length) {
      queue.sort((a, b) => a.distance - b.distance || a.turns - b.turns);
      const current = queue.shift()!;
      const key = `${current.row}:${current.column}:${current.direction}`;
      if (visited.has(key)) continue;
      visited.add(key);
      if (current.row === target.row && current.column === target.column) { expected = current; break; }
      directions.forEach(([dr, dc], direction) => {
        const row = current.row + dr!, column = current.column + dc!;
        if (row < -1 || row > 3 || column < -1 || column > 3 || occupied.has(`${row}:${column}`)) return;
        queue.push({ row, column, direction, distance: current.distance + 1, turns: current.turns + (current.direction < 0 || current.direction === direction ? 0 : 1) });
      });
    }
    const route = boardRoute(start, target, bounds, occupied);
    if (!expected) { assert.deepEqual(route, []); continue; }
    assert.deepEqual(route[0], start);
    assert.deepEqual(route.at(-1), target);
    assert.equal(route.length - 1, expected.distance, `distance: ${mask}`);
    let turns = 0, previous = '';
    route.slice(1).forEach((point, i) => {
      const last = route[i]!;
      const direction = `${point.row - last.row}:${point.column - last.column}`;
      assert.equal(Math.abs(point.row - last.row) + Math.abs(point.column - last.column), 1);
      assert.equal(occupied.has(`${point.row}:${point.column}`), false);
      if (previous && previous !== direction) turns += 1;
      previous = direction;
    });
    assert.equal(turns, expected.turns, `turns: ${mask}`);
  }
});

test('sealed targets do not produce a route through occupied cells', () => {
  for (const find of [boardRoute, smoothBoardRoute]) {
    assert.deepEqual(find({ row: 3, column: 1 }, { row: 1, column: 1 }, { minRow: 0, maxRow: 2, minColumn: 0, maxColumn: 2 }, new Set(['0:1', '1:0', '1:2', '2:1'])), []);
  }
});

test('the ant can trade two steps to remove a corner without crossing occupied cargo', () => {
  const bounds = { minRow: 0, maxRow: 5, minColumn: 0, maxColumn: 5 };
  const start = { row: 6, column: 2 }, target = { row: 1, column: 4 };
  const occupied = new Set(['0:0', '0:1', '1:1', '1:2', '1:4', '1:5', '2:1', '2:2', '2:4', '3:4', '4:1', '4:2', '5:3', '5:4']);
  const straightened = smoothBoardRoute(start, target, bounds, occupied);
  const shortest = boardRoute(start, target, bounds, occupied);
  const corners = (route: BoardRoutePoint[]) => transportWaypoints(route, Infinity, false).length - 2;
  assert.equal(corners(shortest), 4);
  assert.equal(corners(straightened), 3);
  assert.equal(straightened.length, shortest.length + 2);
  assert.deepEqual(straightened[0], start);
  assert.deepEqual(straightened.at(-1), target);
  straightened.slice(1).forEach((point, index) => {
    const last = straightened[index]!;
    assert.equal(Math.abs(point.row - last.row) + Math.abs(point.column - last.column), 1);
    if (index + 2 < straightened.length) assert.ok(!occupied.has(`${point.row}:${point.column}`));
  });
});

test('returning after pickup uses a new opening and stops at the first outside point', () => {
  const bounds = { minRow: 0, maxRow: 4, minColumn: 0, maxColumn: 4 };
  const cell = { row: 2, column: 2 };
  const occupied = new Set(['2:2', '3:2', '1:2', '2:3', '3:1']);
  const outbound = smoothBoardRoute({ row: 5, column: 0 }, cell, bounds, occupied);
  assert.ok(outbound.length > 1);
  occupied.delete('2:2'); occupied.delete('3:2');
  const inbound = smoothBoardRoute(cell, { row: 5, column: 2 }, bounds, occupied);
  assert.deepEqual(transportWaypoints(inbound, 4, true), [cell, { row: 5, column: 2 }]);
  assert.notDeepEqual(inbound.at(-1), outbound[0]);
  const margin = [{ row: 5, column: 0 }, { row: 5, column: 1 }, { row: 5, column: 2 }];
  assert.deepEqual(transportWaypoints([...margin, cell], 4, false), [margin[2], cell]);
  assert.deepEqual(transportWaypoints([cell, ...margin.toReversed()], 4, true), [cell, margin[2]]);
});
