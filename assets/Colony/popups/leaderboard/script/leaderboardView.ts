import { _decorator, Button, Color, Label, Node, UITransform, view, Widget } from 'cc';
import type { ProgressPage } from '../../progress/script/progressModel';
import { ColonyPopupView } from '../../progress/script/popupView';
import { VirtualScrollView } from '../../../vendor/vscrollview/VScrollView';
import { PLAY_DAY_LIMIT, type DailyBoard } from '../../../scripts/application/leaderboard/dailyLeaderboard';
import type { LeaderboardEntry } from '../../../scripts/application/leaderboard/leaderboard';
import { MARKET_CREAM, MARKET_INK, skinMarketNode } from '../../../scripts/presentation/marketSkin';
import { ColonyLeaderboardRow } from './leaderboardRow';

const { ccclass, property } = _decorator;

@ccclass('ColonyLeaderboardView')
export class ColonyLeaderboardView extends ColonyPopupView {
  @property(Node) public panel: Node | null = null;
  @property(Label) public title: Label | null = null;
  @property(Node) public closeButton: Node | null = null;
  @property(VirtualScrollView) public leaderboardList: VirtualScrollView | null = null;
  @property(ColonyLeaderboardRow) public leaderboardSelf: ColonyLeaderboardRow | null = null;
  @property(Node) public hint: Node | null = null;
  @property public maximumHeight = 1200;
  @property public viewportMargin = 120;
  @property public embeddedMode = false;
  protected get animateModal(): boolean { return !this.embeddedMode; }
  private choices: [Label, Label] | null = null;
  private dates: Label[] = [];
  private status: Label | null = null;
  private headers: Label[] = [];
  private empty: Label | null = null;
  private elapsed = 0;
  private lastKey = '';
  private signature = '';
  private lastHeight = 0;

  protected prepareOpen(): void { this.lastKey = ''; this.signature = ''; this.elapsed = 0; }

  public render(): void {
    const board = (this._model.page as ProgressPage).leaderboard;
    if (!board || !this.panel || (!this.embeddedMode && (!this.title || !this.closeButton)) || !this.leaderboardList || !this.leaderboardSelf || !this.hint) {
      throw new Error('Leaderboard popup binding is missing');
    }
    if (!this.embeddedMode) {
      this.panel.getComponent(UITransform)!.height = Math.min(this.maximumHeight, view.getVisibleSize().height - this.viewportMargin);
      this.title!.string = this._model.page.title;
      this.bind(this.closeButton!, true, () => this.event.emit('close'));
    }
    if (!board.readDay) { this.rows(board.entries, board.self, true, true); return; }
    this.constructHeader();
    const day = board.mode === 'day' ? board.readDay() : null;
    this.fit(Boolean(day));
    const key = day ? `day:${day.day}` : 'total';
    const reset = this.lastKey !== key; this.lastKey = key;
    this.choices!.forEach((label, i) => {
      this.styleChoice(label, Boolean(day) === Boolean(i), true);
      this.bind(label.node.parent!, true, () => this.event.emit('action', `board-mode:${i ? 'day' : 'total'}`));
    });
    this.dates.forEach((label, i) => {
      label.node.parent!.active = Boolean(day);
      const enabled = i < (day?.count ?? 0);
      this.styleChoice(label, day?.day === i + 1 && enabled, enabled);
      this.bind(label.node.parent!, enabled, () => this.event.emit('action', `board-day:${i + 1}`));
    });
    if (day) this.daily(day, reset);
    else {
      this.empty!.node.active = false;
      this.rows(board.entries, board.self, true, reset);
    }
  }

  protected update(dt: number): void {
    if (!this.isAvailable() || !this.choices) return;
    if (this.panel!.getComponent(UITransform)!.height !== this.lastHeight) this.fit(this._model.page.leaderboard?.mode === 'day');
    this.elapsed += dt;
    if (this.elapsed < 0.5) return;
    this.elapsed = 0;
    const board = (this._model.page as ProgressPage).leaderboard;
    if (board?.mode === 'day' && board.readDay) this.daily(board.readDay(), false);
  }

