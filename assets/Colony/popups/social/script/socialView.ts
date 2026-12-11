import { _decorator, Button, Color, Component, EventTouch, Game, Graphics, Label, Mask, Node, ScrollView, Sprite, SpriteFrame, UIOpacity, UITransform, Widget, game, view, type Vec3 } from 'cc';
import mk from 'mk';
import { contentAsset } from '../../../scripts/presentation/contentBundles';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';
import type { SocialCard, SocialPage, SocialProfile } from '../../../scripts/presentation/social/socialPresentation';

import { ColonySocialRow } from './socialRow';
import { MARKET_CREAM, MARKET_INK, MARKET_LAYOUT, marketType, skinMarketBack, skinMarketNode } from '../../../scripts/presentation/marketSkin';
import { layoutMarketSubtabs } from '../../../scripts/presentation/marketTabs';

type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;
type SocialAction = (value: string, origin?: Readonly<Vec3>) => void;
type InboxCard = DeepReadonly<SocialCard>;
type HelpExit = { elapsed: number; index: number };
type RowSeat = {
  index: number; x: number; y: number; z: number; pitch: number; width: number; height: number;
  body: Node; pending: boolean; headingInset: number; paintedInset: number; closingHeading: Node | null;
};

const { ccclass, property } = _decorator;
const SOCIAL_TABS = [['partners', '伙伴'], ['inbox', '消息']] as const;
const INBOX_HEADING_INSET = 38;
const HELP_CONFIRMED_S = .12;
const HELP_FADED_S = .26;
const HELP_RESEATED_S = .43;
const easeOut = (fraction: number): number => 1 - (1 - Math.min(1, Math.max(0, fraction))) ** 3;
const STALL_COUNTER = [.30, .255, .28, .267, .30] as const;
const STALL_HANG = [.58, .62, .57, .58, .62] as const;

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
  private profileScroll: ScrollView | null = null;
  private inboxStatus: Label | null = null;
  private readonly boundNodes = new Set<Node>();
  private inbox: { page: DeepReadonly<SocialPage>; action: SocialAction } | null = null;
  private displayedHelp: InboxCard[] = [];
  private readonly exits = new Map<string, HelpExit>();
  private readonly seats = new Map<Node, RowSeat>();

  public cancelPending(): void { this.clearBindings(); }
  public hide(): void { this.node.active = false; this.revision++; }
  public render(page: DeepReadonly<SocialPage>, title: string, summary: string, feedback: string, action: SocialAction, close: () => void, ownerAvailable: () => boolean): void {
    this.ownerAvailable = ownerAvailable;
    this.node.active = true;
    const revision = ++this.revision;
    if (!this.rootWidget || !this.listWidget || !this.panel || !this.titleLabel || !this.summaryLabel || !this.summaryWidget || !this.footerLabel
      || (!this.embeddedMode && !this.closeButton) || !this.backButton || !this.tabsRoot || this.tabButtons.length !== 3
      || !this.profileRoot || !this.list) throw new Error('Social popup binding is missing');
    if (!this.embeddedMode) this.panel.height = Math.min(this.maximumHeight, view.getVisibleSize().height - this.viewportMargin);
    this.rootWidget.updateAlignment();
    this.listWidget.updateAlignment();
    this.list.node.getComponent(UITransform)!.width = Math.min(MARKET_LAYOUT.panelWidth - 2 * MARKET_LAYOUT.spacing.inset, this.panel.width);
    marketType(this.titleLabel, this.embeddedMode ? 'section' : 'page');
    marketType(this.summaryLabel, 'meta');
    marketType(this.footerLabel, 'meta');
    this.titleLabel.string = title;
    this.summaryLabel.string = summary;
    this.summaryLabel.node.active = Boolean(summary);
    this.summaryWidget.top = page.tab === 'profile' ? this.profileSummaryTop : this.listSummaryTop;
    this.footerLabel.string = feedback || page.footer;
    if (!this.embeddedMode) this.bind(this.closeButton!, true, close);
    this.backButton.active = page.tab === 'profile' || page.tab === 'messages' || page.tab === 'dialogue';
    this.bind(this.backButton, true, () => action('back'));
    this.tabsRoot.active = !this.backButton.active;
    if (this.tabsRoot.active) this.renderTabs(page, action);
    const hasStatus = page.tab === 'inbox' && Boolean(page.requestStatus);
    this.renderRequestStatus(hasStatus ? page.requestStatus : undefined, action);
    const profile = this.profileRoot;
    const inProfile = page.tab === 'profile' && Boolean(page.profile);
    profile.active = inProfile;
    if (this.embeddedMode) this.layoutEmbedded(inProfile, this.backButton.active, Boolean(summary), hasStatus);
    else { this.listWidget.bottom = hasStatus ? 110 : 66; this.listWidget.updateAlignment(); this.summaryWidget.updateAlignment(); }
    const list = this.list;
    if (page.tab !== 'inbox') this.resetInbox();
    list.node.active = !inProfile;
    if (inProfile) {
      if (this.pageKey !== 'profile' && this.profileScroll) {
        this.profileScroll.stopAutoScroll();
        const height = this.profileScroll.node.getComponent(UITransform)!.height;
        profile.setPosition(0, (height - 690) / 2, 0);
      }
      this.profile(page.profile!, revision, action); this.pageKey = 'profile';
    } else {
      if (page.tab === 'inbox') this.renderInbox(page, action);
      else {
        list.renderItemFn = (node, index) => this.card(node, page.cards[index]!, action);
        list.refreshList(page.cards.length);
      }
      const key = page.tab;
      if (this.pageKey !== key) list.scrollToTop(false);
      this.pageKey = key;
    }
  }
  private renderInbox(page: DeepReadonly<SocialPage>, action: SocialAction): void {
    const list = this.list!;
    const liveHelp = new Map(page.cards.filter(card => card.tone === 'help').map(card => [card.action, card]));
    const claims = page.cards.filter(card => card.tone === 'claim');
    const pendingHeading = claims.length || liveHelp.size ? page.cards[0]?.heading : undefined;
    const help: InboxCard[] = [];
    this.inbox = { page, action };
    // A removed/expired request is not a success. Only the saved receipt can start its exit.
    // Keep the old seat until this presentation has finished, without keeping its button actionable.
    for (const card of this.displayedHelp) {
      const live = liveHelp.get(card.action);
      if (live) { help.push(live); liveHelp.delete(card.action); continue; }
      if (!page.completedHelpActions?.includes(card.action)) continue;
      let exit = this.exits.get(card.action);
      if (!exit) {
        exit = { elapsed: 0, index: 0 };
        this.exits.set(card.action, exit);
      }
      if (exit.elapsed >= HELP_RESEATED_S) continue;
      exit.index = claims.length + help.length;
      help.push(card);
    }
    help.push(...liveHelp.values());
    this.displayedHelp = help;
    for (const [key, exit] of this.exits) {
      if (exit.elapsed >= HELP_RESEATED_S || !page.completedHelpActions?.includes(key)) this.exits.delete(key);
    }
    const cards = [...claims, ...help.map((card, i) => ({ ...card, heading: i === 0 && !claims.length
      ? pendingHeading ?? { title: '待处理 0', detail: '已全部处理' } : undefined })),
    ...page.cards.filter(card => card.tone !== 'claim' && card.tone !== 'help')];
    this.seats.clear();
    list.renderItemFn = (node, index) => {
      const card = cards[index]!;
      const exiting = this.exits.has(card.action);
      const body = this.card(node, exiting ? { ...card, detail: '援助已送出', tone: 'complete', button: '已帮助', enabled: false, coinReward: undefined } : card, action);
      const { x, y, z } = node.position;
      const { width, height } = node.getComponent(UITransform)!;
      const headingInset = card.heading ? INBOX_HEADING_INSET : 0;
      const seat: RowSeat = { index, x, y, z, pitch: height + list.spacing, width, height, body,
        pending: card.tone === 'help', headingInset, paintedInset: headingInset,
        closingHeading: index === 0 && exiting && !pendingHeading ? node.getChildByName('InboxHeading') : null };
      this.seats.set(node, seat);
      this.paintInboxSeat(node, seat);
    };
    list.refreshList(cards.length);
  }

  private paintInboxSeat(node: Node, seat: RowSeat): void {
    let up = 0, slide = 0, alpha = 255, vacatingHeading = false;
    for (const exit of this.exits.values()) {
      if (exit.index === 0) vacatingHeading = true;
      if (exit.index < seat.index) up += seat.pitch * easeOut((exit.elapsed - HELP_FADED_S) / (HELP_RESEATED_S - HELP_FADED_S));
      if (exit.index === seat.index) {
        const fade = easeOut((exit.elapsed - HELP_CONFIRMED_S) / (HELP_FADED_S - HELP_CONFIRMED_S));
        slide = -18 * fade;
        alpha = Math.round(255 * (1 - fade));
      }
    }
    if (node.position.y !== seat.y + up) node.setPosition(seat.x, seat.y + up, seat.z);
    if (seat.closingHeading) seat.closingHeading.active = alpha > 0;
    // As a later card slides into the first seat, grow its title clearance before it can cover the heading.
    const inset = seat.headingInset || (vacatingHeading && seat.pending
      ? Math.max(0, INBOX_HEADING_INSET - (seat.index * seat.pitch - up)) : 0);
    const body = seat.body;
    if (body.position.x !== slide || body.position.y !== -inset / 2) body.setPosition(slide, -inset / 2, 0);
    if (Math.abs(seat.paintedInset - inset) > .01) {
      seat.paintedInset = inset;
      skinMarketNode(body, 'paper', 20, seat.width, seat.height - inset);
    }
    const opacity = body.getComponent(UIOpacity) ?? (alpha < 255 ? body.addComponent(UIOpacity) : null);
    if (opacity && opacity.opacity !== alpha) opacity.opacity = alpha;
  }

  protected update(dt: number): void {
    const inbox = this.inbox;
    if (!inbox || !this.exits.size || !this.ownerAvailable()) return;
    let compact = false;
    for (const exit of this.exits.values()) {
      exit.elapsed += dt;
      if (exit.elapsed >= HELP_RESEATED_S) compact = true;
    }
    // At compaction the moved rows are already seated at their new virtual-list positions.
    if (compact) this.renderInbox(inbox.page, inbox.action);
    else for (const [node, seat] of this.seats) if (node.isValid && node.active) this.paintInboxSeat(node, seat);
  }

  private resetInbox(): void {
    this.inbox = null;
    this.displayedHelp = [];
    this.exits.clear();
    for (const [node, seat] of this.seats) if (node.isValid) this.paintInboxSeat(node, seat);
    this.seats.clear();
  }

  private readonly finishInboxOnHide = (): void => {
    const inbox = this.inbox;
    if (inbox && this.exits.size && this.ownerAvailable()) {
      this.resetInbox();
      this.renderInbox(inbox.page, inbox.action);
    }
  };

  private renderTabs(page: DeepReadonly<SocialPage>, action: (value: string) => void): void {
    const buttons = this.tabButtons.slice(0, SOCIAL_TABS.length).map(button => button.node);
    // Keep the existing serialized nodes and bindings; retire the third tab from layout and hit testing.
    this.tabButtons[2]!.node.active = false;
    layoutMarketSubtabs(this.tabsRoot!, buttons, SOCIAL_TABS.findIndex(([tab]) => tab === page.tab));
    buttons.forEach((node, index) => {
      const [tab, title] = SOCIAL_TABS[index]!;
      node.getChildByName('Text')!.getComponent(Label)!.string = title;
      this.bind(node, true, () => action(`tab:${tab}`));
    });
    const inbox = buttons[1]!;
    let dot = inbox.getChildByName('UnreadDot');
    if (!dot) {
      dot = new Node('UnreadDot'); dot.layer = inbox.layer; dot.parent = inbox;
      const art = dot.addComponent(Graphics); art.fillColor = new Color('#B34B36');
      art.circle(0, 0, 6); art.fill(); dot.setPosition(36, 13, 0);
    }
    dot.active = Boolean(page.unread);
  }

  private renderRequestStatus(status: DeepReadonly<SocialPage['requestStatus']>, action: (value: string) => void): void {
    if (status && !this.inboxStatus) {
      const node = new Node('MyHelpStatus'); node.layer = this.node.layer; node.parent = this.footerLabel!.node.parent;
      node.addComponent(UITransform).setContentSize(560, 46);
      const widget = node.addComponent(Widget); widget.isAlignBottom = widget.isAlignHorizontalCenter = true; widget.bottom = 51;
      node.addComponent(Button).transition = Button.Transition.SCALE;
      const label = this.inboxStatus = node.addComponent(Label); label.fontSize = 22; label.lineHeight = 28;
      label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
      label.overflow = Label.Overflow.SHRINK; label.enableWrapText = false;
    }
    const label = this.inboxStatus;
    if (!label) return;
    label.node.active = Boolean(status);
    if (!status) return;
    label.node.getComponent(Widget)!.updateAlignment();
    label.string = status.text; label.isBold = status.enabled;
    label.color = new Color(status.enabled ? '#255641' : '#74573E');
    this.bind(label.node, status.enabled, () => action('tab:partners'));
  }

  private layoutEmbedded(inProfile: boolean, hasBack: boolean, hasSummary: boolean, hasStatus: boolean): void {
    const root = this.profileScroll?.node.parent ?? this.profileRoot!.parent!;
    this.titleLabel!.node.active = hasBack;
    const title = this.titleLabel!.node.getComponent(Widget)!;
    title.top = 2; title.updateAlignment();
    this.titleLabel!.color = new Color(MARKET_INK);
    skinMarketBack(this.backButton, 648, this.panel!.height + 30);
    const tabs = this.tabsRoot!.getComponent(Widget)!;
    tabs.top = 1; tabs.updateAlignment();
    this.summaryWidget!.top = hasBack ? 69 : 78;
    this.summaryWidget!.updateAlignment();
    const footer = this.footerLabel!.node.getComponent(Widget)!;
    footer.bottom = 0; footer.updateAlignment();
    this.footerLabel!.color = new Color('#74573E');
    const top = (hasBack ? 73 : 78) + (hasSummary ? 52 : 2);
    this.listWidget!.top = top; this.listWidget!.bottom = hasStatus ? 105 : 66; this.listWidget!.updateAlignment();
    if (inProfile && !this.profileScroll) this.mountProfileScroll(root);
    if (this.profileScroll) {
      this.profileScroll.node.active = inProfile;
      const w = this.profileScroll.node.getComponent(Widget)!;
      if (w.top !== top || this.profileScroll.node.getComponent(UITransform)!.height !== root.getComponent(UITransform)!.height - top - 66) {
        w.top = top; w.updateAlignment();
        this.profileScroll.vertical = this.profileScroll.node.getComponent(UITransform)!.height < 690;
      }
    }
  }
  private mountProfileScroll(parent: Node): void {
    const root = new Node('ProfileViewport'); root.layer = parent.layer; root.parent = parent;
    root.addComponent(UITransform).setContentSize(this.list!.node.getComponent(UITransform)!.width, 0);
    const layout = root.addComponent(Widget); layout.isAlignTop = layout.isAlignBottom = true;
    layout.top = 0; layout.bottom = 66;
    root.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    const scroller = this.profileScroll = root.addComponent(ScrollView);
    scroller.horizontal = false; scroller.elastic = false; scroller.cancelInnerEvents = true;
    const profile = this.profileRoot!;
    profile.getComponent(Widget)!.enabled = false; profile.parent = root;
    profile.getComponent(UITransform)!.setContentSize(570, 690);
    // The original artwork is centered around the street; move the group up within the scrollable card.
    for (const child of profile.children) child.setPosition(child.position.x, child.position.y + 104);
    skinMarketNode(profile.getChildByName('Street'), 'secondary', 24);
    scroller.content = profile;
  }
  private skinButton(node: Node, skin: 'primary' | 'secondary' | 'paper', enabled: boolean): void {
    skinMarketNode(node, enabled ? skin : 'secondary', 15);
    const label = node.getChildByName('Text')?.getComponent(Label);
    if (label) { marketType(label, 'button'); label.color = new Color(!enabled ? '#A28769' : skin === 'primary' ? MARKET_CREAM : MARKET_INK); }
  }
  private card(node: Node, card: DeepReadonly<SocialCard>, action: SocialAction): Node {
    const row = node.getComponent(ColonySocialRow);
    if (!row) throw new Error('Social row component is missing');
    const body = row.cardBody();
    const opacity = body.getComponent(UIOpacity);
    if (opacity) opacity.opacity = 255;
    const inset = card.heading ? INBOX_HEADING_INSET : 0;
    body.setPosition(0, -inset / 2, 0);
    const transform = node.getComponent(UITransform)!;
    transform.width = this.list!.node.getComponent(UITransform)!.width;
    row.render(card);
    if (this.embeddedMode || card.tone) {
      const { width, height } = node.getComponent(UITransform)!;
      const material = card.tone === 'claim' ? 'secondary' : 'paper';
      const sprite = node.getComponent(Sprite);
      if (sprite) sprite.enabled = false;
      skinMarketNode(body, material, 20, width, height - inset);
      const buttonSkin = card.tone === 'activity' || card.tone === 'complete' ? 'secondary' : 'primary';
      this.skinButton(row.actionButton!, buttonSkin, card.enabled);
      if (card.tone === 'complete') {
        const checked = card.button === '已领取' || card.button === '已帮助';
        skinMarketNode(row.actionButton!, checked ? 'active' : 'secondary', 15);
        row.actionLabel!.color = new Color(checked ? '#255641' : '#8C5D20');
      }
    }
    this.bind(row.actionButton!, card.enabled, () => action(card.action, row.rewardOrigin()));
    return body;
  }
  private profile(profile: DeepReadonly<SocialProfile>, revision: number, action: (value: string) => void): void {
    if (!this.profileAvatar || !this.profileInitial || !this.themeNameLabel || !this.emptyLabel || !this.stallSprite
      || this.produceSprites.length !== 8 || !this.lanternSprite || !this.signSprite || !this.planterSprite
      || this.profileButtons.length !== 6 || this.profileButtonLabels.length !== 6) throw new Error('Social profile binding is missing');
    const theme = profile.theme;
    this.profileAvatar.color = new Color(profile.avatarColor);
    this.profileInitial.string = [...profile.partner.name][0]!;
    this.themeNameLabel.string = `${theme.name} · ${theme.cleared}/12 件`;
    this.paintStall(theme, revision);
    const commands = [
      ['Previous', '上一主题', profile.previous, `theme:${theme.themeIndex - 1}`],
      ['Next', '下一主题', profile.next, `theme:${theme.themeIndex + 1}`],
      ['Follow', profile.partner.followed ? '取消关注' : '关注常客', profile.canFollow, 'follow'],
      ['Like', profile.liked ? '今日已赞' : '点赞', profile.canInteract && !profile.liked, 'like'],
      ['Message', profile.commented ? '今日已留言' : '留句话', profile.canInteract && !profile.commented, 'messages'],
      ['Request', '求助补给券', profile.canRequest, 'request'],
    ] as const;
    commands.forEach(([, text, enabled, value], index) => {
      this.profileButtonLabels[index]!.string = text;
      const node = this.profileButtons[index]!;
      if (this.embeddedMode) this.skinButton(node, index < 2 ? 'secondary' : 'primary', enabled);
      this.bind(node, enabled, () => action(value));
    });
  }
  private paintStall(theme: DeepReadonly<SocialProfile['theme']>, revision: number): void {
    const owner = this.node, stall = this.stallSprite!, empty = this.emptyLabel!;
    const current = (): boolean => revision === this.revision && this.ownerAvailable() && this.isValid && owner.isValid && owner.activeInHierarchy;
    const item = theme.items.find(entry => entry.kind === 'stall')!;
    const decor = [this.lanternSprite!, this.signSprite!, this.planterSprite!];
    for (const sprite of [stall, ...this.produceSprites, ...decor]) {
      sprite.node.active = false; sprite.spriteFrame = null;
    }
    empty.node.active = item.count === 0;
    empty.string = theme.items.some(entry => entry.count > 0) ? '伙伴已收集物品\n收集摊位后会自动摆上' : '伙伴还在收集第一件物品';
    if (!item.count) return;
    const load = async (path: string): Promise<SpriteFrame | null> => {
      try { return await contentAsset(path, SpriteFrame, owner); } catch { return null; }
    };
    const paint = async (): Promise<void> => {
      const street = `assets/Colony/art/toy-market/themes/${theme.themeId}/collection/stall-street.png`;
      let frame = await load(street);
      if (!current()) return;
      if (!frame) frame = await load(item.iconPath);
      if (!current()) return;
      if (!frame) {
        if (empty.isValid && empty.node?.isValid) { empty.node.active = true; empty.string = '摊位图片暂未加载'; }
        return;
      }
      const { width, height } = this.fitStallSprite(stall, frame, 450, 236);
      const floor = -128, i = theme.themeIndex;
      stall.node.setPosition(0, floor + height / 2, 0);
      const place = async (sprite: Sprite, path: string, x: number, y: number, w: number, h: number): Promise<void> => {
        const art = await load(path);
        if (!art || !current() || !sprite.isValid) return;
        sprite.node.setPosition(x, y, 0);
        this.fitStallSprite(sprite, art, w, h);
      };
      theme.items.filter(entry => entry.kind === 'produce').forEach((entry, index) => {
        if (!entry.count) return;
        const col = index % 4, rear = index >= 4;
        void place(this.produceSprites[col * 2 + Number(rear)]!, entry.iconPath,
          width * (-.289 + .167 * col + (rear ? .063 : 0)), floor + height * (STALL_COUNTER[i]! + (rear ? .089 : 0)) + 15,
          width * .112, height * .15);
      });
      const anchors = [
        ['-lantern', .33, STALL_HANG[i]!, .135], ['-sign', 0, i === 2 || i === 3 ? .71 : .89, .19], ['-planter', .44, .105, .165],
      ] as const;
      anchors.forEach(([suffix, x, y, span], index) => {
        const entry = theme.items.find(collectible => collectible.id.endsWith(suffix));
        if (entry?.count) void place(decor[index]!, entry.iconPath, width * x, floor + height * y, width * span, height * span);
      });
    };
    void paint();
  }

  private fitStallSprite(sprite: Sprite, frame: SpriteFrame, maxWidth: number, maxHeight: number): { width: number; height: number } {
    const rect = frame.rect, scale = Math.min(maxWidth / rect.width, maxHeight / rect.height);
    const width = rect.width * scale, height = rect.height * scale;
    sprite.trim = true; sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.node.getComponent(UITransform)!.setContentSize(width, height);
    sprite.spriteFrame = frame; sprite.node.active = true;
    return { width, height };
  }

  private bind(node: Node, enabled: boolean, action: () => void): void {
    this.boundNodes.add(node);
    node.targetOff(this); const button = node.getComponent(Button)!; button.interactable = enabled;
    let dragged = false;
    node.on(Node.EventType.TOUCH_START, () => { dragged = false; }, this);
    node.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
      const a = e.getStartLocation(); const b = e.getLocation(); if (Math.hypot(a.x - b.x, a.y - b.y) > 10) dragged = true;
    }, this);
    node.on(Button.EventType.CLICK, () => { if (enabled && !dragged && this.ownerAvailable() && node.activeInHierarchy) action(); }, this);
  }
  private clearBindings(): void {
    this.resetInbox();
    if (this.list) this.list.renderItemFn = null;
    this.revision++;
    this.ownerAvailable = () => false;
    for (const node of this.boundNodes) if (node.isValid) node.targetOff(this);
    this.boundNodes.clear();
  }
  protected onEnable(): void { game.on(Game.EVENT_HIDE, this.finishInboxOnHide, this); }
  protected onDisable(): void { game.off(Game.EVENT_HIDE, this.finishInboxOnHide, this); this.clearBindings(); }
  protected onDestroy(): void { game.off(Game.EVENT_HIDE, this.finishInboxOnHide, this); this.clearBindings(); }
}
