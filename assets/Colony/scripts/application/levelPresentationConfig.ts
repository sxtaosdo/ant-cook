export { DELIVERY_KINDS, DEFAULT_RAIL_LOOK, PRESENTATION_THEMES, resolveLevelPresentation } from './levelCatalog';
export type { DeliveryKind, EntranceMode, LevelPresentationConfig, LevelPresentationOptions, RailLook, ThemeId, TransportMode } from './levelCatalog';
import type { LevelPresentationOptions } from './levelCatalog';

const ROOT = 'assets/Colony/art/toy-market';
export const presentationBackgroundPath = (choice: NonNullable<LevelPresentationOptions['gameBackground']>): string => choice === 'night-market'
  ? `${ROOT}/ui/r04/gameplay/scene-bg-750x1667.png` : `${ROOT}/themes/${choice}/far.png`;
export const presentationStallPath = (choice: NonNullable<LevelPresentationOptions['stallArt']>): string => choice === 'fruit-booth'
  ? `${ROOT}/themes/tropical-fruit/collection/stall-board.png` : `${ROOT}/collection/stall-board.png`;
