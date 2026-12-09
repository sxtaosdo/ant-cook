import { _decorator, Button, Color, Component, EventTouch, Game, game, Graphics, Label, Node, sys, UITransform, Vec2, Vec3, view } from 'cc';
import type { LocalStoragePort } from '../../../shell/contracts';
import { GM_BUTTON_POSITION_KEY } from '../application/userSettings';

const { ccclass } = _decorator;
type Position = { readonly x: number; readonly y: number };
type Bounds = { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number };

/** UI-only gesture state; the caller owns the development gate and GM command. */
@ccclass('ColonyGmButtonView')
export class ColonyGmButtonView extends Component {
  private open: (() => void) | null = null;
  private toggleAuto: (() => void) | null = null;
  private autoBadge: Node | null = null;
  private playGlyph: Node | null = null;
  private pauseGlyph: Node | null = null;
  private startedOnBadge = false;
  private layoutHost: Node | null = null;
  private touchId: number | null = null;
  private touchStart = new Vec2();
  private localStart = new Vec3();
  private origin = new Vec3();
  private dragged = false;
  private storage: LocalStoragePort | undefined;
  private savedPosition: Position | null = null;
  private defaultPosition: Vec3 | null = null;

  /** One overlay node per Ant scene; placed under its popups by the scene owner. */
  public static create(parent: Node, layer: number): ColonyGmButtonView {
    const node = new Node('GmButton');
    node.active = false;
    node.layer = layer;
    node.parent = parent;
    node.setPosition(-314, -440, 0);
    node.addComponent(UITransform).setContentSize(92, 78);
    // Let Creator scale only the face. The drag gesture and stored safe-area bounds use the stable root.
    const face = new Node('ButtonFace'); face.layer = layer; face.parent = node;
    face.addComponent(UITransform).setContentSize(92, 78);
    const native = node.addComponent(Button);
    native.target = face; native.transition = Button.Transition.SCALE;
    const art = face.addComponent(Graphics);
    art.fillColor = new Color('#6C4B3B'); art.roundRect(-46, -37, 92, 74, 23); art.fill();
    art.fillColor = new Color('#FCEDD0'); art.roundRect(-43, -32, 86, 68, 21); art.fill();
    art.strokeColor = new Color('#D1A778'); art.lineWidth = 2; art.roundRect(-37, -26, 74, 56, 17); art.stroke();
    const title = new Node('Caption'); title.layer = layer; title.parent = face;
    title.addComponent(UITransform).setContentSize(76, 61);
    const label = title.addComponent(Label);
    label.string = 'GM'; label.fontSize = 29; label.lineHeight = 37; label.isBold = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
    label.color = new Color('#573925');
    const badge = new Node('GmAutoToggle'); badge.layer = layer; badge.parent = node;
    badge.setPosition(-30, 24, 0);
    badge.addComponent(UITransform).setContentSize(44, 40);
    const mark = badge.addComponent(Graphics);
    mark.fillColor = new Color('#FFF4D8'); mark.circle(0, 0, 15); mark.fill();
    mark.fillColor = new Color('#286D54'); mark.circle(0, 0, 12.5); mark.fill();
    const glyph = (name: string): Graphics => {
      const art = new Node(name); art.layer = layer; art.parent = badge;
      const graphic = art.addComponent(Graphics); graphic.fillColor = new Color('#FFF9EA'); return graphic;
    };
    const play = glyph('GmAutoPlay');
    play.moveTo(-3.5, 5.4); play.lineTo(5.8, 0); play.lineTo(-3.5, -5.4); play.close(); play.fill();
    const pause = glyph('GmAutoPause');
    pause.roundRect(-5.5, -5.5, 4, 11, 1); pause.roundRect(1.5, -5.5, 4, 11, 1); pause.fill();
    const button = node.addComponent(ColonyGmButtonView);
    button.autoBadge = badge; button.playGlyph = play.node; button.pauseGlyph = pause.node;
    button.setAutoEnabled(false);
    return button;
  }

  public setAutoEnabled(enabled: boolean): void {
    if (this.playGlyph) this.playGlyph.active = !enabled;
    if (this.pauseGlyph) this.pauseGlyph.active = enabled;
  }

