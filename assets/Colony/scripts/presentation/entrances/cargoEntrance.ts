import type { Node } from 'cc';
import type { BoardGeometry } from '../boardGeometry';

export interface CargoEntranceContext {
  cells: Iterable<Node>;
  geometry: BoardGeometry;
  boardRoot: Node;
  slotRoot: Node;
  current(): boolean;
}
export interface CargoEntranceRun { done: Promise<void>; cancel(): void }
export interface CargoEntrance { start(context: CargoEntranceContext): CargoEntranceRun }
