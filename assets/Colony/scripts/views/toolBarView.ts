import { _decorator, type BitmapFont, Button, Color, Graphics, Label, Node, Rect, Size, Sprite, SpriteFrame, tween, type Tween, UIOpacity, UITransform, view, Widget } from 'cc';
import mk from 'mk';
import type { TrialTool, ColonyTool, SlotStackState } from '../gameModel';
import { RollingNumber } from '../presentation/rollingNumber';
import type { RestockGraphics } from '../presentation/restockBridge';
import { drawMarketPlate, MARKET_CREAM, skinMarketNode } from '../presentation/marketSkin';

const { ccclass, property } = _decorator;
const BAR_TOOLS = ['trowel', 'swap', 'recall', 'clip', 'lamp', 'rake', 'tray'] as const;
type BarTool = typeof BAR_TOOLS[number];
export const TOOL_NAMES = { trowel: '小铲子', swap: '调度旗', recall: '召回哨', clip: '取货夹', lamp: '探照灯', rake: '小耙子', tray: '备用托盘' } as const;
const HINT = { swap: '选两个亮框列头', recall: '选一个亮框槽位', clip: '取亮框内的第二块', lamp: '选亮框方块搬运', rake: '点外沿亮框货格', tray: '选一个停住的槽位' } as const;

@ccclass('ColonyToolBarView')
export class ColonyToolBarView extends mk.StaticViewBase {
  @property(Button) private trowelButton: Button | null = null;
  @property(Button) private slotButton: Button | null = null;
  @property(Button) private compassButton: Button | null = null;
  @property(Button) private trowelCount: Button | null = null;
  @property(Button) private slotCount: Button | null = null;
  @property(Button) private compassCount: Button | null = null;
  private readonly extra = new Map<BarTool, Button>();
  private readonly extraCounts = new Map<BarTool, Button>();
  private targetHint: Label | null = null;
  private finishSlide: Tween<{ progress: number }> | null = null;
  private readonly inkFrames: SpriteFrame[] = [];

  protected onLoad(): void {
    for (const [index, tool] of BAR_TOOLS.entries()) {
      let button = this.button(tool);
      if (!button) {
        const node = this.box(this.node, `${tool}Button`, 96, 108);
        button = node.addComponent(Button); button.transition = Button.Transition.SCALE;
        this.extra.set(tool, button);
        const status = this.box(node, 'Status', 40, 38);
        const count = status.addComponent(Button); count.transition = Button.Transition.SCALE;
        this.extraCounts.set(tool, count);
      }
      const node = button.node, widget = node.getComponent(Widget);
      if (widget) widget.enabled = false;
      node.setPosition((index - 3) * 100, -10);
      node.getComponent(UITransform)!.setContentSize(96, 108);
      for (const child of node.children) if (child.name.endsWith('ButtonText')) child.active = false;
      if (tool === 'trowel') {
        const art = node.getChildByName('trowelIcon')!; art.setPosition(0, 11);
        art.getComponent(UITransform)!.setContentSize(70, 70);
      } else {
        for (const old of ['slotIcon', 'compassIcon']) { const icon = node.getChildByName(old); if (icon) icon.active = false; }
        const icon = this.box(node, 'TrialIcon', 70, 66);
        icon.setPosition(0, 12); icon.setSiblingIndex(0); icon.addComponent(UIOpacity);
        ColonyToolBarView.paintTrialIcon(this.box(icon, 'VectorFallback', 70, 66).addComponent(Graphics), tool);
      }
      const legacyBadge = node.getChildByName('CountBadge');
      if (legacyBadge) legacyBadge.active = false;
      const badge = this.box(node, 'BadgeArt', 29, 29);
      badge.setPosition(25, -12);
      const art = this.box(badge, 'VectorFallback', 29, 29).addComponent(Graphics);
      art.fillColor = new Color(MARKET_CREAM); art.circle(0, 0, 15); art.fill();
      art.fillColor = new Color('#17695E'); art.circle(0, 0, 13); art.fill();
      const status = this.count(tool)?.node;
      if (status) {
        // Keep the authored hit target in place; only the child draws the count.
        status.setPosition(25, -12);
        status.setScale(1, 1, 1);
        status.getComponent(UITransform)?.setContentSize(40, 38);
        status.setSiblingIndex(node.children.length - 1);
        const legacyAmount = status.getComponent(Label);
        if (legacyAmount) legacyAmount.enabled = false;
        const amount = this.label(status, 'BadgeAmount', '1', 0, 0, 40, 38, 19);
        amount.lineHeight = 24;
        amount.color = new Color(MARKET_CREAM);
        amount.isBold = legacyAmount?.isBold ?? false;
        amount.enableWrapText = false;
      }
      const focus = this.box(node, 'TrialToolFocus', 92, 104);
      focus.setSiblingIndex(0); focus.active = false;
      const g = focus.addComponent(Graphics); g.fillColor = new Color('#CCEDD3'); g.roundRect(-44, -52, 88, 104, 18); g.fill();
      g.strokeColor = new Color('#488459'); g.lineWidth = 3; g.roundRect(-44, -52, 88, 104, 18); g.stroke();
    }
    const hint = this.box(this.node, 'TrialTargetHint', 300, 38);
    hint.setPosition(0, 67);
    const paper = hint.addComponent(Graphics); paper.fillColor = new Color('#FFF0D0'); paper.roundRect(-150, -19, 300, 38, 10); paper.fill();
    this.targetHint = this.label(hint, 'Caption', '', 0, 0, 294, 36, 22);
    hint.active = false;
  }

