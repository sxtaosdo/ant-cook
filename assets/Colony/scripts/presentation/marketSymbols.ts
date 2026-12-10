import { Color, Graphics } from 'cc';
import type { HandbookEmblem } from './handbookContent';

export function marketPath(g: Graphics, points: readonly (readonly [number, number])[], fill: string | null, stroke?: string, width = 2): void {
  const trace = (): void => {
    g.moveTo(...points[0]!);
    for (const point of points.slice(1)) g.lineTo(...point);
    if (fill) g.close();
  };
  if (fill) { trace(); g.fillColor = new Color(fill); g.fill(); }
  if (stroke) { trace(); g.lineWidth = width; g.strokeColor = new Color(stroke); g.stroke(); }
}

export function marketCurrency(g: Graphics, kind: 'coins' | 'diamonds', r: number, white = false): void {
  g.clear();
  const color = white ? '#FFFFFF' : kind === 'coins' ? '#925B23' : '#237081';
  const fill = white ? '#3B7884' : kind === 'coins' ? '#FFE6AC' : '#C6E7E8';
  if (kind === 'coins') {
    g.fillColor = new Color(color); g.circle(0, 0, r); g.fill();
    g.fillColor = new Color(fill); g.circle(0, 0, r * .84); g.fill();
    marketPath(g, [[-r * .39, 0], [0, r * .60], [r * .39, 0], [0, -r * .60]], color);
  } else {
    marketPath(g, [[-r, r * .22], [-r * .54, r * .8], [r * .54, r * .8], [r, r * .22], [0, -r * .94]], color);
    marketPath(g, [[-r * .74, r * .30], [-r * .48, r * .65], [r * .48, r * .65], [r * .74, r * .30]], fill);
    marketPath(g, [[-r * .68, r * .15], [-r * .37, r * .15], [-r * .09, -r * .61]], fill);
    marketPath(g, [[-r * .23, r * .15], [r * .23, r * .15], [0, -r * .60]], white ? '#8ABDC4' : '#E8F7F5');
    marketPath(g, [[r * .68, r * .15], [r * .37, r * .15], [r * .09, -r * .61]], fill);
  }
}

export function marketGift(g: Graphics, r: number): void {
  g.clear();
  const c = '#9A5132', fill = '#FBE9D7';
  const rect = (x: number, y: number, w: number, h: number): void => marketPath(g, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, c, 1.7);
  rect(-r * .8, -r * .85, r * 1.6, r * .83); rect(-r, 0, 2 * r, r * .4);
  marketPath(g, [[0, -r * .85], [0, r * .4], [-r * .8, r * .68], [-r * .48, r], [0, r * .4], [r * .48, r], [r * .8, r * .68], [0, r * .4]], null, c, 1.7);
}

export function marketEmblem(g: Graphics, type: HandbookEmblem): void {
  g.clear();
  const tones: Record<HandbookEmblem, [string, string]> = {
    lunch: ['#8C602B', '#F8E8C4'], dinner: ['#944C34', '#F8DFC9'], supper: ['#654771', '#EFE4F1'],
    weekend: ['#32644E', '#DEECE1'], calendar: ['#235F6C', '#E0EEF1'], season: ['#385C48', '#E2ECE0'],
    skill: ['#65527B', '#EBE4EF'], honor: ['#966126', '#F7E6C8'],
  };
  const [ink, bg] = tones[type];
  g.fillColor = new Color(bg); g.roundRect(-36, -36, 72, 72, 15); g.fill();
  const line = (points: readonly (readonly [number, number])[], w = 2.5): void => marketPath(g, points, null, ink, w);
  const circle = (x: number, y: number, r: number, solid = false): void => {
    g.circle(x, y, r);
    if (solid) { g.fillColor = new Color(ink); g.fill(); } else { g.strokeColor = new Color(ink); g.lineWidth = 2.5; g.stroke(); }
  };
  if (type === 'lunch') {
    g.strokeColor = new Color(ink); g.lineWidth = 2.5; g.roundRect(-23, -15, 46, 27, 6); g.stroke();
    line([[4, -15], [4, 12]]); circle(-9, -1, 6, true); circle(13, -3, 3, true); circle(14, 23, 4, true);
  } else if (type === 'dinner') {
    line([[-23, -9], [23, -9], [19, -16], [-19, -16], [-23, -9]]);
    line([[-18, -9], [-15, 1], [-9, 7], [0, 11], [9, 7], [15, 1], [18, -9]]); circle(0, 15, 3, true);
    line([[-8, 19], [-11, 23], [-9, 27]]); line([[8, 19], [5, 23], [7, 27]]);
  } else if (type === 'supper') {
    marketPath(g, [[-23, -3], [23, -3], [16, -15], [7, -20], [-7, -20], [-16, -15]], '#AE96B9', ink, 2.4);
    line([[-10, 2], [-14, 9], [-11, 15]]); line([[0, 2], [-4, 9], [-1, 15]]);
    circle(15, 17, 8, true); g.fillColor = new Color(bg); g.circle(19, 21, 7); g.fill();
  } else if (type === 'calendar' || type === 'weekend') {
    g.strokeColor = new Color(ink); g.lineWidth = 2.5; g.roundRect(-20, -16, 40, 32, 5); g.stroke();
    line([[-20, 5], [20, 5]]); line([[-10, 11], [-10, 22]]); line([[10, 11], [10, 22]]);
    for (const x of [-10, 0, 10]) circle(x, -6, 2.5, true);
  } else if (type === 'skill') {
    marketPath(g, [[5, 24], [-16, -3], [-2, -3], [-7, -24], [17, 6], [3, 6]], '#D7C8E4', ink);
  } else {
    line([[-12, -4], [-17, -23], [-7, -18], [0, -22], [7, -18], [17, -23], [12, -4]]);
    circle(0, 6, 15); marketPath(g, [[-6, 6], [0, 15], [6, 6], [0, -3]], '#FDF4DB', ink);
  }
}
