import { _decorator, BlockInputEvents, Button, Color, Graphics, Label, Mask, Node, ScrollView, Sprite, SpriteFrame, UITransform, Vec2, view } from 'cc';
import { ColonyPopupView } from '../../progress/script/popupView';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';
import mk from 'mk';
import { drawMarketPage, MARKET_CREAM, MARKET_HEADER_CLEARANCE, MARKET_INK, MARKET_LAYOUT, MARKET_MUTED, marketType, skinMarketBack, skinMarketClose, skinMarketNode, type MarketMaterial } from '../../../scripts/presentation/marketSkin';
import { marketViewport } from '../../../scripts/presentation/marketWallet';
import { marketCurrency, marketGift, marketPath } from '../../../scripts/presentation/marketSymbols';
import { ColonyToolBarView, TOOL_NAMES } from '../../../scripts/views/toolBarView';
import { DAILY_GIFT_DIAMONDS, type BundleItem, type SupplyBundle } from '../../../scripts/application/supplyCatalog';
import type { ProgressPage } from '../../progress/script/progressModel';
const { ccclass, property } = _decorator;
const INK = MARKET_INK, TEAL = '#17695E', GOLD = '#865415', QUIET = MARKET_MUTED;
const PAPER = '#FFFAEF', BORDER = '#DBCFB9', SKY = '#DEEFE8', SKY_LINE = '#95BBAD', OCHRE = '#FFF6E3';
const GAP = MARKET_LAYOUT.spacing.gap;

type ShopData = NonNullable<ProgressPage['shop']>;

function box(parent: Node, name: string, x: number, y: number, w: number, h: number): Node {
  const node = new Node(name); node.layer = parent.layer; node.parent = parent; node.setPosition(x, y, 0);
  node.addComponent(UITransform).setContentSize(w, h);
  return node;
}
function localPlate(node: Node, fill: string, border: string, radius = 17): void {
  const { width: w, height: h } = node.getComponent(UITransform)!;
  const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
  g.clear(); g.fillColor = new Color(border); g.roundRect(-w / 2, -h / 2, w, h, radius); g.fill();
  g.fillColor = new Color(fill); g.roundRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, Math.max(1, radius - 2)); g.fill();
}
function text(parent: Node, name: string, copy: string, x: number, y: number, w: number, size: number, ink = INK, bold = false, align: number = Label.HorizontalAlign.CENTER): Label {
  const node = box(parent, name, x, y, w, size + 12);
  const label = node.addComponent(Label); label.string = copy; label.fontSize = size; label.lineHeight = size + 5;
  label.color = new Color(ink); label.isBold = bold; label.horizontalAlign = align; label.overflow = Label.Overflow.SHRINK;
  return label;
}
function amount(parent: Node, kind: 'coins' | 'diamonds', num: string, x: number, y: number, size = 29, white = false): void {
  const g = box(parent, `${kind}Symbol`, x - 23, y, 35, 36).addComponent(Graphics);
  marketCurrency(g, kind, size * .40, white);
  text(parent, 'Amount', num, x + 32, y, 72, size, white ? '#FFFFFF' : kind === 'coins' ? GOLD : TEAL, true, Label.HorizontalAlign.LEFT);
}
function crate(parent: Node, x: number, y: number, scale: number): void {
  const n = box(parent, 'SupplyCrate', x, y, 106, 100); n.setScale(scale, scale, 1);
  const g = n.addComponent(Graphics);
  marketPath(g, [[-48, 11], [1, 34], [48, 16], [1, -9]], '#EBC58E', '#90613E');
  marketPath(g, [[-48, 11], [1, -9], [1, -39], [-48, -19]], '#BF855B', '#90613E');
  marketPath(g, [[1, -9], [48, 16], [48, -15], [1, -39]], '#D8A471', '#90613E');
  marketPath(g, [[-19, 24], [-8, 29], [32, 8], [32, -23], [21, -29], [21, 2]], '#F7DCAB');
  marketPath(g, [[-48, -3], [1, -24], [48, 1]], null, '#AD7952', 2);
}

