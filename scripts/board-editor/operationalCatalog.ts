import { MAIN_SUPPLY_LEVELS, type DevelopmentLevelCatalog } from '../../assets/Colony/scripts/application/levelCatalog';
import { OPERATIONAL_THEME_DATA } from './operationalThemeData';

/** Authoring/test baseline compiled from CSV; the game consumes validated theme JSON. */
export function createOperationalCatalog(): DevelopmentLevelCatalog {
  return { levels: OPERATIONAL_THEME_DATA.levels.map(level => MAIN_SUPPLY_LEVELS.some(id => id === level.level)
    ? { ...level, initialSlots: 6 as const } : level) };
}
