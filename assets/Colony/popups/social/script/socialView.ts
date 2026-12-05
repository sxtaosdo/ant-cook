import { _decorator, Button, Color, Component, EventTouch, Label, Node, Sprite, SpriteFrame, UITransform, Vec3, Widget, view } from 'cc';
import { observePopupMultiTouch, resetPopupPress } from '../../progress/script/popupView';
import mk from 'mk';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';
import type { SocialCard, SocialPage, SocialProfile } from '../../../scripts/presentation/social/socialPresentation';

import { ColonySocialRow } from './socialRow';

type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

const { ccclass, property } = _decorator;

@ccclass('ColonySocialView')
/** Serialized popup content; owns only short-lived rendering state. */
export class ColonySocialView extends Component {
  @property(VirtualScrollView)
  public list: VirtualScrollView | null = null;
  @property(Widget) public rootWidget: Widget | null = null;
  @property(Widget) public listWidget: Widget | null = null;
  @property(UITransform) public panel: UITransform | null = null;
  @property(Label) public titleLabel: Label | null = null;
  @property(Label) public summaryLabel: Label | null = null;
  @property(Widget) public summaryWidget: Widget | null = null;
  @property(Label) public footerLabel: Label | null = null;
  @property(Node) public closeButton: Node | null = null;
  @property(Node) public backButton: Node | null = null;
  @property(Node) public tabsRoot: Node | null = null;
  @property([Sprite]) public tabButtons: Sprite[] = [];
  @property(Node) public profileRoot: Node | null = null;
  @property(Sprite) public profileAvatar: Sprite | null = null;
  @property(Label) public profileInitial: Label | null = null;
  @property(Label) public themeNameLabel: Label | null = null;
  @property(Label) public emptyLabel: Label | null = null;
  @property(Sprite) public stallSprite: Sprite | null = null;
  @property([Sprite]) public produceSprites: Sprite[] = [];
  @property(Sprite) public lanternSprite: Sprite | null = null;
  @property(Sprite) public signSprite: Sprite | null = null;
  @property(Sprite) public planterSprite: Sprite | null = null;
  @property([Node]) public profileButtons: Node[] = [];
  @property([Label]) public profileButtonLabels: Label[] = [];
  @property public maximumHeight = 1200;
  @property public viewportMargin = 120;
  @property public embeddedMode = false;
  @property public listSummaryTop = 260;
  @property public profileSummaryTop = 190;
  private ownerAvailable: () => boolean = () => false;
  private revision = 0;
  private pageKey = '';
  private listTop = 0;
  private profileLayout: { streetY: number; streetScale: Vec3; buttonY: number[] } | null = null;
  private readonly boundNodes = new Set<Node>();
  private stopTouchObservation: (() => void) | null = null;
  private activeTouch: { node: Node; button: Button; id: number } | null = null;

  protected onLoad(): void {
    this.listTop = this.listWidget?.top ?? 0;
    const list = this.list;
    if (!list?.itemPrefab) return;
    list.useDynamicSize = true;
    list.itemPrefabs = [list.itemPrefab];
    list.getItemTypeIndexFn = () => 0;
  }

  protected onEnable(): void {
    this.stopTouchObservation = observePopupMultiTouch(this.node, this, () => this.cancelTouch());
    view.on('canvas-resize', this.cancelTouch, this);
  }

