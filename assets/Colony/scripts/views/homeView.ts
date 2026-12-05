import { _decorator, Button, Color, EventTouch, Graphics, isValid, Label, Node, Rect, Size, Sprite, SpriteFrame, Texture2D, UITransform, Vec2 } from 'cc';
import mk from 'mk';
import type { PlayerProgress } from '../application/playerProgress';
import { StageTargetSelector } from '../application/stageTargetSelector';
import { observePopupMultiTouch, resetPopupPress } from '../../popups/progress/script/popupView';

const { ccclass, property } = _decorator;

// Atlas bounds and offsets preserve the signed slices' original Creator trim.
const HOME_ICON_LAYOUT = [
  { button: 'LeaderboardButton', rect: [12, 30, 138, 109], offsetY: -3.5 },
  { button: 'SettingsButton', rect: [183, 37, 120, 88], offsetY: 0 },
  { button: 'ShopButton', rect: [355, 34, 100, 98], offsetY: -2 },
] as const;
const HOME_SHORTCUTS = [
  ['NightMarketButton', 'market'], ['DailyButton', 'tasks'], ['CollectionButton', 'collection'],
  ['EventsButton', 'events'], ['ShopButton', 'shop'], ['SettingsButton', 'settings'], ['LeaderboardButton', 'leaderboard'],
] as const;

@ccclass('ColonyHomeView')
/** 首页 Prefab：开始按钮与显隐。 */
export class ColonyHomeView extends mk.StaticViewBase {
  @property(Label) private nicknameLabel: Label | null = null;
  @property(Label) private buildVersionLabel: Label | null = null;
  @property(Label) private stageTargetLabel: Label | null = null;
  @property(Button) private stageTargetButton: Button | null = null;
  @property(Label) private trackedObjectLabel: Label | null = null;
  @property(Button) private trackedObjectButton: Button | null = null;
  @property(Texture2D) private homeIconAtlas: Texture2D | null = null;
  private readonly homeIconFrames: SpriteFrame[] = [];
  private readonly shortcutObservationOwner = {};
  private shortcutTouch: { button: Button; id: number; outline: Node } | null = null;
  private stopShortcutObservation: (() => void) | null = null;

  public setProfile(nickname: string, version: string): void {
    if (!this.nicknameLabel || !this.buildVersionLabel) throw new Error('Home profile bindings are missing');
    this.nicknameLabel.string = nickname;
    this.buildVersionLabel.string = `v${version}`;
  }
  public setProfileVisible(visible: boolean): void {
    if (this.nicknameLabel?.node?.isValid) this.nicknameLabel.node.active = visible;
    if (this.buildVersionLabel?.node?.isValid) this.buildVersionLabel.node.active = visible;
  }
  public tutorial: string | null = null;
  @property(Button)
  private startButton: Button | null = null;

  protected onLoad(): void {
    this.requireStartButton();
    this.applyHomeIconAtlas();
    this.applyShortcutCaptions();
    const shopBounds = this.node.getChildByName('ShopButton')?.getComponent(UITransform);
    if (shopBounds) {
      // Both the fixed icon and caption belong to the same control.
      shopBounds.setContentSize(124, 144);
      shopBounds.setAnchorPoint(0.5, 0.65);
      shopBounds.node.setPosition(-280, 532);
    }
    for (const name of ['CollectionButton', 'EventsButton']) {
      const bounds = this.node.getChildByName(name)?.getComponent(UITransform);
      if (bounds) {
        bounds.height = 88;
        bounds.node.setPosition(bounds.node.position.x, -509);
      }
    }
    // Clear the edges of the neighboring leaderboard target in the top shortcut row.
    this.node.getChildByName('DailyButton')?.setPosition(72, 520);
    this.node.getChildByName('SettingsButton')?.setPosition(297, 520);
    if (this.stageTargetButton && this.stageTargetLabel && this.trackedObjectButton && this.trackedObjectLabel) {
      const links = [
        { button: this.stageTargetButton, label: this.stageTargetLabel, y: 378 },
        { button: this.trackedObjectButton, label: this.trackedObjectLabel, y: 270 },
      ];
      for (const { button, label, y } of links) {
        button.node.getComponent(UITransform)!.setContentSize(660, 88);
        button.node.setPosition(0, y);
        const surface = button.node.addComponent(Graphics);
        surface.fillColor = new Color(255, 239, 208);
        surface.roundRect(-330, -44, 660, 88, 16);
        surface.fill();
        label.node.getComponent(UITransform)!.setContentSize(612, 72);
        label.color = new Color(80, 45, 30);
        label.fontSize = 28;
        label.lineHeight = 36;
        label.enableWrapText = true;
        label.overflow = Label.Overflow.CLAMP;
      }
      this.node.getChildByName('HomeTitleLabel')?.setPosition(0, 166);
    }
  }

