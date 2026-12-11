import { _decorator, type BitmapFont, Button, Color, Graphics, instantiate, Label, Node, Prefab, sys, UITransform, Vec3, view, Widget } from 'cc';
import mk from 'mk';
import { LevelRailView, levelRailCaption } from './levelRailView';
import { drawSpeedBolt } from '../presentation/speedBolt';
import { RollingNumber } from '../presentation/rollingNumber';
import { MARKET_INK, skinMarketNode } from '../presentation/marketSkin';

const { ccclass, property } = _decorator;
const TOP_BUTTON_HEIGHT = 68;
const TOP_BUTTON_TOUCH_HEIGHT = 94;
// Keep room for the landed rush glow and the full 1.5× readout without shifting the rail mid-round.
const SPEED_BUTTON_WIDTH = 124;
const SPEED_BUTTON_TOUCH_WIDTH = SPEED_BUTTON_WIDTH + 6;
const RAIL_BUTTON_GAP = 12;
const SPEED_SCREEN_INSET = 18;
const SETTINGS_SCREEN_INSET = 9;
const RIGHT_BUTTON_GAP = 16;

@ccclass('ColonyHudView')
/** 对局 HUD：关卡文案、反馈与搬运倍速。 */
export class ColonyHudView extends mk.StaticViewBase {
  private railRemaining = 0;
  private boardTotal = 0;
  private railView: LevelRailView | null = null;
  private railRequest = 0;
  private railReward: Node | null = null;
  private readonly railOriginalPositions = new Map<string, number>();
  private readonly railOriginalHorizontal = new Map<string, number>();
  private readonly boundNodes = new Set<Node>();
  private levelInfoSlot: Node | null = null;
  private levelInfoLabel: Label | null = null;
  private notice?: (message: string) => void;
  private lastNotice = '';
  private shownRate = 0;
  private playInk: BitmapFont | null = null;
  @property(Node) private topBarRoot: Node | null = null;
  @property(Node) private levelRailMount: Node | null = null;
  @property(Button) private settingsButton: Button | null = null;
  @property(Button) private leaderboardButton: Button | null = null;
  @property(Label) private coinLabel: Label | null = null;
  @property(Label) private diamondLabel: Label | null = null;
  @property(Label) private nicknameLabel: Label | null = null;
  @property(Label) private buildVersionLabel: Label | null = null;
  @property(Label) private speedText: Label | null = null;
  @property(Label) private speedTime: Label | null = null;
  @property(Node) private speedTimePlate: Node | null = null;
  @property(Button)
  private speedButton: Button | null = null;

  @property(Label)
  private levelLabel: Label | null = null;

  protected onLoad(): void {
    if (!this.speedButton || !this.levelLabel || !this.topBarRoot || !this.levelRailMount
      || !this.settingsButton || !this.leaderboardButton || !this.coinLabel || !this.diamondLabel
      || !this.speedText || !this.speedTime || !this.speedTimePlate) {
      throw new Error('HUD Prefab is missing required editor bindings');
    }
    for (const button of [this.speedButton, this.settingsButton, this.leaderboardButton]) {
      // Match the tap height without shrinking either icon button's target.
      button.node.getComponent(UITransform)!.height = TOP_BUTTON_TOUCH_HEIGHT;
    }
    for (const button of [this.settingsButton, this.leaderboardButton]) {
      skinMarketNode(button.node, 'secondary', 22, 76, TOP_BUTTON_HEIGHT);
      const icon = button.node.getChildByName(`Glyph-${button.node.name}`);
      icon?.getComponent(UITransform)?.setContentSize(58, 58);
    }
    const speed = this.speedButton.node;
    speed.getComponent(Widget)!.enabled = false;
    speed.setPosition(-304, 30, 0);
    speed.getComponent(UITransform)!.width = SPEED_BUTTON_TOUCH_WIDTH;
    const rate = this.speedText.node;
    rate.getComponent(Widget)!.enabled = false;
    rate.setPosition(18, 0, 0);
    rate.getComponent(UITransform)!.width = 64;
    this.speedText.fontSize = 29;
    this.speedBoltTarget?.setPosition(-31, 0, 0);
    this.speedTimePlate.setPosition(0, -53, 0);
    this.speedTimePlate.getComponent(UITransform)!.setContentSize(94, 27);
    this.speedTime.node.getComponent(UITransform)!.setContentSize(90, 26);
    this.speedTime.fontSize = 19;
    skinMarketNode(this.speedTimePlate, 'paper', 10, 94, 27);
    if (this.nicknameLabel) this.nicknameLabel.node.active = false;
    const difficulty = this.node?.getChildByName('DifficultyBadge');
    if (difficulty) difficulty.active = false;
    view.on('canvas-resize', this.fitSafeArea, this);
    view.on('design-resolution-changed', this.fitSafeArea, this);
  }

