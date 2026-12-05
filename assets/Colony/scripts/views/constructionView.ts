import { _decorator, Button, Color, director, Director, EventTouch, Label, Node, Sprite, SpriteFrame, UITransform, Widget, view } from 'cc';
import mk from 'mk';
import { observePopupMultiTouch, resetPopupPress } from '../../popups/progress/script/popupView';
import type { ConstructionItem, ConstructionModel } from '../presentation/constructionPresentation';

const { ccclass } = _decorator;

@ccclass('ColonyConstructionView')
/** 展示主题收集成果；关卡和长期进度由页面状态持有。 */
export class ColonyConstructionView extends mk.StaticViewBase {
  private onAction: ((action: string) => void) | null = null;
  private revision = 0;
  private readonly boundNodes = new Set<Node>();
  private readonly fixedScaleButtons = new WeakSet<Button>();
  private stopTouchObservation: (() => void) | null = null;
  private held: { button: Button; id: number; restore: () => void } | null = null;

  public bind(onAction: (action: string) => void): void { this.onAction = onAction; }
  public setVisible(visible: boolean): void { this.node.active = visible; if (!visible) this.revision += 1; }
  public refreshSocialNotice(unread: number): void { this.child('Header').getChildByName('Social')!.getChildByName('Notice')!.active = unread > 0; }

  public render(model: ConstructionModel): void {
    this.cancelPress();
    const revision = ++this.revision;
    const header = this.child('Header');
    for (const [name, y, size, lineHeight] of [['Title', 28, 36, 44], ['Stars', -26, 24, 32]] as const) {
      const node = header.getChildByName(name)!;
      node.setPosition(0, y);
      node.getComponent(UITransform)!.setContentSize(390, 48);
      const label = node.getComponent(Label)!;
      label.fontSize = size;
      label.lineHeight = lineHeight;
      label.overflow = Label.Overflow.CLAMP;
    }
    this.text(header, 'Title', model.title);
    this.text(header, 'Stars', `已收集 ${model.items.reduce((sum, item) => sum + item.count, 0)}/12 件`);
    const home = header.getChildByName('Home')!;
    home.setPosition(306, 0);
    this.button(home, 'home', true);
    const social = header.getChildByName('Social')!;
    social.active = model.socialAvailable;
    social.getComponent(UITransform)!.height = 88;
    social.setPosition(421, 0);
    this.button(social, 'social', model.socialAvailable); this.refreshSocialNotice(model.socialUnread);
    const display = this.child('Street');
    const tropical = display.getChildByName('TropicalFruit')!;
    tropical.active = model.themeIndex === 0;
    if (tropical.active) display.children.forEach(node => { if (node !== tropical && node.name !== 'Empty') node.active = false; });
    display.getChildByName('Empty')!.active = !model.stallCollected;
    this.text(display, 'Empty', model.themeIndex === 0 ? '开摊位置\n第2关收集摊位，摆上已取得的芒果' : model.unlocked ? '收集摊位，开始你的夜市\n第1件：空摊位' : '集齐前一主题后，来这里开摊');
    this.layout();
    const selection = this.child('Selection');
    this.text(selection, 'Detail', model.detail);
    this.text(selection, 'Feedback', model.feedback);
    const primary = selection.getChildByName('Primary')!;
    const primaryLabel = primary.getChildByName('Text')!.getComponent(Label)!;
    primaryLabel.string = model.primary.label;
    primaryLabel.fontSize = 28;
    primaryLabel.lineHeight = 36;
    primaryLabel.overflow = Label.Overflow.CLAMP;
    this.button(primary, model.primary.action, model.primary.enabled);
    for (const item of model.items) {
      const card = selection.getChildByName(`Item${item.index}`)!;
      this.text(card, 'Name', item.name);
      this.text(card, 'Count', `${item.count}/${item.target}`);
      card.getComponent(Sprite)!.color = item.selected ? new Color(255, 224, 153) : new Color(255, 255, 255);
      this.button(card, `select:${item.index}`, true);
      void this.projectItem(item, model.stallCollected, revision, card, tropical.active ? tropical : display);
    }
    const navigation = this.child('Navigation');
    const pageButtons = [
      ['Previous', model.previous, '已到首个主题'],
      ['Next', model.next, '已到最后主题'],
    ] as const;
    for (const [name, action, boundary] of pageButtons) {
      const node = navigation.getChildByName(name)!;
      this.text(node, 'Text', action.enabled ? action.label : boundary);
      this.button(node, action.action, action.enabled);
    }
    this.stopTouchObservation?.();
    this.stopTouchObservation = observePopupMultiTouch(this.node, this, () => this.cancelPress(), [...this.boundNodes]);
  }

