import { _decorator, Button, Color, Graphics, instantiate, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import mk from 'mk';

const { ccclass, property } = _decorator;

@ccclass('ColonySlotView')
/** 暂存槽 Prefab：内容根、六个锚点与色块图集。 */
export class ColonySlotView extends mk.StaticViewBase {
  @property(Node)
  private contentRoot: Node | null = null;

  @property([Node])
  private fixedSlots: Node[] = [];

  @property(SpriteFrame)
  private stackFrame: SpriteFrame | null = null;

  @property(SpriteFrame)
  private cargoFrame: SpriteFrame | null = null;
  private defaultSlotFrames: Array<SpriteFrame | null> = [];
  private defaultTrayEnabled = true;
  private rewardedOutline: Node | null = null;

  protected onLoad(): void {
    if (!this.contentRoot || !this.stackFrame || !this.cargoFrame || this.fixedSlots.length !== 6 || this.fixedSlots.some((slot) => !slot)) {
      throw new Error('Slot Prefab requires SlotContent, six anchors, and the stack and cargo frames');
    }
    const seventh = instantiate(this.fixedSlots[5]!);
    seventh.name = 'HoldingSlot7'; seventh.parent = this.contentRoot; seventh.active = false;
    this.fixedSlots = [...this.fixedSlots, seventh];
    this.defaultSlotFrames = this.fixedSlots.map(slot => slot.getComponent(Sprite)?.spriteFrame ?? null);
    this.defaultTrayEnabled = this.node.getComponent(Sprite)?.enabled ?? false;
  }

  /** 首关改用独立空槽，其他关卡恢复序列化外观。 */
  public setFirstLevelSkin(frame: SpriteFrame | null): void {
    const tray = this.node.getComponent(Sprite);
    if (tray) tray.enabled = frame ? false : this.defaultTrayEnabled;
    this.fixedSlots.forEach((slot, index) => {
      const sprite = slot.getComponent(Sprite);
      if (sprite) sprite.spriteFrame = frame ?? this.defaultSlotFrames[index] ?? null;
      slot.getComponent(UITransform)?.setContentSize(frame ? 100 : 96, frame ? 72 : 72);
    });
  }

  /** 槽位内容挂载点。 */
  public get content(): Node {
    if (!this.contentRoot) throw new Error('Slot Prefab is missing the SlotContent binding');
    return this.contentRoot;
  }

  /** Six serialized anchors and one matching runtime anchor for six-slot boards. */
  public get slots(): readonly Node[] { return this.fixedSlots; }

  public showRewardedSlot(index: number, onOpen: () => void): void {
    const anchor = this.fixedSlots[index];
    if (!anchor || anchor.active) return;
    if (!this.rewardedOutline) {
      const node = this.rewardedOutline = new Node('RewardedSlot');
      node.layer = anchor.layer; node.parent = this.content;
      node.addComponent(UITransform).setContentSize(94, 72);
      node.addComponent(Button).transition = Button.Transition.NONE;
      const art = node.addComponent(Graphics);
      art.fillColor = new Color('#50376E'); art.roundRect(-43, -31, 86, 62, 13); art.fill();
      art.strokeColor = new Color('#C1A9D1'); art.lineWidth = 3; art.roundRect(-43, -31, 86, 62, 13); art.stroke();
      art.strokeColor = new Color('#FFE5BD'); art.lineWidth = 3; art.roundRect(-26, 3, 16, 18, 7); art.stroke();
      art.fillColor = new Color('#FFE5BD'); art.roundRect(-30, -12, 24, 20, 4); art.fill();
      art.fillColor = new Color('#D6BFEC'); art.roundRect(3, -13, 31, 25, 6); art.fill();
      art.fillColor = new Color('#50376E'); art.moveTo(14, -7); art.lineTo(26, 0); art.lineTo(14, 6); art.close(); art.fill();
    }
    const outline = this.rewardedOutline;
    outline.setPosition(anchor.position);
    outline.targetOff(this);
    outline.on(Button.EventType.CLICK, onOpen, this);
    outline.active = true;
  }

  public hideRewardedSlot(): void {
    if (!this.rewardedOutline) return;
    this.rewardedOutline.active = false;
    this.rewardedOutline.targetOff(this);
  }

  /** 数字组/槽内 token 用 SpriteFrame。 */
  public get stackSpriteFrame(): SpriteFrame {
    if (!this.stackFrame) throw new Error('Slot Prefab is missing the stack frame');
    return this.stackFrame;
  }

  /** 携带物 SpriteFrame。 */
  public get cargoSpriteFrame(): SpriteFrame {
    if (!this.cargoFrame) throw new Error('Slot Prefab is missing the cargo frame');
    return this.cargoFrame;
  }
}
