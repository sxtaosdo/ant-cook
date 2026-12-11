export type BoardRoutePoint = { row: number; column: number };
export type BoardBounds = { minRow: number; maxRow: number; minColumn: number; maxColumn: number };

/** 最短距离优先；在最短路径中选择转弯最少的一条。 */
export function boardRoute(start: BoardRoutePoint, target: BoardRoutePoint, bounds: BoardBounds, occupied: ReadonlySet<string>): BoardRoutePoint[] {
  const top = bounds.minRow - 1, left = bounds.minColumn - 1;
  const width = bounds.maxColumn - left + 2, height = bounds.maxRow - top + 2;
  const index = (point: BoardRoutePoint) => (point.row - top) * width + point.column - left;
  const point = (id: number): BoardRoutePoint => ({ row: top + Math.floor(id / width), column: left + id % width });
  const origin = index(start), destination = index(target), size = width * height;
  const distance = new Int32Array(size).fill(-1);
  const turns = new Int32Array(size * 4).fill(0x7fffffff);
  const previous = new Int32Array(size * 4).fill(-1);
  const queue = [origin];
  distance[origin] = 0;
  const directions = [[-1, 0], [0, -1], [0, 1], [1, 0]] as const;
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head]!;
    if (current === destination) break;
    const position = point(current);
    for (let direction = 0; direction < 4; direction += 1) {
      const delta = directions[direction]!;
      const next = { row: position.row + delta[0], column: position.column + delta[1] };
      if (next.row < top || next.row >= top + height || next.column < left || next.column >= left + width) continue;
      const id = index(next);
      if (id !== destination && occupied.has(`${next.row}:${next.column}`)) continue;
      if (distance[id] === -1) { distance[id] = distance[current]! + 1; queue.push(id); }
      if (distance[id] !== distance[current]! + 1) continue;
      const state = id * 4 + direction;
      if (current === origin) { turns[state] = 0; previous[state] = -1; continue; }
      for (let incoming = 0; incoming < 4; incoming += 1) {
        const parent = current * 4 + incoming;
        const cost = turns[parent]! + (incoming === direction ? 0 : 1);
        if (cost < turns[state]!) { turns[state] = cost; previous[state] = parent; }
      }
    }
  }
  if (distance[destination] === -1) return [];
  if (origin === destination) return [{ ...start }];
  let state = destination * 4;
  for (let direction = 1; direction < 4; direction += 1) {
    if (turns[destination * 4 + direction]! < turns[state]!) state = destination * 4 + direction;
  }
  const route: BoardRoutePoint[] = [];
  while (state >= 0) { route.push(point(Math.floor(state / 4))); state = previous[state]!; }
  route.push({ ...start });
  return route.reverse();
}

const STEPS = [[-1, 0], [0, -1], [0, 1], [1, 0]] as const;
const TURN_COST = 3;

/** Ants may walk a little farther to avoid a zigzag. Search with direction as part of the state. */
export function smoothBoardRoute(start: BoardRoutePoint, target: BoardRoutePoint, bounds: BoardBounds, occupied: ReadonlySet<string>): BoardRoutePoint[] {
  const top = bounds.minRow - 1, left = bounds.minColumn - 1;
  const width = bounds.maxColumn - left + 2, height = bounds.maxRow - top + 2;
  const index = ({ row, column }: BoardRoutePoint) => (row - top) * width + column - left;
  const point = (id: number): BoardRoutePoint => ({ row: top + Math.floor(id / width), column: left + id % width });
  const origin = index(start), destination = index(target), sentinel = width * height * 4;
  const heuristic = (row: number, column: number): number => Math.abs(row - target.row) + Math.abs(column - target.column);
  const best = new Int32Array(sentinel + 1).fill(0x7fffffff);
  const parent = new Int32Array(sentinel).fill(sentinel);
  // The same cell can be considered from all four headings. Check occupancy at
  // most once per cell in this search; do not hold the result across pickups.
  const occupiedCell = new Uint8Array(width * height); // unknown / empty / cargo
  // Manhattan distance is consistent, so integer priorities can be scanned in order.
  const queue: { state: number; score: number }[][] = [];
  let lowest = heuristic(start.row, start.column);
  queue[lowest] = [{ state: sentinel, score: 0 }];
  best[sentinel] = 0;
  for (; lowest < queue.length; lowest++) {
    const bucket = queue[lowest];
    if (!bucket) continue;
    for (const entry of bucket) {
      const { state, score } = entry;
      if (score !== best[state]) continue;
      const id = state === sentinel ? origin : Math.floor(state / 4);
      if (id === destination) {
        const route: BoardRoutePoint[] = [];
        for (let s = state; s !== sentinel; s = parent[s]!) route.push(point(Math.floor(s / 4)));
        route.push({ ...start });
        return route.reverse();
      }
      const row = top + Math.floor(id / width), column = left + id % width;
      for (let direction = 0; direction < STEPS.length; direction++) {
        const [dr, dc] = STEPS[direction]!;
        const r = row + dr, c = column + dc;
        if (r < top || r >= top + height || c < left || c >= left + width) continue;
        const nextId = id + dr * width + dc;
        if (nextId !== destination) {
          if (!occupiedCell[nextId]) occupiedCell[nextId] = occupied.has(`${r}:${c}`) ? 2 : 1;
          if (occupiedCell[nextId] === 2) continue;
        }
        const nextState = nextId * 4 + direction;
        const nextScore = score + 1 + (state === sentinel || state % 4 === direction ? 0 : TURN_COST);
        if (nextScore >= best[nextState]!) continue;
        best[nextState] = nextScore;
        parent[nextState] = state;
        (queue[nextScore + heuristic(r, c)] ??= []).push({ state: nextState, score: nextScore });
      }
    }
  }
  return [];
}

/** Grid waypoints between the board and slot/dock. `maxRow` is the rendered board's last row. */
export function transportWaypoints(route: readonly BoardRoutePoint[], maxRow: number, returning: boolean): readonly BoardRoutePoint[] {
  let from = 0, to = route.length;
  let returnExit = -1;
  if (returning) {
    // Both a return search and the reversed outbound fallback end on the model's
    // empty margin row. A fixed-grid board can render more empty rows below it.
    const marginRow = route.at(-1)?.row;
    returnExit = route.findIndex(point => point.row === marginRow);
    if (returnExit >= 0) to = returnExit + 1;
  } else {
    while (from + 1 < to && route[from]!.row > maxRow && route[from + 1]!.row > maxRow) from++;
  }
  const leg = route.slice(from, to);
  const waypoints = leg.filter((point, i) => {
    if (i === 0 || i === leg.length - 1) return true;
    const a = leg[i - 1]!, b = leg[i + 1]!;
    return point.row - a.row !== b.row - point.row || point.column - a.column !== b.column - point.column;
  });
  if (returnExit > 0) {
    const last = waypoints.length - 1, portal = waypoints[last]!;
    // Extend the last downward segment, not the discarded sideways tail.
    if (portal.row <= maxRow) waypoints[last] = { row: maxRow + 1, column: portal.column };
  }
  return waypoints;
}
