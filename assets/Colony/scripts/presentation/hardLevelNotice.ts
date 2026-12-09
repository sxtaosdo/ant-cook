import { Color, Graphics, instantiate, Label, Node, Prefab, Sprite, type SpriteFrame, tween, Tween, UIOpacity, UITransform, Vec3, Widget } from 'cc';
import type { HardSupplyTool } from '../gameModel';
import { ColonyToolBarView, TOOL_NAMES } from '../views/toolBarView';
import { ColonyUtil } from '../colonyUtil';
import { ColonyHardLevelNoticeView } from '../views/hardLevelNoticeView';

const DURATION = 1.76;
const EXIT_START = DURATION - 0.36;
const LIGHT_LOOP = 1.04;
const REEL_START = 1.12, REVEAL = 2.03, FLY = 2.36, END = FLY + 0.40;
const REEL_STEPS = [0, .072, .144, .217, .296, .387, .493, .631, .795];

export interface HardSupplyCue {
  readonly tool: HardSupplyTool;
  readonly pool: readonly HardSupplyTool[];
  readonly shovel: SpriteFrame | null;
  target(): Node | null;
}
const clamp = (n: number): number => Math.max(0, Math.min(1, n));
const out = (n: number): number => 1 - (1 - n) ** 3;

/** One violet warning, synchronized with the first rendered gameplay frame. */
export class HardLevelNotice {
  private finish: (() => void) | null = null;

