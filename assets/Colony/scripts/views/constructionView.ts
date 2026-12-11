import { _decorator, Button, Color, Graphics, instantiate, Label, Node, Sprite, SpriteFrame, sys, tween, UIOpacity, UITransform, view, Widget } from 'cc';
import mk from 'mk';
import { THEME_BASKETS, themeForLevel } from '../application/operationalLevels';
import type { ConstructionItem, ConstructionModel } from '../presentation/constructionPresentation';
import { MARKET_CREAM, MARKET_INK, skinMarketNode } from '../presentation/marketSkin';
import { RollingNumber } from '../presentation/rollingNumber';
import { contentAsset, loadAntContent } from '../presentation/contentBundles';

const { ccclass } = _decorator;
const SCENERY = 'assets/Colony/art/toy-market/themes';
const HARBOR = `${SCENERY}/tropical-fruit/collection/harbor-street.jpg`;
const MUTED = '#765648';
const INACTIVE = '#9C8570';
const HEADER_ACTION_X = 303;
const NAV_BUTTON_SIZE = 84;
const NAV_BUTTON_RADIUS = 27;
const COMPLETE_CHECK_X = -58;
type NavigationGlyph = 'left' | 'right' | 'visit' | 'home';
type Glyph = NavigationGlyph | 'play' | 'check';

@ccclass('ColonyConstructionView')
/** Theme scenery and the collection rack are page art; progress and actions stay with ConstructionState. */
export class ColonyConstructionView extends mk.StaticViewBase {
  private onAction: ((action: string) => void) | null = null;
  private revision = 0;
  private model: ConstructionModel | null = null;
  private themeIndex: number | undefined;
  private completion: { clock: { phase: number }; cancel: () => void } | null = null;
  private backgroundPath?: string;
  private readonly assets = new Map<string, Promise<SpriteFrame | null>>();
  private readonly boundNodes = new Set<Node>();

  public bind(onAction: (action: string) => void): void { this.onAction = onAction; }
  public setVisible(visible: boolean): void { this.node.active = visible; if (!visible) this.revision += 1; }
  public refreshSocialNotice(unread: number): void { this.child('Header').getChildByName('Social')!.getChildByName('Notice')!.active = unread > 0; }
  protected onLoad(): void { view.on('canvas-resize', this.resize, this); }
  private readonly resize = (): void => { if (this.model && this.node.activeInHierarchy) this.render(this.model); };

