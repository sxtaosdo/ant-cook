import { Color, Graphics, Node, UITransform } from 'cc';

/** Shared open-sided chassis. The queen bundle chooses its visual attachments. */
export function carriageCanopy(cart: Node, name: string, strokes: string, beam: string, rim: string): Graphics {
  const canopy = new Node(name); canopy.layer = cart.layer; canopy.parent = cart;
  canopy.addComponent(UITransform).setContentSize(120, 64);
  const g = canopy.addComponent(Graphics);
  g.strokeColor = new Color(strokes); g.lineWidth = 5;
  g.moveTo(-55, -14); g.lineTo(-55, 28); g.moveTo(55, -14); g.lineTo(55, 28); g.stroke();
  g.fillColor = new Color(beam); g.roundRect(-68, 23, 136, 15, 7); g.fill();
  g.fillColor = new Color(rim); g.roundRect(-65, 26, 130, 11, 5); g.fill();
  return g;
}

/** Existing cross-style configuration still works without one queen importing another. */
export function standardCarriageTrim(cart: Node, style: 'basket' | 'orchard'): void {
  if (style === 'orchard') { carriageCanopy(cart, 'OrchardCarriage', '#466341', '#364E37', '#92AE62'); return; }
  const g = carriageCanopy(cart, 'GreenhouseCarriage', '#9A653F', '#995D39', '#E7BA79');
  g.strokeColor = new Color('#B38150'); g.lineWidth = 2;
  for (let x = -54; x <= 54; x += 12) { g.moveTo(x, 26); g.lineTo(x + 5, 37); }
  g.stroke();
}
