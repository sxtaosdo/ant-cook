import { Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import mk from 'mk';
import type { ToolPanelDetail } from '../../progress/script/progressModel';
import { MARKET_INK, marketType, skinMarketNotice } from '../../../scripts/presentation/marketSkin';
import { ColonyToolBarView } from '../../../scripts/views/toolBarView';

export const TOOL_PANEL_WIDTH = 620;
export const TOOL_ACTION_Y = 504;
const W = 530, H = 220;

function child(parent: Node, name: string): Node {
  const node = new Node(name);
  node.layer = parent.layer;
  node.parent = parent;
  node.addComponent(UITransform);
  return node;
}

export function layoutToolLabel(label: Label, text: string, width: number, height: number, size: number, y: number, bold = false): void {
  label.node.setPosition(0, y, 0);
  label.node.getComponent(UITransform)!.setContentSize(width, height);
  label.color = new Color(MARKET_INK);
  label.fontSize = size;
  label.lineHeight = size + 6;
  label.isBold = bold;
  label.horizontalAlign = Label.HorizontalAlign.CENTER;
  label.verticalAlign = Label.VerticalAlign.CENTER;
  label.overflow = Label.Overflow.SHRINK;
  label.string = text;
}

/** Both use-confirm and supply plates mount the same read-only head, demo and explanation. */
export class ToolPanelHeader {
  private readonly root: Node;
  private readonly title: Label;
  private readonly description: Label;
  private readonly notice: Label;
  private readonly diagram: Graphics;
  private readonly icon: Sprite;
  private readonly trialIcon: Graphics;
  private readonly compassCounts: Label[] = [];
  private readonly transferLabels: Label[] = [];
  private kind: ToolPanelDetail['kind'] | null = null;
  private returning = false;
  private imageRequest = 0;

  public constructor(panel: Node) {
    this.root = child(panel, 'ToolPanelHeader');
    this.title = child(this.root, 'ToolName').addComponent(Label);
    this.diagram = child(this.root, 'ToolDiagram').addComponent(Graphics);
    const icon = child(this.diagram.node, 'ToolArt');
    icon.setPosition(0, 41);
    icon.getComponent(UITransform)!.setContentSize(100, 100);
    this.icon = icon.addComponent(Sprite);
    this.icon.sizeMode = Sprite.SizeMode.CUSTOM;
    this.trialIcon = child(this.diagram.node, 'TrialArt').addComponent(Graphics);
    this.trialIcon.node.setPosition(0, 41);
    this.trialIcon.node.setScale(1.35, 1.35, 1);
    this.description = child(this.root, 'ToolDescription').addComponent(Label);
    this.notice = child(this.root, 'ToolStatus').addComponent(Label);
  }

  public show(title: string, detail: ToolPanelDetail, height: number, owner: Node, feedback: string): void {
    this.root.active = true;
    const top = height / 2;
    layoutToolLabel(this.title, title, 410, 60, 41, top - 55, true);
    this.diagram.node.setPosition(0, top - 218, 0);
    layoutToolLabel(this.description, detail.description, W, 63, 26, top - 363);
    layoutToolLabel(this.notice, '', W, 53, 22, top - 425);
    marketType(this.title, 'page'); marketType(this.description, 'body'); marketType(this.notice, 'meta');
    this.showStatus(feedback || detail.status);
    const returning = detail.returning === true;
    if (this.kind === detail.kind && this.returning === returning) return;
    this.kind = detail.kind;
    this.returning = returning;
    this.paint(detail.kind);
    this.showCompassCounts(detail.kind === 'compass');
    this.icon.spriteFrame = null;
    const request = ++this.imageRequest;
    this.trialIcon.clear();
    if (detail.kind !== 'trowel' && detail.kind !== 'compass' && detail.kind !== 'slot') {
      ColonyToolBarView.paintTrialIcon(this.trialIcon, detail.kind);
      return;
    }
    void mk.asset.get(`db://assets/Colony/art/toy-market/ui/r03/tool-${detail.kind}.png`, SpriteFrame, owner)
      .then(frame => {
        if (request === this.imageRequest && this.icon?.isValid && frame) this.icon.spriteFrame = frame;
      }).catch(() => { /* The before/after diagram does not depend on the icon loading. */ });
  }

  public showStatus(text: string): void {
    this.notice.string = text;
    this.notice.node.active = Boolean(text);
    skinMarketNotice(this.notice, W, 55);
  }

  public hide(): void { this.root.active = false; }

  private showCompassCounts(visible: boolean): void {
    if (visible && !this.compassCounts.length) for (const x of [-158, 158]) {
      for (const [i, count] of [5, 8, 3].entries()) {
        const label = child(this.diagram.node, `CompassCount${this.compassCounts.length}`).addComponent(Label);
        const y = x > 0 && i === 1 ? -11 : -29;
        layoutToolLabel(label, String(count), 30, 31, 19, y, true);
        label.node.setPosition(x + (i - 1) * 36, y);
        this.compassCounts.push(label);
      }
    }
    for (const label of this.compassCounts) label.node.active = visible;
  }

  private paint(kind: ToolPanelDetail['kind']): void {
    const g = this.diagram;
    const plate = (x: number, y: number, w: number, h: number, r: number, color: string): void => {
      g.fillColor = new Color(color); g.roundRect(x - w / 2, y - h / 2, w, h, r); g.fill();
    };
    const line = (color: string, width: number, ...points: ReadonlyArray<readonly [number, number]>): void => {
      g.strokeColor = new Color(color); g.lineWidth = width; g.lineCap = Graphics.LineCap.ROUND; g.lineJoin = Graphics.LineJoin.ROUND;
      g.moveTo(...points[0]!); for (const p of points.slice(1)) g.lineTo(...p); g.stroke();
    };
    let labelIndex = 0;
    const text = (name: string, x: number, y: number, width: number, color = MARKET_INK): void => {
      const i = labelIndex++;
      const label = this.transferLabels[i] ?? (this.transferLabels[i] = child(g.node, `TransferLabel${i}`).addComponent(Label));
      layoutToolLabel(label, name, width, 28, 21, y, true);
      label.node.setPosition(x, y);
      label.color = new Color(color);
      label.node.active = true;
    };
    for (const label of this.transferLabels) label.node.active = false;
    const transfer = kind === 'clip' || kind === 'recall';
    const width = transfer ? 198 : 156;
    g.clear();
    plate(0, 0, W, H, 25, '#DEBB89');
    plate(0, 0, W - 4, H - 4, 23, '#F8EAD3');
    plate(0, 41, 112, 108, 52, '#FFF8E9');
    for (const x of [-158, 158]) {
      plate(x, -24, width, 118, 18, x < 0 ? '#E8D3B1' : '#C9DFBD');
      plate(x, -24, width - 4, 114, 16, x < 0 ? '#FFF7E7' : '#F3FAE9');
    }
    line('#508268', 6, [-38, -41], [35, -41]);
    line('#508268', 6, [23, -53], [35, -41], [23, -29]);
    if (transfer) {
      const clip = kind === 'clip';
      const cargo = (x: number, y: number, targeted: boolean): void => {
        if (targeted) plate(x, y, 46, 39, 8, '#275B53');
        plate(x, y, 39, 32, 6, targeted ? '#42917D' : '#BD7A35');
        plate(x, y + 12, 31, 3, 1, targeted ? '#91CABB' : '#E5AC5F');
        text(targeted ? '18' : '24', x, y - 1, 38, '#FFF7E7');
      };
      for (const x of [-158, 158]) {
        const queue = x - 46, slot = x + 45, after = x > 0;
        text('队列', queue, 17, 76);
        text('槽位', slot, 17, 72);
        // Front is at the top, as it is in the real waiting queue.
        plate(queue, -37, 55, 77, 10, '#E8D4B5');
        plate(slot, -36, 68, 49, 10, '#BD8C61');
        plate(slot, -36, 57, 38, 8, '#72877D');
        plate(slot, -35, 49, 30, 6, '#A7B5A0');
        if (clip) {
          cargo(queue, -16, false);
          if (after) cargo(slot, -36, true);
          else cargo(queue, -55, true);
        } else if (after) {
          cargo(queue, -16, true);
          cargo(queue, -55, false);
        } else {
          cargo(queue, -16, false);
          cargo(slot, -36, true);
        }
      }
    } else if (kind === 'slot') {
      for (const x of [-158, 158]) {
        plate(x, -28, 128, 52, 10, '#A27041');
        plate(x, -24, 124, 50, 9, '#DFC091');
        for (const dx of [-30, 30]) {
          const closed = x < 0 && dx > 0;
          plate(x + dx, -24, 50, 37, 7, closed ? '#AD763C' : '#63877E');
          plate(x + dx, -22, 44, 30, 6, closed ? '#855627' : '#A8B9A3');
          if (closed) {
            g.fillColor = new Color('#FFF1D2'); g.moveTo(x + dx - 4, -15); g.lineTo(x + dx + 7, -22); g.lineTo(x + dx - 4, -29); g.close(); g.fill();
          }
        }
      }
      line('#438463', 4, [188, 7], [188, 21]); line('#438463', 4, [181, 14], [195, 14]);
    } else if (kind === 'trowel' || kind === 'rake') {
      const tones = ['#D77755', '#E9AC50', '#E9AC50', '#8EAE67', '#8EAE67', '#D77755'];
      for (const x of [-158, 158]) for (let i = 0; i < tones.length; i++) {
        const px = x + (i % 3 - 1) * 30, py = i < 3 ? -8 : -38;
        const target = kind === 'rake' ? i === 1 || i === 2 || i === 5 : i === 2;
        const removed = x > 0 && target;
        if (!removed) {
          const selected = x < 0 && target;
          if (selected) plate(px, py, 34, 34, 6, '#9C6330');
          plate(px, py, 26, 26, 5, kind === 'rake' && target ? '#E9AC50' : tones[i]!);
          plate(px, py + 8, 20, 3, 1, '#F7DB94');
        } else {
          plate(px, py, 28, 28, 5, '#C7DCC0');
          plate(px, py, 24, 24, 4, '#F3FAE9');
          line('#4D8768', 3, [px - 6, py], [px - 1, py - 5], [px + 8, py + 6]);
        }
      }
    } else if (kind === 'tray') {
      for (const x of [-158, 158]) {
        plate(x, -42, 116, 30, 9, '#A27041');
        plate(x, -41, 101, 20, 6, '#82A18D');
        if (this.returning ? x > 0 : x < 0) plate(x, -20, 35, 35, 7, '#E9AC50');
      }
      const trayX = this.returning ? -192 : 124;
      plate(trayX, -9, 42, 16, 6, '#D5A062');
      plate(trayX, 3, 25, 25, 6, '#E9AC50');
    } else {
      for (const x of [-158, 158]) for (const [i, color] of ['#D77755', '#80AA65', '#E9AC50'].entries()) {
        const px = x + (i - 1) * 36;
        const selected = x > 0 && i === 1;
        const lifted = selected && kind === 'compass';
        const fill = x > 0 && kind === 'swap' && i !== 1 ? (i === 0 ? '#E9AC50' : '#D77755') : color;
        const y = lifted ? -11 : -29;
        if (selected && kind !== 'swap') plate(px, y, 39, 39, 8, '#3C805D');
        if (x > 0 && kind === 'swap' && i !== 1) plate(px, y, 39, 39, 8, '#3C805D');
        plate(px, y, 30, 30, 6, fill);
      }
    }
  }
}
