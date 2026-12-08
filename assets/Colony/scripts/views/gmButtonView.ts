import { _decorator, Component, EventTouch, Game, game, Node, sys, UITransform, Vec2, Vec3 } from 'cc';
import type { LocalStoragePort } from '../../../shell/contracts';
import { GM_BUTTON_POSITION_KEY } from '../application/userSettings';

const { ccclass } = _decorator;
type Position = { readonly x: number; readonly y: number };
type Bounds = { readonly left: number; readonly right: number; readonly bottom: number; readonly top: number };

/** UI-only gesture state; the caller owns the development gate and GM command. */
@ccclass('ColonyGmButtonView')
export class ColonyGmButtonView extends Component {
  private open: (() => void) | null = null;
  private touchId: number | null = null;
  private touchStart = new Vec2();
  private localStart = new Vec3();
  private origin = new Vec3();
  private dragged = false;
  private storage: LocalStoragePort | undefined;
  private savedPosition: Position | null = null;
  private defaultPosition: Vec3 | null = null;

  public bind(available: boolean, open: () => void, storage?: LocalStoragePort): void {
    this.unlisten();
    this.open = available ? open : null;
    this.storage = available ? storage : undefined;
    this.node.active = available;
    if (!available) return;
    this.defaultPosition ??= new Vec3(this.node.position.x, this.node.position.y, this.node.position.z);
    this.savedPosition = this.readPosition();
    if (!this.savedPosition) this.node.setPosition(this.defaultPosition.x, this.defaultPosition.y, this.defaultPosition.z);
    this.clampToSafeArea();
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
  };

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
    const click = !this.dragged && Vec2.distance(event.getUILocation(), this.touchStart) <= 10;
    if (this.dragged) { this.moveTouch(event); this.savePosition(); }
    this.touchId = null; this.dragged = false;
    if (click && this.node.activeInHierarchy) this.open?.();
  };
  private readonly cancelTouch = (event: EventTouch): void => { if (event.getID() === this.touchId) this.abortTouch(); };
  private readonly abortTouch = (): void => {
    if (this.touchId !== null && this.dragged && this.node?.isValid) this.node.setPosition(this.origin.x, this.origin.y, this.origin.z);
    this.touchId = null; this.dragged = false;
  };
  protected onLoad(): void { game.on(Game.EVENT_HIDE, this.abortTouch, this); }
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
  protected onDestroy(): void { game.off(Game.EVENT_HIDE, this.abortTouch, this); this.unlisten(); this.open = null; this.storage = undefined; }
}