  public restorePosition(): void {
    this.abortTouch();
    this.savedPosition = this.readPosition();
    this.fit();
  }

  public bind(available: boolean, open: () => void, storage?: LocalStoragePort, toggleAuto?: () => void): void {
    this.unlisten();
    this.open = available ? open : null;
    this.toggleAuto = available ? toggleAuto ?? null : null;
    this.storage = available ? storage : undefined;
    this.node.active = available;
    if (!available) return;
    this.defaultPosition ??= new Vec3(this.node.position.x, this.node.position.y, this.node.position.z);
    this.restorePosition();
    if (this.node.activeInHierarchy) this.listen();
  }

  public clampToSafeArea(): void {
    const bounds = this.safeBounds();
    if (!bounds) return;
    const { left, right, bottom, top } = bounds, { x, y, z } = this.node.position;
    const saved = this.touchId === null ? this.savedPosition : null;
    this.node.setPosition(saved ? left + (right - left) * saved.x : Math.max(left, Math.min(right, x)),
      saved ? bottom + (top - bottom) * saved.y : Math.max(bottom, Math.min(top, y)), z);
  }

  private safeBounds(): Bounds | null {
    const parent = this.node.parent?.getComponent(UITransform);
    const own = this.node.getComponent(UITransform);
    if (!parent || !own) return null;
    // sys already returns UI coordinates; applying devicePixelRatio again is wrong.
    const area = sys.getSafeAreaRect(false);
    const low = parent.convertToNodeSpaceAR(new Vec3(area.x, area.y, 0));
    const high = parent.convertToNodeSpaceAR(new Vec3(area.x + area.width, area.y + area.height, 0));
    const halfX = own.width * Math.abs(this.node.scale.x) / 2 + 6;
    const halfY = own.height * Math.abs(this.node.scale.y) / 2 + 6;
    const minX = Math.min(low.x, high.x) + halfX, maxX = Math.max(low.x, high.x) - halfX;
    const minY = Math.min(low.y, high.y) + halfY, maxY = Math.max(low.y, high.y) - halfY;
    if (minX > maxX || minY > maxY) return {
      left: Math.min(minX, (minX + maxX) / 2), right: Math.max(maxX, (minX + maxX) / 2),
      bottom: Math.min(minY, (minY + maxY) / 2), top: Math.max(maxY, (minY + maxY) / 2),
    };
    return { left: minX, right: maxX, bottom: minY, top: maxY };
  }

  private readPosition(): Position | null {
    try {
      const encoded = this.storage?.getItem(GM_BUTTON_POSITION_KEY);
      const p = encoded ? JSON.parse(encoded) as Partial<Position> | null : null;
      const fraction = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
      return p && fraction(p.x) && fraction(p.y) ? { x: p.x, y: p.y } : null;
    } catch { return null; }
  }

  private savePosition(): void {
    const bounds = this.safeBounds();
    if (!bounds) return;
    const ratio = (point: number, begin: number, end: number): number => end > begin ? Math.max(0, Math.min(1, (point - begin) / (end - begin))) : 0.5;
    this.savedPosition = { x: ratio(this.node.position.x, bounds.left, bounds.right), y: ratio(this.node.position.y, bounds.bottom, bounds.top) };
    try { this.storage?.setItem(GM_BUTTON_POSITION_KEY, JSON.stringify(this.savedPosition)); }
    catch (cause) { console.warn('GM 按钮位置未保存', cause); }
  }

  private readonly startTouch = (event: EventTouch): void => {
    if (this.touchId !== null || !this.open) return;
    const parent = this.node.parent?.getComponent(UITransform);
    if (!parent) return;
    this.touchId = event.getID();
    this.touchStart = event.getUILocation();
    this.localStart = parent.convertToNodeSpaceAR(new Vec3(this.touchStart.x, this.touchStart.y, 0));
    this.origin.set(this.node.position);
    this.dragged = false;
    this.startedOnBadge = this.isBadgeHit(this.touchStart);
  };

