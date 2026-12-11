import { Color, Game, game, Graphics, instantiate, Label, Node, Prefab, Sprite, type SpriteFrame, tween, Tween, UIOpacity, UITransform, Vec3, Widget } from 'cc';
import type { HardSupplyTool } from '../gameModel';
import type { HardSoundName } from './colonyViews';
import { ColonyToolBarView } from '../views/toolBarView';
import { ColonyUtil } from '../colonyUtil';
import { ColonyHardLevelNoticeView } from '../views/hardLevelNoticeView';

const QUEEN_START = .965, QUEEN_LANDED = QUEEN_START + .45, CAST_EXIT = .20;
const HALO_REVEAL = 1, CHATTER_DURATION = 1.72, REEL_STRETCH = 2;
// Let the full wordless line finish before spinning; retain the half-second arrow lead.
const REEL_START = QUEEN_LANDED + Math.max(HALO_REVEAL + .50, CHATTER_DURATION + .14);
const ARROW_START = REEL_START - .50;
const REVEAL = REEL_START + .86 * REEL_STRETCH, ICON_HOLD = .38, FLY = REVEAL + ICON_HOLD, LAND = FLY + .40;
const PULSE_UP = .10, PULSE_DOWN = .18, END = LAND + PULSE_UP + PULSE_DOWN;
const WINNER_SCALE = 1.5;
const REEL_STEPS = [0, .072, .144, .217, .296, .387, .493, .631, .795].map(step => step * REEL_STRETCH);

export interface HardSupplyCue {
  readonly tool: HardSupplyTool;
  readonly shovel: SpriteFrame | null;
  /** Without delivery, show the icon in place without implying another award. */
  readonly delivery?: {
    readonly amount: 1 | 2;
    readonly pool: readonly HardSupplyTool[];
    target(): Node | null;
    onLanding(): void;
  };
}
const clamp = (n: number): number => Math.max(0, Math.min(1, n));
const out = (n: number): number => 1 - (1 - n) ** 3;

/** One clock and shade for the warning, the face-off, and the supply delivery. */
export class HardLevelNotice {
  private finish: (() => void) | null = null;

