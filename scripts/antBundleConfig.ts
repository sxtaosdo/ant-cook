import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { themeLevelPath } from '../assets/Colony/scripts/application/contentLayout.ts';
import { PRESENTATION_THEMES } from '../assets/Colony/scripts/application/levelCatalog.ts';
import { LEVEL_INDEX_PATH, RuntimeLevelCatalog } from '../assets/Colony/scripts/application/runtimeLevelCatalog.ts';
import type { AntParameters } from '../assets/Colony/scripts/application/antParameters.ts';

export const ANT_PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (root: string, path: string) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));
const ORDERS = new Map([[1, 'harbor'], [14, 'greenhouse'], [19, 'night-market']]);

/** Reassemble the established candidate schema for CLI tools without shipping a second board catalog. */
export function readAntMainDocument(root = ANT_PROJECT_ROOT) {
  const index = read(root, LEVEL_INDEX_PATH);
  let catalog = RuntimeLevelCatalog.parseIndex(index);
  const levels = [];
  for (const id of PRESENTATION_THEMES) {
    const shard = read(root, themeLevelPath(id));
    catalog = RuntimeLevelCatalog.appendTheme(catalog, shard, id);
    levels.push(...shard.levels);
  }
  const presentation = catalog.presentation!;
  const custom = [presentation.themes, presentation.levels, presentation.rail].some(entry => Object.keys(entry).length > 0);
  return { schema: 'food-hunt-development-level-catalog-v1', levels, ...(custom ? { presentation } : {}) };
}

export function readAntOrderDocument(orders: AntParameters['activities']['orders']['entries'], root = ANT_PROJECT_ROOT) {
  const boards: Record<string, unknown> = {};
  for (const order of orders) {
    const path = `assets/AntContent/events/weekend-orders/orders/${ORDERS.get(order.level)}/config/board.json`;
    const shard = read(root, path);
    RuntimeLevelCatalog.parseActivityBoards(shard, [order]);
    boards[order.boardId] = shard.boards[order.boardId];
  }
  return { schema: 'ant-activity-boards-v1', boards };
}
