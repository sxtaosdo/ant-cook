import { _decorator, Button, Color, Graphics, Label, Node, Sprite, SpriteFrame, sys, UITransform, view } from 'cc';
import mk from 'mk';
import type { PlayerProgress } from '../application/playerProgress';
import { themeForLevel } from '../application/operationalLevels';
import { RollingNumber } from '../presentation/rollingNumber';
import { skinMarketNode } from '../presentation/marketSkin';

const { ccclass } = _decorator;
const ENTRIES = [
  ['NightMarketButton', 'market'], ['EventsButton', 'events'], ['CollectionButton', 'collection'], ['DailyButton', 'tasks'],
  ['ShopButton', 'shop'], ['LeaderboardButton', 'leaderboard'], ['SettingsButton', 'settings'],
  ['HomeStageTarget', 'stages'], ['HomeTrackedObject', 'tracked-object'],
] as const;
type HomeSection = typeof ENTRIES[number][1];
const TIPS: Readonly<Record<string, string>> = {
  construction: '摊位收集完成！去看看蚂蚁搬回来的成果', daily: '日常开放：累计签到，不需要连续登录',
  orders: '每日订单开放：三项可以同时完成', challenge: '每日挑战开放：免费无限重试',
  collection: '收藏开放：用印章兑换指定收藏', events: '免费夜市季和周末补给节开放',
};

@ccclass('ColonyHomeView')
export class ColonyHomeView extends mk.StaticViewBase {
  public tutorial: string | null = null;
  private targetPath: string | null = null;
  private gmButton: Node | null = null;
  private gmAutoEnabled = false;
  private readonly frames = new Map<string, Promise<SpriteFrame | null>>();
  private readonly hideFeedback = (): void => {
    this.child('HomeSubtitleLabel').active = false;
    const plate = this.node.getChildByName('HomeNoticePlate');
    if (plate) plate.active = false;
  };

  protected onLoad(): void {
    const plate = new Node('HomeNoticePlate');
    plate.layer = this.node.layer; plate.parent = this.node;
    plate.addComponent(UITransform);
    plate.setSiblingIndex(this.child('HomeSubtitleLabel').getSiblingIndex());
    plate.active = false;
    view.on('canvas-resize', this.fit, this);
    this.fit();
  }

  public bind(onStart: () => void, onOpen?: (section: HomeSection) => void): void {
    const start = this.child('StartButton');
    start.targetOff(this);
    start.on(Button.EventType.CLICK, onStart, this);
    for (const [name, section] of ENTRIES) {
      const button = this.child(name);
      button.targetOff(this);
      button.on(Button.EventType.CLICK, () => onOpen?.(section), this);
    }
  }

  public bindGm(available: boolean, enabled: boolean, open: () => void): void {
    if (!available && !this.gmButton) return;
    if (!this.gmButton) {
      const node = this.gmButton = new Node('HomeGmButton');
      node.layer = this.node.layer; node.parent = this.node;
      node.addComponent(UITransform);
      const button = node.addComponent(Button);
      button.transition = Button.Transition.SCALE; button.zoomScale = 0.95;
      const text = new Node('Text'); text.layer = node.layer; text.parent = node;
      text.addComponent(UITransform);
      const label = text.addComponent(Label);
      label.string = 'GM'; label.isBold = true;
      label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
      const state = new Node('AutoState'); state.layer = node.layer; state.parent = node;
      state.addComponent(Graphics);
    }
    this.gmButton.targetOff(this);
    this.gmButton.active = available;
    if (available) this.gmButton.on(Button.EventType.CLICK, open, this);
    this.setGmAutoState(enabled);
  }

  public setGmAutoState(enabled: boolean): void {
    this.gmAutoEnabled = enabled;
    if (this.gmButton?.activeInHierarchy) this.fit();
  }

