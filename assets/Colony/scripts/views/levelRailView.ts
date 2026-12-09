import { Color, Graphics, isValid, Label, Mask, Node, ScrollView, Sprite, tween, Tween, UIOpacity, UITransform, Vec2, Vec3 } from 'cc';
import mk from 'mk';
import { RollingNumber } from '../presentation/rollingNumber';
import { DEFAULT_RAIL_LOOK, type RailLook, type ThemeId } from '../application/levelPresentationConfig';

const THEMES = ['tropical-fruit', 'tropical-vegetable', 'orchard-fruit', 'root-vegetable', 'leafy-vegetable'] as const;
const VIEWPORT_WIDTH = 340;
const ITEM_HEIGHT = 45;
const ITEM_GAP = 20;
const LEGACY_THEME_EDGE_PAD = 14;
const THEME_EDGE_PAD = LEGACY_THEME_EDGE_PAD * 0.75;
const THEME_FADE_SECS = 0.2;
const VISIBLE_BUFFER = 64 + ITEM_GAP;
const CURRENT_WIDTH = 218, SMALL_WIDTH = 64, DAILY_WIDTH = 328;
const FOCUS_INSET = (VIEWPORT_WIDTH - CURRENT_WIDTH) / 2;
const STAMP_SECS = 0.12, SHIFT_SECS = 0.24;

/** Fixed HUD notation, independent of the application's language. */
export function levelRailCaption(level: number | null, percent?: number): string {
  if (level === null) return percent === undefined ? '' : `${percent}%`;
  return percent === undefined ? `LV ${level}` : `LV ${level} · ${percent}%`;
}

function gapAfter(level: number, themeGap: number): number {
  if (level <= 0 || level >= 60 || level % 12 !== 0) return ITEM_GAP;
  // Saved editor values are the old card-to-card distance. Halve only the visible seam so the wider art never overlaps.
  return THEME_EDGE_PAD * 2 + (themeGap - LEGACY_THEME_EDGE_PAD * 2) / 4;
}

export function railHandoffPose(progress: number, gap = ITEM_GAP) {
  const t = Math.max(0, Math.min(1, progress));
  const width = CURRENT_WIDTH + (SMALL_WIDTH - CURRENT_WIDTH) * t;
  const nextWidth = SMALL_WIDTH + (CURRENT_WIDTH - SMALL_WIDTH) * t;
  const oldLeft = -CURRENT_WIDTH / 2 - (SMALL_WIDTH + gap) * t;
  return { oldLeft, width, nextLeft: oldLeft + width + gap, nextWidth };
}

