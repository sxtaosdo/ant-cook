import type { Vec3 } from 'cc';
import type { TransportOrigin } from './transportOrigins';

export class SlotOrigin implements TransportOrigin {
  public plan(slot: Readonly<Vec3>, _cargo: Readonly<Vec3>, outbound: readonly Readonly<Vec3>[]) {
    return { start: slot, route: outbound };
  }
}
