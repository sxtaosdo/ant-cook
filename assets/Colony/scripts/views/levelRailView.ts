import { type BitmapFont, Color, Graphics, isValid, Label, Mask, Node, ScrollView, Sprite, tween, Tween, UIOpacity, UITransform, Vec2, Vec3 } from 'cc';
import mk from 'mk';
import { RollingNumber } from '../presentation/rollingNumber';
import { loadThemeRail } from '../presentation/contentBundles';
import { DEFAULT_RAIL_LOOK, type RailLook, type ThemeId } from '../application/levelPresentationConfig';

const THEMES = ['tropical-fruit', 'tropical-vegetable', 'orchard-fruit', 'root-vegetable', 'leafy-vegetable'] as const;
const DEFAULT_VIEWPORT_WIDTH = 340;
const VIEWPORT_HEIGHT = 80;
const ITEM_HEIGHT = 45;
const ITEM_GAP = 20;
const LEGACY_THEME_EDGE_PAD = 14;
const THEME_EDGE_PAD = LEGACY_THEME_EDGE_PAD * 0.75;
const THEME_FADE_SECS = 0.2;
const VISIBLE_BUFFER = 64 + ITEM_GAP;
const CURRENT_WIDTH = 218, SMALL_WIDTH = 64;
const CARD_RADIUS = 16, CAPTION_INSET = 6, CAPTION_SIZE = 19, CAPTION_HEIGHT = 40;
const STAMP_SECS = 0.12, SHIFT_SECS = 0.24;
const FULL_CUE_SECS = 0.34;

/** Fill the card itself. The moving edge cuts the rounded outline, without a second mask. */
function drawRailCard(art: Graphics, x: number, width: number, ratio?: number): void {
  const top = ITEM_HEIGHT / 2, radius = Math.min(CARD_RADIUS, width / 2);
  art.fillColor = new Color(ratio === 1 ? '#FF9A4D' : ratio === undefined ? '#FFFDF3B8' : '#FFF9E9DB');
  art.roundRect(x, -top, width, ITEM_HEIGHT, radius);
  art.fill();
  if (ratio === undefined || ratio <= 0 || ratio >= 1) return;

  const edge = x + width * ratio, left = x + radius, right = x + width - radius;
  const capY = top - radius;
  const leftAngle = edge < left ? Math.acos((edge - left) / radius) : Math.PI / 2;
  const rightAngle = edge > right ? Math.acos((edge - right) / radius) : Math.PI / 2;
  const arc = (cx: number, cy: number, from: number, to: number): void => {
    // Append to the current path; Graphics.arc starts a separate path.
    const k = (4 / 3) * Math.tan((to - from) / 4);
    const a = Math.cos(from), b = Math.sin(from), c = Math.cos(to), d = Math.sin(to);
    art.bezierCurveTo(cx + radius * (a - k * b), cy + radius * (b + k * a),
      cx + radius * (c + k * d), cy + radius * (d - k * c), cx + radius * c, cy + radius * d);
  };
  const edgeY = capY + radius * Math.sin(edge < left ? leftAngle : rightAngle);
  art.fillColor = new Color('#FF9A4D');
  art.moveTo(x, capY);
  arc(left, capY, Math.PI, leftAngle);
  if (edge > right) { art.lineTo(right, top); arc(right, capY, Math.PI / 2, rightAngle); }
  art.lineTo(edge, edgeY);
  art.lineTo(edge, -edgeY);
  if (edge > right) arc(right, -capY, -rightAngle, -Math.PI / 2);
  if (edge >= left) art.lineTo(left, -top);
  arc(left, -capY, -leftAngle, -Math.PI);
  art.close();
  art.fill();
}

/** A warm highlight and two glints on the existing card surface, under the live caption. */
function drawFullCue(art: Graphics, width: number, t: number): void {
  const pulse = Math.min(1, t / 0.2) * (1 - t) ** 1.35;
  const inset = Math.min(2, width / 4);
  art.fillColor = new Color(255, 244, 184, Math.round(215 * pulse));
  art.roundRect(-width / 2 + inset, -ITEM_HEIGHT / 2 + 2, width - 2 * inset, ITEM_HEIGHT - 4, Math.min(14, width / 2 - inset));
  art.fill();
  art.fillColor = new Color(255, 250, 211, Math.round(255 * Math.min(1, t / 0.18) * (1 - t) ** 0.8));
  const size = 4 + 4 * Math.sin(Math.PI * t);
  for (const side of [-1, 1]) {
    const x = side * width * 0.39, y = side * (17 + 11 * t);
    const r = Math.min(size, width * 0.1), arm = r * 0.28;
    art.moveTo(x, y + r);
    art.lineTo(x + arm, y + arm); art.lineTo(x + r, y);
    art.lineTo(x + arm, y - arm); art.lineTo(x, y - r);
    art.lineTo(x - arm, y - arm); art.lineTo(x - r, y);
    art.lineTo(x - arm, y + arm); art.close(); art.fill();
  }
}