  public setPlayInk(ink: BitmapFont | null): void {
    this.playInk = ink;
    if (!ink) return; // Keep authored system text if the optional atlas is unavailable.
    for (const label of [this.levelLabel, this.coinLabel, this.diamondLabel, this.buildVersionLabel,
      this.speedText, this.speedTime, this.node.getChildByName('BoardCount')?.getComponent(Label)]) {
      if (label) label.font = ink;
    }
    // Center the visible bitmap glyphs, which sit below the line box's center.
    const rate = this.speedText?.node;
    if (rate) rate.setPosition(rate.position.x, 5, rate.position.z);
  }

  /** 绑定倍速及功能入口。 */
  public bind(onSpeed: () => void, onSettings?: () => void, onLeaderboard?: () => void): void {
    const speedButton = this.requireSpeedButton();
    for (const node of this.boundNodes) if (node.isValid) node.targetOff(this);
    this.boundNodes.clear();
    this.boundNodes.add(speedButton.node);
    speedButton.node.targetOff(this);
    speedButton.node.on(Button.EventType.CLICK, onSpeed, this);
    for (const [button, action] of [[this.settingsButton, onSettings], [this.leaderboardButton, onLeaderboard]] as const) {
      const node = button!.node;
      this.boundNodes.add(node);
      node.targetOff(this);
      if (action) node.on(Button.EventType.CLICK, action, this);
    }
  }
  public get comboAnchor(): Node { return this.topBarRoot ?? this.node; }
  public get speedBoltTarget(): Node | null { return this.speedButton?.node.getChildByName('SpeedBolt') ?? null; }
  public setSpeedBoost(multiplier: 1 | 1.5 | 2 | 3, remainingMs: number, source: 'manual' | 'freeFinish' | 'rush' = 'manual'): void {
    const text = this.speedText!;
    const time = this.speedTime!;
    const timed = (multiplier >= 2 && source === 'manual') || (multiplier === 1.5 && source === 'rush');
    const seconds = Math.ceil(Math.max(0, remainingMs) / 1000);
    if (this.shownRate !== multiplier) {
      this.shownRate = multiplier;
      skinMarketNode(this.speedButton?.node, multiplier === 1 ? 'secondary' : 'active', 22, SPEED_BUTTON_WIDTH, TOP_BUTTON_HEIGHT);
      if (text.node) {
        text.color = new Color(multiplier === 1 ? MARKET_INK : '#235640');
        text.enableOutline = false;
      }
      const bolt = this.speedBoltTarget?.getComponent(Graphics);
      if (bolt) { bolt.clear(); drawSpeedBolt(bolt, 0, 0, 1.55, new Color(multiplier === 1 ? '#745137' : '#2F7654')); }
      if (time.node) time.color = new Color(MARKET_INK);
    }
    RollingNumber.write(text, multiplier, { format: n => `${n}×`, duration: 0.16 });
    this.speedTimePlate!.active = timed;
    RollingNumber.write(time, seconds, { format: n => timed ? `${Math.floor(n / 60)}:${(n % 60).toString().padStart(2, '0')}` : '', duration: 0.13 });
  }

  /** 更新关卡标题。 */
  public setLevel(level: number): void {
    if (!this.levelLabel) throw new Error('HUD Prefab is missing the LevelLabel binding');
    this.levelLabel.string = levelRailCaption(level);
  }