  public setPlayInk(ink: BitmapFont): void {
    const texture = ink.spriteFrame?.texture;
    if (!texture || this.inkFrames.length) return;
    // These unused areas of the BMFont page hold the existing tool silhouettes and count badge.
    // Draw icon, badge, and glyph in the existing order, but without texture/material switches.
    const region = (name: string, x: number, y: number, w: number, h: number): SpriteFrame => {
      const frame = new SpriteFrame(name);
      frame.texture = texture;
      frame.rect = new Rect(x, y, w, h);
      frame.originalSize = new Size(w, h);
      frame.packable = false;
      frame.addRef();
      this.inkFrames.push(frame);
      return frame;
    };
    const setArt = (node: Node, frame: SpriteFrame): void => {
      // Creator batches only one UI renderer per node, even if its previous renderer is disabled.
      node.getChildByName('VectorFallback')!.active = false;
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.spriteFrame = frame;
    };
    const badge = region('PlayToolCountBadge', 0, 472, 32, 32);
    for (const [index, tool] of BAR_TOOLS.entries()) {
      const node = this.button(tool)!.node;
      const icon = node.getChildByName('TrialIcon');
      if (icon) {
        icon.getComponent(UITransform)!.setContentSize(82, 68);
        setArt(icon, region(`PlayTool-${tool}`, (index - 1) * 84, 400, 82, 68));
      }
      setArt(node.getChildByName('BadgeArt')!, badge);
      const amount = this.count(tool)?.node.getChildByName('BadgeAmount')?.getComponent(Label);
      if (amount) {
        amount.font = ink;
        // At size 19, the digit and plus glyphs sit ~3.5 units below the centered line box.
        amount.node.setPosition(0, 3.5);
      }
    }
    if (this.targetHint) this.targetHint.font = ink;
  }

  private box(parent: Node, name: string, w: number, h: number): Node {
    const node = new Node(name); node.layer = parent.layer; node.parent = parent;
    node.addComponent(UITransform).setContentSize(w, h);
    return node;
  }
  private label(parent: Node, name: string, text: string, x: number, y: number, w: number, h: number, size: number): Label {
    const node = this.box(parent, name, w, h); node.setPosition(x, y);
    const label = node.addComponent(Label); label.string = text; label.fontSize = size; label.lineHeight = size + 2;
    label.color = new Color('#563B2B'); label.overflow = Label.Overflow.SHRINK;
    label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
    return label;
  }

  public setFirstLevelSkin(enabled: boolean): void {
    const dock = this.node.getChildByName('ToolDock');
    if (!dock) throw new Error('ToolBar Prefab is missing ToolDock');
    dock.active = enabled; dock.setSiblingIndex(0);
    if (enabled) skinMarketNode(dock, 'paper', 38);
  }

  public supplyTarget(tool: BarTool): Node | null {
    return this.button(tool)?.node.getChildByName(tool === 'trowel' ? 'trowelIcon' : 'TrialIcon') ?? null;
  }
  public get supplyShovel() { return this.supplyTarget('trowel')?.getComponent(Sprite)?.spriteFrame ?? null; }

  /** The round is in free finish. Keep other HUD and gameplay nodes in place. */
  public stowForFinish(): void {
    const node = this.node;
    if (this.finishSlide || !node.activeInHierarchy) return;
    const widget = node.getComponent(Widget);
    const { x, y, z } = node.position;
    const motion = { progress: 0 };
    this.finishSlide = tween(motion).to(.5, { progress: 1 }, { easing: 'cubicInOut', onUpdate: () => {
      const offscreen = -view.getVisibleSize().height / 2 - 120;
      const next = y + (offscreen - y) * motion.progress;
      if (widget?.isAlignVerticalCenter) widget.verticalCenter = next;
      node.setPosition(x, next, z);
    } }).call(() => { node.active = false; this.finishSlide = null; }).start();
  }

  public get restockArt(): (Node | RestockGraphics | null)[] {
    const dock = this.node.getChildByName('ToolDock'), size = dock?.getComponent(UITransform);
    return [dock && size ? { source: dock, paint: art => drawMarketPlate(art, size.width, size.height, 'paper', 38) } : null,
      this.button('trowel')?.node.getChildByName('trowelIcon') ?? null,
      ...BAR_TOOLS.flatMap(tool => {
        if (tool === 'trowel') return [];
        const source = this.button(tool)?.node.getChildByName('TrialIcon');
        if (!source) return [];
        return [source.getComponent(Sprite)?.spriteFrame ? source
          : { source, paint: (art: Graphics) => ColonyToolBarView.paintTrialIcon(art, tool) }];
      })];
  }

