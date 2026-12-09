import { _decorator, Button, Color, Graphics, Label, Node, UIOpacity, UITransform } from 'cc';
import mk from 'mk';
import type { TrialTool, ColonyTool } from '../gameModel';
import { RollingNumber } from '../presentation/rollingNumber';
import type { RestockGraphics } from '../presentation/restockBridge';

const { ccclass, property } = _decorator;
const BAR_TOOLS = ['trowel', 'swap', 'recall'] as const;
type BarTool = typeof BAR_TOOLS[number];
const TRIAL_ICON = { swap: 'DispatchFlagIcon', recall: 'RecallWhistleIcon' } as const;

@ccclass('ColonyToolBarView')
/** Reuses only the old prefab anchors, not the original tools' inventory or actions. */
export class ColonyToolBarView extends mk.StaticViewBase {
  @property(Button)
  private trowelButton: Button | null = null;

  @property(Button)
  private slotButton: Button | null = null;

  @property(Button)
  private compassButton: Button | null = null;

  @property(Button) private trowelCount: Button | null = null;
  @property(Button) private slotCount: Button | null = null;
  @property(Button) private compassCount: Button | null = null;
  private targetHint: Label | null = null;

  protected onLoad(): void {
    this.button('trowel');
    this.installTrialArt('swap', 'slotIcon');
    this.installTrialArt('recall', 'compassIcon');
    const hint = new Node('TrialTargetHint'); hint.layer = this.node.layer; hint.parent = this.node;
    hint.addComponent(UITransform).setContentSize(140, 34);
    const paper = hint.addComponent(Graphics);
    paper.fillColor = new Color('#754D3766'); paper.roundRect(-70, -18, 140, 35, 10); paper.fill();
    paper.fillColor = new Color('#FFF0D0'); paper.roundRect(-70, -15, 140, 33, 10); paper.fill();
    const caption = new Node('Caption'); caption.layer = hint.layer; caption.parent = hint;
    caption.addComponent(UITransform).setContentSize(136, 32);
    const text = this.targetHint = caption.addComponent(Label);
    text.fontSize = 21; text.lineHeight = 25; text.color = new Color('#473B2E');
    text.horizontalAlign = Label.HorizontalAlign.CENTER; text.verticalAlign = Label.VerticalAlign.CENTER;
    hint.active = false;
  }

  public setFirstLevelSkin(enabled: boolean): void {
    const dock = this.node.getChildByName('ToolDock');
    if (!dock) throw new Error('ToolBar Prefab is missing ToolDock');
    dock.active = enabled;
    dock.setSiblingIndex(0);
  }

  private installTrialArt(tool: TrialTool, oldIcon: string): void {
    const parent = this.button(tool).node;
    parent.getChildByName(oldIcon)!.active = false;
    const back = new Node('TrialToolFocus'); back.layer = parent.layer; back.parent = parent;
    back.setPosition(0, 7, 0); back.setSiblingIndex(0);
    back.addComponent(UITransform).setContentSize(116, 115);
    const glow = back.addComponent(Graphics);
    glow.fillColor = new Color('#3F8D73'); glow.roundRect(-54, -51, 108, 112, 25); glow.fill();
    glow.strokeColor = new Color('#B8FFDF'); glow.lineWidth = 4; glow.roundRect(-54, -51, 108, 112, 25); glow.stroke();
    back.active = false;
    const node = new Node(TRIAL_ICON[tool]);
    node.layer = parent.layer; node.parent = parent; node.setPosition(0, 20, 0); node.setSiblingIndex(1);
    node.addComponent(UITransform).setContentSize(100, 100);
    node.addComponent(UIOpacity);
    this.paintTrialIcon(node.addComponent(Graphics), tool);
  }

  public get restockArt(): (Node | RestockGraphics | null)[] {
    return [this.node.getChildByName('ToolDock'), this.button('trowel').node.getChildByName('trowelIcon'),
      ...(['swap', 'recall'] as const).flatMap(tool => {
        const source = this.button(tool).node.getChildByName(TRIAL_ICON[tool]);
        return source ? [{ source, paint: (art: Graphics) => this.paintTrialIcon(art, tool) }] : [];
      })];
  }

