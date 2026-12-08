import { Tween, tween, UIOpacity } from 'cc';
import type { CargoEntrance, CargoEntranceContext, CargoEntranceRun } from './cargoEntrance';

/** Three short bands, lower shelves first, for ordinary adjacent-level restock. */
export class RestockCargoEntrance implements CargoEntrance {
  public start({ cells: nodes, geometry, current }: CargoEntranceContext): CargoEntranceRun {
    const yMin = geometry.toPosition(geometry.maxRow, geometry.minColumn).y;
    const yMax = geometry.toPosition(geometry.minRow, geometry.minColumn).y;
    const cells = Array.from(nodes, node => {
      const at = node.position.clone();
      const band = Math.min(2, Math.floor(3 * Math.max(0, at.y - yMin) / Math.max(1, yMax - yMin)));
      const opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
      return { node, at, opacity, alpha: opacity.opacity, delay: band * 0.075 };
    });
    const clock = { t: 0 };
    let cancel = (): void => {};
    const done = new Promise<void>(resolve => {
      let finished = false;
      cancel = () => {
        if (finished) return;
        finished = true; Tween.stopAllByTarget(clock);
        for (const { node, at, opacity, alpha } of cells) if (node.isValid) { node.setPosition(at); opacity.opacity = alpha; }
        resolve();
      };
      const update = (): void => {
        if (!current()) { cancel(); return; }
        for (const { node, at, opacity, alpha, delay } of cells) if (node.isValid) {
          const p = Math.min(1, Math.max(0, (clock.t - delay) / 0.25));
          node.setPosition(at.x, at.y - (1 - p) ** 3 * 28, at.z);
          opacity.opacity = Math.round(alpha * (1 - (1 - p) ** 2));
        }
      };
      update(); tween(clock).to(0.4, { t: 0.4 }, { onUpdate: update }).call(cancel).start();
    });
    return { done, cancel };
  }
}