@ccclass('ColonyShopView')
export class ColonyShopView extends ColonyPopupView {
  @property(Label) public titleLabel: Label | null = null;
  @property(Label) public summaryLabel: Label | null = null;
  @property(Label) public feedbackLabel: Label | null = null;
  @property(Node) public closeButton: Node | null = null;
  @property(Node) public backButton: Node | null = null;
  @property(VirtualScrollView) public list: VirtualScrollView | null = null;
  private shelf: Node | null = null;
  private content: Node | null = null;
  private scroller: ScrollView | null = null;
  private overlay: Node | null = null;
  private body: Node | null = null;
  private shovel: SpriteFrame | null = null;
  private readonly shovelIcons: Sprite[] = [];
  private shelfWidth = 0;
  private shelfHeight = 0;
  private projection = '';
  private readonly prices = new Map<string, Node>();
  private readonly extraButtons: Array<{ node: Node; action: string; enabled: boolean }> = [];

  protected override get fullScreen(): boolean { return true; }
  protected prepareOpen(): void {
    this.projection = '';
    this.detachLayout();
    view.on('canvas-resize', this.resize, this);
    view.on('design-resolution-changed', this.resize, this);
    if (this.list) this.list.node.active = false;
    const revision = this.revision;
    if (!this.shovel) void mk.asset.get('db://assets/Colony/art/toy-market/ui/r03/toolbar-trowel.png', SpriteFrame, this.node)
      .then(frame => {
        if (!frame || revision !== this.revision || !this.isAvailable()) return;
        this.shovel = frame;
        for (const sprite of this.shovelIcons) if (sprite.isValid) {
          sprite.spriteFrame = frame;
          const fallback = sprite.node.parent?.getChildByName('ShovelFallback'); if (fallback) fallback.active = false;
        }
      }).catch(() => { /* Rendered shovel silhouette remains available if the asset is missing. */ });
  }
  private detachLayout(): void {
    view.off('canvas-resize', this.resize, this); view.off('design-resolution-changed', this.resize, this);
  }
  public override close(): void { this.detachLayout(); super.close(); }
  protected override onDisable(): void { this.detachLayout(); super.onDisable(); }
  protected override onDestroy(): void { this.detachLayout(); super.onDestroy(); }

  private initializeShelf(panel: Node): void {
    if (this.scroller) return;
    this.shelf = box(panel, 'BundleShelf', 0, 0, 1, 1);
    this.shelf.getComponent(UITransform)!.setAnchorPoint(.5, 1);
    this.scroller = this.shelf.addComponent(ScrollView);
    this.scroller.horizontal = false; this.scroller.vertical = true; this.scroller.elastic = true;
    this.scroller.cancelInnerEvents = true;
    const clip = box(this.shelf, 'View', 0, 0, 1, 1);
    clip.getComponent(UITransform)!.setAnchorPoint(.5, 1); clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    this.content = box(clip, 'Content', 0, 0, 1, 1);
    this.content.getComponent(UITransform)!.setAnchorPoint(.5, 1);
    this.scroller.content = this.content;
  }

