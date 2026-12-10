import { _decorator, Button, Color, Graphics, isValid, Label, Node, Sprite, SpriteFrame, UITransform, view } from 'cc';
import mk from 'mk';
import type { PlayerProgress } from '../application/playerProgress';
import { themeForLevel } from '../application/operationalLevels';
import { RollingNumber } from '../presentation/rollingNumber';
import { skinMarketNode } from '../presentation/marketSkin';
import { fitWalletCapsule, marketViewport, WALLET_HEIGHT, WALLET_PITCH, WALLET_WIDTH } from '../presentation/marketWallet';

const { ccclass } = _decorator;
const ENTRIES = [
  ['NightMarketButton', 'market'], ['DailyButton', 'tasks'], ['EventsButton', 'events'],
  ['HomeGem', 'shop'], ['LeaderboardButton', 'leaderboard'], ['SettingsButton', 'settings'], ['QueenButton', 'queens'],
] as const;
type HomeSection = typeof ENTRIES[number][1];

@ccclass('ColonyHomeView')
export class ColonyHomeView extends mk.StaticViewBase {
  private targetPath: string | null = null;
  private headerVisible = true;
  private readonly frames = new Map<string, Promise<SpriteFrame | null>>();
  private readonly hideFeedback = (): void => {
    this.child('HomeSubtitleLabel').active = false;
    const plate = this.node.getChildByName('HomeNoticePlate');
    if (plate) plate.active = false;
  };

  private noticePlate(): Node {
    // A launch error can request feedback before the prefab finishes activation.
    const existing = this.node.getChildByName('HomeNoticePlate');
    if (existing) return existing;
    const plate = new Node('HomeNoticePlate');
    plate.layer = this.node.layer; plate.parent = this.node;
    plate.addComponent(UITransform);
    plate.setSiblingIndex(this.child('HomeSubtitleLabel').getSiblingIndex());
    plate.active = false;
    return plate;
  }

  protected onLoad(): void {
    view.on('canvas-resize', this.fit, this);
    view.on('design-resolution-changed', this.fit, this);
    for (const name of ['CollectionButton', 'HomeTrackedObject']) this.child(name).active = false;
    const events = this.child('EventsButton');
    events.active = true;
    const caption = new Node('EventsCaption'); caption.layer = events.layer; caption.parent = events;
    const label = caption.addComponent(Label);
    label.string = '活动'; label.isBold = true; label.color = new Color('#62412D');
    this.fit();
  }

  private queenButton(): Node {
    const existing = this.node.getChildByName('QueenButton');
    if (existing) return existing;
    const node = new Node('QueenButton'); node.layer = this.node.layer; node.parent = this.node;
    node.addComponent(UITransform); node.addComponent(Button).transition = Button.Transition.SCALE;
    const caption = new Node('Caption'); caption.layer = node.layer; caption.parent = node;
    const text = caption.addComponent(Label); text.string = '蚁后'; text.isBold = true; text.color = new Color('#184438');
    return node;
  }

  public bind(onStart: () => void, onOpen?: (section: HomeSection) => void): void {
    this.queenButton();
    const gem = this.child('HomeGem');
    const shop = gem.getComponent(Button) ?? gem.addComponent(Button);
    shop.transition = Button.Transition.SCALE;
    const start = this.child('StartButton');
    start.targetOff(this);
    start.on(Button.EventType.CLICK, onStart, this);
    for (const [name, section] of ENTRIES) {
      const button = this.child(name);
      button.targetOff(this);
      button.on(Button.EventType.CLICK, () => onOpen?.(section), this);
    }
  }

