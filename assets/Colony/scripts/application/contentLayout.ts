import { PRESENTATION_THEMES, type ThemeId } from './levelCatalog';

const ORIGINAL_ART = 'assets/Colony/art/toy-market/';
export const SHARED_HANDOFF_ART = Object.freeze({
  harbor: `${ORIGINAL_ART}shared/harbor-street.png`,
  greenhouse: `${ORIGINAL_ART}shared/greenhouse-street.png`,
  orchard: `${ORIGINAL_ART}shared/orchard-street.png`,
});
const SHARED_STREETS = new Map<ThemeId, string>([
  ['tropical-fruit', SHARED_HANDOFF_ART.harbor], ['tropical-vegetable', SHARED_HANDOFF_ART.greenhouse], ['orchard-fruit', SHARED_HANDOFF_ART.orchard],
]);
const PRODUCE: Record<ThemeId, readonly string[]> = {
  'tropical-fruit': ['mango', 'pineapple', 'banana', 'coconut', 'restaurant-papaya', 'restaurant-dragon-fruit', 'restaurant-mangosteen', 'restaurant-guava'],
  'tropical-vegetable': ['okra', 'eggplant', 'pepper', 'corn', 'luffa', 'bitter-melon', 'zucchini', 'cherry-tomato'],
  'orchard-fruit': ['apple', 'pear', 'peach', 'grape', 'plum', 'cherry', 'persimmon', 'fig'],
  'root-vegetable': ['carrot', 'potato', 'radish', 'beet', 'sweet-potato', 'taro', 'lotus-root', 'onion'],
  'leafy-vegetable': ['lettuce', 'spinach', 'bok-choy', 'cabbage', 'purple-cabbage', 'sword-lettuce', 'chives', 'celery'],
};

export const themeBundleRoot = (id: ThemeId): string => `assets/AntContent/themes/${id}`;
export const themeLevelPath = (id: ThemeId): string => `${themeBundleRoot(id)}/config/levels.json`;

/** Keep the old JSON/CSV asset keys valid while Creator packages each file under its owner. */
export function contentSourcePath(path: string): string {
  if (!path.startsWith(ORIGINAL_ART)) return path;
  const art = path.slice(ORIGINAL_ART.length);
  for (const theme of PRESENTATION_THEMES) {
    const scenery = `themes/${theme}/`;
    const shared = SHARED_STREETS.get(theme);
    if (shared && art === `${scenery}collection/stall-street.png`) return shared;
    if (art.startsWith(scenery)) return `${themeBundleRoot(theme)}/art/scenery/${art.slice(scenery.length)}`;
    if (art === `ui/r03/rail-${theme}.png`) return `${themeBundleRoot(theme)}/art/rail.png`;
    if (art.startsWith('items/')) {
      const file = art.slice(6);
      if (PRODUCE[theme].some(id => file === `${id}-256.png` || file === `${id}-board.png`))
        return `${themeBundleRoot(theme)}/art/items/${file}`;
    }
  }
  return path;
}
