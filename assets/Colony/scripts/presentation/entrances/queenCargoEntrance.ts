import { Tween, tween, UIOpacity } from 'cc';
import type { CargoEntrance, CargoEntranceContext, CargoEntranceRun } from './cargoEntrance';

const STAGGER = .34;
const SETTLE = .23;

/** The warning queen opens the board from both sides, like folding wings in. */
export class QueenCargoEntrance implements CargoEntrance {
  public constructor(private readonly landing: Promise<boolean>) {}

  public start({ cells, geometry, current }: CargoEntranceContext): CargoEntranceRun {
    const { minRow, minColumn, maxColumn, cellSize } = geometry;
    const center = geometry.toPosition(minRow, (minColumn + maxColumn) / 2).x;
    const halfWidth = Math.max(cellSize / 2, (maxColumn - minColumn) * cellSize / 2);
    const distance = Math.min(18, cellSize * .85);
    const poses = Array.from(cells, node => {
      const at = node.position.clone(), scale = node.scale.clone();
      const opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
      const side = Math.sign(at.x - center);
      const delay = STAGGER * (1 - Math.min(1, Math.abs(at.x - center) / halfWidth));
      return { node, at, scale, opacity, alpha: opacity.opacity, side, delay, settled: false };
    });
    const clock = { time: 0 };
    let cancel = (): void => {};
    const done = new Promise<void>(resolve => {
      let finished = false;
      cancel = () => {
        if (finished) return;
        finished = true;
        Tween.stopAllByTarget(clock);
        for (const { node, at, scale, opacity, alpha, settled } of poses) if (!settled && node.isValid) {
          node.setPosition(at); node.setScale(scale); opacity.opacity = alpha;
        }
        resolve();
      };
      for (const { opacity } of poses) opacity.opacity = 0;
      const update = (): void => {
        if (!current()) { cancel(); return; }
        for (const pose of poses) {
          const { node, at, scale, opacity, alpha, side, delay, settled } = pose;
          if (settled || clock.time <= delay || !node.isValid) continue;
          const p = Math.min(1, (clock.time - delay) / SETTLE);
          const ease = 1 - (1 - p) ** 3;
          node.setPosition(at.x + side * distance * (1 - ease), at.y, at.z);
          node.setScale(scale.x * (.52 + .48 * ease), scale.y, scale.z);
          opacity.opacity = Math.round(alpha * ease);
          pose.settled = p === 1;
        }
      };
      void this.landing.then(landed => {
        if (finished) return;
        if (!landed || !current()) { cancel(); return; }
        tween(clock).to(STAGGER + SETTLE, { time: STAGGER + SETTLE }, { onUpdate: update }).call(cancel).start();
      }, cancel);
    });
    return { done, cancel };
  }
}