  public refresh(progress: PlayerProgress): void {
    const { coins, diamonds } = progress.wallet();
    const level = progress.nextLevel();
    const note = this.child('LeaderboardButton').getChildByName('Notice')!;
    note.active = progress.socialAvailable() && progress.readSocial().unread > 0;
    RollingNumber.write(this.label(this.child('HomeCoin'), 'Amount'), coins);
    RollingNumber.write(this.label(this.child('HomeGem'), 'Amount'), diamonds);
    const nextPath = themeForLevel(level)?.item.iconPath ?? null;
    if (nextPath !== this.targetPath) {
      this.targetPath = nextPath;
      const item = this.child('NextTargetItem').getComponent(Sprite)!;
      item.spriteFrame = null;
      if (nextPath) void this.loadTarget(nextPath, item);
    }
    this.fit();
  }

  private async loadTarget(path: string, item: Sprite): Promise<void> {
    try {
      let pending = this.frames.get(path);
      if (!pending) {
        pending = mk.asset.get(`db://${path}`, SpriteFrame, this.node);
        this.frames.set(path, pending);
      }
      const frame = await pending;
      if (!frame) throw new Error('SpriteFrame not found');
      if (!this.isValid || !item.isValid || path !== this.targetPath) return;
      item.spriteFrame = frame;
      if (this.node.activeInHierarchy) this.fit();
    } catch (cause) {
      this.frames.delete(path);
      if (this.isValid && path === this.targetPath) {
        this.targetPath = null;
        console.warn('Home supply preview art unavailable', path, cause);
      }
    }
  }

  public setVisible(visible: boolean): void {
    this.node.active = visible;
    if (visible) this.fit();
    else {
      this.unschedule(this.hideFeedback);
      this.hideFeedback();
    }
  }

  public setHeaderVisible(visible: boolean): void {
    if (visible === this.headerVisible) return;
    this.headerVisible = visible;
    for (const name of ['HomeCoin', 'HomeGem', 'LeaderboardButton', 'SettingsButton']) this.child(name).active = visible;
  }

  public setFeedback(message: string): void { this.showFeedback(message); }

  private showFeedback(message: string, seconds = 0): void {
    const node = this.child('HomeSubtitleLabel');
    this.unschedule(this.hideFeedback);
    node.getComponent(Label)!.string = message;
    this.noticePlate().active = node.active = Boolean(message);
    if (node.active) this.fit();
    if (node.active && seconds > 0) this.scheduleOnce(this.hideFeedback, seconds);
  }

