import { readFileSync } from 'node:fs';
import { installAntParameters, parseAntParameters } from '../../../assets/Colony/scripts/application/antParameters.ts';

export function readPackagedParameters() {
  return JSON.parse(readFileSync(new URL('../../../assets/Colony/config/game-parameters.json', import.meta.url), 'utf8'));
}
installAntParameters(parseAntParameters(readPackagedParameters()));