  public cancelPending(): void { this.clearBindings(); }
  public hide(): void { this.cancelTouch(); this.node.active = false; this.revision++; }
  public render(page: DeepReadonly<SocialPage>, title: string, summary: string, feedback: string, action: (value: string) => void, close: () => void, ownerAvailable: () => boolean): void {
    this.cancelTouch();
    this.ownerAvailable = ownerAvailable;
    this.node.active = true;
    const revision = ++this.revision;
    if (!this.rootWidget || !this.listWidget || !this.panel || !this.titleLabel || !this.summaryLabel || !this.summaryWidget || !this.footerLabel
      || (!this.embeddedMode && !this.closeButton) || !this.backButton || !this.tabsRoot || this.tabButtons.length !== 3
      || !this.profileRoot || !this.list) throw new Error('Social popup binding is missing');
    if (!this.embeddedMode) this.panel.height = Math.min(this.maximumHeight, view.getVisibleSize().height - this.viewportMargin);
    this.rootWidget.updateAlignment();
    this.summaryWidget.top = page.tab === 'profile' ? this.profileSummaryTop : this.listSummaryTop;
    this.renderText(this.titleLabel, title, 36, 44);
    this.summaryLabel.color = this.footerLabel.color;
    this.renderText(this.summaryLabel, summary, 24, 32);
    this.renderText(this.footerLabel, feedback || page.footer, 24, 32);
    if (!this.embeddedMode) this.bind(this.closeButton!, true, close);
    this.backButton.active = page.tab === 'profile' || page.tab === 'messages' || page.tab === 'dialogue';
    this.bind(this.backButton, true, () => action('back'));
    this.tabsRoot.active = !this.backButton.active;
    this.layoutTextGroups(this.titleLabel.node, this.summaryWidget, this.listWidget);
    this.tabButtons.forEach((sprite, index) => {
      const tab = (['partners', 'history', 'help'] as const)[index]!;
      const node = sprite.node;
      const button = node.getComponent(Button)!;
      const text = node.getChildByName('Text');
      if (!text) throw new Error('Social tab text binding is missing');
      // Keep the button's hit area fixed while Cocos scales the label on press.
      button.target = text;
      sprite.color = new Color(page.tab === tab ? '#FFE2A7' : '#FFF9EB');
      this.bind(node, true, () => action(`tab:${tab}`));
    });
    const profile = this.profileRoot;
    profile.active = page.tab === 'profile' && Boolean(page.profile);
    const list = this.list;
    list.node.active = !profile.active;
    if (profile.active) {
      this.profile(page.profile!, revision, action);
      this.layoutProfileActions(profile, this.footerLabel);
    } else {
      list.renderItemFn = (node, index) => this.card(node, page.cards[index]!, page.tab === 'dialogue', action);
      list.refreshList(page.cards.length);
      const key = page.tab;
      if (this.pageKey !== key) list.scrollToTop(false);
      this.pageKey = key;
    }
  }
  private renderText(label: Label, text: string, fontSize: number, lineHeight: number): void {
    label.fontSize = fontSize;
    label.lineHeight = lineHeight;
    label.overflow = Label.Overflow.RESIZE_HEIGHT;
    label.string = text;
    label.updateRenderData(true);
    label.node.getComponent(Widget)?.updateAlignment();
  }
  private layoutTextGroups(title: Node, summary: Widget, list: Widget): void {
    const gap = 20;
    const titleTop = title.getComponent(Widget)!.top;
    let headerEnd = titleTop + title.getComponent(UITransform)!.height;
    const tabs = this.tabsRoot;
    if (tabs?.active) {
      const tabTop = tabs.getComponent(Widget)!.top;
      const tabBounds = tabs.getComponent(UITransform)!;
      const bottomFromCenter = Math.max(...this.tabButtons.map(({ node }) => {
        const bounds = node.getComponent(UITransform)!;
        return bounds.height * bounds.anchorY - node.position.y;
      }));
      headerEnd = tabTop + tabBounds.height * (1 - tabBounds.anchorY) + bottomFromCenter;
    }
    summary.top = Math.max(summary.top, Math.ceil(headerEnd + gap));
    summary.updateAlignment();
    const summaryHeight = summary.node.getComponent(UITransform)!.height;
    list.top = Math.max(this.listTop, Math.ceil(summary.top + summaryHeight + gap));
    list.updateAlignment();
  }
  private card(node: Node, card: DeepReadonly<SocialCard>, dialogue: boolean, action: (value: string) => void): void {
    const row = node.getComponent(ColonySocialRow);
    if (!row) throw new Error('Social row component is missing');
    row.render(card, dialogue);
    this.bind(row.actionButton!, card.enabled, () => action(card.action));
  }