  private async projectItem(item: ConstructionItem, stallCollected: boolean, revision: number, card: Node, display: Node): Promise<void> {
    const owner = this.node;
    const names = item.kind === 'produce' ? [`Produce${item.index - 1}a`, `Produce${item.index - 1}b`]
      : [item.kind === 'stall' ? 'Stall' : item.id.endsWith('-lantern') ? 'Lantern' : item.id.endsWith('-sign') ? 'Sign' : 'Planter'];
    const nodes = names.map(name => display.getChildByName(name)!);
    nodes.forEach((node, index) => { node.active = (item.kind === 'stall' || stallCollected) && item.count > index; });
    const icon = card.getChildByName('Icon')!.getComponent(Sprite)!;
    icon.grayscale = item.count === 0;
    try {
      const frame = await mk.asset.get(`db://${item.iconPath}`, SpriteFrame, owner);
      if (revision !== this.revision || !this.isValid || !owner.isValid || !owner.activeInHierarchy || !icon.isValid || !frame) return;
      icon.spriteFrame = frame;
      const displayFrame = item.kind === 'stall' ? await mk.asset.get(`db://${item.boardPath}`, SpriteFrame, owner) : frame;
      if (revision !== this.revision || !this.isValid || !owner.isValid || !owner.activeInHierarchy || !displayFrame) return;
      nodes.filter(node => node.isValid).forEach(node => { node.getComponent(Sprite)!.spriteFrame = displayFrame; });
    } catch (cause) {
      if (revision === this.revision && this.isValid && owner.isValid && owner.activeInHierarchy) {
        this.text(owner.getChildByName('Selection')!, 'Feedback', `图片加载未完成：${item.name}`);
        console.error('Failed to load collected stall item', cause);
      }
    }
  }