/** Inert rail art only: no reward, hitbox, progress animation or ScrollView is copied. */
function createHandoff(parent: Node, from: number, clipped: boolean, themeGap: number) {
  const node = new Node('LevelRailHandoff'); node.layer = parent.layer; node.parent = parent;
  node.addComponent(UITransform).setContentSize(VIEWPORT_WIDTH, 80);
  if (clipped) node.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
  const surface = new Node('HandoffCards'); surface.layer = node.layer; surface.parent = node;
  surface.setPosition(0, 5, 0);
  const art = surface.addComponent(Graphics);
  const first = Math.max(1, from - 1), last = Math.min(60, from + 2);
  const labels = Array.from({ length: last - first + 1 }, (_, i) => {
    const child = new Node(`HandoffLevel${first + i}`); child.layer = node.layer; child.parent = surface;
    child.addComponent(UITransform);
    const label = child.addComponent(Label);
    label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
    label.lineHeight = 21;
    label.overflow = Label.Overflow.SHRINK;
    return label;
  });
  const draw = (progress: number, stamp: number): void => {
    const { oldLeft, width, nextLeft, nextWidth } = railHandoffPose(progress, gapAfter(from, themeGap));
    art.clear();
    const card = (level: number, x: number, w: number, status: string, bar: 'full' | 'empty' | null): void => {
      const large = w > 112;
      art.fillColor = new Color(large ? '#FFF9E9DB' : '#FFFDF3B8');
      art.roundRect(x, -ITEM_HEIGHT / 2, w, ITEM_HEIGHT, 16); art.fill();
      if (bar) {
        art.fillColor = new Color(bar === 'full' ? '#FF9A4D' : '#EADFCC');
        art.roundRect(x + 9, -7, w - 18, 14, 7); art.fill();
      }
      const label = labels[level - first]!;
      const center = x + w / 2;
      label.node.setPosition(center, 0, 0);
      label.node.getComponent(UITransform)!.setContentSize(w, ITEM_HEIGHT);
      label.enabled = large || Math.abs(center) + (SMALL_WIDTH - 16) / 2 <= VIEWPORT_WIDTH / 2;
      label.color = new Color(large ? '#543B2F' : '#633E31'); label.fontSize = large ? 15 : 19;
      label.string = status;
    };
    if (first < from) card(first, oldLeft - gapAfter(first, themeGap) - SMALL_WIDTH, SMALL_WIDTH, levelRailCaption(first), null);
    card(from, oldLeft, width, width > 132 ? levelRailCaption(from, 100) : `✓ ${levelRailCaption(from)}`, width > 132 ? 'full' : null);
    card(from + 1, nextLeft, nextWidth, levelRailCaption(from + 1, nextWidth > 132 ? 0 : undefined), nextWidth > 132 ? 'empty' : null);
    if (last > from + 1) card(last, nextLeft + nextWidth + gapAfter(from + 1, themeGap), SMALL_WIDTH, levelRailCaption(last), null);
    if (stamp > 0 && progress < 0.30) {
      const r = 6 + 5 * Math.min(1, stamp * 3);
      const x = oldLeft + width - 24;
      const alpha = Math.round(250 * (1 - progress / 0.30));
      art.fillColor = new Color(44, 106, 79, alpha); art.circle(x, 0, r); art.fill();
      art.strokeColor = new Color(255, 245, 217, alpha); art.lineWidth = 2;
      art.lineCap = Graphics.LineCap.ROUND; art.lineJoin = Graphics.LineJoin.ROUND;
      art.moveTo(x - r * .48, 0); art.lineTo(x - r * .13, -r * .33); art.lineTo(x + r * .47, r * .39); art.stroke();
    }
  };
  return { node, draw };
}

/** Theme strips fade independently at the viewport edges during a browse gesture. */
export class LevelRailView {
  private readonly viewport: Node;
  private readonly content: Node;
  private readonly levels: Node;
  private readonly scroll: ScrollView;
  private readonly backgrounds = new Map<string, { node: Node; opacity: UIOpacity; source: Sprite['spriteFrame']; used: boolean; shown: boolean }>();
  private showStrips = false;
  private look: Readonly<RailLook> = DEFAULT_RAIL_LOOK;
  private railInitial = 1;
  private displayLevel: number | null = null;
  private readonly fillState = { ratio: 0 };
  private targetRatio = 0;
  private finishProgress: (() => void) | null = null;
  private progressWait = Promise.resolve();
  private railFill: Graphics | null = null;
  private railProgress: Label | null = null;
  private progressAnchor: Node | null = null;
  private centerTimer: ReturnType<typeof setTimeout> | null = null;
  private currentOffset = 0;
  private touching = false;
  private returning = false;
  private disposed = false;
  private stopAdvance?: () => void;
  // Keep the logical track complete while sharing a bounded set of visible cards.
  private readonly items: Array<{ index: number; left: number; width: number; current: boolean; node: Node | null }> = [];
  private readonly cardPool = new mk.ObjectPool.Sync<Node>({
    initFillNum: 0, minHoldNum: 0, maxHoldNum: 8,
    createFunc: () => new Node('rail-card'),
    resetFunc: node => { node.active = false; node.removeFromParent(); return node; },
    clearFunc: nodes => nodes.forEach(node => node.destroy()),
  });

