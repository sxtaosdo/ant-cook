import { _decorator, Button, Color, Component, HorizontalTextAlignment, isValid, Label, Mask, Node, Rect, Sprite, SpriteFrame, Texture2D, UITransform, Vec3, VerticalTextAlignment, Widget, view } from 'cc';
import { ColonyGuideStep } from './guideStep';
const { ccclass, property } = _decorator;
const advanceDisabledLabels = ['继续 · 待搬运', '继续 · 待首通', '继续 · 待关注', '继续 · 待共同关注'] as const;
const advanceText = new Color(255, 247, 229);
const advanceDisabledText = new Color(78, 53, 33);
@ccclass('ColonyGuideView')
export class ColonyGuideView extends Component {
  @property(Label) public title: Label | null = null;
  @property(Label) public detail: Label | null = null;
  @property(Label) public feedback: Label | null = null;
  @property(Button) public next: Button | null = null;
  @property(Button) public skip: Button | null = null;
  @property(Mask) public shade: Mask | null = null;
  @property(Node) public anchor: Node | null = null;
  @property(Vec3) public maskOrigin = new Vec3();
  @property(Texture2D) private controlsAtlas: Texture2D | null = null;
  private readonly controlFrames: SpriteFrame[] = [];
  private advanceDisabledLabel = '暂不可继续';
  private stepList: ColonyGuideStep[] | null = null;
  public get steps(): ColonyGuideStep[] { return this.stepList ??= this.getComponentsInChildren(ColonyGuideStep).sort((a, b) => a.stepNum - b.stepNum); }
  public validate(): void {
    if (!this.title || !this.detail || !this.feedback || !this.next || !this.skip || !this.shade || !this.anchor || this.steps.length !== 4 || this.steps.some((s, i) => s.stepNum !== i || !s.polygon)) throw Error('引导原生绑定缺失');
  }
  public show(segment: number, text: string, body: string, target: Node, shape: number, canAdvance: boolean, advance: () => void, skip: () => void): void {
    this.validate(); this.stop();
    this.layoutPanel();
    this.title!.string = `${segment + 1}/4 · ${text}`; this.detail!.string = body; this.feedback!.string = '';
    const next = this.next!;
    if (!this.controlsAtlas) {
      next.target = next.node;
      next.normalColor = new Color(225, 201, 145);
      next.hoverColor = next.normalColor.clone();
      next.pressedColor = new Color(193, 154, 91);
      next.disabledColor = new Color(170, 181, 192);
      next.transition = Button.Transition.COLOR;
    }
    this.advanceDisabledLabel = advanceDisabledLabels[segment] ?? '暂不可继续';
    next.interactable = canAdvance;
    this.next!.node.on(Button.EventType.CLICK, advance, this); this.skip!.node.on(Button.EventType.CLICK, skip, this);
    const polygon = this.steps[shape]!.polygon!;
    polygon.mask = this.shade!; polygon.enabled = true; this.refreshHole(target, shape);
  }
  protected onLoad(): void {
    const atlas = this.controlsAtlas;
    if (!atlas) return;
    this.validate();
    const makeFrame = (x: number, y: number, width: number, height: number, inset: number): SpriteFrame => {
      const frame = new SpriteFrame();
      frame.texture = atlas;
      frame.rect = new Rect(x, y, width, height);
      frame.insetLeft = frame.insetRight = frame.insetTop = frame.insetBottom = inset;
      frame.packable = false;
      this.controlFrames.push(frame);
      return frame;
    };
    const panel = this.title!.node.parent!.getComponent(Sprite)!;
    panel.type = Sprite.Type.SLICED;
    panel.spriteFrame = makeFrame(1, 163, 480, 320, 40);
    // Reuse an opaque patch inside the panel for the black-tinted mask fill.
    const dim = this.shade!.node.getChildByName('GuideDim')!.getComponent(Sprite)!;
    dim.spriteFrame = makeFrame(239, 321, 4, 4, 0);
    const buttons = [
      { button: this.next!, normal: [1, 485], pressed: [243, 485], disabled: [1, 599] },
      { button: this.skip!, normal: [243, 599], pressed: [1, 713], disabled: [243, 713] },
    ];
    for (const { button, normal, pressed, disabled } of buttons) {
      const sprite = button.node.getComponent(Sprite)!;
      sprite.type = Sprite.Type.SLICED;
      sprite.color = Color.WHITE;
      button.target = button.node;
      const normalFrame = makeFrame(normal[0], normal[1], 240, 112, 32);
      sprite.spriteFrame = normalFrame;
      button.normalSprite = button.hoverSprite = normalFrame;
      button.pressedSprite = makeFrame(pressed[0], pressed[1], 240, 112, 32);
      button.disabledSprite = makeFrame(disabled[0], disabled[1], 240, 112, 32);
      button.transition = Button.Transition.SPRITE;
    }
  }
  private refreshAdvanceLabel(): void {
    const next = this.next!;
    const label = next.node.getComponentInChildren(Label)!;
    label.string = next.interactable ? '继续' : this.advanceDisabledLabel;
    if (this.controlsAtlas) label.color = next.interactable ? advanceText : advanceDisabledText;
  }
  private layoutPanel(): void {
    const panel = this.title!.node.parent!;
    const panelWidth = 702;
    // Inset the text past the ornamental rim of the panel sprite.
    const textWidth = panelWidth - 112;
    // Keep a dedicated feedback row without moving the bottom-aligned actions.
    panel.getComponent(UITransform)!.setContentSize(panelWidth, 380);
    const alignment = panel.getComponent(Widget)!;
    alignment.bottom = 24;
    alignment.updateAlignment();

    const title = this.title!;
    title.fontSize = 36;
    title.lineHeight = 44;
    title.node.getComponent(UITransform)!.setContentSize(textWidth, 44);
    title.node.setPosition(0, 136);

    const detail = this.detail!;
    detail.fontSize = 28;
    detail.lineHeight = 36;
    detail.horizontalAlign = HorizontalTextAlignment.LEFT;
    detail.verticalAlign = VerticalTextAlignment.TOP;
    detail.node.getComponent(UITransform)!.setContentSize(textWidth, 72);
    detail.node.setPosition(0, 58);

    const feedback = this.feedback!;
    feedback.fontSize = 24;
    feedback.lineHeight = 32;
    feedback.node.getComponent(UITransform)!.setContentSize(textWidth, 32);
    feedback.node.setPosition(0, -14);

    for (const button of [this.skip!, this.next!]) {
      button.node.getComponent(UITransform)!.setContentSize(240, 88);
      button.node.setPosition(button.node.position.x, -122);
      const label = button.node.getComponentInChildren(Label)!;
      label.fontSize = 28;
      label.lineHeight = 36;
    }
    const advanceLabel = this.next!.node.getComponentInChildren(Label)!;
    advanceLabel.overflow = Label.Overflow.NONE;
    advanceLabel.enableWrapText = false;
  }
  public refreshHole(target: Node, shape: number): void {
    if (!target.isValid || !this.node.activeInHierarchy) return;
    this.refreshAdvanceLabel();
    this.anchor!.setWorldPosition(target.worldPosition);
    const visible = view.getVisibleSize(), polygon = this.steps[shape]!.polygon!;
    // Compensate this fork's design-centre offset as well as the authored origin.
    polygon.offsetV3 = new Vec3(this.maskOrigin.x - this.node.worldPosition.x + (visible.width - 750) / 2,
      this.maskOrigin.y - this.node.worldPosition.y + (visible.height - 1334) / 2, 0);
    polygon.updateMask();
  }
  /** Revoke input and delayed resize writes before the owner releases its targets. */
  public stop(): void {
    this.unscheduleAllCallbacks();
    this.next?.node?.targetOff(this); this.skip?.node?.targetOff(this);
    for (const step of this.steps) {
      if (step.polygon?.isValid) { step.polygon.enabled = false; step.polygon.mask = null; step.polygon.unscheduleAllCallbacks(); }
    }
  }
  protected onDisable(): void { this.stop(); }
  protected onDestroy(): void {
    this.stop();
    for (const frame of this.controlFrames) {
      if (isValid(frame, true)) frame.destroy();
    }
    this.controlFrames.length = 0;
  }
}
