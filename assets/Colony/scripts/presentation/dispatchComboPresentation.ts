import { Color, Graphics, Label, Node, tween, Tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { DISPATCH_RUSH_MULTIPLIER, type DispatchComboStatus } from '../application/dispatchCombo';
import { SpeedBoostScreen } from './speedBoostScreen';
import { drawSpeedBolt } from './speedBolt';
import { RollingNumber } from './rollingNumber';
import type { EffectiveSpeedMultiplier } from './speedBoostPresentation';

const BADGE_HEIGHT = 38;
const BADGE_PADDING = 11;
const ICON_SIZE = 32;
const ICON_GAP = 7;
const TEXT_GAP = 5;
const RUSH_GAP = 13;
const RUSH_WIDTH = 38;
const RUSH_HEIGHT = 35;
const RUSH_BREATH_MS = 1120;
const RUSH_POP_PEAK_MS = 90;
const RUSH_POP_END_MS = 315;
const RING_RADIUS = 13;
const RING_STEPS = 48;
const BROWN = new Color('#593421');
const CREAM = new Color('#FFF3CF');
const GOLD = new Color('#FFD779');
const DARK = new Color('#4A291D');
const WARNING = new Color('#FFAA89');
const RUSH_MINT = new Color('#9EF1D7');
const RUSH_DARK = new Color('#184438');

/** Non-interactive: streak, earned rush and the legacy speed control are separate signals. */
export class DispatchComboPresentation {
  private readonly root: Node;
  private readonly badge: Node;
  private readonly plate: Graphics;
  private readonly caption: Label;
  private readonly suffix: Label;
  private readonly ring: Graphics;
  private readonly icon: Node;
  private readonly meter: Label;
  private readonly widths = new Map<string, number>();
  private badgeWidth = 0;
  private badgeLayout = '';
  private readonly rushTag: Node;
  private readonly rushBolt: Node;
  private readonly rushGlow: UIOpacity;
  private readonly speedScreen: SpeedBoostScreen;
  private rushPhaseMs = 0;
  private rushPopMs = RUSH_POP_END_MS;
  private count = 0;
  private lastMilestone = 0;
  private announced = 0;
  private drawnRingStep = -1;

  public constructor(parent: Node, scenery: Node | null, playRoot: Node) {
    this.root = this.node(parent, 'DispatchCombo', 0, 0);
    this.root.setPosition(0, -36);
    this.badge = this.node(this.root, 'ComboBadge', 0, BADGE_HEIGHT);
    this.badge.active = false;
    this.speedScreen = new SpeedBoostScreen(playRoot, scenery, this.badge);
    this.plate = this.badge.addComponent(Graphics);
    this.icon = this.node(this.badge, 'ComboIcon', ICON_SIZE, ICON_SIZE);
    const icon = this.icon.addComponent(Graphics);
    icon.fillColor = DARK;
    icon.circle(0, 0, 16);
    icon.fill();
    icon.lineWidth = 3;
    icon.strokeColor = new Color('#88593A');
    icon.circle(0, 0, RING_RADIUS);
    icon.stroke();
    drawSpeedBolt(icon, 0, 0, 1, GOLD);
    this.ring = this.node(this.icon, 'ComboRing', ICON_SIZE, ICON_SIZE).addComponent(Graphics);
    this.caption = this.label(this.badge, 'ComboCaption', 1, BADGE_HEIGHT, 0, 26);
    this.caption.horizontalAlign = Label.HorizontalAlign.RIGHT;
    this.suffix = this.label(this.badge, 'ComboSuffix', 1, BADGE_HEIGHT, 0, 26);
    this.suffix.horizontalAlign = Label.HorizontalAlign.LEFT;
    this.meter = this.label(this.badge, 'ComboMetrics', 1, BADGE_HEIGHT, 0, 26);
    this.meter.overflow = Label.Overflow.NONE;
    this.meter.node.active = false;
    this.rushTag = this.node(this.root, 'RushTag', RUSH_WIDTH, RUSH_HEIGHT);
    this.rushTag.active = false;
    const tagArt = this.rushTag.addComponent(Graphics);
    tagArt.fillColor = RUSH_DARK;
    tagArt.roundRect(-RUSH_WIDTH / 2, -RUSH_HEIGHT / 2, RUSH_WIDTH, RUSH_HEIGHT, 12);
    tagArt.fill();
    tagArt.fillColor = RUSH_MINT;
    tagArt.roundRect(-RUSH_WIDTH / 2 + 2, -RUSH_HEIGHT / 2 + 2, RUSH_WIDTH - 4, RUSH_HEIGHT - 4, 10);
    tagArt.fill();
    const glint = this.node(this.rushTag, 'RushGlint', RUSH_WIDTH, RUSH_HEIGHT);
    const glow = glint.addComponent(Graphics);
    glow.fillColor = new Color('#F2FFF3');
    glow.roundRect(2 - RUSH_WIDTH / 2, 2 - RUSH_HEIGHT / 2, RUSH_WIDTH - 4, RUSH_HEIGHT - 4, 10);
    glow.fill();
    this.rushGlow = glint.addComponent(UIOpacity);
    this.rushGlow.opacity = 0;
    this.rushBolt = this.node(this.rushTag, 'RushBolt', RUSH_WIDTH, RUSH_HEIGHT);
    drawSpeedBolt(this.rushBolt.addComponent(Graphics), 0, 0, 1.43, RUSH_DARK);
  }

  public render(combo: DispatchComboStatus, rate: EffectiveSpeedMultiplier, visualDeltaMs = 0): void {
    this.count = combo.count;
    const active = rate === DISPATCH_RUSH_MULTIPLIER;
    const milestone = combo.count - combo.count % combo.target;
    const crossed = milestone > this.lastMilestone;
    this.lastMilestone = milestone;
    if (this.badge.active !== (combo.count > 0)) this.badge.active = combo.count > 0;
    if (!combo.count) {
      if (this.announced) this.clearAnnouncement();
      RollingNumber.write(this.caption, 0, { format: () => '', snap: true });
    } else if (crossed) {
      this.announce(milestone);
      if (active) this.speedScreen.startRush();
    }
    this.speedScreen.render(rate, combo.remainingMs, combo.durationMs, visualDeltaMs);
    this.showRush(active, crossed, visualDeltaMs);
    if (combo.count > 0) {
      // The arc measures the time to keep the streak, never the earned boost.
      const step = Math.ceil(RING_STEPS * combo.continuityMs / combo.windowMs);
      if (step !== this.drawnRingStep) this.drawRing(step);
      this.drawCaption();
    }
    this.placeRush();
  }

  private placeRush(): void {
    if (!this.rushTag.active) return;
    const x = this.badge.active ? this.badgeWidth / 2 + RUSH_GAP + RUSH_WIDTH / 2 : 0;
    if (this.rushTag.position.x !== x) this.rushTag.setPosition(x, 0, 0);
  }

  private showRush(active: boolean, crossed: boolean, deltaMs: number): void {
    const changed = this.rushTag.active !== active;
    if (changed) this.rushTag.active = active;
    if (!active) {
      if (changed) {
        this.rushPhaseMs = 0;
        this.rushPopMs = RUSH_POP_END_MS;
        this.rushGlow.opacity = 0;
        this.rushBolt.setScale(Vec3.ONE);
      }
      return;
    }
    if (changed || crossed) this.rushPhaseMs = this.rushPopMs = 0;
    else if (deltaMs > 0) {
      this.rushPhaseMs = (this.rushPhaseMs + deltaMs) % RUSH_BREATH_MS;
      this.rushPopMs = Math.min(RUSH_POP_END_MS, this.rushPopMs + deltaMs);
    } else return;
    // A clear impact on activation/refresh, then a visible but local pulse during earned speed.
    const t = this.rushPopMs;
    const impact = t < RUSH_POP_PEAK_MS ? 1 - (1 - t / RUSH_POP_PEAK_MS) ** 2
      : ((RUSH_POP_END_MS - t) / (RUSH_POP_END_MS - RUSH_POP_PEAK_MS)) ** 2;
    const breath = Math.sin(Math.PI * this.rushPhaseMs / RUSH_BREATH_MS) ** 2;
    const scale = 0.96 + 0.25 * breath + 0.46 * impact;
    this.rushBolt.setScale(scale, scale, 1);
    this.rushGlow.opacity = Math.round(25 + 72 * breath + 151 * impact);
  }

  public dispose(): void {
    this.speedScreen.dispose();
    Tween.stopAllByTarget(this.caption.node);
    if (this.root.isValid) this.root.destroy();
  }

  private announce(milestone: number): void {
    const digits = this.caption.node;
    Tween.stopAllByTarget(digits);
    this.announced = milestone;
    this.drawCaption();
    digits.setScale(0.94, 0.88, 1);
    tween(digits).to(0.095, { scale: new Vec3(1.10, 1.22, 1) }, { easing: 'quadOut' })
      .to(0.125, { scale: Vec3.ONE }, { easing: 'quadOut' }).delay(0.68).call(() => {
        this.announced = 0;
        this.drawCaption();
        this.placeRush();
      }).start();
  }

  private clearAnnouncement(): void {
    Tween.stopAllByTarget(this.caption.node);
    this.caption.node.setScale(Vec3.ONE);
    this.announced = 0;
  }

  private drawCaption(): void {
    const value = this.announced || this.count;
    const suffix = this.announced ? 'Combo!' : 'Combo';
    const digits = '8'.repeat(String(value).length);
    const layout = digits + suffix;
    if (layout !== this.badgeLayout) {
      this.badgeLayout = layout;
      const digitWidth = this.measure(digits), textWidth = this.measure(suffix);
      const width = this.badgeWidth = 2 * BADGE_PADDING + ICON_SIZE + ICON_GAP + digitWidth + TEXT_GAP + textWidth;
      const left = BADGE_PADDING - width / 2;
      this.badge.getComponent(UITransform)!.setContentSize(width, BADGE_HEIGHT);
      this.icon.setPosition(left + ICON_SIZE / 2, 0, 0);
      const place = (label: Label, x: number, w: number): void => {
        label.node.setPosition(x + w / 2, 0, 0);
        label.node.getComponent(UITransform)!.setContentSize(w, BADGE_HEIGHT);
      };
      place(this.caption, left + ICON_SIZE + ICON_GAP, digitWidth);
      place(this.suffix, left + ICON_SIZE + ICON_GAP + digitWidth + TEXT_GAP, textWidth);
      this.suffix.string = suffix;
      this.drawBadgePlate();
    }
    RollingNumber.write(this.caption, value, { duration: 0.11, snap: this.announced > 0, impact: true });
  }

  private measure(text: string): number {
    const known = this.widths.get(text);
    if (known !== undefined) return known;
    this.meter.string = text;
    this.meter.updateRenderData(true);
    const width = Math.ceil(Math.max(this.meter.node.getComponent(UITransform)!.width, 14 * text.length)) + 3;
    this.widths.set(text, width);
    return width;
  }

  private drawBadgePlate(): void {
    const width = this.badgeWidth;
    this.plate.clear();
    this.plate.fillColor = this.announced ? new Color('#BF7934') : DARK;
    this.plate.roundRect(-width / 2, -BADGE_HEIGHT / 2, width, BADGE_HEIGHT, BADGE_HEIGHT / 2);
    this.plate.fill();
    this.plate.fillColor = this.announced ? GOLD : BROWN;
    this.plate.roundRect(-width / 2 + 2, -BADGE_HEIGHT / 2 + 2, width - 4, BADGE_HEIGHT - 4, BADGE_HEIGHT / 2 - 2);
    this.plate.fill();
    this.caption.color = this.suffix.color = this.announced ? DARK : CREAM;
  }

  private drawRing(step: number): void {
    this.drawnRingStep = step;
    const art = this.ring;
    art.clear();
    if (step <= 0) return;
    art.lineWidth = 3;
    art.strokeColor = step <= RING_STEPS / 4 ? WARNING : GOLD;
    art.moveTo(0, RING_RADIUS);
    for (let i = 1; i <= step; i++) {
      const angle = Math.PI * 2 * i / RING_STEPS;
      art.lineTo(RING_RADIUS * Math.sin(angle), RING_RADIUS * Math.cos(angle));
    }
    art.stroke();
  }

  private label(parent: Node, name: string, width: number, height: number, x: number, fontSize: number): Label {
    const node = this.node(parent, name, width, height);
    node.setPosition(x, 0);
    const label = node.addComponent(Label);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.fontSize = fontSize;
    label.lineHeight = fontSize + 2;
    label.isBold = true;
    label.enableWrapText = false;
    label.overflow = Label.Overflow.SHRINK;
    return label;
  }

  private node(parent: Node, name: string, width: number, height: number): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform).setContentSize(width, height);
    return node;
  }
}
