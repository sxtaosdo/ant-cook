import { _decorator, Color, Component, Label, Node, Sprite, SpriteFrame } from 'cc';
import type { ProgressRow } from '../../progress/script/progressModel';
const { ccclass, property } = _decorator;

@ccclass('ColonyShopRow')
export class ColonyShopRow extends Component {
  @property(Label) public quantityLabel: Label | null = null;
  @property(Label) public nameLabel: Label | null = null;
  @property(Label) public statusLabel: Label | null = null;
  @property(Sprite) public productImage: Sprite | null = null;
  @property(Node) public actionButton: Node | null = null;
  @property(Sprite) public actionImage: Sprite | null = null;
  @property(Label) public actionLabel: Label | null = null;
  @property(SpriteFrame) public smallFrame: SpriteFrame | null = null;
  @property(SpriteFrame) public bagFrame: SpriteFrame | null = null;
  @property(SpriteFrame) public chestFrame: SpriteFrame | null = null;
  @property(SpriteFrame) public trowelFrame: SpriteFrame | null = null;
  @property(SpriteFrame) public compassFrame: SpriteFrame | null = null;
  @property(Sprite) public cardImage: Sprite | null = null;
  @property(SpriteFrame) public freeCardFrame: SpriteFrame | null = null;
  @property(SpriteFrame) public paidCardFrame: SpriteFrame | null = null;

  public render(row: ProgressRow): void {
    const product = row.shopProduct;
    if (!product || !this.quantityLabel || !this.nameLabel || !this.statusLabel || !this.productImage
      || !this.actionButton || !this.actionImage || !this.actionLabel || !this.smallFrame || !this.bagFrame || !this.chestFrame) {
      throw new Error('Shop row binding is missing');
    }
    // A vertex tint keeps disabled rows on the same sprite material as enabled rows.
    this.actionImage.color = new Color(row.enabled ? '#FFFFFF' : '#D8DEE6');
    this.actionLabel.color = new Color('#211710');
    if (product.kind === 'tool') {
      const frame = product.tool === 'trowel' ? this.trowelFrame : this.compassFrame;
      if (!frame) throw new Error('Stored tool image binding is missing');
      this.quantityLabel.string = `库存 ${product.stock}`;
      this.nameLabel.string = row.title;
      if (product.claimed) this.statusLabel.string = '已购买，重新打开可再购';
      else this.statusLabel.string = row.enabled ? '永久库存 · 免费次数优先' : '金币不足';
      this.productImage.spriteFrame = frame;
      if (this.cardImage && this.paidCardFrame) this.cardImage.spriteFrame = this.paidCardFrame;
      this.actionLabel.string = row.button;
      return;
    }
    this.quantityLabel.string = `${product.diamonds} 钻石`;
    this.nameLabel.string = product.priceYuan === undefined ? '新老玩家体验礼包' : '钻石补给';
    this.statusLabel.string = product.priceYuan === undefined ? product.claimed ? '已领取' : '一次性免费领取' : '充值暂未开放';
    this.productImage.spriteFrame = product.image === 'diamonds-small' ? this.smallFrame : product.image === 'diamonds-bag' ? this.bagFrame : this.chestFrame;
    if (this.cardImage && this.freeCardFrame && this.paidCardFrame) this.cardImage.spriteFrame = product.priceYuan === undefined ? this.freeCardFrame : this.paidCardFrame;
    this.actionLabel.string = row.button;
  }
}