  public show(prefab: Prefab | null, parent: Node, current: () => boolean, reward?: HardSupplyCue): Promise<void> {
    this.dispose();
    if (!prefab || !parent.isValid || !current()) return Promise.resolve();
    const node = instantiate(prefab);
    const view = node.getComponent(ColonyHardLevelNoticeView);
    const ribbon = view?.ribbon, title = view?.title?.node, shade = node.getComponent(Sprite);
    if (!ribbon || !title || !shade) { node.destroy(); return Promise.resolve(); }
    ColonyUtil.applyUiLayer(node);
    node.parent = parent;
    node.setPosition(0, 0, 0);
    node.active = true;
    node.getComponent(Widget)?.updateAlignment();
    const rest = ribbon.position.clone();
    const dim = shade.color.clone();
    const opacity = ribbon.getComponent(UIOpacity) ?? ribbon.addComponent(UIOpacity);
    const energy = this.layer(node, 'HardLevelEnergy');
    energy.node.setSiblingIndex(ribbon.getSiblingIndex());
    energy.node.setPosition(rest);
    const shine = this.layer(ribbon, 'HardLevelSweep');
    shine.node.setSiblingIndex(0);
    const clock = { time: 0 };
    const duration = reward ? END : DURATION;
    // The moving token is a sibling of the notice so the fading shade never fades it.
    const token = reward && this.layer(parent, 'HardSupplyFlight');
    if (token) token.node.active = false;
    const reel = reward && this.makeReel(node, rest, reward.shovel);
    let step = -2;
    const targetLocal = new Vec3();

    return new Promise(resolve => {
      const finish = (): void => {
        if (this.finish !== finish) return;
        this.finish = null;
        Tween.stopAllByTarget(clock);
        if (node.isValid) { node.active = false; node.destroy(); }
        if (token && token.node.isValid) { token.node.active = false; token.node.destroy(); }
        resolve();
      };
      const render = (): void => {
        if (!current() || !node.isValid) { finish(); return; }
        const t = clock.time;
        const enter = out(clamp(t / 0.26));
        const rebound = Math.sin(Math.PI * clamp((t - 0.09) / 0.34));
        const exit = reward ? clamp((t - REVEAL) / (FLY - REVEAL)) : clamp((t - EXIT_START) / (DURATION - EXIT_START));
        const idle = Math.max(0, t - 0.43);
        const breathe = 0.012 * out(clamp(idle / 0.24)) * Math.sin(Math.PI * idle / LIGHT_LOOP) ** 2;
        const alpha = 1 - exit * exit;
        shade.color = new Color(dim.r, dim.g, dim.b, Math.round((dim.a + 17 * (1 - enter)) * alpha));
        opacity.opacity = Math.round(255 * alpha);
        ribbon.setPosition(rest.x - 104 * (1 - enter) + 28 * exit, rest.y + 24 * (1 - enter), rest.z);
        ribbon.setScale(0.84 + 0.16 * enter + 0.045 * rebound + breathe, 0.76 + 0.24 * enter + 0.055 * rebound + breathe, 1);
        title.setScale(0.92 + 0.08 * enter + 0.032 * rebound, 0.92 + 0.08 * enter + 0.032 * rebound, 1);
        const lightTime = t % LIGHT_LOOP;
        this.drawEnergy(energy, lightTime, alpha);
        this.drawSweep(shine, lightTime, alpha);
        if (!reward || !reel || !token) return;
        if (t >= REEL_START && t < FLY) {
          reel.root.active = true;
          reel.root.getComponent(UIOpacity)!.opacity = Math.round(255 * out(clamp((t - REEL_START) / .16)) * (1 - exit ** 3));
          const index = t >= REVEAL ? -1 : REEL_STEPS.reduce((last, at, i) => t - REEL_START >= at ? i : last, 0);
          if (index !== step) {
            step = index;
            const rolling = reward.pool.filter(tool => tool !== reward.tool);
            const tool = index < 0 || !rolling.length ? reward.tool : rolling[index % rolling.length]!;
            this.drawTool(reel.icon, reel.shovel, tool);
            reel.caption.string = index < 0 ? `${TOOL_NAMES[tool]}  ×1` : '补给发来啦';
            reel.number.string = index < 0 ? '+1' : '···';
          }
          const fall = index < 0 ? 0 : 15 * (1 - out(clamp((t - REEL_START - REEL_STEPS[index]!) / .09)));
          reel.icon.node.setPosition(0, -4 + fall);
          const pop = index < 0 ? 1 + .18 * Math.sin(Math.PI * clamp((t - REVEAL) / .24)) : 1;
          reel.icon.node.setScale(pop, pop, 1);
        } else if (t >= FLY) {
          node.active = false;
          if (!token.node.active) {
            this.drawTool(token, this.shovelSprite(token.node, reward.shovel), reward.tool);
            token.node.active = true;
          }
          const target = reward.target(), transform = parent.getComponent(UITransform);
          if (!target?.isValid || !transform) return;
          transform.convertToNodeSpaceAR(target.worldPosition, targetLocal);
          const start = reel.root.position, p = clamp((t - FLY) / (END - FLY)), travel = p * p * (3 - 2 * p);
          token.node.setPosition(start.x + (targetLocal.x - start.x) * travel,
            start.y - 4 + (targetLocal.y - start.y + 4) * travel + 68 * Math.sin(Math.PI * p), 0);
          const scale = 1.04 - .52 * travel;
          token.node.setScale(scale, scale, 1);
        }
      };
      this.finish = finish;
      render();
      if (this.finish === finish) tween(clock).to(duration, { time: duration }, { onUpdate: render }).call(finish).start();
    });
  }

  public dispose(): void { this.finish?.(); }

  private layer(parent: Node, name: string): Graphics {
    const node = new Node(name); node.layer = parent.layer; node.parent = parent;
    node.addComponent(UITransform);
    return node.addComponent(Graphics);
  }

  private makeReel(parent: Node, rest: Vec3, frame: SpriteFrame | null) {
    const plate = this.layer(parent, 'HardSupplyReel');
    const root = plate.node; root.setPosition(rest.x, rest.y - 156);
    root.addComponent(UIOpacity).opacity = 0; root.active = false;
    plate.fillColor = new Color('#342049'); plate.roundRect(-136, -96, 272, 192, 22); plate.fill();
    plate.fillColor = new Color('#9660AC'); plate.roundRect(-129, -89, 258, 178, 17); plate.fill();
    plate.fillColor = new Color('#FFF2D4'); plate.roundRect(-67, -58, 134, 108, 16); plate.fill();
    for (const side of [-1, 1]) {
      plate.fillColor = new Color('#FFCE6D');
      plate.moveTo(side * 93, -16); plate.lineTo(side * 77, -4); plate.lineTo(side * 93, 8); plate.close(); plate.fill();
    }
    const icon = this.layer(root, 'ReelTool');
    return { root, icon, shovel: this.shovelSprite(icon.node, frame),
      caption: this.reelLabel(root, 'SupplyCaption', 69, 25), number: this.reelLabel(root, 'SupplyQuantity', -71, 22) };
  }

