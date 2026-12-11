import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAntParameters } from '../assets/Colony/scripts/application/antParameters.ts';
import { RuntimeLevelCatalog } from '../assets/Colony/scripts/application/runtimeLevelCatalog.ts';
import { readLevelDifficulty } from '../assets/Colony/scripts/application/levelDifficulty.ts';

const args = process.argv.slice(2);
if (args.length > 1) throw new Error('Usage: npm run config:validate -- [candidate-directory]');
const dir = args[0] ?? fileURLToPath(new URL('../assets/Colony/config/', import.meta.url));
const read = name => JSON.parse(readFileSync(resolve(dir, name), 'utf8'));
const parameters = parseAntParameters(read('game-parameters.json'));
const main = RuntimeLevelCatalog.parse(read('runtime-levels.json'));
const boards = RuntimeLevelCatalog.parseActivityBoards(read('activity-boards.json'), parameters.activities.orders.entries);
readLevelDifficulty(read('level-difficulty.json'));
console.log(`Ant JSON OK: ${main.levels.length} main levels, ${boards.size} independent orders, ${parameters.queens.length} queens.`);