  public constructor(public readonly node: Node) {
    const base = node.getChildByName('RailBase');
    if (base) {
      base.getComponent(Sprite)!.sizeMode = Sprite.SizeMode.CUSTOM;
      base.getComponent(UITransform)!.setContentSize(368, 80);
      base.setSiblingIndex(0);
    }
    this.viewport = node.getChildByName('RailViewport')!;
    this.content = this.viewport?.getChildByName('RailContent')!;
    this.levels = this.content?.getChildByName('Levels')!;
    this.scroll = this.viewport?.getComponent(ScrollView)!;
    if (!this.viewport || !this.content || !this.scroll || !this.levels) throw new Error('LevelRail Prefab is missing its scroll nodes');
    this.scroll.content = this.content;
    this.scroll.horizontal = true;
    this.scroll.vertical = false;
    this.scroll.inertia = false;
    this.scroll.elastic = false;
    this.viewport.on(Node.EventType.TOUCH_START, this.onRailTouchStart, this);
    this.viewport.on(Node.EventType.TOUCH_END, this.onRailTouchEnd, this);
    this.viewport.on(Node.EventType.TOUCH_CANCEL, this.onRailTouchEnd, this);
    this.viewport.on('scrolling', this.onRailScrolling, this);
    this.viewport.on('scroll-ended', this.onRailScrollEnded, this);
    this.viewport.getComponent(UITransform)!.setContentSize(VIEWPORT_WIDTH, 80);
    for (const theme of THEMES) {
      const background = this.content.getChildByName('ThemeStrips')!.getChildByName(`RailBackground-${theme}`);
      const opacity = background?.getComponent(UIOpacity);
      if (!background?.getComponent(Sprite) || !opacity) throw new Error(`LevelRail Prefab is missing ${theme}`);
      opacity.opacity = 0;
      background.active = false;
      this.backgrounds.set(theme, { node: background, opacity, source: background.getComponent(Sprite)!.spriteFrame, used: false, shown: false });
    }
  }

  public render(level: number, _itemName: string, themeId: string, initial: number, remaining: number, single = false, look?: Partial<RailLook>, artwork?: Partial<Record<ThemeId, ThemeId>>): void {
    this.stopAdvance?.();
    this.cancelReturn();
    this.scroll.stopAutoScroll();
    this.touching = this.returning = false;
    this.look = { ...DEFAULT_RAIL_LOOK, ...look };
    this.scroll.inertia = !single;
    for (const [id, entry] of this.backgrounds) {
      entry.used = !single || id === themeId;
      const source = artwork?.[id as ThemeId] ?? id;
      entry.node.getComponent(Sprite)!.spriteFrame = this.backgrounds.get(source)?.source ?? entry.source;
    }
    const background = this.backgrounds.get(themeId);
    if (!background) throw new Error(`Unknown rail theme ${themeId}`);
    this.stopProgress();
    this.clearCards();
    this.railInitial = Math.max(1, initial);
    this.displayLevel = single ? null : level;
    this.railFill = null;
    this.railProgress = null;
    const edge = single ? 0 : THEME_EDGE_PAD;
    // Leave enough track before LV 1 to center it without scrolling past the boundary.
    let cursor = single ? (VIEWPORT_WIDTH - DAILY_WIDTH) / 2 : FOCUS_INSET;
    let segmentStart = cursor;
    this.setBackground(false, true);
    for (let index = 1; index <= (single ? 1 : 60); index += 1) {
      const active = single || index === level;
      const width = active ? (single ? DAILY_WIDTH : CURRENT_WIDTH) : SMALL_WIDTH;
      if (active) this.currentOffset = cursor + width / 2 - VIEWPORT_WIDTH / 2;
      const record = { index, left: cursor, width, current: active, node: null as Node | null };
      this.items.push(record);
      const item = active ? this.createCard(record) : null;
      if (active) {
        const progress = new Node('Progress');
        progress.layer = item!.layer;
        progress.parent = item!;
        progress.setPosition(0, 0);
        progress.addComponent(UITransform).setContentSize(200, 15);
        this.railFill = progress.addComponent(Graphics);
        const percent = new Node('Percent');
        percent.layer = item!.layer;
        percent.parent = item!;
        percent.setPosition(0, 0);
        percent.addComponent(UITransform).setContentSize(200, 20);
        this.railProgress = percent.addComponent(Label);
        this.railProgress.fontSize = 15;
        this.railProgress.lineHeight = 18;
        this.railProgress.color = new Color('#543B2F');
        const anchor = new Node('ProgressEndpoint'); anchor.layer = item!.layer; anchor.parent = progress;
        anchor.addComponent(UITransform).setContentSize(1, 1); this.progressAnchor = anchor;
      }
      cursor += width;
      if (single || index % 12 === 0) {
        const strip = this.backgrounds.get(single ? themeId : THEMES[index / 12 - 1]!)!.node;
        strip.getComponent(UITransform)!.setContentSize(cursor - segmentStart + edge * 2, 80);
        strip.setPosition((segmentStart + cursor) / 2, 0, 0);
        cursor += single || index === 60 ? edge : gapAfter(index, this.look.themeGap);
        segmentStart = cursor;
      } else cursor += ITEM_GAP;
    }
    const contentWidth = Math.max(cursor, this.currentOffset + VIEWPORT_WIDTH);
    this.content.getComponent(UITransform)!.setContentSize(contentWidth, 80);
    this.levels.getComponent(UITransform)!.setContentSize(contentWidth, 80);
    this.content.getChildByName('ThemeStrips')!.getComponent(UITransform)!.setContentSize(contentWidth, 80);
    this.stopProgress();
    this.targetRatio = this.fillState.ratio = Math.max(0, Math.min(1, (this.railInitial - remaining) / this.railInitial));
    this.drawProgress();
    this.drawPercent(true);
    // Content size is already applied to ScrollView; center before the round or handoff can draw a frame.
    this.scroll.scrollToOffset(new Vec2(this.currentOffset, 0), 0);
    this.refreshVisibleCards();
  }