  public render(model: ConstructionModel, celebrateCompletion = false): void {
    this.model = model;
    const revision = ++this.revision;
    const newTheme = this.themeIndex !== model.themeIndex;
    if (newTheme || !model.completed) this.cancelCompletion();
    this.themeIndex = model.themeIndex;
    const theme = THEME_BASKETS[model.themeIndex]!;
    const { width, height } = view.getVisibleSize();
    const safe = sys.getSafeAreaRect(false), origin = view.getVisibleOrigin();
    const top = height / 2 - Math.max(0, origin.y + height - safe.y - safe.height);
    const bottom = -height / 2 + Math.max(0, safe.y - origin.y);
    const compact = Math.min(1, (top - bottom) / 1334);
    this.node.getComponent(UITransform)!.setContentSize(width, height);
    this.paintBackground(model.themeIndex === 0 ? HARBOR : `${SCENERY}/${theme.id}/far.png`, revision);

    const header = this.child('Header');
    // The wallet slides out after closing a receipt or visitor popup; keep its lane clear.
    this.place(header, 0, top - 184, 380, 74);
    skinMarketNode(header, 'paper', 28);
    this.label(header, 'Title', -39, 0, 247, 54, 31, theme.name);
    const total = model.items.reduce((sum, item) => sum + item.target, 0);
    const stars = this.label(header, 'Stars', 130, 0, 93, 46, 25, undefined, MUTED);
    RollingNumber.write(stars, model.items.filter(item => item.count >= item.target).length, { format: n => `${n}/${total}`, snap: newTheme });
    const social = header.getChildByName('Social')!;
    social.active = model.socialAvailable;
    social.getChildByName('Text')!.active = false;
    this.navigationButton(social, -HEADER_ACTION_X, 'visit', 'social', model.socialAvailable);
    this.place(social.getChildByName('Notice')!, 27, 24, 17, 17);
    this.refreshSocialNotice(model.socialUnread);
    this.navigationButton(header.getChildByName('Home')!, HEADER_ACTION_X, 'home', 'home', true);

    const nav = this.child('Navigation');
    this.place(nav, 0, bottom + 107 * compact, 690, 84);
    this.pageDots(nav, model.themeIndex, theme.id);
    for (const [name, action, side] of [['Previous', model.previous, -1], ['Next', model.next, 1]] as const) {
      const control = nav.getChildByName(name)!;
      control.getChildByName('Text')!.active = false;
      this.navigationButton(control, side * 255, side < 0 ? 'left' : 'right', action.action, action.enabled);
    }

    const selection = this.child('Selection');
    this.place(selection, 0, bottom + 303 * compact, 690, 286 * compact);
    skinMarketNode(selection, 'paper', 29);
    const primary = selection.getChildByName('Primary')!;
    // Keep the prefab's button owner; only the visual arrangement is projected.
    this.place(primary, 0, nav.position.y - selection.position.y, 355, 83);
    const nextLevel = /^level:(\d+)$/.exec(model.primary.action)?.[1];
    const target = nextLevel ? themeForLevel(Number(nextLevel))?.item : null;
    const playable = Boolean(target && model.primary.enabled && !model.completed);
    skinMarketNode(primary, playable ? 'primary' : 'secondary', 30);
    const targetNode = this.getOrCreate(primary, 'TargetIcon');
    const targetIcon = targetNode.getComponent(Sprite) ?? targetNode.addComponent(Sprite);
    if (newTheme) targetIcon.spriteFrame = null;
    targetIcon.node.active = playable;
    targetIcon.node.setPosition(-101, 0);
    const actionLabel = playable ? `第${nextLevel}关` : model.completed ? '已完成' : '待开放';
    const text = this.label(primary, 'Text', playable ? -4 : 24, model.unlocked ? 0 : 10, 164, 48, 30, actionLabel, playable ? MARKET_CREAM : MUTED);
    const redirect = this.label(primary, 'CurrentThemeHint', -4, -22, 164, 24, 19, '继续当前主题', MARKET_CREAM);
    redirect.node.active = playable && !model.unlocked;
    const mark = this.glyph(primary, playable ? 'play' : 'check', playable ? 106 : COMPLETE_CHECK_X, 0, playable ? MARKET_CREAM : MUTED);
    if (model.completed) this.renderCompletion(mark, text.node, celebrateCompletion);
    this.button(primary, model.primary.action, playable);
    if (target && playable) void this.projectFrame(model.targetIconPath ?? target.iconPath, revision, frame => this.fit(targetIcon, frame, 66, 57));

    const selected = model.items[model.selected]!;
    const detail = model.feedback || (!model.unlocked ? '集齐上一主题后开放' : selected.name);
    this.label(selection, 'Detail', 0, -118 * compact, 632, 34, 23, detail, MUTED);
    selection.getChildByName('Feedback')!.active = false;
    for (const item of model.items) {
      const name = `Item${item.index}`;
      let card = selection.getChildByName(name);
      if (!card) { card = instantiate(selection.getChildByName('Item0')!); card.name = name; card.parent = selection; }
      card.active = true;
      this.place(card, (item.index % 6 - 2.5) * 106, (item.index < 6 ? 75 : -35) * compact, 100, 101 * compact);
      skinMarketNode(card, item.selected ? 'active' : 'secondary', 16);
      card.getChildByName('Name')!.active = false;
      card.getChildByName('Count')!.active = false;
      this.button(card, `select:${item.index}`, true);
      const icon = card.getChildByName('Icon')!.getComponent(Sprite)!;
      if (newTheme) icon.spriteFrame = null;
      icon.grayscale = item.count === 0;
      icon.color = Color.WHITE;
      icon.node.setPosition(0, 0, 0);
      void this.projectFrame(item.iconPath, revision, frame => this.fit(icon, frame, 83, 82 * compact));
    }
    this.setStage(model, revision, Math.max(bottom + 471 * compact, -height * 0.157), top - 205, newTheme);
  }

