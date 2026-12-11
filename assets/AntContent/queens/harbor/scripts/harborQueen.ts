import { SHARED_HANDOFF_ART } from '../../../../Colony/scripts/application/contentLayout';
import { registerAntContent } from '../../../../Colony/scripts/application/contentRegistry';
import { standardCarriageTrim } from '../../../../Colony/scripts/presentation/queenCarriage';

registerAntContent({
  kind: 'queen', id: 'harbor', portraitPath: file => `art/portraits/${file}`,
  habitatArt: SHARED_HANDOFF_ART.harbor, decorateCart: standardCarriageTrim,
});