  public update(remaining: number): void {
    if (!this.railFill || !this.railProgress) return;
    const ratio = Math.max(this.targetRatio, Math.min(1, (this.railInitial - remaining) / this.railInitial));
    if (ratio === this.targetRatio) return;
    this.stopProgress();
    this.targetRatio = ratio;
    this.drawPercent();
    this.progressWait = new Promise(resolve => { this.finishProgress = resolve; });
    tween(this.fillState).to(0.3, { ratio }, { easing: 'quadOut', onUpdate: () => this.drawProgress() })
      .call(() => { this.finishProgress?.(); this.finishProgress = null; }).start();
  }

  public endpoint(): Vec3 | null {
    return this.progressAnchor?.worldPosition ?? null;
  }
  public get target(): Node | null { return this.progressAnchor; }
  public setBackground(visible: boolean, snap = false): void {
    if (this.showStrips === visible && !snap) return;
    this.showStrips = visible;
    if (snap) this.updateThemeStrips(0, 0, true);
    else this.refreshVisibleCards();
  }

  private updateThemeStrips(left: number, right: number, snap = false): void {
    for (const entry of this.backgrounds.values()) {
      const { node, opacity, used } = entry;
      const half = node.getComponent(UITransform)!.width * 0.5;
      const threshold = entry.shown ? 0 : 4;
      const shown = this.showStrips && used && node.position.x + half > left + threshold && node.position.x - half < right - threshold;
      if (!snap && shown === entry.shown) continue;
      entry.shown = shown;
      Tween.stopAllByTarget(opacity);
      if (snap) { opacity.opacity = 0; node.active = false; continue; }
      if (shown) node.active = true;
      tween(opacity).to(THEME_FADE_SECS, { opacity: shown ? 255 : 0 }, { easing: 'quadOut' })
        .call(() => { if (node.isValid && !entry.shown) node.active = false; }).start();
    }
  }

  public waitForProgress(): Promise<void> { return this.progressWait; }