  private paintBackground(path: string, revision: number): void {
    const backdrop = this.child('Background').getComponent(Sprite)!;
    const widget = backdrop.node.getComponent(Widget);
    if (widget) widget.enabled = false;
    if (this.backgroundPath !== path) {
      if (this.backgroundPath !== undefined || path !== HARBOR) backdrop.spriteFrame = null;
      this.backgroundPath = path;
    }
    const apply = (frame: SpriteFrame): void => {
      const size = view.getVisibleSize(), rect = frame.rect;
      const scale = Math.max(size.width / rect.width, size.height / rect.height);
      backdrop.sizeMode = Sprite.SizeMode.CUSTOM;
      backdrop.trim = true; backdrop.spriteFrame = frame;
      this.place(backdrop.node, 0, 0, rect.width * scale, rect.height * scale);
    };
    if (backdrop.spriteFrame) apply(backdrop.spriteFrame);
    else void this.projectFrame(path, revision, apply).then(found => {
      if (!found && this.owns(revision) && path === HARBOR) void this.projectFrame(`${SCENERY}/tropical-fruit/far.png`, revision, apply);
    });
  }

  private setStage(model: ConstructionModel, revision: number, floor: number, ceiling: number, newTheme: boolean): void {
    const stage = this.child('Street');
    stage.setPosition(0, floor, 0);
    stage.getChildByName('TropicalFruit')!.active = false;
    const frame = stage.getChildByName('Stall')!.getComponent(Sprite)!;
    if (newTheme) frame.spriteFrame = null;
    frame.node.active = model.stallCollected;
    const shadow = this.graphics(stage, 'GroundShadow');
    shadow.node.setSiblingIndex(0);
    shadow.clear();
    shadow.fillColor = new Color(82, 51, 37, model.stallCollected ? 45 : 30);
    shadow.ellipse(0, -5, model.stallCollected ? 285 : 242, model.stallCollected ? 24 : 30); shadow.fill();
    const empty = stage.getChildByName('Empty')!;
    empty.active = !model.stallCollected;
    if (empty.active) {
      this.place(empty, 0, 110, 413, 52);
      empty.getComponent(Label)!.enabled = false;
      skinMarketNode(empty, 'paper', 21);
      this.label(empty, 'EmptyTitle', 0, 0, 393, 44, 27, model.unlocked ? '摊位待开张' : '集齐上一主题后开放');
    }
    const booth = model.items.find(item => item.kind === 'stall')!;
    const fitStage = (art: SpriteFrame): void => { void (async () => {
      const id = THEME_BASKETS[model.themeIndex]!.id;
      const theme = await loadAntContent('theme', id).catch(() => undefined);
      if (!this.owns(revision)) return;
      // Fractional anchors use the current theme's trimmed artwork, not the rail or board type.
      const { counter, lantern, sign } = theme?.stallLayout(Boolean(model.stallPath)) ?? { counter: .30, lantern: .58, sign: .89 };
      const size = this.fit(frame, art, 642, Math.max(130, ceiling - floor));
      const lift = model.stallPath ? -size.height * 0.07 : 4;
      frame.node.setPosition(0, size.height / 2 + lift, 0);
      const produce = model.items.filter(i => i.kind === 'produce');
      produce.forEach((item, index) => {
        const column = index % 4, rear = index >= 4;
        this.stageItem(stage, `Produce${column}${rear ? 'b' : 'a'}`, item, 0,
          size.width * (-.289 + .167 * column + (rear ? .063 : 0)),
          lift + size.height * (counter + (rear ? .089 : 0)) + 23, size.width * .112, size.height * .15, revision, newTheme);
      });
      const decor: Array<[string, string, number, number, number]> = [
        ['Lantern', '-lantern', 0.33, lantern, 0.135],
        ['Sign', '-sign', 0, sign, 0.19],
        ['Planter', '-planter', 0.44, 0.105, 0.165],
      ];
      for (const [name, suffix, x, y, span] of decor) {
        const item = model.items.find(i => i.id.endsWith(suffix));
        if (item) this.stageItem(stage, name, item, 0, size.width * x, lift + size.height * y, size.width * span, size.height * span, revision, newTheme);
      }
    })(); };
    if (!model.stallCollected || !frame.spriteFrame) for (const n of stage.children) {
      if (/^(Produce|Lantern|Sign|Planter)/.test(n.name)) n.active = false;
    }
    if (!model.stallCollected) return;
    if (frame.spriteFrame) fitStage(frame.spriteFrame);
    else {
      const theme = THEME_BASKETS[model.themeIndex]!;
      void this.projectFrame(model.stallPath ?? `${SCENERY}/${theme.id}/collection/stall-street.png`, revision, fitStage).then(found => {
        if (!found && this.owns(revision)) void this.projectFrame(booth.boardPath, revision, fitStage);
      });
    }
  }

