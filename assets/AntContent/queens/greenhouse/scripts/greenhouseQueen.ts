import { Color } from 'cc';
import { SHARED_HANDOFF_ART } from '../../../../Colony/scripts/application/contentLayout';
import { registerAntContent } from '../../../../Colony/scripts/application/contentRegistry';
import { carriageCanopy, standardCarriageTrim } from '../../../../Colony/scripts/presentation/queenCarriage';

registerAntContent({
  kind: 'queen', id: 'greenhouse', portraitPath: file => `art/portraits/${file}`, habitatArt: SHARED_HANDOFF_ART.greenhouse,
  decorateCart(cart, style) {
    if (style !== 'basket') return standardCarriageTrim(cart, style);
    const g = carriageCanopy(cart, 'GreenhouseCarriage', '#9A653F', '#995D39', '#E7BA79');
    g.strokeColor = new Color('#B38150'); g.lineWidth = 2;
    for (let x = -54; x <= 54; x += 12) { g.moveTo(x, 26); g.lineTo(x + 5, 37); }
    g.stroke();
  },
});