  public fitEmbeddedProfile(): void {
    if (!this.embeddedMode || !this.node.activeInHierarchy || !this.profileRoot?.active || !this.footerLabel) return;
    this.rootWidget?.updateAlignment();
    this.footerLabel.node.getComponent(Widget)?.updateAlignment();
    this.layoutProfileActions(this.profileRoot, this.footerLabel);
  }

  private layoutProfileActions(profile: Node, footer: Label): void {
    // The profile is activated in this render. Resolve its Widget before reading sibling bounds.
    profile.getComponent(Widget)!.updateAlignment();
    const street = profile.getChildByName('Street')!;
    const bounds = street.getComponent(UITransform)!;
    const footerBounds = footer.node.getComponent(UITransform)!;
    const profileBounds = profile.getComponent(UITransform)!;
    const layout = this.profileLayout ??= {
      streetY: street.position.y,
      streetScale: street.scale.clone(),
      buttonY: this.profileButtons.map(button => button.position.y),
    };
    const footerTop = footerBounds.convertToWorldSpaceAR(new Vec3(0, footerBounds.height * (1 - footerBounds.anchorY), 0));
    const footerEdge = profileBounds.convertToNodeSpaceAR(footerTop).y;
    const actionBottom = Math.min(...this.profileButtons.map((button, i) => {
      const transform = button.getComponent(UITransform)!;
      return layout.buttonY[i]! - transform.height * transform.anchorY;
    }));
    const lift = Math.max(0, footerEdge + 24 - actionBottom);
    // Give the controls space by shortening the decorative street from the bottom.
    const height = bounds.height * layout.streetScale.y;
    const scale = (height - Math.min(lift, height - 1)) / height;
    street.setScale(layout.streetScale.x * scale, layout.streetScale.y * scale, layout.streetScale.z);
    street.setPosition(street.position.x, layout.streetY + height * (1 - scale) * (1 - bounds.anchorY), street.position.z);
    for (const [i, button] of this.profileButtons.entries()) {
      button.setPosition(button.position.x, layout.buttonY[i]! + lift, button.position.z);
    }
  }