  private stageItem(stage: Node, name: string, item: ConstructionItem, copy: number, x: number, y: number,
    width: number, height: number, revision: number, reset: boolean): void {
    const node = stage.getChildByName(name)!;
    const sprite = node.getComponent(Sprite)!;
    if (reset) sprite.spriteFrame = null;
    node.active = item.count > copy;
    if (!node.active) return;
    node.setPosition(x, y, 0);
    void this.projectFrame(item.iconPath, revision, frame => this.fit(sprite, frame, width, height));
  }

  private fit(sprite: Sprite, frame: SpriteFrame, maxWidth: number, maxHeight: number): { width: number; height: number } {
    const rect = frame.rect, scale = Math.min(maxWidth / rect.width, maxHeight / rect.height);
    const width = rect.width * scale, height = rect.height * scale;
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.trim = true;
    sprite.node.getComponent(UITransform)!.setContentSize(width, height);
    sprite.spriteFrame = frame;
    return { width, height };
  }

  private owns(revision: number): boolean { return revision === this.revision && this.isValid && this.node.activeInHierarchy; }
  private async projectFrame(path: string, revision: number, apply: (frame: SpriteFrame) => void): Promise<boolean> {
    try {
      let pending = this.assets.get(path);
      if (!pending) {
        pending = contentAsset(path, SpriteFrame, this.node);
        this.assets.set(path, pending);
      }
      const frame = await pending;
      if (!frame) { this.assets.delete(path); return false; }
      if (!this.owns(revision)) return false;
      apply(frame); return true;
    } catch (cause) {
      this.assets.delete(path);
      if (this.owns(revision)) console.warn('Stall art unavailable', path, cause);
      return false;
    }
  }

  private navigationButton(node: Node, x: number, icon: NavigationGlyph, action: string, enabled: boolean): void {
    this.place(node, x, 0, NAV_BUTTON_SIZE, NAV_BUTTON_SIZE);
    skinMarketNode(node, 'secondary', NAV_BUTTON_RADIUS);
    this.glyph(node, icon, 0, 0, enabled ? MARKET_INK : INACTIVE);
    this.button(node, action, enabled);
  }