  private reelLabel(parent: Node, name: string, y: number, size: number): Label {
    const node = new Node(name); node.layer = parent.layer; node.parent = parent;
    node.setPosition(0, y); node.addComponent(UITransform).setContentSize(250, 35);
    const label = node.addComponent(Label);
    label.color = new Color('#FFF2D4'); label.fontSize = size; label.lineHeight = size + 4; label.isBold = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
    return label;
  }

  private shovelSprite(parent: Node, frame: SpriteFrame | null): Sprite | null {
    if (!frame) return null;
    const node = new Node('SupplyShovel'); node.layer = parent.layer; node.parent = parent;
    node.addComponent(UITransform).setContentSize(79, 79);
    const sprite = node.addComponent(Sprite); sprite.sizeMode = Sprite.SizeMode.CUSTOM; sprite.spriteFrame = frame;
    return sprite;
  }

  private drawTool(art: Graphics, shovel: Sprite | null, tool: HardSupplyTool): void {
    art.clear();
    if (shovel) shovel.node.active = tool === 'trowel';
    if (tool !== 'trowel') ColonyToolBarView.paintTrialIcon(art, tool);
    else if (!shovel) {
      art.fillColor = new Color('#9E683F'); art.roundRect(-4, 0, 8, 28, 4); art.fill();
      art.fillColor = new Color('#7196A2'); art.roundRect(-13, -25, 26, 30, 9); art.fill();
    }
  }

  private drawEnergy(art: Graphics, t: number, alpha: number): void {
    art.clear();
    const wave = clamp((t - 0.08) / 0.86);
    if (wave > 0 && wave < 1) {
      const x = 216 + 211 * out(wave), y = 61 + 132 * out(wave);
      for (const [width, r, g, b, opacity] of [[19, 186, 54, 255, 0.37], [4, 239, 181, 255, 0.95]] as const) {
        art.lineWidth = width;
        art.strokeColor = new Color(r, g, b, Math.round(255 * opacity * (1 - wave) ** 1.25 * alpha));
        // Paired cuts flare outward from behind the ribbon; nothing crosses the text.
        art.moveTo(-x, y * 0.31); art.lineTo(-x * 0.63, y); art.lineTo(x * 0.27, y); art.stroke();
        art.moveTo(x, -y * 0.31); art.lineTo(x * 0.63, -y); art.lineTo(-x * 0.27, -y); art.stroke();
      }
    }
    for (let i = 0; i < 14; i++) {
      const p = clamp((t - 0.12 - i % 4 * 0.047) / (0.47 + i % 5 * 0.075));
      if (p <= 0 || p >= 1) continue;
      const direction = i % 2 ? 1 : -1;
      const x = direction * (124 + (i * 53 % 210) + (35 + i % 3 * 36) * out(p));
      const y = (i % 4 < 2 ? -1 : 1) * (53 + (i * 41 % 108) * out(p)) + 20 * p;
      const r = (i % 4 + 2) * (1 - 0.48 * p);
      art.fillColor = new Color(235, i % 3 ? 170 : 220, 255, Math.round(218 * (1 - p) * alpha));
      art.moveTo(x + r * 2.3, y + r); art.lineTo(x, y + r * 0.55); art.lineTo(x - r * 2.3, y - r);
      art.lineTo(x, y - r * 0.5); art.close(); art.fill();
    }
  }

  private drawSweep(art: Graphics, t: number, alpha: number): void {
    art.clear();
    const p = clamp((t - 0.16) / 0.53);
    if (p <= 0 || p >= 1) return;
    const x = -235 + 470 * p;
    const intensity = Math.sin(Math.PI * p);
    // Only light the upper/lower bevel; keep the original title at full contrast.
    for (const y of [-48, 48]) for (const [width, opacity] of [[100, 70], [52, 184], [22, 246]] as const) {
      art.strokeColor = new Color(250, 222, 255, Math.round(intensity * opacity * alpha));
      art.lineWidth = width === 100 ? 9 : width === 52 ? 4 : 2;
      art.moveTo(x - width, y); art.lineTo(x + width * 0.65, y); art.stroke();
    }
  }
}
