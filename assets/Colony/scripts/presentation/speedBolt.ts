import type { Color, Graphics } from 'cc';

/** The same silhouette for the streak, earned rush and manual speed controls. */
export function drawSpeedBolt(art: Graphics, x: number, y: number, size: number, color: Color): void {
  art.fillColor = color;
  art.moveTo(x + 2 * size, y + 8 * size);
  art.lineTo(x - 5 * size, y - size);
  art.lineTo(x - size, y - size);
  art.lineTo(x - 2 * size, y - 8 * size);
  art.lineTo(x + 5 * size, y + 2 * size);
  art.lineTo(x + size, y + 2 * size);
  art.close();
  art.fill();
}
