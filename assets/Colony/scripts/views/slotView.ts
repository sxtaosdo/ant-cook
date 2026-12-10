import { _decorator, Button, Color, Graphics, instantiate, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import mk from 'mk';
import { SLOT_TOKEN_SEAT_Y } from '../application/transportCadence';
import type { RestockGraphics } from '../presentation/restockBridge';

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
  private tray: Graphics | null = null;
  private rackLast = 0;
  private rewardedOutline: Node | null = null;
  private readonly recallButtons: Node[] = [];

  protected onLoad(): void {
    if (!this.contentRoot || !this.stackFrame || !this.cargoFrame || this.fixedSlots.length !== 6 || this.fixedSlots.some((slot) => !slot)) {
      throw new Error('Slot Prefab requires SlotContent, six anchors, and the stack and cargo frames');
    }
    const seventh = instantiate(this.fixedSlots[5]!);
    seventh.name = 'HoldingSlot7'; seventh.parent = this.contentRoot; seventh.active = false;
    this.fixedSlots = [...this.fixedSlots, seventh];
    const oldTray = this.node.getComponent(Sprite);
    if (oldTray) oldTray.enabled = false;
    for (const slot of this.fixedSlots) {
      const sprite = slot.getComponent(Sprite);
      if (sprite) sprite.enabled = false;
    }
    const rack = new Node('SlotRack');
    rack.layer = this.content.layer; rack.parent = this.content; rack.setSiblingIndex(0);
    rack.addComponent(UITransform);
    this.tray = rack.addComponent(Graphics);
  }

  public get restockArt(): RestockGraphics[] {
    return [
      ...(this.tray ? [{ source: this.tray.node, paint: (art: Graphics) => this.drawRack(art, this.rackLast) }] : []),
      ...(this.rewardedOutline ? [{ source: this.rewardedOutline, paint: (art: Graphics) => this.drawAdCover(art) }] : []),
    ];
  }

  /** One wooden tray, with identical recessed pockets under the normal slots and ad cover. */
  private drawRack(art: Graphics, lastIndex: number): void {
    const anchors = this.fixedSlots.slice(0, lastIndex + 1);
    const left = anchors[0]!.position.x - 54, right = anchors.at(-1)!.position.x + 54;
    const width = right - left, y = anchors[0]!.position.y;
    art.clear();
    const plate = (bottom: number, height: number, color: string): void => {
      art.fillColor = new Color(color); art.roundRect(left, y + bottom, width, height, 19); art.fill();
    };
    plate(-47, 90, '#60403766');
    plate(-42, 84, '#8A593E');
    plate(-33, 76, '#C89460');
    art.strokeColor = new Color('#F8D7A1'); art.lineWidth = 2.5;
    art.roundRect(left + 3, y - 31, width - 6, 71, 17); art.stroke();
    for (const anchor of anchors) {
      const x = anchor.position.x, center = anchor.position.y;
      const pocket = (dx: number, dy: number, w: number, h: number, r: number, color: string): void => {
        art.fillColor = new Color(color); art.roundRect(x + dx, center + dy, w, h, r); art.fill();
      };
      pocket(-46, -29, 92, 65, 13, '#EFC590');
      pocket(-44, -26, 88, 61, 12, '#51594F');
      pocket(-41, -23, 82, 50, 10, '#879486');
      pocket(-34, -17, 68, 11, 5, '#97A396');
      pocket(-10, -30, 20, 3, 1.5, '#F9DCAD');
    }
  }

  /** 槽位内容挂载点。 */
  public get content(): Node {
    if (!this.contentRoot) throw new Error('Slot Prefab is missing the SlotContent binding');
    return this.contentRoot;
  }

  /** Six serialized anchors and one matching runtime anchor for six-slot boards. */
  public get slots(): readonly Node[] { return this.fixedSlots; }

  /** Paint the base rack even when the mode does not offer an ad slot. */
  public showBaseSlots(count: number): void {
    this.hideRewardedSlot();
    this.rackLast = Math.min(this.fixedSlots.length, Math.max(1, count)) - 1;
    if (this.tray) this.drawRack(this.tray, this.rackLast);
  }

  public showRewardedSlot(index: number, onOpen: () => void): void {
    const anchor = this.fixedSlots[index];
    if (!anchor || anchor.active) return;
    this.rackLast = index;
    this.drawRack(this.tray!, index);
    if (!this.rewardedOutline) {
      const node = this.rewardedOutline = new Node('RewardedSlot');
      node.layer = anchor.layer; node.parent = this.content;
      node.addComponent(UITransform).setContentSize(94, 72);
      node.addComponent(Button).transition = Button.Transition.SCALE;
      this.drawAdCover(node.addComponent(Graphics));
    }
    const outline = this.rewardedOutline;
    outline.setPosition(anchor.position);
    outline.targetOff(this);
    outline.on(Button.EventType.CLICK, onOpen, this);
    outline.active = true;
  }

  private drawAdCover(art: Graphics): void {
    art.fillColor = new Color('#734632'); art.roundRect(-43, -25, 86, 58, 12); art.fill();
    art.fillColor = new Color('#D99146'); art.roundRect(-41, -20, 82, 52, 11); art.fill();
    art.strokeColor = new Color('#FFD693'); art.lineWidth = 2;
    art.roundRect(-37, -16, 74, 44, 8); art.stroke();
    art.fillColor = new Color('#69402D'); art.roundRect(-30, -11, 44, 34, 8); art.fill();
    art.fillColor = new Color('#FFF0CB');
    art.moveTo(-14, -3); art.lineTo(1, 6); art.lineTo(-14, 15); art.close(); art.fill();
    art.strokeColor = new Color('#633E29'); art.lineWidth = 3;
    art.roundRect(20, 3, 11, 14, 5); art.stroke();
    art.fillColor = new Color('#633E29'); art.roundRect(17, -6, 17, 15, 4); art.fill();
  }

  public hideRewardedSlot(): void {
    if (!this.rewardedOutline) return;
    this.rewardedOutline.active = false;
    this.rewardedOutline.targetOff(this);
  }

  /** Detached hit areas never enter the board presenter's pool of slot tokens. */
  public setRecallTargets(indices: readonly number[], onSelect?: (index: number) => void): void {
    this.fixedSlots.forEach((anchor, index) => {
      let node = this.recallButtons[index];
      const target = Boolean(onSelect && anchor.active && indices.includes(index));
      if (!node && !target) return;
      if (!node) {
        node = this.recallButtons[index] = new Node(`RecallSlot-${index + 1}`);
        node.layer = anchor.layer; node.parent = this.content;
        node.addComponent(UITransform).setContentSize(96, 88);
        node.addComponent(Button).transition = Button.Transition.SCALE;
        const art = node.addComponent(Graphics);
        art.strokeColor = new Color('#24554B'); art.lineWidth = 8;
        art.roundRect(-43, -34, 86, 68, 13); art.stroke();
        art.strokeColor = new Color('#BAFFE7'); art.lineWidth = 4;
        art.roundRect(-43, -34, 86, 68, 13); art.stroke();
      }
      node.active = target;
      node.targetOff(this);
      if (target) {
        node.setPosition(anchor.position.x, anchor.position.y + SLOT_TOKEN_SEAT_Y, anchor.position.z);
        node.setSiblingIndex(this.content.children.length - 1);
        node.on(Button.EventType.CLICK, () => onSelect?.(index), this);
      }
    });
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
