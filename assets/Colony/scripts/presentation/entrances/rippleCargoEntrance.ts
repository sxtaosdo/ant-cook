import { Color, Graphics, Node, Tween, tween, UIOpacity, UITransform } from 'cc';
import type { CargoEntrance, CargoEntranceContext, CargoEntranceRun } from './cargoEntrance';

/** Single-clock center wave; retain the existing shadows, lift, and landing squash. */
export class RippleCargoEntrance implements CargoEntrance {
  public start({ cells: nodes, geometry, boardRoot, slotRoot, current }: CargoEntranceContext): CargoEntranceRun {
    const center = geometry.toPosition((geometry.minRow + geometry.maxRow) / 2, (geometry.minColumn + geometry.maxColumn) / 2);
    const size = geometry.cellSize, width = geometry.cellWidth ?? size;
    const radius = Math.max(size, Math.hypot((geometry.maxColumn - geometry.minColumn) * width, (geometry.maxRow - geometry.minRow) * size) / 2);
    const cells = Array.from(nodes, node => ({
      node, position: node.position.clone(), scale: node.scale.clone(), angle: node.angle,
      opacity: node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity),
      delay: Math.min(1, Math.hypot(node.position.x - center.x, node.position.y - center.y) / radius) * 0.34,
      lift: Math.min(76, Math.max(38, geometry.cellSize * 2.4)),
      settled: false, alpha: -1,
    }));
    const panel = slotRoot.getComponent(UIOpacity) ?? slotRoot.addComponent(UIOpacity);
    const originals = [...cells.map(cell => cell.opacity), panel].map(opacity => ({ opacity, value: opacity.opacity }));
    const effects: Node[] = [];
    const effect = (name: string) => {
      const node = new Node(name); effects.push(node);
      node.layer = boardRoot.layer; node.parent = boardRoot;
      node.addComponent(UITransform).setContentSize(radius * 2 + 100, radius * 2 + 100);
      return { node, graphics: node.addComponent(Graphics), opacity: node.addComponent(UIOpacity) };
    };
    const shadows = effect('BoardArrivalShadows');
    shadows.node.setSiblingIndex(0);
    shadows.graphics.fillColor = new Color(64, 42, 24, 24);
    const shadow = (left: number, right: number, y: number): void => {
      shadows.graphics.ellipse((left + right) * .5, y - size * .24, (right - left) * .5 + width * .38, size * .12);
    };
    if (cells.length <= 480) {
      for (const { position: { x, y } } of cells) shadow(x, x, y);
    } else {
      // There is no visible gap between shadows in a dense row. Tessellate a run once.
      const rows = cells.map(cell => cell.position).sort((a, b) => a.y - b.y || a.x - b.x);
      let left = rows[0]!, right = left;
      for (const point of rows.slice(1)) {
        if (point.y !== right.y || point.x - right.x > width * 1.1) { shadow(left.x, right.x, right.y); left = point; }
        right = point;
      }
      shadow(left.x, right.x, right.y);
    }
    shadows.graphics.fill();
    const halo = effect('BoardArrivalRipple');
    halo.node.setPosition(center.x, center.y); halo.node.setSiblingIndex(1);
    halo.graphics.lineWidth = 2;
    halo.graphics.strokeColor = new Color(255, 225, 154, 255);
    halo.graphics.circle(0, 0, radius * 0.82); halo.graphics.stroke();
    const clock = { time: 0 };
    let cancel = (): void => {};
    const done = new Promise<void>(resolve => {
      let finished = false;
      cancel = () => {
        if (finished) return;
        finished = true; Tween.stopAllByTarget(clock);
        for (const cell of cells) if (cell.node.isValid) {
          cell.node.setPosition(cell.position); cell.node.setScale(cell.scale); cell.node.angle = cell.angle;
        }
        for (const original of originals) if (original.opacity.isValid) original.opacity.opacity = original.value;
        for (const node of effects) if (node.isValid) node.destroy();
        resolve();
      };
      const smooth = (value: number): number => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
      const update = (): void => {
        if (!current()) { cancel(); return; }
        const time = clock.time;
        for (const cell of cells) {
          if (!cell.node.isValid || cell.settled || (time <= cell.delay && cell.alpha === 0)) continue;
          const age = Math.max(0, Math.min(0.84, time - cell.delay));
          cell.settled = age >= 0.84;
          let height = 0, squash = 0;
          if (age < 0.30) height = cell.lift * (1 - Math.pow(1 - age / 0.30, 3));
          else if (age < 0.38) height = cell.lift;
          else if (age < 0.62) height = cell.lift * (1 - Math.pow((age - 0.38) / 0.24, 2));
          else if (age < 0.70) squash = Math.sin((age - 0.62) / 0.08 * Math.PI) * 0.10;
          else height = Math.sin((age - 0.70) / 0.14 * Math.PI) * 4 * (1 - (age - 0.70) / 0.14);
          const appear = smooth(age / 0.16), lift = height / cell.lift;
          const scale = (0.48 + 0.52 * appear) * (1 + lift * 0.055);
          cell.node.setPosition(cell.position.x, cell.position.y + height, cell.position.z);
          cell.node.setScale(cell.scale.x * scale * (1 + squash), cell.scale.y * scale * (1 - squash), cell.scale.z);
          cell.node.angle = cell.angle + Math.sin(cell.position.x * 0.035 + cell.position.y * 0.017) * lift * 3;
          const alpha = Math.round(255 * appear);
          if (cell.alpha !== alpha) { cell.alpha = alpha; cell.opacity.opacity = alpha; }
        }
        if (slotRoot.isValid) panel.opacity = Math.round(255 * smooth((time - 0.32) / 0.32));
        shadows.opacity.opacity = Math.round(46 * smooth(time / 0.16) * (1 - smooth((time - 0.62) / 0.50)));
        const wave = smooth(time / 1.18);
        halo.node.setScale(0.08 + wave * 1.20, 0.08 + wave * 1.20, 1);
        halo.opacity.opacity = Math.round(100 * Math.sin(Math.PI * wave) * (1 - wave));
      };
      update(); tween(clock).to(1.18, { time: 1.18 }, { onUpdate: update }).call(cancel).start();
    });
    return { done, cancel };
  }
}