  private readonly resize = (): void => {
    if (!this.isAvailable() || !this.closeButton || !this.backButton || !this.feedbackLabel) return;
    const shop = this._model.page.shop;
    if (!shop) return;
    const panel = this.node.getChildByName('Panel')!;
    const { width, height, left, right, top, bottom } = marketViewport();
    if (!(width > 0 && height > 0 && right > left && top > bottom)) return;
    const size = (node: Node, w: number, h: number): void => { node.getComponent(UITransform)!.setContentSize(w, h); };
    const x = (left + right) / 2;
    const chrome = Math.min(1, (right - left) / 750, (top - bottom) / 1300);
    const start = top - MARKET_HEADER_CLEARANCE;
    size(panel, width, height);
    panel.getComponent(Sprite)!.enabled = false;
    panel.getChildByName('ShopCanopy')!.active = false;
    const sign = panel.getChildByName('ShopWoodSign')!;
    sign.getComponent(Sprite)!.enabled = false;
    const title = sign.getComponentInChildren(Label);
    if (title) { marketType(title, 'page'); title.color = new Color(MARKET_CREAM); title.enableOutline = false; }
    const titleY = start - 40 * chrome;
    sign.setPosition(x, titleY, 0); sign.setScale(chrome, chrome, 1);
    skinMarketClose(this.closeButton, right - left, height);
    skinMarketBack(this.backButton, right - left, height);
    this.closeButton.setPosition(right - 49, titleY, 0);
    this.backButton.setPosition(left + 49, titleY, 0);
    const headerEnd = titleY - 48 * chrome;
    const listTop = headerEnd - 22;
    const inset = this.feedbackLabel.node.active ? 70 * chrome : 20 * chrome;
    if (!this.body) {
      this.body = box(panel, 'ShelfPaper', 0, 0, 1, 1);
      this.body.setSiblingIndex(0);
    }
    drawMarketPage(this.body.getComponent(Graphics) ?? this.body.addComponent(Graphics), width, height, headerEnd);
    this.initializeShelf(panel);
    const safeWidth = right - left;
    const w = Math.floor(Math.min(safeWidth >= 1020 ? 1040 : MARKET_LAYOUT.panelWidth, safeWidth - 2 * MARKET_LAYOUT.spacing.inset)), h = Math.max(1, listTop - bottom - inset);
    const offset = this.scroller!.getScrollOffset().y;
    this.shelf!.setPosition(x, listTop, 0); size(this.shelf!, w, h); size(this.content!.parent!, w, h);
    const key = `${w}:${shop.dailyAction}:${shop.dailyAvailable}:${shop.dailyClaimed}:${shop.legacyOffer}`;
    if (key !== this.projection) {
      this.projection = key;
      this.buildShelf(shop, w);
    }
    if (this.shelfWidth !== w || this.shelfHeight !== h || offset > Math.max(0, this.content!.getComponent(UITransform)!.height - h)) {
      this.scroller!.scrollToOffset(new Vec2(0, Math.max(0, Math.min(offset, this.content!.getComponent(UITransform)!.height - h))));
    }
    this.shelfWidth = w; this.shelfHeight = h;
    this.feedbackLabel.node.setPosition(x, bottom + 34 * chrome, 0);
    this.renderTopUp(shop.topUp, { width, height, left, right, top, bottom });
    this.bind(this.closeButton, true, () => this.event.emit('close'));
    this.bind(this.backButton, true, () => this.event.emit('action', 'back'));
    // The top-up layer owns all input while present. Prices never sit on the card hitbox.
    const emit = (action: string, origin?: Node): void => { if (!this._model.page.shop?.topUp) this.event.emit('action', action, origin?.worldPosition.clone()); };
    for (const [key, button] of this.prices) this.bind(button, !shop.topUp, () => emit(`buy-bundle:${key}`));
    for (const { node, action, enabled } of this.extraButtons) this.bind(node, enabled && !shop.topUp, () => emit(action, node.getChildByName('ClaimDiamond') ?? undefined));
    this.closeButton.getComponent(Button)!.interactable = !shop.topUp;
    this.backButton.getComponent(Button)!.interactable = !shop.topUp;

  };

  private action(parent: Node, name: string, x: number, y: number, w: number, h: number, material: MarketMaterial): Node {
    const node = box(parent, name, x, y, w, h);
    skinMarketNode(node, material); node.addComponent(Button).transition = Button.Transition.NONE;
    return node;
  }