  public holdCompletedCard(parent: Node, level: number): void {
    if (this.disposed || this.displayLevel !== level || this.targetRatio < 1 || level >= 60) return;
    const cue = createHandoff(parent, level, true, this.look.themeGap);
    cue.node.setWorldPosition(this.viewport.worldPosition);
    cue.node.setWorldScale(this.viewport.worldScale);
    cue.node.setWorldRotation(this.viewport.worldRotation);
    cue.draw(0, 0);
  }

  public playAdvance(from: number): void {
    if (this.disposed || this.displayLevel !== from + 1 || this.targetRatio !== 0) return;
    this.stopAdvance?.();
    const cue = createHandoff(this.viewport, from, false, this.look.themeGap);
    const time = { stamp: 0, slide: 0 };
    const scrollEnabled = this.scroll.enabled;
    this.cancelReturn();
    this.scroll.stopAutoScroll();
    this.touching = this.returning = false;
    this.setBackground(false, true);
    this.scroll.scrollToOffset(new Vec2(this.currentOffset, 0), 0);
    this.cancelReturn();
    this.scroll.enabled = false;
    this.levels.active = false;
    this.stopAdvance = () => {
      this.stopAdvance = undefined;
      Tween.stopAllByTarget(time);
      if (cue.node.isValid) { cue.node.active = false; cue.node.destroy(); }
      if (this.levels.isValid) this.levels.active = true;
      if (this.scroll.isValid) this.scroll.enabled = scrollEnabled;
    };
    const draw = (): void => { if (cue.node.isValid) cue.draw(time.slide, time.stamp); };
    draw();
    tween(time).to(STAMP_SECS, { stamp: 1 }, { onUpdate: draw })
      .to(SHIFT_SECS, { slide: 1 }, { easing: 'quadInOut', onUpdate: draw })
      .call(() => this.stopAdvance?.()).start();
  }

  private stopProgress(): void {
    Tween.stopAllByTarget(this.fillState);
    this.finishProgress?.();
    this.finishProgress = null;
  }

  private drawProgress(): void {
    if (!this.railFill || !this.railProgress) return;
    const ratio = this.fillState.ratio;
    this.progressAnchor?.setPosition(-100 + 200 * ratio, 0, 0);
    this.railFill.clear();
    this.railFill.fillColor = new Color('#EADFCC');
    this.railFill.roundRect(-100, -7, 200, 14, 7);
    this.railFill.fill();
    this.railFill.fillColor = new Color('#FF9A4D');
    if (ratio > 0) {
      this.railFill.roundRect(-100, -7, 200 * ratio, 14, 7);
      this.railFill.fill();
    }
  }

  private drawPercent(snap = false): void {
    if (this.railProgress) RollingNumber.write(this.railProgress, Math.round(this.targetRatio * 100), {
      format: n => levelRailCaption(this.displayLevel, n), duration: 0.14, snap,
    });
  }

  public get totalCount(): number { return this.railInitial; }
  public clearedCount(remaining: number): number { return Math.max(0, this.railInitial - remaining); }

  private cancelReturn(): void {
    if (this.centerTimer !== null) clearTimeout(this.centerTimer);
    this.centerTimer = null;
  }

  private onRailTouchStart(): void {
    if (this.stopAdvance) return;
    this.touching = true;
    this.cancelReturn();
    this.scroll.stopAutoScroll();
    this.returning = false;
    this.setBackground(true);
  }

  private onRailTouchEnd(): void {
    if (this.stopAdvance) return;
    this.touching = false;
    if (!this.scroll.isAutoScrolling()) this.setBackground(false);
    this.scheduleReturn();
  }

  private onRailScrolling(): void {
    this.refreshVisibleCards();
    if (!this.returning) this.cancelReturn();
  }

  private onRailScrollEnded(): void {
    if (!this.touching) this.setBackground(false);
    this.refreshVisibleCards();
    if (this.returning) { this.returning = false; return; }
    this.scheduleReturn();
  }

