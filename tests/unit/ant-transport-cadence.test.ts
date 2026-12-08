import assert from 'node:assert/strict';
import test from 'node:test';
import { canDispatchTransport, TRANSPORT_DISPATCH_INTERVAL_MS } from '../../assets/Colony/scripts/application/transportCadence';

test('returning ants do not fill the pickup window, but both limits keep the pipeline bounded', () => {
  assert.equal(TRANSPORT_DISPATCH_INTERVAL_MS, 60);
  assert.equal(canDispatchTransport(10, 20), true);
  assert.equal(canDispatchTransport(18, 40), true);
  assert.equal(canDispatchTransport(24, 24), false);
  assert.equal(canDispatchTransport(10, 48), false);
});
