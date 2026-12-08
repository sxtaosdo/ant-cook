import { _decorator, Component, Label, Mask, Node, tween, Tween, UIOpacity, UITransform } from 'cc';

interface Readout { value: number; text: string; impact: boolean }
interface Line { label: Label; opacity: UIOpacity }
interface RollOptions { format?: (n: number) => string; duration?: number; snap?: boolean; impact?: boolean }
export interface RollCell { from: string; to: string }

/** Align each digit run by its units, keeping separators, units and unchanged digits still. */
export function numberRollCells(from: string, to: string): RollCell[] {
  const split = (text: string): string[] => text.split(/([0-9]+)/);
  const a = split(from), b = split(to);
  if (a.length !== b.length || a.some((text, index) => index % 2 === 0 && text !== b[index])) return [];
  const cells: RollCell[] = [];
  for (let i = 0; i < a.length; i++) {
    const before = a[i]!, after = b[i]!;
    if (i % 2 === 0) { if (after) cells.push({ from: after, to: after }); continue; }
    const length = Math.max(before.length, after.length);
    for (let j = -length; j < 0; j++) cells.push({ from: before.at(j) ?? '', to: after.at(j) ?? '' });
  }
  return cells;
}

/** The source label retains the authoritative text. Only changed glyph positions are animated. */
@_decorator.ccclass('ColonyRollingNumber')
export class RollingNumber extends Component {
  private source: Label | null = null;
  private window: Node | null = null;
  private meter: Label | null = null;
  private readonly columns: Array<[Line, Line]> = [];
  private readonly widths = new Map<string, number>();
  private style = '';
  private displayed: Readout | null = null;
  private latest: Readout | null = null;
  private motion: Tween<{ t: number }> | null = null;
  private duration = 0.22;

  public static write(label: Label, value: number, { format = String, duration = 0.22, snap = false, impact = false }: RollOptions = {}): void {
    const text = format(value);
    const old = label.node.getComponent(RollingNumber);
    if (old?.source === label) {
      if (!snap && old.latest?.value === value && old.latest.text === text && label.string === text) return;
      old.show({ value, text, impact }, duration, snap);
      return;
    }
    label.string = text;
    if (!label.node.activeInHierarchy || !label.enabled) return;
    const display = old ?? label.node.addComponent(RollingNumber);
    display.source = label;
    display.displayed = display.latest = { value, text, impact };
  }

  private show(next: Readout, duration: number, snap: boolean): void {
    this.source!.string = next.text;
    this.latest = next;
    this.duration = duration;
    if (snap || !this.node.activeInHierarchy || !next.text) { this.rest(); return; }
    if (!this.motion) this.roll();
  }

  private roll(): void {
    const source = this.source, from = this.displayed, to = this.latest;
    const box = this.node.getComponent(UITransform);
    if (!source?.isValid || !from?.text || !to?.text || from.text === to.text || !box || box.width <= 0 || box.height <= 0) {
      this.rest(); return;
    }
    const cells = numberRollCells(from.text, to.text);
    if (!cells.length) { this.rest(); return; }
    if (!this.window) {
      const window = this.window = new Node('NumberRoll');
      window.layer = this.node.layer;
      window.active = false;
      window.parent = this.node;
      window.addComponent(UITransform);
      window.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
      const meter = this.meter = this.line(window, 'Metrics').label;
      meter.node.active = false;
    }
    const window = this.window;
    const impact = to.impact && to.value > from.value;
    const height = Math.min(box.height, Math.max(source.fontSize + (impact ? 10 : 4), source.lineHeight));
    const baseline = source.verticalAlign === Label.VerticalAlign.TOP ? (box.height - height) / 2
      : source.verticalAlign === Label.VerticalAlign.BOTTOM ? (height - box.height) / 2 : 0;
    window.setPosition((0.5 - box.anchorX) * box.width, (0.5 - box.anchorY) * box.height + baseline, 0);
    window.getComponent(UITransform)!.setContentSize(box.width, height);
    const widths = cells.map(cell => Math.max(this.measure(source, cell.from), this.measure(source, cell.to)));
    const total = widths.reduce((sum, width) => sum + width, 0);
    const fit = Math.min(1, box.width / Math.max(1, total));
    const alignment = source.horizontalAlign;
    let left = alignment === Label.HorizontalAlign.LEFT ? -box.width / 2
      : alignment === Label.HorizontalAlign.RIGHT ? box.width / 2 - total * fit : -total * fit / 2;
    const moving: Array<{ x: number; outgoing: Line; incoming: Line }> = [];
    cells.forEach(({ from, to }, index) => {
      const pair = this.columns[index] ?? (this.columns[index] = [this.line(window, 'DigitOld'), this.line(window, 'DigitNew')]);
      const [outgoing, incoming] = pair, width = widths[index]! * fit, x = left + width / 2;
      left += width;
      this.placeLine(source, outgoing, from, x, -baseline, width, box.height, fit);
      this.placeLine(source, incoming, to, x, -baseline, width, box.height, fit);
      if (from === to) incoming.label.node.active = false;
      else moving.push({ x, outgoing, incoming });
    });
    for (const pair of this.columns.slice(cells.length)) for (const line of pair) line.label.node.active = false;
    const distance = height * 0.66 * (to.value >= from.value ? 1 : -1);
    const clock = { t: 0 };
    const draw = (): void => {
      const p = clock.t;
      // One short elastic accent on each arriving changed digit, without moving its neighbors.
      const kick = impact && p > 0.35 ? Math.sin(Math.PI * (p - 0.35) / 0.65) : 0;
      for (const { x, outgoing, incoming } of moving) {
        outgoing.label.node.setPosition(x, p * distance - baseline, 0);
        incoming.label.node.setPosition(x, (p - 1) * distance - baseline, 0);
        if (impact) incoming.label.node.setScale(1 + 0.08 * kick, 1 + 0.22 * kick, 1);
        outgoing.opacity.opacity = Math.round(255 * (1 - p) ** 1.35);
        incoming.opacity.opacity = Math.round(255 * Math.min(1, p * 1.65));
      }
    };
    draw();
    source.enabled = false;
    window.active = true;
    const motion = tween(clock).to(this.duration, { t: 1 }, { easing: 'sineOut', onUpdate: draw }).call(() => {
      if (this.motion !== motion) return;
      this.motion = null;
      this.displayed = to;
      this.roll();
    });
    this.motion = motion;
    motion.start();
  }