  private applyShortcutCaptions(): void {
    const shortcuts = [
      { button: 'NightMarketButton', caption: 'MarketCaption', x: 0 },
      { button: 'DailyButton', caption: 'DailyCaption', x: -7 },
      { button: 'ShopButton', caption: 'Text', x: 0 },
    ];
    for (const { button, caption, x } of shortcuts) {
      const owner = this.node.getChildByName(button);
      const label = owner?.getChildByName(caption)?.getComponent(Label);
      if (!owner || !label) continue;

      const labelNode = label.node;
      const { y, z } = labelNode.position;
      labelNode.setPosition(x, y, z);
      labelNode.getComponent(UITransform)!.setContentSize(118, 40);
      label.fontSize = 28;
      label.lineHeight = 36;
      label.color = new Color(74, 43, 23);

      // Draw beneath the existing icon and caption without adding a startup texture.
      const plate = new Node('CaptionBackground');
      plate.layer = owner.layer;
      plate.parent = owner;
      plate.setSiblingIndex(0);
      plate.setPosition(x, y, z);
      const surface = plate.addComponent(Graphics);
      surface.fillColor = new Color(255, 239, 208);
      surface.roundRect(-62, -22, 124, 44, 10);
      surface.fill();
    }
  }

  /** 绑定开始按钮回调。 */
  public bind(onStart: () => void, onOpen?: (section: 'market' | 'tasks' | 'collection' | 'events' | 'shop' | 'settings' | 'leaderboard' | 'social' | 'stages' | 'tracked-object') => void): void {
    this.bindShortcut(this.requireStartButton(), onStart);
    if (!this.stageTargetButton) throw new Error('Home stage target button binding is missing');
    this.bindShortcut(this.stageTargetButton, () => onOpen?.('stages'));
    if (!this.trackedObjectButton) throw new Error('Home collection target button binding is missing');
    this.bindShortcut(this.trackedObjectButton, () => onOpen?.('tracked-object'));
    for (const [name, section] of HOME_SHORTCUTS) {
      const button = this.node.getChildByName(name)?.getComponent(Button);
      if (button) this.bindShortcut(button, () => onOpen?.(section));
    }
  }