  private buildShelf(shop: ShopData, w: number): void {
    const parent = this.content!;
    for (const button of [...this.prices.values(), ...this.extraButtons.map(item => item.node)]) this.unbind(button);
    for (const child of [...parent.children]) { child.removeFromParent(); child.destroy(); }
    this.prices.clear(); this.extraButtons.length = 0; this.shovelIcons.length = 0;
    const freebies = (legacy: boolean, top: number): number => {
      const h = 132;
      const card = box(parent, legacy ? 'LegacyGift' : 'DailyGift', 0, -top - h / 2, w, h);
      localPlate(card, SKY, SKY_LINE);
      crate(card, -w / 2 + 69, 2, .84);
      marketType(text(card, 'Name', legacy ? '旧版体验礼包' : '蚁群补给', -w / 2 + 233, 25, 216, 28, TEAL, true, Label.HorizontalAlign.LEFT), 'card');
      text(card, 'Cadence', legacy ? '一次性' : '每日一次', -w / 2 + 209, -29, 170, 22, QUIET, false, Label.HorizontalAlign.LEFT);
      amount(card, 'diamonds', legacy ? '+30' : `+${DAILY_GIFT_DIAMONDS}`, w / 2 - 258, 0, 25);
      const enabled = legacy || shop.dailyAvailable;
      const btn = this.action(card, 'Claim', w / 2 - 90, 0, 146, 72, enabled ? 'primary' : 'disabled');
      if (enabled) marketCurrency(box(btn, 'ClaimDiamond', -41, 0, 27, 27).addComponent(Graphics), 'diamonds', 13);
      text(btn, 'State', !legacy && shop.dailyClaimed ? '今日已领' : enabled ? '领取' : '暂不可领', enabled ? 12 : 0, 0, enabled ? 103 : 140, 25, enabled ? MARKET_CREAM : QUIET);
      this.extraButtons.push({ node: btn, action: legacy ? 'starter-diamonds' : shop.dailyAction, enabled });
      return top + h + GAP;
    };
    let top = freebies(false, 0);
    const featured = shop.bundles.find(item => item.currency === 'diamonds');
    if (featured) { this.bundle(parent, featured, 0, top, w, 292, true); top += 292 + GAP; }
    const title = box(parent, 'CoinBundles', 0, -top - 24, w, 48);
    marketCurrency(box(title, 'Coins', -w / 2 + 18, 0, 32, 32).addComponent(Graphics), 'coins', 14);
    marketType(text(title, 'Title', '补给礼包', -w / 2 + 125, 0, 160, 32, GOLD, true, Label.HorizontalAlign.LEFT), 'section');
    top += 53;
    const offers = shop.bundles.filter(item => item.currency === 'coins');
    const columns = w >= 960 ? 3 : 2;
    const cw = (w - (columns - 1) * GAP) / columns;
    offers.forEach((item, index) => this.bundle(parent, item, ((index % columns) - (columns - 1) / 2) * (cw + GAP), top + Math.floor(index / columns) * (222 + GAP), cw, 222, false));
    top += Math.ceil(offers.length / columns) * (222 + GAP);
    if (shop.legacyOffer) top = freebies(true, top + 6);
    text(parent, 'Footer', '整包入库', 0, -top - 24, w, 22, QUIET);
    parent.getComponent(UITransform)!.setContentSize(w, top + 52);
  }

  private bundle(parent: Node, pack: SupplyBundle, x: number, top: number, w: number, h: number, featured: boolean): void {
    const card = box(parent, `Bundle-${pack.id}`, x, -top - h / 2, w, h);
    localPlate(card, featured ? SKY : OCHRE, featured ? SKY_LINE : BORDER);
    const titleLeft = -w / 2 + (featured ? 88 : 17);
    if (featured) text(card, 'Featured', '推荐', -w / 2 + 46, h / 2 - 41, 66, 20, TEAL, true);
    text(card, 'Name', pack.title, titleLeft + (w / 2 - titleLeft - 15) / 2, h / 2 - (featured ? 41 : 33), w / 2 - titleLeft - 15, featured ? 36 : 27, featured ? TEAL : GOLD, true, Label.HorizontalAlign.LEFT);
    const tile = featured ? 108 : Math.min(70, (w - 61) / 3);
    const left = -w / 2 + 17;
    const step = tile + (featured ? 12 : 7), iconY = featured ? 15 : 21;
    pack.contents.forEach((item, index) => this.item(card, item, left + tile / 2 + step * index, iconY, tile, featured, false));
    if (pack.bonus) {
      const plusX = left + step * pack.contents.length + (featured ? 15 : 3);
      text(card, 'Plus', '+', plusX, iconY, featured ? 38 : 23, featured ? 30 : 23, featured ? TEAL : GOLD, true);
      this.item(card, pack.bonus, plusX + (featured ? 29 : 13) + tile / 2, iconY, tile, featured, true);
    }
    if (featured) {
      crate(card, w / 2 - 83, iconY + 7, 1.18);
      text(card, 'Pieces', `共 ${pack.contents.reduce((total, item) => total + item.count, pack.bonus?.count ?? 0)} 件`, -w / 2 + 91, -h / 2 + 51, 148, 24, QUIET, false, Label.HorizontalAlign.LEFT);
    }
    const price = this.action(card, 'Price', featured ? w / 2 - 126 : 0, -h / 2 + 48, featured ? 216 : w - 32, 68, featured ? 'primary' : 'secondary');
    amount(price, pack.currency, String(pack.price), pack.price < 100 ? -5 : -10, 0, 32, featured);
    this.prices.set(pack.id, price);
  }