  private readonly fit = (): void => {
    if (!this.node.activeInHierarchy) return;
    const { width, height, left, right, top, bottom, unit } = marketViewport();
    if (!Number.isFinite(unit) || unit <= 0) return;
    const center = (left + right) / 2;
    this.node.getComponent(UITransform)!.setContentSize(width, height);
    const set = (node: Node, x: number, y: number, w: number, h: number): void => {
      node.setPosition(x, y, 0);
      node.getComponent(UITransform)!.setContentSize(w * unit, h * unit);
    };
    const place = (name: string, x: number, y: number, w: number, h: number): Node => {
      const node = this.child(name);
      set(node, center + x * unit, y, w, h);
      return node;
    };
    const backdrop = this.child('BackgroundArt');
    const rect = backdrop.getComponent(Sprite)!.spriteFrame!.rect;
    const cover = Math.max(width / rect.width, height / rect.height);
    backdrop.getComponent(UITransform)!.setContentSize(rect.width * cover, rect.height * cover);

    const header = top - 35 * unit;
    const coin = place('HomeCoin', -118, header, WALLET_WIDTH, WALLET_HEIGHT);
    const gem = place('HomeGem', -118 + WALLET_PITCH, header, WALLET_WIDTH, WALLET_HEIGHT);
    let shopMark = gem.getChildByName('WalletDiamondPlus');
    if (!shopMark) {
      shopMark = new Node('WalletDiamondPlus'); shopMark.layer = gem.layer; shopMark.parent = gem;
      shopMark.addComponent(UITransform);
    }
    fitWalletCapsule(this.label(coin, 'Amount'), unit);
    fitWalletCapsule(this.label(gem, 'Amount'), unit, shopMark);
    const leaderboard = place('LeaderboardButton', 94, header, 46, 49.68);
    place('SettingsButton', 145, header, 46, 49.68);
    const notice = leaderboard.getChildByName('Notice')!;
    set(notice, 16 * unit, 16 * unit, 12, 12);
    const dot = notice.getComponent(Graphics) ?? notice.addComponent(Graphics);
    dot.clear(); dot.fillColor = new Color('#FFF1D6'); dot.circle(0, 0, 6 * unit); dot.fill();
    dot.fillColor = new Color('#BC624F'); dot.circle(0, 0, 4.5 * unit); dot.fill();

    const dock = bottom + 62 * unit;
    place('HomeDock', 0, dock, 290, 85);
    place('NightMarketButton', -83, dock, 62, 68);
    place('DailyButton', 0, dock, 62, 68);
    const event = place('EventsButton', 83, dock, 62, 68);
    const caption = event.getChildByName('EventsCaption');
    if (caption) {
      const label = caption.getComponent(Label)!;
      set(caption, 0, -20 * unit, 56, 16);
      label.fontSize = 11 * unit; label.lineHeight = 14 * unit;
    }
    place('StartButton', 0, bottom + 166 * unit, 134, 80);
    const extra = Math.max(0, (top - bottom) / unit - 720);
    const ground = bottom + (281 + Math.min(39, extra * 0.39)) * unit;
    place('CartShadow', 1, ground + 2 * unit, 238, 29);
    const cartWidth = 226;
    const cart = this.child('SupplyCart').getComponent(Sprite)!.spriteFrame!.rect;
    const cartHeight = cartWidth * cart.height / cart.width;
    place('SupplyCart', 3, ground + cartHeight * unit / 2, cartWidth, cartHeight);
    const queen = this.queenButton();
    set(queen, center + 117 * unit, ground + 7 * unit, 62, 34);
    skinMarketNode(queen, 'active', 12 * unit);
    const queenLabel = queen.getChildByName('Caption')!.getComponent(Label)!;
    set(queenLabel.node, 0, 0, 62, 34);
    queenLabel.fontSize = 14 * unit; queenLabel.lineHeight = 19 * unit;
    queenLabel.horizontalAlign = Label.HorizontalAlign.CENTER; queenLabel.verticalAlign = Label.VerticalAlign.CENTER;
    const item = this.child('NextTargetItem').getComponent(Sprite)!;
    if (item.spriteFrame) {
      const { width: w, height: h } = item.spriteFrame.rect;
      const scale = Math.min(80 / w, 75 / h);
      place('NextTargetItem', -35, ground + (cartHeight * 0.73 + h * scale / 2) * unit, w * scale, h * scale);
    }

    const feedback = this.child('HomeSubtitleLabel');
    if (feedback.active) {
      const plate = this.noticePlate();
      set(feedback, center, top - 85 * unit, 289, 38);
      set(plate, center, top - 85 * unit, 315, 41);
      skinMarketNode(plate, 'paper', 13 * unit);
      const text = feedback.getComponent(Label)!;
      text.fontSize = 13 * unit; text.lineHeight = 16 * unit;
      text.enableWrapText = true;
    }
  };

  protected onDestroy(): void {
    view.off('canvas-resize', this.fit, this);
    view.off('design-resolution-changed', this.fit, this);
    this.unschedule(this.hideFeedback);
    // During a product switch, some children may already have released their event processor.
    for (const node of this.node?.children ?? []) if (isValid(node, true)) node.targetOff(this);
    this.frames.clear(); this.targetPath = null;
  }

  private child(name: string): Node {
    const node = this.node.getChildByName(name);
    if (!node) throw new Error(`Home Prefab 缺少 ${name}`);
    return node;
  }
  private label(parent: Node, name: string): Label { return parent.getChildByName(name)!.getComponent(Label)!; }
}
