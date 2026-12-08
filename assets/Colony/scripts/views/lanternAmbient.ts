import { _decorator, Color, Component, game, Node, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';

const { ccclass, property } = _decorator;
// Coordinates in the background illustration's own 750×1667 art space. No slots or game-state dependencies.
const LANTERNS = [[332, 620, 149], [-322, 388, 145], [-331, 13, 120], [317, -19, 134]] as const;

@ccclass('ColonyLanternAmbient')
export class ColonyLanternAmbient extends Component {
  @property public strength = 1;
  private readonly lights: Sprite[] = [];
  private frame: SpriteFrame | null = null;
  private texture: Texture2D | null = null;

  protected onEnable(): void {
    if (!this.frame) {
      const size = 64;
      const pixels = new Uint8Array(size * size * 4).fill(255);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const r = Math.hypot(2 * x / (size - 1) - 1, 2 * y / (size - 1) - 1);
        pixels[(y * size + x) * 4 + 3] = Math.round(255 * Math.max(0, 1 - r * r) ** 3);
      }
      const texture = this.texture = new Texture2D();
      texture.reset({ width: size, height: size, format: Texture2D.PixelFormat.RGBA8888 });
      texture.uploadData(pixels);
      const frame = this.frame = new SpriteFrame();
      frame.packable = false; frame.texture = texture;
      for (const [x, y, size] of LANTERNS) {
        const light = new Node('LanternHalo');
        light.layer = this.node.layer; light.parent = this.node;
        light.setPosition(x, y, 0);
        light.addComponent(UITransform).setContentSize(size, size * 1.12);
        const sprite = light.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM; sprite.spriteFrame = frame;
        this.lights.push(sprite);
      }
    }
    this.update();
  }

  protected update(): void {
    const time = game.totalTime / 1000;
    for (const [i, light] of this.lights.entries()) {
      const period = 4.7 + 0.19 * i;
      const pulse = 0.5 + 0.5 * Math.cos(2 * Math.PI * (time / period + 0.23 * i));
      const alpha = Math.min(110, Math.round((12 + 55 * pulse ** 1.4) * Math.max(0, this.strength)));
      if (light.color.a !== alpha || light.color.b !== 139) light.color = new Color(255, 209, 139, alpha);
    }
  }

  protected onDisable(): void { for (const sprite of this.lights) if (sprite.isValid) sprite.color = new Color(255, 209, 139, 0); }
  protected onDestroy(): void { this.frame?.destroy(); this.texture?.destroy(); this.lights.length = 0; }
}
