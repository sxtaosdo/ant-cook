import type { Vec3 } from 'cc';
import type { TransportMode } from '../../application/levelPresentationConfig';
import { GridOrigin } from './gridOrigin';
import { SlotOrigin } from './slotOrigin';

interface WorkerJourney { start: Readonly<Vec3>; route: readonly Readonly<Vec3>[] }
export interface TransportOrigin {
  plan(slot: Readonly<Vec3>, cargo: Readonly<Vec3>, outbound: readonly Readonly<Vec3>[]): WorkerJourney;
}
const ORIGINS: Record<TransportMode, TransportOrigin> = { 'grid-origin': new GridOrigin(), 'slot-origin': new SlotOrigin() };
export function transportOrigin(mode: TransportMode): TransportOrigin { return ORIGINS[mode]; }