  private profile(profile: DeepReadonly<SocialProfile>, revision: number, action: (value: string) => void): void {
    if (!this.profileAvatar || !this.profileInitial || !this.themeNameLabel || !this.emptyLabel || !this.stallSprite
      || this.produceSprites.length !== 8 || !this.lanternSprite || !this.signSprite || !this.planterSprite
      || this.profileButtons.length !== 6 || this.profileButtonLabels.length !== 6) throw new Error('Social profile binding is missing');
    const owner = this.node;
    const theme = profile.theme;
    this.profileAvatar.color = new Color(profile.avatarColor);
    this.profileInitial.string = [...profile.partner.name][0]!;
    const stall = theme.items.find(item => item.kind === 'stall')!;
    this.themeNameLabel.string = `${theme.name} · ${theme.cleared}/12 件`;
    const empty = this.emptyLabel; empty.node.active = stall.count === 0;
    empty.string = theme.items.some(item => item.count > 0) ? '伙伴已收集水果\n收集摊位后会自动摆上' : '伙伴还在收集第一件物品';
    for (const [index, item] of theme.items.entries()) {
      const sprites = item.kind === 'produce' ? this.produceSprites.slice((index - 1) * 2, index * 2)
        : [item.kind === 'stall' ? this.stallSprite : item.id.endsWith('-lantern') ? this.lanternSprite : item.id.endsWith('-sign') ? this.signSprite : this.planterSprite];
      const nodes = sprites.map(sprite => sprite.node);
      nodes.forEach((node, n) => { node.active = (item.kind === 'stall' || stall.count > 0) && item.count > n; });
      if (!nodes.some(n => n.active)) continue;
      const path = item.kind === 'stall' ? item.boardPath : item.iconPath;
      nodes.forEach(node => { node.getComponent(Sprite)!.spriteFrame = null; });
      void mk.asset.get(`db://${path}`, SpriteFrame, owner).then(frame => {
        if (frame && revision === this.revision && this.ownerAvailable() && this.isValid && owner.isValid && owner.activeInHierarchy) nodes.filter(node => node.isValid).forEach(node => { node.getComponent(Sprite)!.spriteFrame = frame; });
      }).catch(() => {
        if (revision === this.revision && this.ownerAvailable() && this.isValid && owner.isValid && owner.activeInHierarchy && empty.isValid && empty.node?.isValid) empty.string = `图片加载未完成：${item.name}`;
      });
    }
    const commands = [
      [profile.previous ? '上一主题' : '已到首个主题', profile.previous, `theme:${theme.themeIndex - 1}`],
      [profile.next ? '下一主题' : '已到最后主题', profile.next, `theme:${theme.themeIndex + 1}`],
      [profile.canFollow ? (profile.partner.followed ? '取消关注' : '关注常客') : '常客已满', profile.canFollow, 'follow'],
      [profile.liked ? '今日已赞' : '点赞', profile.canInteract && !profile.liked, 'like'],
      [profile.commented ? '今日已留言' : '留句话', profile.canInteract && !profile.commented, 'messages'],
      [profile.canRequest ? '求助补给券' : '已有求助记录', profile.canRequest, 'request'],
    ] as const;
    commands.forEach(([text, enabled, value], index) => {
      this.profileButtonLabels[index]!.string = index >= 2 && !profile.canInteract ? '互动暂缓' : text;
      this.bind(this.profileButtons[index]!, enabled, () => action(value));
    });
  }
  private bind(node: Node, enabled: boolean, action: () => void): void {
    if (this.activeTouch?.node === node) this.cancelTouch();
    this.boundNodes.add(node);
    node.targetOff(this);
    const button = node.getComponent(Button)!;
    const bounds = node.getComponent(UITransform)!;
    button.interactable = enabled;
    const matchesTouch = (event: EventTouch): boolean =>
      this.activeTouch?.node === node && this.activeTouch.id === event.getID();
    const canActivate = (event: EventTouch): boolean => {
      const start = event.getStartLocation();
      const current = event.getLocation();
      return button.interactable && node.activeInHierarchy && this.ownerAvailable()
        && bounds.hitTest(current, event.windowId)
        && Math.hypot(current.x - start.x, current.y - start.y) <= 10;
    };
    node.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
      this.cancelTouch();
      const id = event.getID();
      if (id !== null && event.getAllTouches().length === 1 && canActivate(event)) this.activeTouch = { node, button, id };
      else resetPopupPress(button);
    }, this);
    node.on(Node.EventType.TOUCH_MOVE, (event: EventTouch) => {
      if (matchesTouch(event) && (event.getAllTouches().length > 1 || !canActivate(event))) this.cancelTouch();
    }, this);
    node.on(Node.EventType.TOUCH_CANCEL, (event: EventTouch) => {
      if (matchesTouch(event)) this.cancelTouch();
    }, this);
    // Button's CLICK omits the touch ID. Consume the matching release once.
    node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
      if (!matchesTouch(event)) return;
      // Cocos excludes the released finger from the remaining touches.
      if (event.getAllTouches().length !== 0 || !canActivate(event)) {
        this.cancelTouch();
        return;
      }
      this.activeTouch = null;
      action();
    }, this);
  }
  private cancelTouch(): void {
    const touch = this.activeTouch;
    this.activeTouch = null;
    if (touch) resetPopupPress(touch.button);
  }
  private clearBindings(): void {
    this.cancelTouch();
    this.revision++;
    this.ownerAvailable = () => false;
    for (const node of this.boundNodes) if (node.isValid) node.targetOff(this);
    this.boundNodes.clear();
  }
  protected onDisable(): void {
    view.off('canvas-resize', this.cancelTouch, this);
    this.stopTouchObservation?.();
    this.stopTouchObservation = null;
    this.clearBindings();
  }
  protected onDestroy(): void { this.clearBindings(); }
}