  public static paintTrialIcon(g: Graphics, tool: TrialTool): void {
    const block = (x: number, y: number, w: number, h: number, r: number, c: string): void => {
      g.fillColor = new Color(c); g.roundRect(x, y, w, h, r); g.fill();
    };
    const line = (c: string, width: number, ...points: [number, number][]): void => {
      g.strokeColor = new Color(c); g.lineWidth = width; g.lineCap = Graphics.LineCap.ROUND; g.lineJoin = Graphics.LineJoin.ROUND;
      g.moveTo(...points[0]!); for (const p of points.slice(1)) g.lineTo(...p); g.stroke();
    };
    if (tool === 'swap') {
      block(-23, -28, 8, 55, 4, '#674531'); block(-16, 0, 43, 27, 6, '#41896E');
      line('#FFF1B7', 3, [-10, 18], [15, 18], [10, 22]); line('#FFF1B7', 3, [19, 8], [-7, 8], [-2, 4]);
    } else if (tool === 'recall') {
      block(-8, 5, 40, 21, 5, '#EE9953'); block(-28, -23, 45, 47, 22, '#8D4933');
      block(-25, -16, 39, 38, 19, '#F6AE62'); block(-14, -5, 18, 15, 5, '#754535');
    } else if (tool === 'clip') {
      line('#565E65', 8, [-23, -21], [-11, -5], [5, 18], [26, 23], [23, 13]);
      line('#7D8890', 8, [20, -22], [7, -6], [-7, 17], [-25, 23], [-23, 13]);
      line('#CB6850', 10, [-23, -22], [-14, -10]); line('#CB6850', 10, [20, -22], [11, -11]);
    } else if (tool === 'lamp') {
      block(-29, -14, 43, 27, 9, '#596783'); block(4, -21, 18, 41, 7, '#4A5069');
      block(17, -16, 11, 32, 5, '#F4DA83'); line('#FFF3B4', 4, [33, -13], [39, -20]); line('#FFF3B4', 4, [33, 13], [39, 20]);
    } else if (tool === 'rake') {
      line('#815536', 8, [-22, -24], [13, 9]); line('#8A9D78', 7, [-3, 25], [28, -4]);
      for (const [x, y] of [[0, 22], [9, 14], [18, 6], [27, -2]]) line('#5C7660', 4, [x!, y!], [x! + 6, y! + 7]);
    } else {
      block(-32, -20, 64, 36, 9, '#8D5836'); block(-30, -14, 60, 32, 9, '#DAAA69');
      block(-23, -8, 46, 20, 7, '#597B70'); block(-18, -5, 36, 12, 5, '#9CB4A3');
    }
  }

  public setTargeting(tool: TrialTool | null, hasFirst = false): void {
    if (this.targetHint) {
      this.targetHint.node.parent!.active = tool !== null;
      if (tool) this.targetHint.string = tool === 'swap' && hasFirst ? '再选一个亮框列头' : HINT[tool];
    }
    for (const candidate of BAR_TOOLS) {
      const focus = this.button(candidate)?.node.getChildByName('TrialToolFocus');
      if (focus) focus.active = tool === candidate;
    }
  }

  public bind(onTap: (tool: BarTool, details: boolean) => void): void {
    for (const tool of BAR_TOOLS) for (const details of [false, true]) {
      const button = details ? this.count(tool) : this.button(tool);
      if (!button) continue;
      button.node.targetOff(this);
      button.node.on(Button.EventType.CLICK, () => { if (!this.finishSlide) onTap(tool, details); }, this);
    }
  }

  public setUsed(used: readonly ColonyTool[], _slotCount = 5, available?: Partial<Record<ColonyTool, number>>, parked?: SlotStackState): void {
    for (const tool of BAR_TOOLS) {
      const node = this.button(tool)?.node;
      if (!node) continue;
      node.active = true;
      const amount = available?.[tool] ?? (used.includes(tool) ? 0 : 1);
      const label = this.count(tool)?.node.getChildByName('BadgeAmount')?.getComponent(Label);
      if (label) RollingNumber.write(label, amount, { format: n => n > 0 ? String(n) : '＋', duration: 0.16 });
      const opacity = node.getChildByName('TrialIcon')?.getComponent(UIOpacity);
      if (opacity) opacity.opacity = amount || (tool === 'tray' && parked) ? 255 : 125;
    }
  }

  protected onDestroy(): void {
    this.finishSlide?.stop(); this.finishSlide = null;
    for (const frame of this.inkFrames.splice(0)) frame.decRef();
    for (const tool of BAR_TOOLS) for (const button of [this.button(tool), this.count(tool)]) if (button?.node?.isValid) button.node.targetOff(this);
  }
  private count(tool: BarTool): Button | null {
    return tool === 'trowel' ? this.trowelCount : tool === 'swap' ? this.slotCount : tool === 'recall' ? this.compassCount : this.extraCounts.get(tool) ?? null;
  }
  private button(tool: BarTool): Button | null {
    return tool === 'trowel' ? this.trowelButton : tool === 'swap' ? this.slotButton : tool === 'recall' ? this.compassButton : this.extra?.get(tool) ?? null;
  }
}
