import { SHARED_HANDOFF_ART } from '../../../../Colony/scripts/application/contentLayout';
import { registerAntContent } from '../../../../Colony/scripts/application/contentRegistry';
import { carriageCanopy, standardCarriageTrim } from '../../../../Colony/scripts/presentation/queenCarriage';

registerAntContent({
  kind: 'queen', id: 'orchard', portraitPath: file => `art/portraits/${file}`, habitatArt: SHARED_HANDOFF_ART.orchard,
  decorateCart(cart, style) {
    if (style !== 'orchard') return standardCarriageTrim(cart, style);
    carriageCanopy(cart, 'OrchardCarriage', '#466341', '#364E37', '#92AE62');
  },
});