  private item(parent: Node, item: BundleItem, x: number, y: number, w: number, featured: boolean, bonus: boolean): void {
    const tool = item.tool;
    const tile = box(parent, `${bonus ? 'Gift' : 'Item'}-${tool}`, x, y, w, featured ? 103 : 74);
    localPlate(tile, bonus ? '#FAE6D5' : PAPER, bonus ? '#D19A72' : BORDER, 11);
    tile.addComponent(Button).transition = Button.Transition.NONE;
    this.extraButtons.push({ node: tile, action: `shop-item:${tool}:${item.count}-${bonus ? 'gift' : 'base'}`, enabled: true });
    const icon = box(tile, TOOL_NAMES[tool], 0, featured ? 15 : 12, featured ? 58 : 42, featured ? 58 : 42);
    if (tool === 'trowel') {
      const sprite = icon.addComponent(Sprite); sprite.sizeMode = Sprite.SizeMode.CUSTOM; this.shovelIcons.push(sprite);
      sprite.spriteFrame = this.shovel;
      const fallback = box(tile, 'ShovelFallback', icon.position.x, icon.position.y, 46, 46);
      fallback.active = !this.shovel;
      const g = fallback.addComponent(Graphics);
      marketPath(g, [[-5, -9], [14, 20]], null, '#664B35', 6);
      marketPath(g, [[-21, -17], [-17, -21], [-10, -22], [2, -8], [-5, -3]], '#D7A464', '#795237');
    } else {
      const g = icon.addComponent(Graphics); icon.setScale(featured ? .84 : .60, featured ? .84 : .60, 1);
      ColonyToolBarView.paintTrialIcon(g, tool);
    }
    text(tile, 'Quantity', `×${item.count}`, 0, featured ? -29 : -24, w, featured ? 26 : 22, bonus ? '#A45433' : INK, true);
    if (bonus) {
      const gift = box(tile, 'GiftMark', w / 2 - 6, featured ? 49 : 35, 30, 30);
      localPlate(gift, PAPER, '#D19A72', 15);
      marketGift(box(gift, 'Ribbon', 0, -1, 22, 22).addComponent(Graphics), 9);
    }
  }