function styleRailCaption(label: Label, ink: BitmapFont | null): void {
  if (ink) label.font = ink;
  label.fontSize = CAPTION_SIZE;
  label.lineHeight = 27;
  label.horizontalAlign = Label.HorizontalAlign.CENTER;
  label.verticalAlign = Label.VerticalAlign.CENTER;
  label.overflow = Label.Overflow.SHRINK;
  label.enableWrapText = false;
}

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

/** Positions relative to the left edge of the live clip. */
export function railHandoffPose(progress: number, gap = ITEM_GAP, currentWidth = CURRENT_WIDTH) {
  const t = Math.max(0, Math.min(1, progress));
  const width = currentWidth + (SMALL_WIDTH - currentWidth) * t;
  const nextWidth = SMALL_WIDTH + (currentWidth - SMALL_WIDTH) * t;
  const oldLeft = 0 - (SMALL_WIDTH + gap) * t;
  return { oldLeft, width, nextLeft: oldLeft + width + gap, nextWidth };
}

/** Inert rail art only: no reward, hitbox, progress animation or ScrollView is copied. */
function createHandoff(parent: Node, from: number, clipped: boolean, themeGap: number, ink: BitmapFont | null) {
  const node = new Node('LevelRailHandoff'); node.layer = parent.layer; node.parent = parent;
  const clip = node.addComponent(UITransform);
  if (clipped) node.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
  const surface = new Node('HandoffCards'); surface.layer = node.layer; surface.parent = node;
  const art = surface.addComponent(Graphics);
  const labels = new Map<number, Label>();
  const labelFor = (level: number): Label => {
    const existing = labels.get(level);
    if (existing) return existing;
    const child = new Node(`HandoffLevel${level}`); child.layer = node.layer; child.parent = surface;
    child.addComponent(UITransform);
    const label = child.addComponent(Label);
    styleRailCaption(label, ink);
    labels.set(level, label);
    return label;
  };
  const draw = (progress: number, stamp: number, viewportWidth: number, currentWidth: number): void => {
    if (clip.width !== viewportWidth) {
      clip.setContentSize(viewportWidth, VIEWPORT_HEIGHT);
      surface.setPosition(-viewportWidth / 2, 5, 0);
    }
    const { oldLeft, width, nextLeft, nextWidth } = railHandoffPose(progress, gapAfter(from, themeGap), currentWidth);
    art.clear();
    const card = (level: number, x: number, w: number, status: string, ratio?: number): void => {
      drawRailCard(art, x, w, ratio);
      const label = labelFor(level);
      label.node.setPosition(x + w / 2, ink ? 3 : 0, 0);
      label.node.getComponent(UITransform)!.setContentSize(Math.max(1, w - 2 * CAPTION_INSET), CAPTION_HEIGHT);
      label.enabled = x + CAPTION_INSET >= -0.001 && x + w - CAPTION_INSET <= viewportWidth + 0.001;
      label.color = new Color(ratio === undefined ? '#633E31' : '#543B2F');
      label.string = status;
    };
    for (const label of labels.values()) label.enabled = false;
    const oldFull = progress < 0.5, nextFull = !oldFull;
    card(from, oldLeft, width, oldFull ? levelRailCaption(from, 100) : `✓ ${levelRailCaption(from)}`, 1);
    card(from + 1, nextLeft, nextWidth, levelRailCaption(from + 1, nextFull ? 0 : undefined), nextFull ? 0 : undefined);
    let right = nextLeft + nextWidth;
    for (let index = from + 2; index <= 60; index++) {
      const left = right + gapAfter(index - 1, themeGap);
      if (left >= viewportWidth) break;
      card(index, left, SMALL_WIDTH, levelRailCaption(index));
      right = left + SMALL_WIDTH;
    }
    if (stamp > 0 && progress < 0.30 && width >= 190) {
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
  private readonly backgrounds = new Map<string, { node: Node; opacity: UIOpacity; source: ThemeId | null; used: boolean; shown: boolean; pending?: Promise<Sprite['spriteFrame']> }>();
  private showStrips = false;
  private look: Readonly<RailLook> = DEFAULT_RAIL_LOOK;
  private railInitial = 1;
  private displayLevel: number | null = null;
  private readonly fillState = { ratio: 0, fullCue: 0 };
  private targetRatio = 0;
  private finishProgress: (() => void) | null = null;
  private progressWait = Promise.resolve();
  private railFill: Graphics | null = null;
  private railProgress: Label | null = null;
  private progressAnchor: Node | null = null;
  private returnTimer: ReturnType<typeof setTimeout> | null = null;
  private currentOffset = 0;
  private viewportWidth = DEFAULT_VIEWPORT_WIDTH;
  private progressWidth = CURRENT_WIDTH;
  private touching = false;
  private returning = false;
  private disposed = false;
  private stopAdvance?: () => void;
  private redrawAdvance?: () => void;
  // Keep the logical track complete while sharing a bounded set of visible cards.
  private readonly items: Array<{ index: number; left: number; width: number; current: boolean; node: Node | null }> = [];
  private readonly cardPool = new mk.ObjectPool.Sync<Node>({
    initFillNum: 0, minHoldNum: 0, maxHoldNum: 8,
    createFunc: () => new Node('rail-card'),
    resetFunc: node => { node.active = false; node.removeFromParent(); return node; },
    clearFunc: nodes => nodes.forEach(node => node.destroy()),
  });

  public constructor(public readonly node: Node, private readonly ink: BitmapFont | null = null) {
    const base = node.getChildByName('RailBase');
    if (base) {
      base.getComponent(Sprite)!.sizeMode = Sprite.SizeMode.CUSTOM;
      base.getComponent(UITransform)!.setContentSize(this.viewportWidth, VIEWPORT_HEIGHT);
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
    node.getComponent(UITransform)!.setContentSize(this.viewportWidth, VIEWPORT_HEIGHT);
    this.viewport.getComponent(UITransform)!.setContentSize(this.viewportWidth, VIEWPORT_HEIGHT);
    for (const theme of THEMES) {
      const background = this.content.getChildByName('ThemeStrips')!.getChildByName(`RailBackground-${theme}`);
      const opacity = background?.getComponent(UIOpacity);
      if (!background?.getComponent(Sprite) || !opacity) throw new Error(`LevelRail Prefab is missing ${theme}`);
      opacity.opacity = 0;
      background.active = false;
      this.backgrounds.set(theme, { node: background, opacity, source: null, used: false, shown: false });
    }
  }

  /** Resize the live clip without remounting cards or interrupting progress and its flight target. */
  public resize(width: number): void {
    if (this.disposed || width <= 0 || Math.abs(width - this.viewportWidth) < 0.001) return;
    this.viewportWidth = width;
    this.node.getComponent(UITransform)!.setContentSize(width, VIEWPORT_HEIGHT);
    this.viewport.getComponent(UITransform)!.setContentSize(width, VIEWPORT_HEIGHT);
    this.node.getChildByName('RailBase')?.getComponent(UITransform)?.setContentSize(width, VIEWPORT_HEIGHT);
    if (!this.items.length) return;
    this.cancelReturn();
    this.scroll.stopAutoScroll();
    this.returning = false;
    if (!this.touching) this.setBackground(false);
    const progressWidth = this.progressWidth;
    this.layoutTrack();
    this.drawProgress();
    if (this.progressWidth !== progressWidth) this.drawPercent(true);
    this.focusCurrent();
    this.redrawAdvance?.();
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
      const source = single ? null : artwork?.[id as ThemeId] ?? id as ThemeId;
      if (entry.source !== source) {
        entry.source = source;
        entry.pending = undefined;
        entry.node.getComponent(Sprite)!.spriteFrame = null;
      }
    }
    const background = this.backgrounds.get(themeId);
    if (!background) throw new Error(`Unknown rail theme ${themeId}`);
    this.stopProgress();
    this.clearCards();
    this.railInitial = Math.max(1, initial);
    this.displayLevel = single ? null : level;
    this.railFill = null;
    this.railProgress = null;
    this.setBackground(false, true);
    for (let index = 1; index <= (single ? 1 : 60); index += 1) {
      this.items.push({ index, left: 0, width: 0, current: single || index === level, node: null });
    }
    this.layoutTrack();
    const current = this.items.find(item => item.current);
    if (current) {
      const item = this.createCard(current);
      this.railFill = item.getComponent(Graphics)!;
      const percent = new Node('Percent');
      percent.layer = item.layer;
      percent.parent = item;
      percent.setPosition(0, this.ink ? 3 : 0);
      const captionBox = percent.addComponent(UITransform);
      this.railProgress = percent.addComponent(Label);
      styleRailCaption(this.railProgress, this.ink);
      // The default Label measures its placeholder on mount. Size the box after switching overflow.
      captionBox.setContentSize(Math.max(1, this.progressWidth - 2 * CAPTION_INSET), CAPTION_HEIGHT);
      this.railProgress.color = new Color('#543B2F');
      const anchor = new Node('ProgressEndpoint'); anchor.layer = item.layer; anchor.parent = item;
      anchor.addComponent(UITransform).setContentSize(1, 1); this.progressAnchor = anchor;
    }
    this.targetRatio = this.fillState.ratio = Math.max(0, Math.min(1, (this.railInitial - remaining) / this.railInitial));
    this.drawProgress();
    this.drawPercent(true);
    this.focusCurrent();
  }

  private get currentWidth(): number { return this.displayLevel === null ? this.viewportWidth : Math.min(CURRENT_WIDTH, this.viewportWidth); }

  private layoutTrack(): void {
    const single = this.displayLevel === null;
    const edge = single ? 0 : THEME_EDGE_PAD;
    let cursor = edge;
    let segmentStart = cursor;
    this.currentOffset = 0;
    this.progressWidth = this.currentWidth;
    for (const item of this.items) {
      const width = item.current ? this.currentWidth : SMALL_WIDTH;
      const widthChanged = item.width !== width;
      item.left = cursor;
      item.width = width;
      if (item.current) this.currentOffset = cursor;
      if (item.node) {
        item.node.setPosition(cursor + width / 2, 0);
        if (widthChanged) this.sizeCard(item.node, width, item.current);
      }
      cursor += width;
      if (single || item.index % 12 === 0) {
        const strip = (single ? [...this.backgrounds.values()].find(entry => entry.used) : this.backgrounds.get(THEMES[item.index / 12 - 1]!))!.node;
        strip.getComponent(UITransform)!.setContentSize(cursor - segmentStart + edge * 2, VIEWPORT_HEIGHT);
        strip.setPosition((segmentStart + cursor) / 2, 0, 0);
        cursor += single || item.index === 60 ? edge : gapAfter(item.index, this.look.themeGap);
        segmentStart = cursor;
      } else cursor += ITEM_GAP;
    }
    const contentWidth = Math.max(cursor, this.currentOffset + this.viewportWidth);
    this.content.getComponent(UITransform)!.setContentSize(contentWidth, VIEWPORT_HEIGHT);
    this.levels.getComponent(UITransform)!.setContentSize(contentWidth, VIEWPORT_HEIGHT);
    this.content.getChildByName('ThemeStrips')!.getComponent(UITransform)!.setContentSize(contentWidth, VIEWPORT_HEIGHT);
    this.railProgress?.node.getComponent(UITransform)?.setContentSize(Math.max(1, this.progressWidth - 2 * CAPTION_INSET), CAPTION_HEIGHT);
  }

  private focusCurrent(): void {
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
    const draw = (): void => this.drawProgress();
    const motion = tween(this.fillState).to(0.3, { ratio }, { easing: 'quadOut', onUpdate: draw });
    // Reaching full is a one-shot live transition, not a property of rendering a completed card.
    // The result already waits for progress; keep the short cue visible before the receipt dims it.
    if (ratio === 1) motion.to(FULL_CUE_SECS, { fullCue: 1 }, { onUpdate: draw });
    motion.call(() => {
      this.fillState.fullCue = 0;
      this.finishProgress?.(); this.finishProgress = null;
    }).start();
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
      if (shown) {
        node.active = true;
        const sprite = node.getComponent(Sprite)!;
        const source = entry.source;
        if (source && !sprite.spriteFrame && !entry.pending) {
          const pending = entry.pending = loadThemeRail(source, this.node);
          void pending.then(frame => {
            if (!this.disposed && node.isValid && entry.pending === pending) sprite.spriteFrame = frame;
          }).catch(cause => {
            if (!this.disposed && entry.pending === pending) console.warn('Rail artwork unavailable', cause);
          }).finally(() => { if (entry.pending === pending) entry.pending = undefined; });
        }
      }
      tween(opacity).to(THEME_FADE_SECS, { opacity: shown ? 255 : 0 }, { easing: 'quadOut' })
        .call(() => { if (node.isValid && !entry.shown) node.active = false; }).start();
    }
  }

  public waitForProgress(): Promise<void> { return this.progressWait; }

  public holdCompletedCard(parent: Node, level: number): void {
    if (this.disposed || this.displayLevel !== level || this.targetRatio < 1 || level >= 60) return;
    const cue = createHandoff(parent, level, true, this.look.themeGap, this.ink);
    cue.node.setWorldPosition(this.viewport.worldPosition);
    cue.node.setWorldScale(this.viewport.worldScale);
    cue.node.setWorldRotation(this.viewport.worldRotation);
    cue.draw(0, 0, this.viewportWidth, this.currentWidth);
  }

  public playAdvance(from: number): void {
    if (this.disposed || this.displayLevel !== from + 1 || this.targetRatio !== 0) return;
    this.stopAdvance?.();
    const cue = createHandoff(this.viewport, from, false, this.look.themeGap, this.ink);
    const time = { stamp: 0, slide: 0 };
    const scrollEnabled = this.scroll.enabled;
    this.cancelReturn();
    this.scroll.stopAutoScroll();
    this.touching = this.returning = false;
    this.setBackground(false, true);
    this.focusCurrent();
    this.cancelReturn();
    this.scroll.enabled = false;
    this.levels.active = false;
    this.stopAdvance = () => {
      this.stopAdvance = this.redrawAdvance = undefined;
      Tween.stopAllByTarget(time);
      if (cue.node.isValid) { cue.node.active = false; cue.node.destroy(); }
      if (this.levels.isValid) this.levels.active = true;
      if (this.scroll.isValid) this.scroll.enabled = scrollEnabled;
    };
    const draw = this.redrawAdvance = (): void => {
      if (cue.node.isValid) cue.draw(time.slide, time.stamp, this.viewportWidth, this.currentWidth);
    };
    draw();
    tween(time).to(STAMP_SECS, { stamp: 1 }, { onUpdate: draw })
      .to(SHIFT_SECS, { slide: 1 }, { easing: 'quadInOut', onUpdate: draw })
      .call(() => this.stopAdvance?.()).start();
  }

  private stopProgress(): void {
    Tween.stopAllByTarget(this.fillState);
    this.fillState.fullCue = 0;
    this.finishProgress?.();
    this.finishProgress = null;
  }

  private drawProgress(): void {
    if (!this.railFill || !this.railProgress) return;
    const ratio = this.fillState.ratio;
    const width = this.progressWidth, left = -width / 2;
    this.progressAnchor?.setPosition(left + width * ratio, 0, 0);
    this.railFill.clear();
    drawRailCard(this.railFill, left, width, ratio);
    const { fullCue } = this.fillState;
    if (ratio === 1 && fullCue > 0 && fullCue < 1) drawFullCue(this.railFill, width, fullCue);
  }

  private drawPercent(snap = false): void {
    if (this.railProgress) RollingNumber.write(this.railProgress, Math.round(this.targetRatio * 100), {
      format: n => levelRailCaption(this.displayLevel, n), duration: 0.14, snap,
    });
  }

  public get totalCount(): number { return this.railInitial; }
  public clearedCount(remaining: number): number { return Math.max(0, this.railInitial - remaining); }

  private cancelReturn(): void {
    if (this.returnTimer !== null) clearTimeout(this.returnTimer);
    this.returnTimer = null;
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
    this.returnTimer = setTimeout(() => {
      this.returnTimer = null;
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
    node.setPosition(item.left + item.width / 2, 0);
    if (!node.getComponent(Graphics)) {
      node.addComponent(Graphics);
      if (!item.current) {
        const title = new Node('Title'); title.layer = node.layer; title.parent = node;
        title.addComponent(UITransform);
        title.setPosition(0, this.ink ? 3 : 0);
        const label = title.addComponent(Label);
        styleRailCaption(label, this.ink);
        label.color = new Color('#633E31');
      }
      this.sizeCard(node, item.width, item.current);
    }
    if (!item.current) node.getComponentInChildren(Label)!.string = levelRailCaption(item.index);
    item.node = node;
    return node;
  }

  private sizeCard(node: Node, width: number, current: boolean): void {
    (node.getComponent(UITransform) ?? node.addComponent(UITransform)).setContentSize(width, ITEM_HEIGHT);
    if (current) return; // drawProgress reuses this card's Graphics for the entire surface.
    node.getChildByName('Title')!.getComponent(UITransform)!.setContentSize(Math.max(1, width - 2 * CAPTION_INSET), CAPTION_HEIGHT);
    const card = node.getComponent(Graphics)!;
    card.clear();
    drawRailCard(card, -width / 2, width);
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
      item.node.getComponentInChildren(Label)!.enabled = item.left + CAPTION_INSET >= clipLeft
        && item.left + item.width - CAPTION_INSET <= clipRight;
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
