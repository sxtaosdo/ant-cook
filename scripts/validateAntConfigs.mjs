import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAntParameters } from '../assets/Colony/scripts/application/antParameters.ts';
import { RuntimeLevelCatalog } from '../assets/Colony/scripts/application/runtimeLevelCatalog.ts';
import { readLevelDifficulty } from '../assets/Colony/scripts/application/levelDifficulty.ts';
import { readAntMainDocument, readAntOrderDocument } from './antBundleConfig.ts';
import { PRESENTATION_THEMES } from '../assets/Colony/scripts/application/levelCatalog.ts';

const args = process.argv.slice(2);
if (args.length > 1) throw new Error('Usage: npm run config:validate -- [candidate-directory]');
const dir = args[0] ?? fileURLToPath(new URL('../assets/Colony/config/', import.meta.url));
const read = name => JSON.parse(readFileSync(resolve(dir, name), 'utf8'));
const parameters = parseAntParameters(read('game-parameters.json'));
const source = args[0] ? read('runtime-levels.json') : readAntMainDocument();
const main = RuntimeLevelCatalog.parse(source);
if (args[0]) {
  // Validate immutable identity and the same 12-board slices that the client will consume.
  let catalog = RuntimeLevelCatalog.parseIndex({ schema: 'ant-level-index-v1', rail: main.presentation?.rail });
  for (const [i, themeId] of PRESENTATION_THEMES.entries()) {
    const levels = source.levels.slice(i * 12, (i + 1) * 12);
    catalog = RuntimeLevelCatalog.appendTheme(catalog, { schema: 'ant-theme-levels-v1', themeId, levels,
      presentation: { theme: main.presentation?.themes[themeId], levels: Object.fromEntries(levels.flatMap(({ level }) => main.presentation?.levels[level] === undefined ? [] : [[level, main.presentation.levels[level]]])) } }, themeId);
  }
}
const orders = parameters.activities.orders.entries;
const boards = RuntimeLevelCatalog.parseActivityBoards(args[0] ? read('activity-boards.json') : readAntOrderDocument(orders), orders);
readLevelDifficulty(read('level-difficulty.json'));
console.log(`Ant JSON OK: ${main.levels.length} main levels, ${boards.size} independent orders, ${parameters.queens.length} queens.`);