  private button(node: Node, action: string, enabled: boolean): void {
    this.boundNodes.add(node);
    node.targetOff(this);
    const button = node.getComponent(Button)!;
    button.transition = Button.Transition.SCALE;
    button.interactable = enabled;
    if (enabled) node.on(Button.EventType.CLICK, () => this.onAction?.(action), this);
  }
  private pageDots(node: Node, theme: number, id: string): void {
    const art = this.graphics(node, 'ThemeIndex');
    art.node.setPosition(0, -69, 0);
    art.clear();
    art.fillColor = new Color('#FFF2D6'); art.roundRect(-101, -18, 202, 36, 18); art.fill();
    for (let i = 0; i < THEME_BASKETS.length; i++) {
      art.fillColor = new Color(i === theme ? id === 'tropical-fruit' ? '#275A43' : '#416850' : '#C5A582');
      art.circle((i - 2) * 30, 0, i === theme ? 8 : 5); art.fill();
    }
  }
  private glyph(parent: Node, kind: Glyph, x: number, y: number, tint: string): Graphics {
    const art = this.graphics(parent, 'MarketGlyph');
    art.node.setPosition(x, y, 0); art.clear();
    art.fillColor = art.strokeColor = new Color(tint);
    art.lineWidth = 5;
    art.lineCap = Graphics.LineCap.ROUND;
    art.lineJoin = Graphics.LineJoin.ROUND;
    if (kind === 'visit') {
      art.circle(-6, 6, 8); art.circle(10, 8, 6); art.fill();
      art.roundRect(-19, -13, 27, 12, 6); art.roundRect(10, -12, 12, 10, 5); art.fill();
    } else if (kind === 'home') {
      art.moveTo(-19, 1); art.lineTo(0, 17); art.lineTo(19, 1);
      art.lineTo(14, 1); art.lineTo(14, -15); art.lineTo(5, -15);
      art.lineTo(5, -4); art.lineTo(-5, -4); art.lineTo(-5, -15);
      art.lineTo(-14, -15); art.lineTo(-14, 1); art.close(); art.fill();
    } else if (kind === 'play') {
      art.moveTo(-8, -13); art.lineTo(14, 0); art.lineTo(-8, 13); art.close(); art.fill();
    } else if (kind === 'check') {
      this.drawCheck(art, 1);
    } else {
      const d = kind === 'left' ? -1 : 1;
      art.moveTo(-d * 6, 14); art.lineTo(d * 7, 0); art.lineTo(-d * 6, -14); art.stroke();
    }
    return art;
  }
  private drawCheck(art: Graphics, progress: number): void {
    art.clear();
    if (progress <= 0) return;
    const bend = .327;
    art.moveTo(-12, 0);
    const short = Math.min(1, progress / bend);
    art.lineTo(-12 + 9 * short, -9 * short);
    if (progress > bend) {
      const long = (progress - bend) / (1 - bend);
      art.lineTo(-3 + 18 * long, -9 + 19 * long);
    }
    art.stroke();
  }
  private renderCompletion(mark: Graphics, text: Node, animate: boolean): void {
    if (!animate && !this.completion) return;
    const opacity = text.getComponent(UIOpacity) ?? text.addComponent(UIOpacity);
    const paint = (phase: number): void => {
      const slide = Math.max(0, phase - 1);
      this.drawCheck(mark, Math.min(phase, 1));
      mark.node.setPosition(slide > 0 ? COMPLETE_CHECK_X * slide : 0, 0, 0);
      // Let the full check clear the title's left edge before revealing the letters.
      const reveal = Math.max(0, (slide - .72) / .28);
      text.active = reveal > 0;
      opacity.opacity = Math.round(255 * reveal);
    };
    if (this.completion) { paint(this.completion.clock.phase); return; }
    const clock = { phase: 0 };
    const update = (): void => paint(clock.phase);
    const motion = tween(clock).delay(.12)
      .to(.28, { phase: 1 }, { onUpdate: update })
      .delay(.14)
      .to(.28, { phase: 2 }, { easing: 'cubicOut', onUpdate: update })
      .call(() => { paint(2); this.completion = null; });
    this.completion = { clock, cancel: () => { motion.stop(); if (text.isValid && mark.isValid) paint(2); } };
    update();
    motion.start();
  }
  private cancelCompletion(): void {
    this.completion?.cancel();
    this.completion = null;
  }
  private label(parent: Node, name: string, x: number, y: number, w: number, h: number, font: number, value?: string, color = MARKET_INK): Label {
    const node = this.getOrCreate(parent, name), label = node.getComponent(Label) ?? node.addComponent(Label);
    node.active = true;
    this.place(node, x, y, w, h);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = false; label.isBold = true;
    label.fontSize = font; label.lineHeight = font + 4;
    label.color = new Color(color);
    if (value !== undefined) label.string = value;
    return label;
  }
  private place(node: Node, x: number, y: number, width: number, height: number): void {
    node.setPosition(x, y, 0);
    node.getComponent(UITransform)!.setContentSize(width, height);
  }
  private graphics(parent: Node, name: string): Graphics {
    const node = this.getOrCreate(parent, name);
    return node.getComponent(Graphics) ?? node.addComponent(Graphics);
  }
  private getOrCreate(parent: Node, name: string): Node {
    const found = parent.getChildByName(name);
    if (found) return found;
    const node = new Node(name);
    node.layer = parent.layer; node.parent = parent; node.addComponent(UITransform);
    return node;
  }
  private child(name: string): Node { return this.node.getChildByName(name)!; }
  protected onDisable(): void { this.revision++; this.cancelCompletion(); }
  protected onDestroy(): void {
    this.revision++;
    this.cancelCompletion();
    view.off('canvas-resize', this.resize, this);
    this.onAction = null;
    for (const node of this.boundNodes) if (node.isValid) node.targetOff(this);
    this.boundNodes.clear(); this.assets.clear(); this.model = null;
  }
}