  /** No permanent slot status panel. Teaching and actionable notices use transient Toast. */
  public setFeedback(message: string): void {
    if (!message || message === this.lastNotice || message === '补给完成' || /^槽位 \d/.test(message)) return;
    this.lastNotice = message;
    this.notice?.(message);
  }

  public mountLevelInfo(slot: Node, notice: (message: string) => void): void {
    this.levelInfoSlot = slot;
    this.notice = notice;
  }

  /** Toggle only this left-side text; there is no mirrored status label or plate. */
  public setLevelInfo(item: string | undefined): void {
    if (item && this.levelInfoSlot && !this.levelInfoLabel) {
      const slot = this.levelInfoSlot;
      const node = new Node('LevelInfoLabel');
      node.layer = slot.layer;
      node.parent = slot;
      node.setPosition(-205, 81, 0);
      node.addComponent(UITransform).setContentSize(245, 38);
      const label = this.levelInfoLabel = node.addComponent(Label);
      label.horizontalAlign = Label.HorizontalAlign.LEFT;
      label.verticalAlign = Label.VerticalAlign.CENTER;
      label.fontSize = 21; label.lineHeight = 25; label.isBold = true;
      label.color = new Color('#FFF3D6'); label.enableOutline = true;
      label.outlineColor = new Color('#583C2A'); label.outlineWidth = 2;
      label.enableWrapText = false; label.overflow = Label.Overflow.SHRINK;
    }
    if (this.levelInfoLabel) {
      this.levelInfoLabel.string = item ? `本关收集：${item}` : '';
      this.levelInfoLabel.node.active = Boolean(item);
    }
  }

  public setResources(coins: number, diamonds: number): void {
    RollingNumber.write(this.diamondLabel!, diamonds);
    RollingNumber.write(this.coinLabel!, coins);
  }

  public setProfile(nickname: string, version: string): void {
    if (!this.nicknameLabel || !this.buildVersionLabel) throw new Error('HUD profile bindings are missing');
    this.nicknameLabel.string = nickname;
    this.buildVersionLabel.string = `v${version}`;
  }
  public setProfileVisible(visible: boolean): void {
    if (this.nicknameLabel?.node?.isValid) this.nicknameLabel.node.active = false;
    if (this.buildVersionLabel?.node?.isValid) this.buildVersionLabel.node.active = visible;
  }

  /** Main levels are a read-only horizontal track; progress changes only after cargo clears. */
  public async showLevelRail(level: number, itemName: string, themeId: string, initial: number, remaining: number, isCurrent: () => boolean = () => true, single = false, look?: Partial<import('../application/levelPresentationConfig').RailLook>,
    art?: Partial<Record<import('../application/levelPresentationConfig').ThemeId, import('../application/levelPresentationConfig').ThemeId>>): Promise<void> {
    const request = ++this.railRequest;
    this.boardTotal = initial;
    this.railRemaining = remaining;
    const count = this.node.getChildByName('BoardCount')?.getComponent(Label);
    if (count) RollingNumber.write(count, initial - remaining, { format: n => `${n} / ${initial}`, snap: true });
    try {
      if (!this.railView) {
        const prefab = await mk.asset.get('db://assets/Colony/ui/levelRail.prefab', Prefab, this.node);
        if (!prefab) throw new Error('LevelRail Prefab could not be loaded');
        if (request !== this.railRequest || !this.node.isValid || !isCurrent()) return;
        const node = instantiate(prefab);
        node.parent = this.levelRailMount!;
        node.setPosition(0, 0, 0);
        node.setSiblingIndex(0);
        this.railView = new LevelRailView(node, this.playInk);
      }
      if (request !== this.railRequest || !this.node.isValid || !isCurrent()) return;
      this.fitRailWidth();
      this.railView.render(level, itemName, themeId, initial, this.railRemaining, single, look, art);
      this.setRailLayout(true);
      this.levelLabel!.node.active = false;
    } catch (error) {
      if (request !== this.railRequest || !isCurrent()) return;
      console.error('LevelRail unavailable:', error);
      this.hideLevelRail();
    }
  }

