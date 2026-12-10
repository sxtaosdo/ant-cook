import type { BoardCellState, StackState } from '../gameModel';

const BOARD_CENTER_Y = 90;
const BOARD_MAX_SPAN = 420;

export type BoardPosition = Readonly<{ x: number; y: number }>;

/** 棋盘几何：格子尺寸与行列到本地坐标的换算。 */
export type BoardGeometry = Readonly<{
  minRow: number;
  maxRow: number;
  minColumn: number;
  maxColumn: number;
  cellSize: number;
  cellWidth?: number;
  toPosition: (row: number, column: number) => BoardPosition;
  entryPosition: (column: number) => BoardPosition;
}>;

/** 由当前棋盘快照推导表现层几何。 */
export function deriveBoardGeometry(board: readonly Readonly<BoardCellState>[], maxSpan = BOARD_MAX_SPAN,
  fixedGrid?: Readonly<{ rows: number; columns: number; aspect: number }>,
): BoardGeometry {
  const rows = board.map((cell) => cell.row);
  const columns = board.map((cell) => cell.column);
  const minRow = fixedGrid ? 0 : Math.min(...rows);
  const maxRow = fixedGrid ? fixedGrid.rows - 1 : Math.max(...rows);
  const minColumn = fixedGrid ? 0 : Math.min(...columns);
  const maxColumn = fixedGrid ? fixedGrid.columns - 1 : Math.max(...columns);
  const span = Math.max(maxRow - minRow + 1, (maxColumn - minColumn + 1) * (fixedGrid?.aspect ?? 1));
  const cellSize = Math.min(
    span <= 5 ? 84 : span <= 7 ? 64 : 28,
    maxSpan / span,
  );
  const cellWidth = cellSize * (fixedGrid?.aspect ?? 1);
  const centerRow = (minRow + maxRow) / 2;
  const centerColumn = (minColumn + maxColumn) / 2;
  const toPosition = (row: number, column: number): BoardPosition => ({
    x: (column - centerColumn) * cellWidth,
    y: BOARD_CENTER_Y + (centerRow - row) * cellSize,
  });
  return {
    minRow,
    maxRow,
    minColumn,
    maxColumn,
    cellSize,
    ...(fixedGrid ? { cellWidth } : {}),
    toPosition,
    entryPosition: (column: number) => toPosition(maxRow + 1, column),
  };
}

const STACK_COLUMN_GAP = 102;
const STACK_ROW_GAP = 104;

/** Compute each queue head once per projection, including locked and offscreen items. */
export function stackPileHeads(stacks: readonly Readonly<StackState>[]): ReadonlyMap<number, number> {
  const heads = new Map<number, number>();
  for (const stack of stacks) if (!stack.selected) heads.set(stack.pile, Math.min(heads.get(stack.pile) ?? Infinity, stack.depth));
  return heads;
}

export function stackPilePosition(stack: Readonly<StackState>, stacks: readonly Readonly<StackState>[], heads = stackPileHeads(stacks), queueColumns: 3 | 4 | 5 = 5): BoardPosition {
  const columns = [...heads.keys()].sort((a, b) => a - b);
  const index = columns.indexOf(stack.pile);
  const row = Math.max(0, stack.depth - (heads.get(stack.pile) ?? Infinity));
  return {
    // Rank in the remaining columns is visual only; pile IDs still define the rules.
    x: index === -1 ? 0 : (index - (columns.length - 1) / 2) * STACK_COLUMN_GAP - (columns.length === 5 && queueColumns === 5 ? 1 : 0),
    y: row === 0 ? 0 : -row * STACK_ROW_GAP,
  };
}