  public show(prefab: Prefab | null, parent: Node, current: () => boolean, supply?: HardSupplyCue, queenFrame?: SpriteFrame | null,
    playCue?: (name: HardSoundName) => (() => void) | undefined, onQueenLanded?: () => void): Promise<boolean> {
    this.dispose();
    if (!parent.isValid || !current()) return Promise.resolve(false);
    const delivery = supply?.delivery;
    // A missing optional visual must not revoke the round's supply.
    const skipVisual = (): Promise<boolean> => {
      delivery?.onLanding();
      return Promise.resolve(Boolean(delivery));
    };
    if (!prefab) return skipVisual();
    const node = instantiate(prefab);
    const view = node.getComponent(ColonyHardLevelNoticeView);
    const ribbon = view?.ribbon, title = view?.title, shade = node.getComponent(Sprite);
    if (!ribbon || !title || !shade) { node.destroy(); return skipVisual(); }
    title.string = '困难关';
    ColonyUtil.applyUiLayer(node);
    node.parent = parent;
    node.setPosition(0, 0, 0);
    node.active = true;
    node.getComponent(Widget)?.updateAlignment();
    const warningIcon = node.getChildByName('WarningIcon');
    const warningOpacity = warningIcon && (warningIcon.getComponent(UIOpacity) ?? warningIcon.addComponent(UIOpacity));
    const iconLift = warningIcon ? warningIcon.position.y - ribbon.position.y : 0;
    const screen = node.getComponent(UITransform);
    const dim = shade.color.clone();
    const opacity = ribbon.getComponent(UIOpacity) ?? ribbon.addComponent(UIOpacity);
    const energy = this.layer(node, 'HardLevelEnergy');
    energy.node.setSiblingIndex(ribbon.getSiblingIndex());
    const shine = this.layer(ribbon, 'HardLevelSweep');
    shine.node.setSiblingIndex(0);
    const clock = { time: 0 };
    const iconEnd = delivery ? FLY : REEL_START + ICON_HOLD;
    const duration = delivery ? END : supply ? iconEnd : REEL_START + CAST_EXIT;
    const { cast: queen, halo, aid } = this.makeQueen(node, queenFrame, delivery?.amount ?? 0);
    // The moving token is a sibling of the notice so the fading shade never fades it.
    const token = delivery && this.layer(parent, 'HardSupplyFlight');
    if (token) token.node.active = false;
    const arrow = supply && this.makeArrow(node);
    const reel = supply && this.makeReel(node, supply.shovel);
    const rolling = delivery?.pool.filter(tool => tool !== supply?.tool) ?? [];
    let tokenPainted = false, landed = false, queenLanded = false;
    let receiver: { icon: Node; scale: Vec3 } | null = null;
    let step = -2;
    const targetLocal = new Vec3();
    const cues: [number, HardSoundName][] = [[.04, 'hard-alert']];
    if (halo) cues.push([QUEEN_LANDED, 'hard-chatter']);
    if (delivery) cues.push([REEL_START, 'hard-reel'], [REVEAL, 'hard-result']);
    let nextCue = 0, stopCue: (() => void) | undefined, hidden = false;
    const hush = (): void => { stopCue?.(); stopCue = undefined; };
    const hide = (): void => { hidden = true; hush(); };
    const playDueCue = (t: number): void => {
      while (playCue && !hidden && cues[nextCue] && t >= cues[nextCue]![0]) {
        const [at, name] = cues[nextCue++]!;
        hush();
        // Use the visual clock, but don't catch up audio after a skipped beat.
        if (t - at < .16) stopCue = playCue(name);
      }
    };

    return new Promise(resolve => {
      const land = (): void => {
        if (!delivery || landed) return;
        landed = true;
        const icon = delivery.target();
        if (icon?.isValid) receiver = { icon, scale: icon.scale.clone() };
        delivery.onLanding();
      };
      const finish = (complete = false): void => {
        if (this.finish !== finish) return;
        this.finish = null;
        if (playCue) game.off(Game.EVENT_HIDE, hide);
        hush();
        Tween.stopAllByTarget(clock);
        if (receiver?.icon.isValid) receiver.icon.setScale(receiver.scale);
        if (node.isValid) { node.active = false; node.destroy(); }
        if (token && token.node.isValid) { token.node.active = false; token.node.destroy(); }
        resolve(complete && Boolean(delivery));
      };
      const render = (): void => {
        if (!current() || !node.isValid) { finish(); return; }
        const t = clock.time;
        const exit = clamp((t - REEL_START) / CAST_EXIT), alpha = 1 - exit * exit;
        const queenExit = supply ? clamp((t - iconEnd + .12) / .12) : exit;
        const warning = exit < 1, cheering = queenExit < 1 && t >= QUEEN_START;
        const showingIcon = t >= REEL_START && t < iconEnd;
        const width = screen?.width || 750, height = screen?.height || 1334;
        const topThird = height / 6, castScale = Math.min(1, width / 750);
        ribbon.active = warning;
        energy.node.active = warning && t < .94;
        if (warningIcon) warningIcon.active = warning;
        queen.node.active = cheering;
        if (reel) reel.icon.node.active = showingIcon;
        const shadeEnd = supply ? iconEnd : duration;
        shade.color = new Color(dim.r, dim.g, dim.b, Math.round(dim.a * (1 - clamp((t - shadeEnd + .14) / .14))));
        if (warning) {
          const enter = out(clamp(t / .26));
          const rebound = Math.sin(Math.PI * clamp((t - .09) / .34));
          const x = width * .15 + width * .74 * (1 - enter) + 40 * exit;
          const y = topThird + 24 * (1 - enter);
          const scale = .68 * castScale;
          opacity.opacity = Math.round(255 * alpha);
          ribbon.setPosition(x, y, 0);
          ribbon.setScale(scale * (.84 + .16 * enter + .045 * rebound), scale * (.76 + .24 * enter + .055 * rebound), 1);
          title.node.setScale(.92 + .08 * enter + .032 * rebound, .92 + .08 * enter + .032 * rebound, 1);
          if (warningIcon && warningOpacity) {
            warningOpacity.opacity = opacity.opacity;
            warningIcon.setPosition(x, y + iconLift * scale, 0);
            warningIcon.setScale(scale, scale, 1);
          }
          if (energy.node.active) {
            energy.node.setPosition(x, y, 0);
            energy.node.setScale(scale, scale, 1);
            this.drawEnergy(energy, t, alpha);
          }
          if (t <= .70 || shine.node.active) {
            this.drawSweep(shine, t, alpha);
            shine.node.active = t < .70;
          }
        }
        if (cheering) {
          const elapsed = t - QUEEN_START;
          const enter = out(clamp(elapsed / .28));
          queen.opacity = Math.round(255 * enter * (1 - queenExit * queenExit));
          queen.node.setPosition(-width * .17 - width * .72 * (1 - enter) - 34 * queenExit, -topThird - 28 * (1 - enter), 0);
          const scale = .76 * castScale * (.84 + .16 * enter + .045 * Math.sin(Math.PI * clamp((elapsed - .11) / .34)));
          queen.node.setScale(scale, scale, 1);
          if (halo) {
            const bloom = clamp((t - QUEEN_LANDED) / HALO_REVEAL);
            halo.opacity = Math.round(255 * bloom);
            halo.node.active = bloom > 0;
            const spread = .87 + .13 * out(bloom);
            halo.node.setScale(spread, spread, 1);
          }
          if (aid) {
            const pop = out(clamp((t - QUEEN_LANDED) / .24));
            aid.node.active = pop > 0;
            aid.opacity = Math.round(255 * pop);
            const badgeScale = .72 + .28 * pop;
            aid.node.setScale(badgeScale, badgeScale, 1);
          }
        }
        if (halo && !queenLanded && t >= QUEEN_LANDED) {
          queenLanded = true;
          onQueenLanded?.();
        }
        playDueCue(t);
        if (!supply || !arrow || !reel) return;
        const reelX = width * .32, reelY = -topThird + 22 * castScale, reelScale = 1.38 * castScale;
        arrow.node.active = t >= ARROW_START && t < iconEnd;
        if (arrow.node.active) {
          const enter = out(clamp((t - ARROW_START) / .23));
          arrow.opacity = Math.round(255 * enter * (1 - queenExit));
          arrow.node.setPosition(width * .108 - 24 * (1 - enter) * castScale, reelY, 0);
          const scale = (.85 + .15 * enter) * castScale;
          arrow.node.setScale(scale, scale, 1);
        }
        if (showingIcon) {
          const enter = delivery ? out(clamp((t - REEL_START) / (.17 * REEL_STRETCH))) : 1;
          reel.opacity.opacity = Math.round(255 * enter);
          const index = !delivery || t >= REVEAL ? -1 : REEL_STEPS.reduce((last, at, i) => t - REEL_START >= at ? i : last, 0);
          if (index !== step) {
            step = index;
            const tool = index < 0 || !rolling.length ? supply.tool : rolling[index % rolling.length]!;
            this.drawTool(reel.icon, reel.shovel, tool);
          }
          const fall = index < 0 ? 0 : 15 * (1 - out(clamp((t - REEL_START - REEL_STEPS[index]!) / (.09 * REEL_STRETCH))));
          reel.icon.node.setPosition(reelX, reelY + fall * castScale, 0);
          const pop = !delivery ? WINNER_SCALE : index < 0 ? 1 + (WINNER_SCALE - 1) * out(clamp((t - REVEAL) / .24)) : 1;
          const scale = reelScale * (.9 + .1 * enter) * pop;
          reel.icon.node.setScale(scale, scale, 1);
        } else if (t >= FLY && delivery && token) {
          node.active = false;
          const target = delivery.target(), transform = parent.getComponent(UITransform);
          token.node.active = t < LAND && Boolean(target?.isValid && transform);
          if (target?.isValid && transform && !landed) {
            if (!tokenPainted) {
              tokenPainted = true;
              this.drawTool(token, this.shovelSprite(token.node, supply.shovel), supply.tool);
            }
            transform.convertToNodeSpaceAR(target.worldPosition, targetLocal);
            const p = clamp((t - FLY) / (LAND - FLY)), travel = p * p * (3 - 2 * p);
            token.node.setPosition(reelX + (targetLocal.x - reelX) * travel,
              reelY + (targetLocal.y - reelY) * travel + 68 * Math.sin(Math.PI * p), 0);
            const startScale = reelScale * WINNER_SCALE;
            const scale = startScale + (.90 * castScale - startScale) * travel;
            token.node.setScale(scale, scale, 1);
          }
          if (t >= LAND) {
            land();
            if (receiver?.icon.isValid) {
              const elapsed = t - LAND;
              const punch = elapsed < PULSE_UP ? out(clamp(elapsed / PULSE_UP)) : 1 - out(clamp((elapsed - PULSE_UP) / PULSE_DOWN));
              const { icon, scale } = receiver, multiplier = 1 + .30 * punch;
              icon.setScale(scale.x * multiplier, scale.y * multiplier, scale.z);
            }
          }
        }
      };
      this.finish = finish;
      if (playCue) game.on(Game.EVENT_HIDE, hide);
      render();
      if (this.finish === finish) tween(clock).to(duration, { time: duration }, { onUpdate: render })
        .call(() => {
          if (this.finish !== finish) return;
          const complete = node.isValid && current();
          if (complete) land();
          finish(complete);
        }).start();
    });
  }

