import { registerAntContent } from '../../../../Colony/scripts/application/contentRegistry';

import { SHARED_HANDOFF_ART } from '../../../../Colony/scripts/application/contentLayout';

const orderPaths = new Map([
  [1, 'harbor'],
  [14, 'greenhouse'],
  [19, 'night-market'],
]);

registerAntContent({ kind: 'event', id: 'weekend-orders', order(orderLevel) {
  const order = orderPaths.get(orderLevel);
  if (!order) return undefined;
  const root = `orders/${order}`;
  return { board: `${root}/config/board.json`, icon: `${root}/art/produce.png`, entry: orderLevel === 1 ? SHARED_HANDOFF_ART.harbor : SHARED_HANDOFF_ART.greenhouse,
    background: 'assets/Colony/art/toy-market/ui/r04/gameplay/scene-bg-750x1667.png' };
} });
