import { registerAntContent } from '../../../../Colony/scripts/application/contentRegistry';

registerAntContent({
  kind: 'theme', id: 'orchard-fruit', backdrop: 'art/scenery/far.png', railArt: 'art/rail.png', levels: 'config/levels.json',
  presentation: Object.freeze({ delivery: 'cart' }),
  stallLayout: alternate => alternate ? { counter: .42, lantern: .645, sign: .806 } : { counter: 0.28, lantern: 0.57, sign: 0.71 },
});
