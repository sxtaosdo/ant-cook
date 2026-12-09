import { Color, Node, Sprite, SpriteFrame, Texture2D, UITransform, Vec3, view } from 'cc';
import type { EffectiveSpeedMultiplier } from './speedBoostPresentation';

const SWEEP_MS = 580;
const GLOW_RISE_MS = 150;
const GLOW_SETTLE_MS = 380;
const GLOW_FADE_MS = 300;
const GLOW_BREATH_MS = 3600;
const GLOW_BREATH_DEPTH = 0.16;
const EDGE_DRIFT_MS = 3200;
const EDGE_DRIFT_TURN = [0, 180, -90, 90] as const;
const RIM_RADIUS = 0.88;
const PALETTE = {
  1.5: [104, 248, 175, 174], // pale mint
  2: [36, 188, 107, 224],   // leaf green
  3: [9, 114, 63, 255],     // deep green
} as const;

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
function smooth(start: number, end: number, value: number): number {
  const t = clamp01((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}

interface LightLayer {
  readonly sprite: Sprite;
  readonly transform: UITransform;
  readonly frame: SpriteFrame;
  readonly texture: Texture2D;
  readonly parentTransform: UITransform;
}

/** One background treatment for all rates, plus the existing launch ring for earned rush. */
export class SpeedBoostScreen {
  private readonly viewPoint = new Vec3();
  private readonly source = new Vec3();
  private width = 0;
  private height = 0;
  private originX = 0;
  private originY = 0;
  private radius = 0;
  private baseAlpha = 0;
  private glowTime = 0;
  private driftTime = 0;
  private readonly drift: LightLayer[] = [];
  private armed = false;
  private waveDelayMs = 0;
  private waveStarted = false;
  private wave: LightLayer | null = null;
  private glow: LightLayer | null = null;

  public constructor(private readonly playRoot: Node, private readonly scenery: Node | null, private readonly rushOrigin: Node) {}

  public startRush(flightMs: number): void {
    this.baseAlpha = this.armed && this.glow?.sprite.node.active ? this.glow.sprite.color.a / this.breath() : 0;
    this.waveDelayMs = flightMs;
    this.waveStarted = false;
    this.armed = true;
  }

  public render(rate: EffectiveSpeedMultiplier, remainingMs: number, durationMs: number, visualDeltaMs: number): void {
    if (rate !== 1.5) {
      this.armed = false;
      if (this.wave) this.wave.sprite.node.active = false;
    }
    if (rate === 1) {
      this.glowTime = this.driftTime = 0;
      if (this.glow) this.glow.sprite.node.active = false;
      for (const edge of this.drift) edge.sprite.node.active = false;
      return;
    }
    this.glowTime = (this.glowTime + visualDeltaMs) % GLOW_BREATH_MS;
    this.driftTime = (this.driftTime + visualDeltaMs) % EDGE_DRIFT_MS;
    // Keep both the base and the drifting highlights on scenery, behind board and UI.
    if (!this.glow && this.scenery) {
      this.glow = this.layer(this.scenery, 'SpeedBackgroundGlow', (x, y) => {
        const side = smooth(0.78, 1, Math.abs(x));
        const cap = smooth(0.82, 1, Math.abs(y));
        return 0.43 * (side + cap - side * cap) + 0.06 * side * cap;
      });
      const parent = this.glow.sprite.node;
      EDGE_DRIFT_TURN.forEach((angle, index) => {
        const edge = this.layer(parent, `SpeedEdgeDrift${index}`, (x, y) =>
          (1 - smooth(-1, 1, x)) * (1 - smooth(0.05, 1, Math.abs(y))) ** 2, this.drift[0]);
        edge.sprite.node.angle = angle;
        this.drift.push(edge);
      });
    }
    const elapsed = durationMs - remainingMs - this.waveDelayMs;
    const waveReady = this.armed && elapsed >= 0;
    if (waveReady && !this.waveStarted) {
      this.waveStarted = true;
      this.width = 0; // Measure at impact, when the moving bolt reaches the speed control.
    }
    if (waveReady && elapsed < SWEEP_MS && !this.wave) this.wave = this.layer(this.playRoot, 'RushScreenWave', (x, y) => {
      const distance = Math.hypot(x, y);
      const rim = (distance - RIM_RADIUS) / 0.019;
      const bloom = (distance - RIM_RADIUS) / 0.044;
      return (0.55 * Math.exp(-0.5 * rim * rim) + 0.24 * Math.exp(-0.5 * bloom * bloom))
        * (1 - smooth(0.95, 1, distance));
    });
    this.fitViewport();
    const [r, g, b, steady] = PALETTE[rate];
    if (rate !== 1.5 || !this.armed) {
      this.setGlow(r, g, b, steady);
      return;
    }
    const wave = this.wave;
    if (wave) wave.sprite.node.active = waveReady && elapsed < SWEEP_MS;
    if (wave?.sprite.node.active) {
      const travel = elapsed / SWEEP_MS;
      const radius = 21 + (this.radius - 21) * travel ** 2; // Keep the original slow-to-fast 580 ms sweep.
      const diameter = 2 * radius / RIM_RADIUS;
      wave.transform.setContentSize(diameter, diameter);
      this.paint(wave.sprite, 110, 255, 228, 255 * (1 - 0.86 * smooth(0.57, 1, travel)));
    }
    const afterSweep = elapsed - SWEEP_MS, peak = steady + 43;
    const arrival = this.baseAlpha + (peak - this.baseAlpha) * smooth(0, GLOW_RISE_MS, afterSweep);
    const settle = (peak - steady) * smooth(GLOW_RISE_MS, GLOW_RISE_MS + GLOW_SETTLE_MS, afterSweep);
    this.setGlow(r, g, b, (arrival - settle) * smooth(0, GLOW_FADE_MS, remainingMs));
  }

  public dispose(): void {
    const textureOwner = this.drift[0];
    for (const edge of this.drift) {
      if (edge.sprite.isValid && edge.sprite.node.isValid) {
        edge.sprite.node.active = false;
        edge.sprite.spriteFrame = null;
      }
    }
    this.drift.length = 0;
    textureOwner?.frame.destroy();
    textureOwner?.texture.destroy();
    for (const layer of [this.wave, this.glow]) {
      if (!layer) continue;
      if (layer.sprite.isValid && layer.sprite.node.isValid) {
        layer.sprite.node.active = false;
        layer.sprite.spriteFrame = null;
        layer.sprite.node.destroy();
      }
      layer.frame.destroy();
      layer.texture.destroy();
    }
    this.armed = false;
    this.wave = this.glow = null;
  }

  private fitViewport(): void {
    const { width, height } = view.getVisibleSize();
    const { x, y } = view.getVisibleOrigin();
    if (width === this.width && height === this.height && x === this.originX && y === this.originY) return;
    this.width = width; this.height = height; this.originX = x; this.originY = y;
    const centerX = x + width / 2, centerY = y + height / 2;
    const glow = this.glow, wave = this.wave;
    if (glow && this.scenery) {
      this.viewPoint.set(centerX, centerY, 0);
      glow.parentTransform.convertToNodeSpaceAR(this.viewPoint, this.viewPoint);
      glow.transform.setContentSize(width / Math.abs(this.scenery.worldScale.x), height / Math.abs(this.scenery.worldScale.y));
      glow.sprite.node.setPosition(this.viewPoint);
      this.drift.forEach((edge, i) => {
        const along = i < 2 ? glow.transform.height : glow.transform.width;
        const across = i < 2 ? glow.transform.width * 0.10 : glow.transform.height * 0.08;
        edge.transform.setContentSize(across, along * 0.48);
      });
    }
    if (wave) {
      this.viewPoint.set(centerX, centerY, 0);
      wave.parentTransform.convertToNodeSpaceAR(this.viewPoint, this.viewPoint);
      wave.parentTransform.convertToNodeSpaceAR(this.rushOrigin.worldPosition, this.source);
      wave.sprite.node.setPosition(this.source);
      this.radius = Math.hypot(width / (2 * Math.abs(this.playRoot.worldScale.x)) + Math.abs(this.viewPoint.x - this.source.x),
        height / (2 * Math.abs(this.playRoot.worldScale.y)) + Math.abs(this.viewPoint.y - this.source.y));
    }
  }

  private breath(): number {
    // Change only edge intensity, not the mask or its transparent interior. This clock also runs at idle.
    return 1 - GLOW_BREATH_DEPTH * Math.sin(Math.PI * this.glowTime / GLOW_BREATH_MS) ** 2;
  }

  private setGlow(r: number, g: number, b: number, opacity: number): void {
    const sprite = this.glow?.sprite;
    if (!sprite) return;
    const alpha = Math.round(opacity * this.breath());
    sprite.node.active = alpha > 0;
    if (alpha > 0) this.paint(sprite, r, g, b, alpha);
    const { width, height } = this.glow!.transform;
    this.drift.forEach(({ sprite: light, transform }, i) => {
      const phase = (this.driftTime / EDGE_DRIFT_MS + i * 0.25) % 1;
      const travel = phase * 1.24 - 0.62;
      const intensity = Math.round(alpha * 0.43 * smooth(0, 0.20, phase) * (1 - smooth(0.80, 1, phase)));
      light.node.active = intensity > 0;
      if (!light.node.active) return;
      const side = (i % 2 === 0 ? -1 : 1);
      const outer = side * ((i < 2 ? width : height) - transform.width) / 2;
      if (i < 2) light.node.setPosition(outer, travel * height, 0);
      else light.node.setPosition(-side * travel * width, -outer, 0);
      this.paint(light, Math.round(r * 0.7 + 45), Math.round(g * 0.7 + 77), Math.round(b * 0.7 + 65), intensity);
    });
  }

  private paint(sprite: Sprite, r: number, g: number, b: number, value: number): void {
    const a = Math.round(value);
    const color = sprite.color;
    if (color.a !== a || color.r !== r || color.g !== g || color.b !== b) sprite.color = new Color(r, g, b, a);
  }

  private layer(parent: Node, name: string, opacity: (x: number, y: number) => number, shared?: LightLayer): LightLayer {
    // Static masks; the four moving highlights share a texture, and nothing uploads pixels per frame.
    const texture = shared?.texture ?? new Texture2D();
    const frame = shared?.frame ?? new SpriteFrame();
    if (!shared) {
      const size = 128;
      const rgba = new Uint8Array(size * size * 4).fill(255);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        rgba[(y * size + x) * 4 + 3] = Math.round(255 * opacity(2 * x / (size - 1) - 1, 2 * y / (size - 1) - 1));
      }
      texture.reset({ width: size, height: size, format: Texture2D.PixelFormat.RGBA8888 });
      texture.uploadData(rgba);
      frame.packable = false;
      frame.texture = texture;
    }
    const node = new Node(name);
    node.layer = parent.layer;
    node.active = false;
    node.parent = parent;
    const transform = node.addComponent(UITransform);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = frame;
    return { sprite, transform, frame, texture, parentTransform: parent.getComponent(UITransform)! };
  }
}