  public dispose(): void { this.finish?.(); }

  private layer(parent: Node, name: string): Graphics {
    const node = new Node(name); node.layer = parent.layer; node.parent = parent;
    node.addComponent(UITransform);
    return node.addComponent(Graphics);
  }

  private makeQueen(parent: Node, frame: SpriteFrame | null | undefined, amount: number):
    { cast: UIOpacity; halo: UIOpacity | null; aid: UIOpacity | null } {
    const root = new Node('HardLevelQueen');
    root.layer = parent.layer; root.parent = parent; root.active = false;
    let halo: UIOpacity | null = null;
    if (frame?.rect.width && frame.rect.height) {
      const glow = this.layer(root, 'QueenHalo');
      glow.node.setPosition(0, 55);
      for (const [radius, alpha] of [[205, 32], [174, 47], [143, 58]] as const) {
        glow.fillColor = new Color(239, 178, 112, alpha); glow.circle(0, 0, radius); glow.fill();
      }
      halo = glow.node.addComponent(UIOpacity);
      halo.opacity = 0;
      glow.node.active = false;
      const portrait = new Node('QueenPortrait'); portrait.layer = root.layer; portrait.parent = root;
      portrait.setPosition(0, 49);
      const { width, height } = frame.rect, fit = Math.min(345 / width, 380 / height);
      portrait.addComponent(UITransform).setContentSize(width * fit, height * fit);
      const sprite = portrait.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM; sprite.spriteFrame = frame;
    }
    const aid = amount > 0 ? this.makeAidBadge(root, halo !== null, amount) : null;
    return { cast: root.addComponent(UIOpacity), halo, aid };
  }