  private daily(board: DailyBoard, reset: boolean): void {
    const seconds = Math.max(0, Math.ceil(((board.closesAt ?? 0) - board.readClock()) / 1000));
    const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
    this.status!.string = !board.count ? '首次开局后开启第 1 个游玩日'
      : `第 ${board.day} 个游玩日  ·  ${seconds ? `${time} 后封榜` : '已封榜'}`;
    this.empty!.node.active = board.entries.length === 0;
    this.empty!.string = !board.count ? '前 7 个游玩日 · 只计当日主线首通' : '暂未上榜 · 首通主线关卡即可计分';
    const signature = `${board.day}:${board.self.rank}:${board.entries.map(e => `${e.id}/${e.cleared}`).join(',')}`;
    if (reset || this.signature !== signature) {
      this.signature = signature;
      this.rows(board.entries, board.self, false, reset);
    }
  }

  private rows(entries: readonly LeaderboardEntry[], self: LeaderboardEntry, visit: boolean, reset: boolean): void {
    this.leaderboardList!.renderItemFn = (card, index) => this.renderRow(card.getComponent(ColonyLeaderboardRow)!, entries[index]!, visit);
    this.leaderboardList!.refreshList(entries.length);
    if (reset) this.leaderboardList!.scrollToTop(false);
    this.renderRow(this.leaderboardSelf!, self, visit);
  }

  private renderRow(row: ColonyLeaderboardRow, entry: LeaderboardEntry, visit: boolean): void {
    if (!row) throw new Error('Leaderboard row component is missing');
    row.render(entry);
    for (const node of [row.avatar!.node, row.visitName!]) {
      this.bind(node, visit && !entry.isSelf, () => this.event.emit('action', `partner:${entry.id}`));
    }
  }

  private constructHeader(): void {
    if (this.choices) return;
    this.choices = [this.choice('TotalBoard', '累计榜', 281, 57), this.choice('DailyBoard', '每日榜', 281, 57)];
    this.dates = Array.from({ length: PLAY_DAY_LIMIT }, (_, i) => this.choice(`PlayDay${i + 1}`, String(i + 1), 72, 53));
    this.headers = [this.text(this.panel!, 'RankColumn', '名次', 82, 30), this.text(this.panel!, 'PlayerColumn', '玩家', 220, 30), this.text(this.panel!, 'ScoreColumn', '', 168, 30)];
    this.status = this.text(this.panel!, 'DayStatus', '', 578, 36);
    this.empty = this.text(this.panel!, 'NoScores', '', 590, 44);
  }

  private fit(daily: boolean): void {
    const height = this.lastHeight = this.panel!.getComponent(UITransform)!.height, origin = height / 2;
    const inset = this.embeddedMode ? 0 : 94;
    this.choices!.forEach((label, i) => label.node.parent!.setPosition((i * 2 - 1) * 148, origin - inset - 34));
    this.dates.forEach((label, i) => label.node.parent!.setPosition((i - 3) * 83, origin - inset - 139));
    this.status!.node.active = daily; this.status!.node.setPosition(0, origin - inset - 91);
    this.headers.forEach((label, i) => {
      label.node.setPosition([-248, -72, 204][i]!, origin - inset - (daily ? 191 : 84));
      if (i === 2) label.string = daily ? '当日主线首通' : '累计主线首通';
    });
    this.empty!.node.setPosition(0, origin - inset - 262);
    const listWidget = this.leaderboardList!.node.getComponent(Widget)!;
    listWidget.top = inset + (daily ? 214 : 107); listWidget.bottom = 152; listWidget.updateAlignment();
    const self = this.leaderboardSelf!.node.getComponent(Widget)!; self.bottom = 31; self.updateAlignment();
    const footer = this.hint!.getComponent(Widget)!; footer.bottom = 0; footer.updateAlignment();
  }
  private choice(name: string, copy: string, width: number, height: number): Label {
    const node = new Node(name); node.layer = this.panel!.layer; node.parent = this.panel;
    node.addComponent(UITransform).setContentSize(width, height);
    node.addComponent(Button).transition = Button.Transition.SCALE;
    return this.text(node, 'Text', copy, width - 10, height - 6);
  }
  private text(parent: Node, name: string, copy: string, w: number, h: number): Label {
    const node = new Node(name); node.layer = parent.layer; node.parent = parent;
    node.addComponent(UITransform).setContentSize(w, h);
    const label = node.addComponent(Label); label.string = copy; label.fontSize = 23; label.lineHeight = 26;
    label.color = new Color(MARKET_INK); label.overflow = Label.Overflow.SHRINK;
    label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
    return label;
  }
  private styleChoice(label: Label, selected: boolean, enabled: boolean): void {
    skinMarketNode(label.node.parent!, selected ? 'primary' : enabled ? 'secondary' : 'paper', 13);
    label.color = new Color(selected ? MARKET_CREAM : enabled ? MARKET_INK : '#AE9B83');
  }
}