  private isBadgeHit(point: Vec2): boolean {
    if (!this.toggleAuto || !this.autoBadge?.activeInHierarchy) return false;
    const bounds = this.autoBadge.getComponent(UITransform)!;
    const local = bounds.convertToNodeSpaceAR(new Vec3(point.x, point.y, 0));
    return Math.abs(local.x) <= bounds.width / 2 && Math.abs(local.y) <= bounds.height / 2;
  }

  private readonly moveTouch = (event: EventTouch): void => {
    if (event.getID() !== this.touchId) return;
    const point = event.getUILocation();
    if (Vec2.distance(point, this.touchStart) > 10) this.dragged = true;
    if (!this.dragged) return;
    const parent = this.node.parent?.getComponent(UITransform);
    if (!parent) return;
    const local = parent.convertToNodeSpaceAR(new Vec3(point.x, point.y, 0));
    this.node.setPosition(this.origin.x + local.x - this.localStart.x, this.origin.y + local.y - this.localStart.y, this.origin.z);
    this.clampToSafeArea();
  };

  private readonly endTouch = (event: EventTouch): void => {
    if (event.getID() !== this.touchId) return;
    const end = event.getUILocation(), onBadge = this.startedOnBadge;
    const click = !this.dragged && Vec2.distance(end, this.touchStart) <= 10;
    if (this.dragged) { this.moveTouch(event); this.savePosition(); }
    this.touchId = null; this.dragged = false; this.startedOnBadge = false;
    if (!click || !this.node.activeInHierarchy) return;
    if (onBadge) { if (this.isBadgeHit(end)) this.toggleAuto?.(); }
    else this.open?.();
  };
  private readonly cancelTouch = (event: EventTouch): void => { if (event.getID() === this.touchId) this.abortTouch(); };
  private readonly abortTouch = (): void => {
    if (this.touchId !== null && this.dragged && this.node?.isValid) this.node.setPosition(this.origin.x, this.origin.y, this.origin.z);
    this.touchId = null; this.dragged = false; this.startedOnBadge = false;
  };
  private readonly layoutAfterResize = (): void => {
    // Resize can be emitted before the parent Canvas and its Widget have their final transforms.
    this.unschedule(this.fit);
    this.scheduleOnce(this.fit, 0);
  };
  private readonly fit = (): void => {
    if (!this.savedPosition && this.defaultPosition && this.touchId === null) {
      const { x, y, z } = this.defaultPosition;
      // Keep the default shortcut clear of the bottom tool dock on short screens; honor dragged positions.
      const lift = Math.max(0, Math.min(100, (1180 - view.getVisibleSize().height) * 100 / 180));
      this.node.setPosition(x, y + lift, z);
    }
    this.clampToSafeArea();
  };
  protected onLoad(): void {
    game.on(Game.EVENT_HIDE, this.abortTouch, this);
    view.on('canvas-resize', this.layoutAfterResize, this);
    this.layoutHost = this.node.parent?.parent ?? null;
    this.layoutHost?.on(Node.EventType.SIZE_CHANGED, this.layoutAfterResize, this);
    this.layoutHost?.on(Node.EventType.TRANSFORM_CHANGED, this.layoutAfterResize, this);
  }
  private listen(): void {
    this.node.targetOff(this);
    this.node.on(Node.EventType.TOUCH_START, this.startTouch, this);
    this.node.on(Node.EventType.TOUCH_MOVE, this.moveTouch, this);
    this.node.on(Node.EventType.TOUCH_END, this.endTouch, this);
    this.node.on(Node.EventType.TOUCH_CANCEL, this.cancelTouch, this);
  }
  private unlisten(): void { this.node?.targetOff(this); this.abortTouch(); }
  protected onEnable(): void { if (this.open) { this.clampToSafeArea(); this.listen(); } }
  protected onDisable(): void { this.unlisten(); }
  protected onDestroy(): void {
    game.off(Game.EVENT_HIDE, this.abortTouch, this);
    view.off('canvas-resize', this.layoutAfterResize, this);
    this.layoutHost?.targetOff(this);
    this.layoutHost = null;
    this.unlisten(); this.open = null; this.toggleAuto = null; this.storage = undefined;
  }
}