  private paintTrialIcon(art: Graphics, tool: TrialTool): void {
    const block = (x: number, y: number, w: number, h: number, r: number, shade: string): void => {
      art.fillColor = new Color(shade); art.roundRect(x, y, w, h, r); art.fill();
    };
    const shape = (color: string, ...points: [number, number][]): void => {
      art.fillColor = new Color(color); art.moveTo(...points[0]!);
      for (const point of points.slice(1)) art.lineTo(...point);
      art.close(); art.fill();
    };
    if (tool === 'swap') {
      block(-34, -41, 14, 83, 6, '#6C4732');
      block(-30, -37, 6, 78, 3, '#F0BD77');
      shape('#263F3A', [-22, 37], [42, 36], [29, 16], [42, -5], [-22, -5]);
      shape('#358D77', [-21, 31], [33, 31], [23, 16], [33, 0], [-21, 0]);
      shape('#FFE7A5', [-14, 22], [6, 22], [6, 28], [18, 18], [6, 10], [6, 15], [-14, 15]);
      shape('#DDFFF1', [12, 9], [-5, 9], [-5, 13], [-16, 6], [-5, -1], [-5, 3], [12, 3]);
    } else {
      art.strokeColor = new Color('#794123'); art.lineWidth = 6; art.circle(-30, 20, 12); art.stroke();
      block(-15, 1, 61, 29, 8, '#8C452F');
      block(-9, 7, 53, 21, 6, '#F29B57');
      block(-33, -30, 64, 62, 30, '#843E2B');
      block(-32, -23, 60, 56, 28, '#E77F49');
      block(-26, -15, 47, 43, 21, '#FFC577');
      block(-13, -4, 21, 18, 6, '#733E2E');
      block(-12, 25, 19, 4, 2, '#FFEBB7');
      block(25, 11, 12, 12, 3, '#7F3D28');
    }
  }

  public setTargeting(tool: TrialTool | null, hasFirst = false): void {
    if (this.targetHint) {
      const hint = this.targetHint.node.parent!;
      hint.active = tool !== null;
      if (tool) {
        hint.setPosition(tool === 'recall' ? 126 : -90, -27, 0);
        this.targetHint.string = tool === 'recall' ? '点亮框槽位' : hasFirst ? '再选一个亮框' : '选两个亮框';
      }
    }
    for (const candidate of ['swap', 'recall'] as const) {
      const focus = this.button(candidate).node.getChildByName('TrialToolFocus');
      if (focus) focus.active = tool === candidate;
    }
  }

  /** Same action whether the player taps the icon or its count badge. */
  public bind(onUse: (tool: BarTool) => void): void {
    for (const tool of BAR_TOOLS) {
      const button = this.button(tool);
      button.node.targetOff(this);
      button.node.on(Button.EventType.CLICK, () => onUse(tool), this);
      const count = this.count(tool);
      count.node.targetOff(this);
      count.node.on(Button.EventType.CLICK, () => onUse(tool), this);
    }
  }

  /** 显示本局免费可用次数；耗尽时仍可打开原补给入口。 */
  public setUsed(used: readonly ColonyTool[], _slotCount = 5, available?: Partial<Record<ColonyTool, number>>): void {
    for (const tool of BAR_TOOLS) {
      const button = this.button(tool);
      button.node.active = true;
      button.interactable = true;
      const amount = available?.[tool] ?? (used.includes(tool) ? 0 : 1);
      const status = button.node.getChildByName('Status')?.getComponent(Label);
      if (status) RollingNumber.write(status, amount, { format: n => n > 0 || tool !== 'trowel' ? String(n) : '＋', duration: 0.16 });
      const opacity = tool !== 'trowel' && button.node.getChildByName(TRIAL_ICON[tool])?.getComponent(UIOpacity);
      if (opacity) opacity.opacity = amount ? 255 : 125;
    }
  }

  protected onDestroy(): void {
    this.trowelButton?.node?.targetOff(this);
    this.slotButton?.node?.targetOff(this);
    this.compassButton?.node?.targetOff(this);
    for (const count of [this.trowelCount, this.slotCount, this.compassCount]) count?.node?.targetOff(this);
  }

  private count(tool: BarTool): Button {
    const count = { trowel: this.trowelCount, swap: this.slotCount, recall: this.compassCount }[tool];
    if (!count) throw new Error(`ToolBar Prefab is missing the ${tool} count binding`);
    return count;
  }

  /** 按道具名取序列化按钮。 */
  private button(tool: BarTool): Button {
    const buttonByTool: Record<BarTool, Button | null> = {
      trowel: this.trowelButton,
      swap: this.slotButton,
      recall: this.compassButton,
    };
    const button = buttonByTool[tool];
    if (!button) throw new Error(`ToolBar Prefab is missing the ${tool} button binding`);
    return button;
  }
}