  private button(node: Node, action: string, enabled: boolean): void {
    this.boundNodes.add(node);
    node.targetOff(this);
    const button = node.getComponent(Button)!;
    const bounds = node.getComponent(UITransform)!;
    if (button.transition === Button.Transition.SCALE && button.target === node) {
      button.transition = Button.Transition.NONE;
      this.fixedScaleButtons.add(button);
    }
    button.interactable = enabled;
    const surface = this.fixedScaleButtons.has(button) ? node.getComponent(Sprite) : null;
    if (surface) surface.grayscale = !enabled;
    const available = (): boolean => button.interactable && node.activeInHierarchy;
    const inside = (event: EventTouch): boolean => bounds.hitTest(event.getLocation(), event.windowId);
    const owns = (event: EventTouch): boolean => this.held?.button === button && this.held.id === event.getID();
    node.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
      this.cancelPress();
      const id = event.getID();
      if (id === null || event.getAllTouches().length !== 1 || !available() || !inside(event)) {
        resetPopupPress(button);
        return;
      }
      const normal = surface?.color.clone();
      if (surface && normal) surface.color = new Color(normal.r * 0.88, normal.g * 0.85, normal.b * 0.82, normal.a);
      this.held = { button, id, restore: () => {
        if (surface?.isValid && normal) surface.color = normal;
      } };
    }, this);
    node.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => {
      if (owns(event) && (event.getAllTouches().length !== 1 || !inside(event))) this.cancelPress();
    }, this);
    node.on(Node.EventType.TOUCH_CANCEL, (event: EventTouch) => {
      if (owns(event)) this.cancelPress();
    }, this);
    node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      if (!owns(event)) return;
      const activate = event.getAllTouches().length === 0 && available() && inside(event);
      this.cancelPress();
      if (activate) this.onAction?.(action);
    }, this);
    node.on(Button.EventType.CLICK, (source?: Button) => {
      if (source === undefined && available()) this.onAction?.(action);
    }, this);
  }
  private cancelPress(): void {
    const held = this.held;
    this.held = null;
    if (held) {
      held.restore();
      resetPopupPress(held.button);
    }
  }
  private text(node: Node, name: string, value: string): void { node.getChildByName(name)!.getComponent(Label)!.string = value; }
  private child(name: string): Node { return this.node.getChildByName(name)!; }
  private clearBindings(): void {
    this.revision++;
    this.onAction = null;
    for (const node of this.boundNodes) if (node.isValid) node.targetOff(this);
    this.boundNodes.clear();
  }
  private layout(): void {
    const height = view.getVisibleSize().height;
    const top = height / 2;
    const street = this.child('Street');
    const selection = this.child('Selection');
    const header = this.child('Header');
    const headerTransform = header.getComponent(UITransform)!;
    this.node.getComponent(UITransform)!.setContentSize(750, height);
    // The scheduled Widget pass can run before this resize layout.
    this.child('Background').getComponent(Widget)!.updateAlignment();
    this.child('Navigation').setPosition(0, -top + 70, 0);
    selection.setPosition(0, -top + 410, 0);
    header.setPosition(-126, top - 100, 0);
    headerTransform.setContentSize(438, 140);

    const tropical = street.getChildByName('TropicalFruit')!;
    const empty = street.getChildByName('Empty')!;
    // Reserve room for the complete theme so collecting an item never moves the display.
    const exhibits = tropical.active ? tropical.children : street.children.filter(node => node !== tropical && node !== empty);
    const bounds = exhibits.map(node => node.getComponent(UITransform)!.getBoundingBox());
    const exhibitBottom = Math.min(...bounds.map(box => box.yMin));
    const exhibitTop = Math.max(...bounds.map(box => box.yMax));
    const gap = 16;
    const lower = selection.getComponent(UITransform)!.getBoundingBox().yMax + gap;
    const upper = headerTransform.getBoundingBox().yMin - gap;
    const scale = Math.min(1, Math.max(0, upper - lower) / (exhibitTop - exhibitBottom));
    const preferredY = top - (tropical.active ? 600 : 440);
    const y = Math.max(lower - exhibitBottom * scale, Math.min(preferredY, upper - exhibitTop * scale));
    street.setScale(scale, scale, 1);
    // Keep the empty-state message at its authored size when the artwork has to shrink.
    const textScale = scale > 0 ? 1 / scale : 1;
    empty.setScale(textScale, textScale, 1);
    street.setPosition(0, y, 0);
  }

  private onCanvasResize(): void {
    this.cancelPress();
    // Cocos can emit resize before applying the new visible size.
    director.off(Director.EVENT_BEFORE_DRAW, this.layout, this);
    director.once(Director.EVENT_BEFORE_DRAW, this.layout, this);
  }

  protected onEnable(): void { view.on('canvas-resize', this.onCanvasResize, this); }
  protected onDisable(): void {
    this.revision++;
    view.off('canvas-resize', this.onCanvasResize, this);
    director.off(Director.EVENT_BEFORE_DRAW, this.layout, this);
    this.stopTouchObservation?.();
    this.stopTouchObservation = null;
    this.cancelPress();
  }
  protected onDestroy(): void { this.clearBindings(); }
}
