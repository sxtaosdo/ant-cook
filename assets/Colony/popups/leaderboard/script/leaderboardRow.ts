import { _decorator, Color, Component, Label, Node, Sprite, UITransform } from 'cc';
import type { LeaderboardEntry } from '../../../scripts/application/leaderboard/leaderboard';

const { ccclass, property } = _decorator;

@ccclass('ColonyLeaderboardRow')
export class ColonyLeaderboardRow extends Component {
  @property(Sprite) public background: Sprite | null = null;
  @property(Label) public rank: Label | null = null;
  @property(Sprite) public avatar: Sprite | null = null;
  @property(Label) public initial: Label | null = null;
  @property(Label) public playerName: Label | null = null;
  @property(Label) public progress: Label | null = null;
  @property(Label) public change: Label | null = null;
  @property(Node) public visitName: Node | null = null;

  public render(entry: LeaderboardEntry): void {
    if (!this.background || !this.rank || !this.avatar || !this.initial || !this.playerName || !this.progress || !this.change || !this.visitName) {
      throw new Error('Leaderboard row binding is missing');
    }
    this.background.color = new Color(entry.isSelf ? '#FFE2A7' : '#FFF9EB');
    this.rank.string = `${entry.rank}`;
    this.rank.color = new Color(entry.rank === 1 ? '#B77B17' : entry.rank === 2 ? '#7E8992' : entry.rank === 3 ? '#A76836' : '#654632');
    this.avatar.color = new Color(entry.avatarColor);
    this.initial.string = [...entry.name][0]!;
    // The fixed self slot and the virtual rows share the same nickname column.
    this.playerName.node.setPosition(-13, 0);
    this.playerName.node.getComponent(UITransform)!.setContentSize(222, 80);
    this.playerName.fontSize = 28;
    this.playerName.lineHeight = 36;
    this.playerName.enableWrapText = true;
    this.playerName.overflow = Label.Overflow.CLAMP;
    this.playerName.string = entry.name;
    this.progress.fontSize = 28;
    this.progress.lineHeight = 36;
    this.change.node.setPosition(185, -28);
    this.change.node.getComponent(UITransform)!.setContentSize(140, 36);
    this.change.fontSize = 24;
    this.change.lineHeight = 32;
    this.progress.string = `${entry.cleared} 关`;
    this.change.string = entry.isNew ? '新上榜' : entry.change > 0 ? `↑ ${entry.change}` : entry.change < 0 ? `↓ ${-entry.change}` : '—';
    this.change.color = new Color(entry.isNew ? '#75470E' : entry.change > 0 ? '#1F5948' : entry.change < 0 ? '#833C32' : '#655747');
  }
}