  private measure(source: Label, text: string): number {
    if (!text) return 0;
    const style = [source.font?.uuid, source.fontFamily, source.useSystemFont, source.fontSize, source.lineHeight, source.isBold, source.isItalic, source.spacingX].join('|');
    const meter = this.meter!;
    if (style !== this.style) {
      this.style = style;
      this.widths.clear();
      this.copyStyle(source, meter);
      meter.overflow = Label.Overflow.NONE;
      meter.enableOutline = false; meter.enableShadow = false;
    }
    const known = this.widths.get(text);
    if (known !== undefined) return known;
    meter.string = text;
    meter.updateRenderData(true);
    const measured = meter.node.getComponent(UITransform)!.width;
    const width = measured > 0 ? measured : text.length * source.fontSize * 0.52;
    this.widths.set(text, width);
    return width;
  }

  private placeLine(source: Label, line: Line, text: string, x: number, y: number, width: number, height: number, fit: number): void {
    const label = line.label;
    label.node.active = Boolean(text.trim());
    label.node.setPosition(x, y, 0);
    label.node.setScale(1, 1, 1);
    label.node.getComponent(UITransform)!.setContentSize(Math.max(2, width + 5), height);
    this.copyStyle(source, label);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.overflow = Label.Overflow.CLAMP;
    label.fontSize *= fit;
    label.lineHeight *= fit;
    label.string = text;
    line.opacity.opacity = 255;
  }

  private line(window: Node, name: string): Line {
    const node = new Node(name);
    node.layer = window.layer;
    node.parent = window;
    node.addComponent(UITransform);
    return { label: node.addComponent(Label), opacity: node.addComponent(UIOpacity) };
  }

  private copyStyle(from: Label, to: Label): void {
    to.font = from.font; to.useSystemFont = from.useSystemFont; to.fontFamily = from.fontFamily;
    to.fontSize = from.fontSize; to.lineHeight = from.lineHeight; to.spacingX = from.spacingX;
    to.verticalAlign = from.verticalAlign;
    to.enableWrapText = false;
    to.isBold = from.isBold; to.isItalic = from.isItalic; to.color = from.color;
    to.enableOutline = from.enableOutline; to.outlineWidth = from.outlineWidth; to.outlineColor = from.outlineColor;
    to.enableShadow = from.enableShadow; to.shadowColor = from.shadowColor; to.shadowOffset = from.shadowOffset; to.shadowBlur = from.shadowBlur;
  }

  private rest(): void {
    const wasRolling = Boolean(this.window?.active);
    this.motion?.stop(); this.motion = null;
    this.displayed = this.latest;
    if (wasRolling && this.window?.isValid) this.window.active = false;
    if (wasRolling && this.source?.isValid) this.source.enabled = true;
  }
  protected onDisable(): void { this.rest(); }
  protected onDestroy(): void { this.rest(); if (this.window?.isValid) this.window.destroy(); }
}
