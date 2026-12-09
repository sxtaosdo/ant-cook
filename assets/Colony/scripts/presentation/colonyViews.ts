/** Colony 预加载音效名。 */
export const RUSH_TONE_NAMES = ['rush-step-1', 'rush-step-2', 'rush-step-3', 'rush-step-4', 'rush-step-5', 'rush-step-6'] as const;
export const RUSH_VOICE_NAMES = ['rush-great', 'rush-amazing', 'rush-incredible', 'rush-unbelievable'] as const;
export type RushSoundName = typeof RUSH_TONE_NAMES[number] | typeof RUSH_VOICE_NAMES[number];
export const HARD_SOUND_NAMES = ['hard-alert', 'hard-chatter', 'hard-reel', 'hard-result'] as const;
export type HardSoundName = typeof HARD_SOUND_NAMES[number];
export type ColonySoundName = RushSoundName | HardSoundName | 'click' | 'victory-sequence' | 'fail' | 'pickup' | 'speed-start' | 'slot-clear' | 'collection-catch' | 'collection-lift' | 'collection-flight' | 'wallet-change' | 'receipt-coin-shower';
