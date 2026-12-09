/** Colony 预加载音效名。 */
export const RUSH_TONE_NAMES = ['rush-step-1', 'rush-step-2', 'rush-step-3', 'rush-step-4', 'rush-step-5', 'rush-step-6'] as const;
export const RUSH_VOICE_NAMES = ['rush-great', 'rush-amazing', 'rush-incredible', 'rush-unbelievable'] as const;
export type RushSoundName = typeof RUSH_TONE_NAMES[number] | typeof RUSH_VOICE_NAMES[number];
export const HARD_VOICE_NAMES = ['hard-warning', 'hard-queen'] as const;
export type HardVoiceName = typeof HARD_VOICE_NAMES[number];
export type ColonySoundName = RushSoundName | HardVoiceName | 'click' | 'victory-sequence' | 'fail' | 'pickup' | 'speed-start' | 'slot-clear' | 'collection-catch' | 'collection-lift' | 'collection-flight' | 'wallet-change' | 'receipt-coin-shower';
