import { Vec3 } from 'cc';
import type { TransportOrigin } from './transportOrigins';

export class GridOrigin implements TransportOrigin {
  public plan(_slot: Readonly<Vec3>, cargo: Readonly<Vec3>, _outbound: readonly Readonly<Vec3>[]) {
    // The model already chose and reserved this cargo cell. The view cannot assign a target.
    return { start: new Vec3(cargo.x, cargo.y, cargo.z), route: [] };
  }
}