  private bindShortcut(button: Button, open: () => void): void {
    const node = button.node;
    const bounds = node.getComponent(UITransform)!;
    if (this.shortcutTouch?.button === button) this.cancelShortcutTouch();
    // Press feedback belongs to a visual child. The engine hit test uses the stationary root.
    if (button.transition === Button.Transition.SCALE) button.transition = Button.Transition.NONE;
    let outline = node.getChildByName('ShortcutPressOutline');
    if (!outline) {
      outline = new Node('ShortcutPressOutline');
      outline.layer = node.layer;
      outline.active = false;
      outline.parent = node;
      const border = outline.addComponent(Graphics);
      const left = -bounds.width * bounds.anchorX;
      const bottom = -bounds.height * bounds.anchorY;
      border.lineWidth = 4;
      border.strokeColor = new Color(255, 239, 208);
      const circular = button === this.startButton;
      if (circular) border.circle(0, 0, bounds.width / 2 - 3);
      else border.roundRect(left + 3, bottom + 3, bounds.width - 6, bounds.height - 6, 14);
      border.stroke();
      border.strokeColor = new Color(105, 57, 26);
      if (circular) border.circle(0, 0, bounds.width / 2 - 7);
      else border.roundRect(left + 7, bottom + 7, bounds.width - 14, bounds.height - 14, 10);
      border.stroke();
    }
    const inside = (event: EventTouch): boolean => bounds.hitTest(event.getLocation(), event.windowId);
    const owns = (event: EventTouch): boolean => this.shortcutTouch?.button === button && this.shortcutTouch.id === event.getID();
    node.targetOff(this);
    node.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
      this.cancelShortcutTouch();
      const id = event.getID();
      if (id !== null && button.interactable && event.getAllTouches().length === 1 && inside(event)) {
        outline.active = true;
        this.shortcutTouch = { button, id, outline };
      } else {
        resetPopupPress(button);
      }
    }, this);
    node.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => {
      if (owns(event) && (event.getAllTouches().length !== 1 || !inside(event))) this.cancelShortcutTouch();
    }, this);
    node.on(Node.EventType.TOUCH_CANCEL, (event: EventTouch) => {
      if (owns(event)) this.cancelShortcutTouch();
    }, this);
    node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      if (!owns(event)) return;
      if (event.getAllTouches().length || !inside(event) || !button.interactable) {
        this.cancelShortcutTouch();
        return;
      }
      outline.active = false;
      this.shortcutTouch = null;
      open();
    }, this);
    node.on(Button.EventType.CLICK, (source?: Button) => {
      if (source === undefined && node.activeInHierarchy && button.interactable) open();
    }, this);
  }

  private cancelShortcutTouch(): void {
    const touch = this.shortcutTouch;
    this.shortcutTouch = null;
    if (touch) {
      if (isValid(touch.outline, true)) touch.outline.active = false;
      resetPopupPress(touch.button);
    }
  }

  protected onEnable(): void {
    const targets = this.node.children.filter(child => child.getComponent(Button));
    this.stopShortcutObservation = observePopupMultiTouch(this.node, this.shortcutObservationOwner, () => this.cancelShortcutTouch(), targets);
  }

  protected onDisable(): void {
    this.stopShortcutObservation?.();
    this.stopShortcutObservation = null;
    this.cancelShortcutTouch();
  }

  public refresh(progress: PlayerProgress): void {
    const s = progress.snapshot();
    if (!this.stageTargetLabel) throw new Error('Home stage target label binding is missing');
    const stage = StageTargetSelector.select(s);
    this.stageTargetLabel.string = `${stage.title}\n${stage.rewardText} · 查看领取记录`;
    if (!this.trackedObjectLabel) throw new Error('Home collection target label binding is missing');
    const tracked = progress.trackedObject();
    this.trackedObjectLabel.string = tracked ? `关注：${tracked.item.name} ${tracked.count}/${tracked.item.target}${tracked.complete ? ' · 已完成' : ''} · 查看` : '选择一个收集目标 · 查看清单';
    const unlock = progress.availability();
    const socialButton = this.node.getChildByName('SocialButton');
    if (socialButton) {
      socialButton.active = false;
    }
    const notice = this.node.getChildByName('LeaderboardButton')?.getChildByName('Notice');
    if (notice) notice.active = progress.socialAvailable() && progress.readSocial().unread > 0;
    const names = { NightMarketButton: true, DailyButton: true, CollectionButton: unlock.collection, EventsButton: unlock.events };
    for (const [name, visible] of Object.entries(names)) {
      const node = this.node.getChildByName(name);
      if (node) node.active = visible;
    }
    const currency = this.node.getChildByName('HomeCurrencyLabel')?.getComponent(Label);
    const level = this.node.getChildByName('HomeLevelLabel')?.getComponent(Label);
    if (currency) currency.string = `金币 ${s.coins}     钻石 ${s.diamonds}`;
    if (level) level.string = s.clearedLevels.length === 60 ? '本期收集完成' : `第 ${progress.nextLevel()} 关`;
    const tips = { construction: '摊位收集完成！去看看蚂蚁搬回来的成果', daily: '日常开放：累计签到，不需要连续登录', orders: '每日订单开放：三项可以同时完成', challenge: '每日挑战开放：免费无限重试', collection: '收藏开放：用印章兑换指定收藏', events: '免费夜市季和周末补给节开放' };
    const subtitle = this.node.getChildByName('HomeSubtitleLabel')?.getComponent(Label);
    if (subtitle) subtitle.string = this.tutorial ? tips[this.tutorial as keyof typeof tips] : '通关收集物品，一件件摆满自己的摊位';
  }

  /** 显示或隐藏首页。 */
  public setVisible(visible: boolean): void {
    this.node.active = visible;
  }

  public setFeedback(message: string): void {
    const label = this.node.getChildByName('HomeSubtitleLabel')?.getComponent(Label);
    if (label) label.string = message;
  }

  protected onDestroy(): void {
    this.onDisable();
    this.startButton?.node?.targetOff(this);
    this.stageTargetButton?.node?.targetOff(this);
    this.trackedObjectButton?.node?.targetOff(this);
    for (const [name] of HOME_SHORTCUTS) this.node.getChildByName(name)?.targetOff(this);
    for (const frame of this.homeIconFrames) {
      if (isValid(frame, true)) frame.destroy();
    }
    this.homeIconFrames.length = 0;
  }

  private applyHomeIconAtlas(): void {
    const texture = this.homeIconAtlas;
    if (!texture) return; // Earlier prefabs already carry their own frames.

    for (const { button, rect: [x, y, width, height], offsetY } of HOME_ICON_LAYOUT) {
      const sprite = this.node.getChildByName(button)?.getChildByName(`Glyph-${button}`)?.getComponent(Sprite);
      if (!sprite) throw new Error(`Home icon binding is missing for ${button}`);

      const frame = new SpriteFrame(button);
      frame.texture = texture;
      frame.rect = new Rect(x, y, width, height);
      frame.originalSize = new Size(160, 160);
      frame.offset = new Vec2(0, offsetY);
      frame.packable = false;
      this.homeIconFrames.push(frame);
      sprite.spriteFrame = frame;
    }
  }

  private requireStartButton(): Button {
    if (!this.startButton) throw new Error('Home Prefab is missing the StartButton binding');
    return this.startButton;
  }
}