  public setRailReward(count: number, activate?: () => void): void {
    const mount = this.levelRailMount;
    if (!mount || (!this.railReward && !count)) return;
    if (!this.railReward) {
      const badge = this.railReward = new Node('StageReward'); badge.layer = mount.layer; badge.parent = mount;
      badge.addComponent(UITransform).setContentSize(122, 47);
      badge.addComponent(Button).transition = Button.Transition.SCALE;
      skinMarketNode(badge, 'primary', 15);
      const text = new Node('Text'); text.layer = badge.layer; text.parent = badge;
      text.addComponent(UITransform).setContentSize(116, 43);
      const label = text.addComponent(Label); label.fontSize = 24; label.lineHeight = 33; label.color = new Color('#FFF2D6');
      if (this.playInk) label.font = this.playInk;
    }
    const badge = this.railReward;
    badge.setPosition(Math.max(0, mount.getComponent(UITransform)!.width / 2 + 8), -70, 0);
    badge.getChildByName('Text')!.getComponent(Label)!.string = `奖励 ${count}`;
    badge.active = count > 0 && Boolean(this.railView) && Boolean(activate);
    badge.targetOff(this);
    if (activate) badge.on(Button.EventType.CLICK, activate, this);
  }

  public holdCompletedRail(parent: Node, level: number): void { this.railView?.holdCompletedCard(parent, level); }
  public playRailAdvance(from: number): void { this.railView?.playAdvance(from); }

  public progressEndpoint(): Vec3 | null { return this.railView?.endpoint() ?? null; }
  public progressTarget(): Node | null { return this.railView?.target ?? null; }
  public hideRailBackground(): void { this.railView?.setBackground(false); }
  public waitForProgress(): Promise<void> { return this.railView?.waitForProgress() ?? Promise.resolve(); }

  public updateLevelRail(remaining: number): void {
    this.railRemaining = remaining;
    this.railView?.update(remaining);
    const count = this.node.getChildByName('BoardCount')?.getComponent(Label);
    if (count && this.boardTotal > 0) RollingNumber.write(count, this.boardTotal - remaining, { format: n => `${n} / ${this.boardTotal}`, duration: 0.14 });
  }

  public setDailyChallenge(initial: number, remaining: number): void {
    this.boardTotal = initial;
    this.node.getChildByName('BoardCount')!.active = false;
    this.levelLabel!.node.active = false;
    this.updateLevelRail(remaining);
  }

  public hideLevelRail(): void {
    this.railRequest += 1;
    this.railView?.dispose();
    this.railView = null;
    if (this.levelLabel) this.levelLabel.node.active = true;
    this.setRailLayout(false);
    this.setRailReward(0);
  }

  /** 首关 HUD 让出棋盘上缘，让关卡轨道保持独立。 */
  public setFirstLevelSkin(enabled: boolean, level = 1): void {
    const move = (name: string, x: number, y: number): void => {
      this.node.getChildByName(name)?.setPosition(x, y, 0);
    };
    if (enabled) {
      move('HeaderPlaque', -65, 32);
      this.levelLabel!.node.active = false;
      this.setLevel(level);
      move('LevelLabel', -100, 47);
      this.levelLabel!.node.getComponent(UITransform)!.setContentSize(130, 36);
      move('HeaderSubtitle', -65, 15);
      move('ThemeTargetIcon', -10, 47);
      this.node.getChildByName('ThemeTargetIcon')!.getComponent(UITransform)!.setContentSize(48, 48);
      for (const name of ['HeaderPlaque', 'HeaderSubtitle', 'ThemeTargetIcon']) this.node.getChildByName(name)!.active = false;
      for (const name of ['BoardTitle', 'BoardCount']) this.node.getChildByName(name)!.active = false;
    } else {
      move('HeaderPlaque', -5, 32);
      this.node.getChildByName('ThemeTargetIcon')!.getComponent(UITransform)!.setContentSize(90, 90);
      for (const name of ['HeaderSubtitle', 'BoardTitle', 'BoardCount']) this.node.getChildByName(name)!.active = false;
    }
  }

