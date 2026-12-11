import { type BitmapFont, Color, Graphics, Label, Node, tween, Tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { DISPATCH_RUSH_MULTIPLIER, type DispatchComboStatus } from '../application/dispatchCombo';
import { SpeedBoostScreen } from './speedBoostScreen';
import { drawSpeedBolt } from './speedBolt';
import { RollingNumber } from './rollingNumber';
import { RUSH_TONE_NAMES, RUSH_VOICE_NAMES, type RushSoundName } from './colonyViews';
import type { EffectiveSpeedMultiplier } from './speedBoostPresentation';

const BADGE_HEIGHT = 38;
// Top alignment in this centered box cancels the bitmap's ~4 px low ink.
const BITMAP_CAPTION_HEIGHT = 35;
const BADGE_PADDING = 11;
const ICON_SIZE = 32;
const ICON_GAP = 7;
const TEXT_GAP = 5;
const RUSH_FLIGHT_MS = 260;
const PRAISE = ['Great!', 'Amazing!', 'Incredible!', 'Unbelievable!'] as const;
const PRAISE_DELAY_MS = 405; // Match the recorded note + gap baked into the combined clips.
const PRAISE_HOLD_MS = 1200;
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

/** The streak keeps its own badge; earned speed lands on the shared HUD control. */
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
  private readonly rushFlight: Node;
  private readonly rushGlow: UIOpacity | null;
  private readonly speedScreen: SpeedBoostScreen;
  private readonly flightSpace: UITransform;
  private readonly flightFrom = new Vec3();
  private readonly flightTo = new Vec3();
  private rushing = false;
  private count = 0;
  private lastMilestone = 0;
  private announced = 0;
  private drawnRingStep = -1;
  private cue: { award: number; landed: boolean; spoken: boolean } | null = null;
  private praise = '';

  public constructor(parent: Node, scenery: Node | null, playRoot: Node, private readonly speedBolt: Node | null,
    private readonly sound?: { play(name: RushSoundName): void; stop(): void }, private readonly ink: BitmapFont | null = null) {
    this.root = this.node(parent, 'DispatchCombo', 0, 0);
    this.root.setPosition(0, -36);
    this.badge = this.node(this.root, 'ComboBadge', 0, BADGE_HEIGHT);
    this.badge.active = false;
    this.speedScreen = new SpeedBoostScreen(playRoot, scenery, speedBolt ?? this.badge);
    this.flightSpace = playRoot.getComponent(UITransform)!;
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
    if (this.ink) this.caption.verticalAlign = this.suffix.verticalAlign = Label.VerticalAlign.TOP;
    this.meter = this.label(this.badge, 'ComboMetrics', 1, BADGE_HEIGHT, 0, 26);
    this.meter.overflow = Label.Overflow.NONE;
    this.meter.node.active = false;
    this.rushFlight = this.node(playRoot, 'RushBoltFlight', 38, 38);
    this.rushFlight.active = false;
    const flightArt = this.rushFlight.addComponent(Graphics);
    flightArt.fillColor = RUSH_DARK; flightArt.circle(0, 0, 19); flightArt.fill();
    flightArt.fillColor = RUSH_MINT; flightArt.circle(0, 0, 16); flightArt.fill();
    drawSpeedBolt(flightArt, 0, 0, 1.55, RUSH_DARK);
    const button = speedBolt?.parent;
    this.rushGlow = button ? this.node(button, 'RushButtonGlow', 34, 34).addComponent(UIOpacity) : null;
    if (this.rushGlow && speedBolt) {
      const glint = this.rushGlow.node;
      glint.setSiblingIndex(speedBolt.getSiblingIndex());
      const art = glint.addComponent(Graphics);
      art.fillColor = new Color('#F2FFF3'); art.circle(0, 0, 16); art.fill();
      art.strokeColor = RUSH_MINT; art.lineWidth = 3; art.circle(0, 0, 16); art.stroke();
      this.rushGlow.opacity = 0;
      glint.active = false;
    }
  }

  public render(combo: DispatchComboStatus, rate: EffectiveSpeedMultiplier, visualDeltaMs = 0): void {
    this.count = combo.count;
    const active = rate === DISPATCH_RUSH_MULTIPLIER;
    const milestone = combo.milestone ?? 0;
    const crossed = milestone > this.lastMilestone;
    this.lastMilestone = milestone;
    if (this.badge.active !== (combo.count > 0)) this.badge.active = combo.count > 0;
    if (!combo.count) {
      if (this.announced) this.clearAnnouncement();
      RollingNumber.write(this.caption, 0, { format: () => '', snap: true });
    } else if (crossed) {
      this.announce(milestone);
      if (active) {
        this.flightSpace.convertToNodeSpaceAR(this.icon.worldPosition, this.flightFrom);
        this.speedScreen.startRush(this.speedBolt ? RUSH_FLIGHT_MS + RUSH_POP_PEAK_MS : 0);
        this.clearCue();
        if (combo.awards) this.cue = { award: combo.awards, landed: false, spoken: false };
      }
    }
    const age = combo.durationMs - combo.remainingMs;
    this.showRush(active, age);
    this.speedScreen.render(rate, combo.remainingMs, combo.durationMs, visualDeltaMs);
    this.renderCue(active && combo.count > 0, age);
    if (combo.count > 0) {
      // The arc measures the time to keep the streak, never the earned boost.
      const step = Math.ceil(RING_STEPS * combo.continuityMs / combo.windowMs);
      if (step !== this.drawnRingStep) this.drawRing(step);
      this.drawCaption();
    }
  }

  private renderCue(current: boolean, elapsed: number): void {
    if (!current) { this.clearCue(); return; }
    const cue = this.cue, impact = this.speedBolt ? RUSH_FLIGHT_MS : 0;
    if (!cue || elapsed < impact) return;
    const index = cue.award - 3;
    if (!cue.landed) {
      cue.landed = true;
      if (elapsed <= impact + 275) this.sound?.play(RUSH_VOICE_NAMES[index] ?? RUSH_TONE_NAMES[Math.min(cue.award, 6) - 1]!);
    }
    if (!cue.spoken && PRAISE[index] && elapsed >= impact + PRAISE_DELAY_MS) {
      cue.spoken = true;
      if (elapsed <= impact + PRAISE_DELAY_MS + 275) {
        this.praise = PRAISE[index];
      }
    }
    if (elapsed >= impact + PRAISE_DELAY_MS + PRAISE_HOLD_MS) this.praise = '';
  }

  private clearCue(): void { this.cue = null; this.praise = ''; }

  /** Drop late cues immediately; stop started audio only on an actual lifecycle interruption. */
  public hush(): void { this.clearCue(); this.sound?.stop(); }

  private showRush(active: boolean, elapsed: number): void {
    const bolt = this.speedBolt, glow = this.rushGlow;
    if (!active || !bolt?.isValid || !glow?.node.isValid) {
      this.clearRush();
      return;
    }
    this.rushing = true;
    const fly = elapsed < RUSH_FLIGHT_MS;
    this.rushFlight.active = fly;
    glow.node.active = !fly;
    if (fly) {
      this.flightSpace.convertToNodeSpaceAR(bolt.worldPosition, this.flightTo);
      const { x, y, z } = this.flightFrom, to = this.flightTo;
      const t = Math.max(0, elapsed) / RUSH_FLIGHT_MS, travel = t * t * (3 - 2 * t);
      this.rushFlight.setPosition(x + (to.x - x) * travel, y + (to.y - y) * travel + 32 * Math.sin(Math.PI * t), z);
      const size = 1 - 0.36 * t;
      this.rushFlight.setScale(size, size, 1);
      bolt.setScale(Vec3.ONE);
      return;
    }
    const landed = elapsed - RUSH_FLIGHT_MS, t = Math.min(landed, RUSH_POP_END_MS);
    const impact = t < RUSH_POP_PEAK_MS ? 1 - (1 - t / RUSH_POP_PEAK_MS) ** 2
      : ((RUSH_POP_END_MS - t) / (RUSH_POP_END_MS - RUSH_POP_PEAK_MS)) ** 2;
    // Keep breathing out of the impact so the sweep starts at the actual scale peak.
    const breath = Math.sin(Math.PI * (Math.max(0, landed - RUSH_POP_END_MS) % RUSH_BREATH_MS) / RUSH_BREATH_MS) ** 2;
    const scale = 1 + 0.20 * breath + 0.42 * impact;
    bolt.setScale(scale, scale, 1);
    glow.node.setPosition(bolt.position);
    glow.opacity = Math.round(25 + 72 * breath + 151 * impact);
  }

  private clearRush(): void {
    if (!this.rushing) return;
    this.rushing = false;
    if (this.rushFlight.isValid) this.rushFlight.active = false;
    if (this.speedBolt?.isValid) this.speedBolt.setScale(Vec3.ONE);
    if (this.rushGlow?.node.isValid) { this.rushGlow.opacity = 0; this.rushGlow.node.active = false; }
  }

  public dispose(): void {
    this.hush();
    this.clearRush();
    if (this.rushFlight.isValid) this.rushFlight.destroy();
    if (this.rushGlow?.node.isValid) this.rushGlow.node.destroy();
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
      }).start();
  }

  private clearAnnouncement(): void {
    Tween.stopAllByTarget(this.caption.node);
    this.caption.node.setScale(Vec3.ONE);
    this.announced = 0;
  }

  private drawCaption(): void {
    const value = this.announced || this.count;
    const suffix = this.praise || (this.announced ? 'Combo!' : 'Combo');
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
        label.node.getComponent(UITransform)!.setContentSize(w, this.ink ? BITMAP_CAPTION_HEIGHT : BADGE_HEIGHT);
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
    if (this.ink) label.font = this.ink;
    else label.isBold = true;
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