  public refresh(progress: PlayerProgress): void {
    const { coins, diamonds } = progress.wallet();
    const level = progress.nextLevel();
    const unlock = progress.availability();
    this.child('CollectionButton').active = unlock.collection;
    this.child('EventsButton').active = unlock.events;
    const note = this.child('LeaderboardButton').getChildByName('Notice')!;
    note.active = progress.socialAvailable() && progress.readSocial().unread > 0;
    RollingNumber.write(this.label(this.child('HomeCoin'), 'Amount'), coins);
    RollingNumber.write(this.label(this.child('HomeGem'), 'Amount'), diamonds);
    RollingNumber.write(this.label(this.child('HomeStageTarget'), 'HomeStageText'), level);
    const tracked = progress.trackedObject();
    const count = this.label(this.child('HomeTrackedObject'), 'HomeTrackedObjectText');
    count.node.active = Boolean(tracked);
    if (tracked) RollingNumber.write(count, tracked.count, { format: n => `${n}/${tracked.item.target}` });
    const nextPath = themeForLevel(level)?.item.iconPath ?? null;
    if (nextPath !== this.targetPath) {
      this.targetPath = nextPath;
      const item = this.child('NextTargetItem').getComponent(Sprite)!;
      item.spriteFrame = null;
      if (nextPath) void this.loadTarget(nextPath, item);
    }
    this.fit();
    const hint = this.tutorial && TIPS[this.tutorial];
    this.tutorial = null;
    if (hint && this.node.activeInHierarchy) this.showFeedback(hint, 6);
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

  public setFeedback(message: string): void { this.showFeedback(message); }

  private showFeedback(message: string, seconds = 0): void {
    const node = this.child('HomeSubtitleLabel');
    this.unschedule(this.hideFeedback);
    node.getComponent(Label)!.string = message;
    this.child('HomeNoticePlate').active = node.active = Boolean(message);
    if (node.active) this.fit();
    if (node.active && seconds > 0) this.scheduleOnce(this.hideFeedback, seconds);
  }

  private readonly fit = (): void => {
    if (!this.node.activeInHierarchy) return;
    const { width, height } = view.getVisibleSize(), origin = view.getVisibleOrigin();
    const safe = sys.getSafeAreaRect(false);
    const left = -width / 2 + Math.max(0, safe.x - origin.x);
    const right = width / 2 - Math.max(0, origin.x + width - safe.x - safe.width);
    const top = height / 2 - Math.max(0, origin.y + height - safe.y - safe.height);
    const bottom = -height / 2 + Math.max(0, safe.y - origin.y);
    const unit = Math.min((right - left) / 360, (top - bottom) / 625);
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
    const fitLabel = (parent: Node, name: string, x: number, y: number, w: number, h: number, font: number): Label => {
      const label = this.label(parent, name);
      set(label.node, x * unit, y * unit, w, h);
      label.fontSize = font * unit; label.lineHeight = (font + 3) * unit;
      return label;
    };
    const backdrop = this.child('BackgroundArt');
    const rect = backdrop.getComponent(Sprite)!.spriteFrame!.rect;
    const cover = Math.max(width / rect.width, height / rect.height);
    backdrop.getComponent(UITransform)!.setContentSize(rect.width * cover, rect.height * cover);

    const header = top - 35 * unit;
    const coin = place('HomeCoin', -118, header, 91, 35);
    const gem = place('HomeGem', -38, header, 64, 35);
    fitLabel(coin, 'Amount', 10, 0, 59, 31, 14);
    fitLabel(gem, 'Amount', 9, 0, 37, 31, 14);
    place('ShopButton', 43, header, 46, 49.68);
    const leaderboard = place('LeaderboardButton', 94, header, 46, 49.68);
    place('SettingsButton', 145, header, 46, 49.68);
    const notice = leaderboard.getChildByName('Notice')!;
    set(notice, 16 * unit, 16 * unit, 12, 12);
    const dot = notice.getComponent(Graphics) ?? notice.addComponent(Graphics);
    dot.clear(); dot.fillColor = new Color('#FFF1D6'); dot.circle(0, 0, 6 * unit); dot.fill();
    dot.fillColor = new Color('#BC624F'); dot.circle(0, 0, 4.5 * unit); dot.fill();

    const dock = bottom + 62 * unit;
    place('HomeDock', 0, dock, 320, 85);
    const keys = ['NightMarketButton', 'EventsButton', 'CollectionButton', 'DailyButton'] as const;
    keys.forEach((name, i) => place(name, (i - 1.5) * 74, dock, 62, 68));
    place('StartButton', 0, bottom + 166 * unit, 134, 80);
    const flag = place('HomeStageTarget', 0, bottom + 230 * unit, 64, 33.07);
    fitLabel(flag, 'HomeStageText', 13.5, 0, 28, 26, 16);
    const follow = place('HomeTrackedObject', 116, bottom + 229 * unit, 44, 39.42);
    fitLabel(follow, 'HomeTrackedObjectText', 0, -28, 65, 18, 12);
    if (this.gmButton?.active) {
      const gm = place('HomeGmButton', -116, bottom + 229 * unit, 50, 39.42);
      skinMarketNode(gm, this.gmAutoEnabled ? 'active' : 'paper', 13 * unit);
      const title = fitLabel(gm, 'Text', 0, 0, 44, 32, 13);
      title.color = new Color(this.gmAutoEnabled ? '#235640' : '#6E5140');
      const state = gm.getChildByName('AutoState')!;
      state.setPosition(20 * unit, 16 * unit);
      const art = state.getComponent(Graphics)!;
      art.clear(); art.fillColor = new Color('#FFF2D6'); art.circle(0, 0, 8 * unit); art.fill();
      art.fillColor = new Color(this.gmAutoEnabled ? '#327B62' : '#AC9D89'); art.circle(0, 0, 6.4 * unit); art.fill();
      art.fillColor = new Color('#FFF2D6');
      if (this.gmAutoEnabled) {
        art.strokeColor = new Color('#FFF2D6'); art.lineWidth = 1.65 * unit;
        art.lineCap = Graphics.LineCap.ROUND; art.lineJoin = Graphics.LineJoin.ROUND;
        art.moveTo(-2.9 * unit, 0); art.lineTo(-0.7 * unit, -2.0 * unit); art.lineTo(3.1 * unit, 2.2 * unit); art.stroke();
      } else { art.circle(0, 0, 3.2 * unit); art.fill(); }
    }

    const extra = Math.max(0, (top - bottom) / unit - 720);
    const ground = bottom + (281 + Math.min(39, extra * 0.39)) * unit;
    place('CartShadow', 1, ground + 2 * unit, 238, 29);
    const cartWidth = 226;
    const cart = this.child('SupplyCart').getComponent(Sprite)!.spriteFrame!.rect;
    const cartHeight = cartWidth * cart.height / cart.width;
    place('SupplyCart', 3, ground + cartHeight * unit / 2, cartWidth, cartHeight);
    const item = this.child('NextTargetItem').getComponent(Sprite)!;
    if (item.spriteFrame) {
      const { width: w, height: h } = item.spriteFrame.rect;
      const scale = Math.min(80 / w, 75 / h);
      place('NextTargetItem', -35, ground + (cartHeight * 0.73 + h * scale / 2) * unit, w * scale, h * scale);
    }

    const feedback = this.child('HomeSubtitleLabel');
    if (feedback.active) {
      const plate = this.child('HomeNoticePlate');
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
    this.unschedule(this.hideFeedback);
    for (const node of this.node.children) node.targetOff(this);
    this.frames.clear(); this.targetPath = null;
  }

  private child(name: string): Node {
    const node = this.node.getChildByName(name);
    if (!node) throw new Error(`Home Prefab 缺少 ${name}`);
    return node;
  }
  private label(parent: Node, name: string): Label { return parent.getChildByName(name)!.getComponent(Label)!; }
}
