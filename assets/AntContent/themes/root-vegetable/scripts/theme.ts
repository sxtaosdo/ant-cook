import { registerAntContent } from '../../../../Colony/scripts/application/contentRegistry';

registerAntContent({
  kind: 'theme', id: 'root-vegetable', backdrop: 'art/scenery/far.png', railArt: 'art/rail.png', levels: 'config/levels.json',
  presentation: Object.freeze({ delivery: 'hole' }),
  stallLayout: alternate => alternate ? { counter: .42, lantern: .645, sign: .806 } : { counter: 0.267, lantern: 0.58, sign: 0.71 },
});