  private scheduleReturn(): void {
    this.cancelReturn();
    // Creator reports content displacement (negative x), but scrollToOffset takes a positive x.
    if (this.disposed || this.touching || this.scroll.isAutoScrolling()
      || Math.abs(this.scroll.getScrollOffset().x + this.currentOffset) < 0.5) return;
    this.centerTimer = setTimeout(() => {
      this.centerTimer = null;
      if (this.disposed || this.touching || !this.scroll.isValid || this.scroll.isAutoScrolling()) return;
      this.returning = true;
      this.scroll.scrollToOffset(new Vec2(this.currentOffset, 0), this.look.returnDurationMs / 1000, true);
    }, this.look.returnDelayMs);
  }

  private createCard(item: { index: number; left: number; width: number; current: boolean; node: Node | null }): Node {
    const node = item.current ? new Node() : this.cardPool.get();
    node.name = `Level${item.index}`;
    node.layer = this.content.layer;
    node.parent = this.levels;
    node.active = true;
    (node.getComponent(UITransform) ?? node.addComponent(UITransform)).setContentSize(item.width, ITEM_HEIGHT);
    node.setPosition(item.left + item.width / 2, 0);
    if (!node.getComponent(Graphics)) {
      const card = node.addComponent(Graphics);
      card.fillColor = item.current ? new Color('#FFF9E9DB') : new Color('#FFFDF3B8');
      card.roundRect(-item.width / 2, -ITEM_HEIGHT / 2, item.width, ITEM_HEIGHT, 16);
      card.fill();
      const title = new Node('Title'); title.layer = node.layer; title.parent = node;
      title.addComponent(UITransform).setContentSize(item.width - 16, item.current ? 26 : 40);
      title.setPosition(0, item.current ? 13 : 0);
      const label = title.addComponent(Label);
      label.fontSize = item.current ? 21 : 19; label.lineHeight = 27; label.color = new Color('#633E31');
    }
    node.getComponentInChildren(Label)!.string = item.current ? '' : levelRailCaption(item.index);
    item.node = node;
    return node;
  }

  private refreshVisibleCards(): void {
    if (this.disposed || !this.viewport.isValid || !this.levels.isValid) return;
    const viewport = this.viewport.getComponent(UITransform)!;
    const levels = this.levels.getComponent(UITransform)!;
    const edge = (x: number): number => levels.convertToNodeSpaceAR(viewport.convertToWorldSpaceAR(new Vec3(x, 0, 0))).x;
    const x1 = edge(-viewport.width * viewport.anchorX), x2 = edge(viewport.width * (1 - viewport.anchorX));
    const left = Math.min(x1, x2) - VISIBLE_BUFFER, right = Math.max(x1, x2) + VISIBLE_BUFFER;
    const visible = (item: typeof this.items[number]): boolean => item.current || item.left + item.width >= left && item.left <= right;
    // Recycle first, so a scroll reuses existing geometry rather than growing the pool.
    for (const item of this.items) {
      if (item.current || !item.node || visible(item)) continue;
      this.cardPool.put(item.node); item.node = null;
    }
    const clipLeft = Math.min(x1, x2), clipRight = Math.max(x1, x2);
    this.updateThemeStrips(clipLeft, clipRight);
    for (const item of this.items) {
      if (!item.node && visible(item)) this.createCard(item);
      if (!item.node || item.current) continue;
      // Keep neighboring card edges as scroll affordances, without cutting their level text in half.
      item.node.getComponentInChildren(Label)!.enabled = item.left + 8 >= clipLeft && item.left + item.width - 8 <= clipRight;
    }
  }

  private clearCards(): void {
    for (const child of this.levels.children.slice()) child.destroy();
    this.cardPool.clear();
    this.items.length = 0;
    this.progressAnchor = null;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAdvance?.();
    this.stopProgress();
    this.cancelReturn();
    if (this.scroll.isValid) this.scroll.stopAutoScroll();
    this.returning = false;
    for (const { opacity } of this.backgrounds.values()) Tween.stopAllByTarget(opacity);
    if (this.viewport.isValid) this.viewport.targetOff(this);
    this.cardPool?.destroy();
    // HUD teardown may already have scheduled this child for destruction.
    if (isValid(this.node, true)) this.node.destroy();
  }

}