  /** A supply parcel with a plus seal, rather than a caption or an added button. */
  private makeAidBadge(parent: Node, hasPortrait: boolean, amount: number): UIOpacity {
    const art = this.layer(parent, 'QueenAidBadge');
    art.node.setPosition(hasPortrait ? 156 : 0, hasPortrait ? -144 : 0, 0);
    art.fillColor = new Color('#263F37'); art.circle(0, 0, 38); art.fill();
    art.lineWidth = 3; art.strokeColor = new Color('#A5DAC0'); art.circle(0, 0, 37); art.stroke();
    art.fillColor = new Color('#F4BF65'); art.roundRect(-23, -20, 46, 31, 6); art.fill();
    art.fillColor = new Color('#FFE4A0'); art.roundRect(-26, 7, 52, 11, 4); art.fill();
    art.lineWidth = 6; art.strokeColor = new Color('#8C542F');
    art.moveTo(0, -17); art.lineTo(0, 19); art.stroke();
    art.fillColor = new Color('#A5E7C3'); art.circle(27, 25, 15); art.fill();
    art.lineWidth = 3.5; art.strokeColor = new Color('#244338');
    art.moveTo(20, 25); art.lineTo(34, 25); art.moveTo(27, 18); art.lineTo(27, 32); art.stroke();
    if (amount > 1) {
      const node = new Node('QueenAidQuantity'); node.layer = art.node.layer; node.parent = art.node;
      node.setPosition(0, -10); node.addComponent(UITransform).setContentSize(45, 30);
      const label = node.addComponent(Label); label.string = `×${amount}`; label.fontSize = 23; label.lineHeight = 27;
      label.isBold = true; label.color = new Color('#3E291C');
      label.horizontalAlign = Label.HorizontalAlign.CENTER;
    }
    art.node.active = false;
    const opacity = art.node.addComponent(UIOpacity); opacity.opacity = 0;
    return opacity;
  }

  private makeArrow(parent: Node): UIOpacity {
    const art = this.layer(parent, 'HardSupplyArrow');
    art.moveTo(-40, -10); art.lineTo(8, -10); art.lineTo(8, -23); art.lineTo(42, 0);
    art.lineTo(8, 23); art.lineTo(8, 10); art.lineTo(-40, 10); art.close();
    art.fillColor = new Color('#FFE0A1'); art.fill();
    art.lineWidth = 5; art.strokeColor = new Color('#693B49'); art.stroke();
    const opacity = art.node.addComponent(UIOpacity);
    art.node.active = false;
    return opacity;
  }

  private makeReel(parent: Node, frame: SpriteFrame | null) {
    const icon = this.layer(parent, 'HardSupplyReel');
    const opacity = icon.node.addComponent(UIOpacity);
    opacity.opacity = 0;
    icon.node.active = false;
    return { icon, opacity, shovel: this.shovelSprite(icon.node, frame) };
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
