import type { LevelPresentationOptions, ThemeId } from './levelCatalog';
import type { QueenCart, QueenId } from './supplyCatalog';
import type { Node } from 'cc';
import type { ActivityKind, ActivityWindow } from './timedActivities';

export interface ThemeContent {
  readonly kind: 'theme';
  readonly id: ThemeId;
  readonly presentation: Readonly<LevelPresentationOptions>;
  readonly backdrop: string;
  readonly railArt: string;
  readonly levels: string;
  readonly stallLayout: (alternateArt: boolean) => { counter: number; lantern: number; sign: number };
}

export interface QueenContent {
  readonly kind: 'queen';
  readonly id: QueenId;
  readonly portraitPath: (filename: string) => string;
  readonly habitatArt: string;
  readonly decorateCart: (cart: Node, style: Exclude<QueenCart, 'wood'>) => void;
}

export interface WeekendOrderArt {
  readonly board: string;
  readonly icon: string;
  readonly entry: string;
  readonly background: string;
}

export interface WeekendOrderContent {
  readonly kind: 'event';
  readonly id: 'weekend-orders';
  readonly order: (orderLevel: number) => WeekendOrderArt | undefined;
}

export const TIMED_EVENT_BUNDLES = {
  weekend: 'weekend-aid', season: 'supply-season', lunch: 'lunch-aid', dinner: 'dinner-aid', supper: 'supper-aid',
} as const satisfies Record<ActivityKind, string>;
export type TimedEventBundleId = typeof TIMED_EVENT_BUNDLES[ActivityKind];
export interface TimedEntryData {
  readonly window: ActivityWindow;
  readonly days: number;
  readonly fulfilledDays: number;
  readonly honorDays: number;
}
export type TimedEventContent = { [Id in TimedEventBundleId]: {
  readonly kind: 'event';
  readonly id: Id;
  readonly entry: (data: TimedEntryData) => { path: string; detail: string };
} }[TimedEventBundleId];

export type AntContent = ThemeContent | QueenContent | WeekendOrderContent | TimedEventContent;
export type AntContentKind = AntContent['kind'];
export type ContentByKind<K extends AntContentKind> = Extract<AntContent, { kind: K }>;

const registry = new Map<string, AntContent>();
const key = (kind: AntContentKind, id: string): string => `${kind}:${id}`;

/** A leaf bundle calls this when Creator executes its scripts. Core never imports a leaf. */
export function registerAntContent(content: AntContent): void {
  const name = key(content.kind, content.id);
  if (registry.has(name)) throw new Error(`重复的 Ant 内容包注册：${name}`);
  registry.set(name, Object.freeze(content));
}

export function registeredAntContent<K extends AntContentKind>(kind: K, id: string): ContentByKind<K> | undefined {
  return registry.get(key(kind, id)) as ContentByKind<K> | undefined;
}
