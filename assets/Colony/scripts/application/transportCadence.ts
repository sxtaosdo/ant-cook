export const TRANSPORT_DISPATCH_INTERVAL_MS = 60;
// Local token center above the unchanged wooden pocket center; the mouth is relative to the token.
export const SLOT_TOKEN_SEAT_Y = 28;
export const SLOT_ANT_MOUTH_Y = 36;
// The replay and renderer agree: the slot opens at the square-to-orb swap, not after its flight.
export const SLOT_ZERO_HOLD_FRAMES = 2;
export const SLOT_ZERO_GROW_S = 0.15;
export const SLOT_ZERO_FOLD_S = 0.105;
export const SLOT_ZERO_ORB_S = 0.135;
export const SLOT_ORB_FLIGHT_MS = 450;
export const SLOT_TOKEN_DIAMETER = 80;
export const SLOT_ORB_DIAMETER = 30;
export const SLOT_ZERO_PEAK = 1.22;
export const slotContraction = (t: number): number => (1 - Math.cos(Math.PI * t)) / 2;
export const SLOT_ZERO_SWAP = SLOT_ZERO_FOLD_S / (SLOT_ZERO_FOLD_S + SLOT_ZERO_ORB_S);
export const SLOT_ZERO_BLEND = slotContraction(SLOT_ZERO_SWAP);
export const SLOT_ORB_TAKEOFF_SCALE = SLOT_ZERO_PEAK + (SLOT_ORB_DIAMETER / SLOT_TOKEN_DIAMETER - SLOT_ZERO_PEAK) * SLOT_ZERO_BLEND;

export const MAX_VISIBLE_WORKERS = 48;

/** Returning ants no longer hold the pickup queue; keep a separate ceiling on rendered ants. */
export function canDispatchTransport(pendingPickups: number, visibleWorkers: number): boolean {
  return pendingPickups < 24 && visibleWorkers < MAX_VISIBLE_WORKERS;
}
