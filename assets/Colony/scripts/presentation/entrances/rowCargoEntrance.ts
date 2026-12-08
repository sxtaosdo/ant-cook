import { Tween, tween, UIOpacity } from 'cc';
import type { CargoEntrance, CargoEntranceContext, CargoEntranceRun } from './cargoEntrance';

/** Tiles appear in top-to-bottom rows and always end at their authored pose. */
export class RowCargoEntrance implements CargoEntrance {
  public start({ cells, geometry, current }: CargoEntranceContext): CargoEntranceRun {
    const top = geometry.toPosition(geometry.minRow, geometry.minColumn).y;
    const span = Math.max(1, geometry.maxRow - geometry.minRow);
    const poses = Array.from(cells, node => {
      const at = node.position.clone(), opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
      return { node, at, opacity, alpha: opacity.opacity, delay: .48 * Math.max(0, Math.round((top - at.y) / geometry.cellSize)) / span };
    });
    const clock = { time: 0 };
    let cancel = (): void => {};
    const done = new Promise<void>(resolve => {
      let finished = false;
      cancel = () => {
        if (finished) return;
        finished = true; Tween.stopAllByTarget(clock);
        for (const { node, at, opacity, alpha } of poses) if (node.isValid) { node.setPosition(at); opacity.opacity = alpha; }
        resolve();
      };
      const update = (): void => {
        if (!current()) { cancel(); return; }
        for (const { node, at, opacity, alpha, delay } of poses) if (node.isValid) {
          const p = Math.max(0, Math.min(1, (clock.time - delay) / .22));
          const ease = 1 - (1 - p) ** 3;
          node.setPosition(at.x, at.y + (1 - ease) * Math.min(23, geometry.cellSize * .8), at.z);
          opacity.opacity = Math.round(alpha * ease);
        }
      };
      update(); tween(clock).to(.70, { time: .70 }, { onUpdate: update }).call(cancel).start();
    });
    return { done, cancel };
  }
}