  private setRailLayout(visible: boolean): void {
    for (const name of ['LevelLabel', 'ThemeTargetIcon']) {
      const node = this.node.getChildByName(name);
      if (!node) continue;
      const widget = node.getComponent(Widget);
      if (widget) widget.enabled = false;
      if (!this.railOriginalPositions.has(name)) this.railOriginalPositions.set(name, node.position.y);
      if (!this.railOriginalHorizontal.has(name)) this.railOriginalHorizontal.set(name, node.position.x);
      node.setPosition(this.railOriginalHorizontal.get(name)!, this.railOriginalPositions.get(name)! - (visible ? 100 : 0), 0);
    }
  }

  /** Keep the existing header height, but fit the horizontal lane inside the safe screen. */
  public fitSafeArea(): void {
    if (!this.topBarRoot?.isValid) return;
    const transform = this.topBarRoot.getComponent(UITransform)!;
    this.topBarRoot.setPosition(0, 0, 0);
    const top = transform.convertToWorldSpaceAR(new Vec3(0, transform.height * (1 - transform.anchorY), 0)).y;
    const area = sys.getSafeAreaRect(false);
    const worldOffset = Math.min(0, area.y + area.height - top);
    const parent = this.topBarRoot.parent!.getComponent(UITransform)!;
    const origin = parent.convertToNodeSpaceAR(new Vec3(0, top, 0));
    const safe = parent.convertToNodeSpaceAR(new Vec3(0, top + worldOffset, 0));
    this.topBarRoot.setPosition(safe.x - origin.x, safe.y - origin.y, 0);
    this.fitRailWidth();
  }

  private fitRailWidth(): void {
    if (!this.topBarRoot || !this.levelRailMount || !this.speedButton || !this.leaderboardButton || !this.settingsButton) return;
    const header = this.topBarRoot.getComponent(UITransform)!;
    const speed = this.speedButton.node, leaderboard = this.leaderboardButton.node, settings = this.settingsButton.node;
    const visible = view.getVisibleSize(), origin = view.getVisibleOrigin(), safe = sys.getSafeAreaRect(false);
    const left = header.convertToNodeSpaceAR(new Vec3(Math.max(origin.x, safe.x), 0, 0)).x;
    const right = header.convertToNodeSpaceAR(new Vec3(Math.min(origin.x + visible.width, safe.x + safe.width), 0, 0)).x;
    const align = (node: Node, edge: number, alignLeft: boolean): number => {
      const bounds = node.getComponent(UITransform)!;
      const leftSpan = bounds.width * bounds.anchorX, rightSpan = bounds.width - leftSpan;
      node.setPosition(edge + (alignLeft ? leftSpan : -rightSpan), node.position.y, node.position.z);
      return edge + (alignLeft ? bounds.width : -bounds.width);
    };
    const speedRight = align(speed, left + SPEED_SCREEN_INSET, true);
    const settingsLeft = align(settings, right - SETTINGS_SCREEN_INSET, false);
    const rankingLeft = align(leaderboard, settingsLeft - RIGHT_BUTTON_GAP, false);
    const start = speedRight + RAIL_BUTTON_GAP, end = rankingLeft - RAIL_BUTTON_GAP;
    const mount = this.levelRailMount;
    // The authored mount is scaled down; convert the HUD span to its local units before fitting the clip.
    const width = Math.max(0, end - start) / Math.abs(mount.scale.x);
    mount.setPosition((start + end) / 2, mount.position.y, mount.position.z);
    mount.getComponent(UITransform)!.width = width;
    mount.active = width > 0;
    if (width > 0) this.railView?.resize(width);
    this.railReward?.setPosition(Math.max(0, width / 2 + 8), -70, 0);
  }

  protected onDestroy(): void {
    this.railRequest += 1;
    this.railView?.dispose();
    this.railView = null;
    view.off('canvas-resize', this.fitSafeArea, this);
    view.off('design-resolution-changed', this.fitSafeArea, this);
    for (const node of this.boundNodes) if (node.isValid) node.targetOff(this);
    this.boundNodes.clear();
  }

  private requireSpeedButton(): Button {
    if (!this.speedButton) throw new Error('HUD Prefab is missing the SpeedButton binding');
    return this.speedButton;
  }
}