  private renderTopUp(topUp: ShopData['topUp'], viewport: Omit<ReturnType<typeof marketViewport>, 'unit'>): void {
    const previous = this.overlay;
    if (previous) {
      const close = previous.getChildByName('RechargeSheet')?.getChildByName('CloseTopUp');
      if (close) this.unbind(close);
      previous.removeFromParent(); previous.destroy(); this.overlay = null;
    }
    if (!topUp) return;
    const { width, height, left, right, top, bottom } = viewport;
    const shade = this.overlay = box(this.node, 'DiamondTopUp', 0, 0, width, height);
    const cover = shade.addComponent(Graphics); cover.fillColor = new Color(36, 26, 42, 158);
    cover.rect(-width / 2, -height / 2, width, height); cover.fill();
    shade.addComponent(BlockInputEvents);
    const w = 684, h = topUp.price ? 775 : 676;
    const scale = Math.min(1, (right - left - 30) / w, (top - bottom - 38) / h);
    const pane = box(shade, 'RechargeSheet', (left + right) / 2, bottom + h * scale / 2 + 14, w, h);
    pane.setScale(scale, scale, 1); localPlate(pane, PAPER, BORDER, 29);
    const close = this.action(pane, 'CloseTopUp', w / 2 - 58, h / 2 - 58, 68, 68, 'secondary');
    skinMarketClose(close, w, h); close.setPosition(w / 2 - 58, h / 2 - 58, 0);
    this.bind(close, true, () => this.event.emit('action', 'top-up-close'));
    text(pane, 'Heading', topUp.short > 0 ? '钻石不足' : '钻石充值', -138, h / 2 - 59, 344, 41, TEAL, true, Label.HorizontalAlign.LEFT);
    let y = h / 2 - 144;
    if (topUp.price) {
      const bill = box(pane, 'Shortfall', 0, y, w - 48, 85); localPlate(bill, SKY, SKY_LINE);
      text(bill, 'BundleName', topUp.title ?? '', -205, 0, 180, 26, TEAL, true, Label.HorizontalAlign.LEFT);
      amount(bill, 'diamonds', String(topUp.price), -25, 0, 29);
      text(bill, 'Difference', '还差', 107, 0, 66, 25, QUIET);
      amount(bill, 'diamonds', String(topUp.short), 211, 0, 29);
      y -= 124;
    }
    const options = [{ title: '口袋钻石袋', base: 60, bonus: 0 }, { title: '夜市钻石匣', base: 180, bonus: 20 }, { title: '商队钻石箱', base: 300, bonus: 50 }];
    for (const { title, base, bonus } of options) {
      const option = box(pane, `Option-${base}`, 0, y, w - 48, 106); localPlate(option, '#FFFCF5', BORDER);
      const mark = box(option, 'Gem', -273, 0, 46, 46).addComponent(Graphics); marketCurrency(mark, 'diamonds', 20);
      text(option, 'Name', title, -131, 20, 205, 28, INK, true, Label.HorizontalAlign.LEFT);
      amount(option, 'diamonds', String(base), -192, -25, 23);
      if (bonus) {
        text(option, 'Plus', '+', -101, -25, 25, 23, '#A45433', true);
        marketGift(box(option, 'Bonus', -73, -25, 25, 25).addComponent(Graphics), 10);
        text(option, 'BonusAmount', String(bonus), -33, -25, 48, 23, '#A45433', true);
      }
      const delivery = box(option, 'Delivery', 186, 0, 206, 66); localPlate(delivery, '#F1EBE0', '#EFE7DB', 13);
      text(delivery, 'Label', '到账', -63, 0, 62, 21, QUIET);
      amount(delivery, 'diamonds', String(base + bonus), 29, 0, 28);
      y -= 122;
    }
    const unavailable = box(pane, 'Unavailable', 0, y + 8, w - 48, 62); localPlate(unavailable, '#EFE8DD', BORDER);
    text(unavailable, 'Status', '充值暂未开放', 0, 0, w - 60, 28, QUIET, true);
    text(pane, 'Note', '充值后不会自动购买礼包', 0, -h / 2 + 31, w - 48, 24, QUIET);
  }

  /** Read-only node handles for the existing Creator wallet evidence probe. */
  public shopActions(): readonly { action: string; node: Node }[] {
    return [...this.extraButtons.filter(item => !item.action.startsWith('shop-item:')).map(({ action, node }) => ({ action, node })),
      ...[...this.prices].map(([id, node]) => ({ action: `buy-bundle:${id}`, node }))];
  }

  public render(): void {
    const { page, feedback } = this._model;
    if (page.layout !== 'shop' || !page.shop || !this.titleLabel || !this.summaryLabel || !this.feedbackLabel || !this.closeButton || !this.backButton) {
      throw new Error('Shop popup binding is missing');
    }
    this.titleLabel.string = page.title; this.summaryLabel.node.active = false;
    this.feedbackLabel.node.active = Boolean(feedback); this.feedbackLabel.string = feedback;
    this.backButton.active = page.showBack !== false;
    this.resize();
  }
}
