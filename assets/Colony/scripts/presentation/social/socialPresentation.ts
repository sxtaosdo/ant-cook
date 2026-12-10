import { readThemeCollections, type PlayerProgress, type ThemeBasketProgress } from '../../application/playerProgress';
import type { LeaderboardConfig } from '../../application/leaderboard/leaderboard';
import { isOutstandingAid, socialHelpCoins, type SocialConfig, type SocialEvent, type SocialPartner } from '../../application/social/social';
import type { ProgressPage } from '../../../popups/progress/script/progressModel';
import { readCollectionObject } from '../../application/collectionObject';
import { PARTNER_DIALOGUE_LINES } from '../../application/partnerDialogue';

export interface SocialCard {
  title: string; detail: string; name: string; avatarColor: string; badge: string;
  action: string; button: string; enabled: boolean;
  tone?: 'claim' | 'help' | 'activity' | 'complete';
  heading?: { title: string; detail: string; toggle?: string };
}
export interface SocialProfile {
  partner: SocialPartner; avatarColor: string; theme: ThemeBasketProgress;
  previous: boolean; next: boolean; canFollow: boolean; liked: boolean; commented: boolean; canRequest: boolean; canInteract: boolean;
}
export interface SocialPage {
  tab: 'partners' | 'inbox' | 'profile' | 'messages' | 'dialogue'; cards: SocialCard[];
  footer: string; profile?: SocialProfile; unread?: boolean;
  requestStatus?: { text: string; enabled: boolean };
}
const at = (value: number): string => new Date(value + 8 * 3600000).toISOString().slice(5, 16).replace('T', ' ');

/** Product commands and read projections; the MK popup never owns a player or puzzle model. */
export class SocialPresentation {
  private tab: SocialPage['tab'] = 'partners';
  private profileFrom: 'partners' | 'inbox' = 'partners';
  private expandedHelp = false;
  private partnerId = '';
  private themeIndex = -1;
  public constructor(private readonly progress: PlayerProgress, private readonly config: SocialConfig, private readonly leaderboard: LeaderboardConfig) {}

  public isProfile(): boolean { return this.tab === 'profile'; }
  public dialogueObjectId(): string | null { return this.progress.readPartnerDialogue()?.objectId ?? null; }
  public openPartner(id: string): void {
    if (!this.progress.readSocial().partners.some(p => p.id === id)) throw new Error('这位伙伴已离榜，历史记录仍然保留');
    if (this.progress.socialCanInteract()) this.progress.interactPartner(id, 'visit');
    this.profileFrom = this.tab === 'inbox' ? 'inbox' : 'partners';
    this.partnerId = id; this.themeIndex = -1; this.tab = 'profile';
  }
  public read(): ProgressPage {
    const model = this.progress.readSocial();
    const canInteract = this.progress.socialCanInteract();
    const color = (avatar: number): string => this.leaderboard.avatarColors[avatar]!;
    const card = (name: string, avatar: number, title: string, detail: string, action: string, button: string, enabled = true, badge = ''): SocialCard =>
      ({ name, avatarColor: color(avatar), title, detail, action, button, enabled, badge });
    let title = '伙伴中心'; let summary = '';
    const cap = this.config.dailyHelpCount * this.config.helpCoins;
    const social: SocialPage = { tab: this.tab, cards: [], unread: model.unread > 0,
      footer: `常客 ${model.partners.filter(p => p.followed).length}/${this.config.maxFollows} · 今日互助 ${model.helped}/${this.config.dailyHelpCount} · 已获 ${model.helpCoinsEarned}/${cap} 金币` };
    if (!this.progress.socialAvailable()) {
      summary = this.progress.socialUnlockHint(); social.footer = '继续收集，认识夜市伙伴';
    } else if (this.tab === 'partners') {
      const dialogue = this.progress.readPartnerDialogue();
      if (dialogue) social.cards.push(card(dialogue.partner.name, dialogue.partner.avatar, `${dialogue.partner.name} · 一起收集`, '系统伙伴固定对话\n保存原身份，可随时继续', 'dialogue-resume', '继续对话', true, '一起收集'));
      social.cards.push(...model.partners.map(p => card(p.name, p.avatar, p.name, `${p.cleared}关`, `profile:${p.id}`, '拜访', true, p.followed ? '常客' : '')));
    } else if (this.tab === 'dialogue') {
      const dialogue = this.progress.readPartnerDialogue();
      if (!dialogue) throw new Error('固定对话尚未开始');
      const detail = readCollectionObject(this.progress.snapshot(), dialogue.objectId)!;
      const actor = dialogue.partner;
      title = `${actor.name} · 一起收集`; summary = '系统伙伴 · 固定台词与本地流程';
      social.footer = `${detail.item.name} ${detail.count}/${detail.item.target} · 对话记录永久保存`;
      const tracked = this.progress.snapshot().trackedObjectId === dialogue.objectId;
      const steps = [
        card(actor.name, actor.avatar, '问来源', `我：${detail.item.name}从哪里来？`, 'dialogue:ask', '问来源'),
        card(actor.name, actor.avatar, '查看真实来源', `新版第 ${detail.currentSources.join('、')} 关可收集 1 件${detail.legacySources.length ? `；另有旧版第 ${detail.legacySources.join('、')} 关收货` : ''}\n${PARTNER_DIALOGUE_LINES[1]}`, 'dialogue-source', '看来源'),
        card(actor.name, actor.avatar, '一起关注目标', `${PARTNER_DIALOGUE_LINES[2]}\n目标：${detail.item.name}`, 'dialogue:track', '一起关注'),
        card(actor.name, actor.avatar, '完成反馈', tracked ? `${PARTNER_DIALOGUE_LINES[3]}\n已收集 ${detail.count}/${detail.item.target}` : '当前正在追踪其他物件，可以恢复这个共同目标', tracked ? 'dialogue:complete' : 'dialogue-retrack', tracked ? detail.complete ? '查看完成' : '等待收集' : '恢复关注', !tracked || detail.complete),
        card(actor.name, actor.avatar, '收集已完成', `${PARTNER_DIALOGUE_LINES[4]}\n${detail.item.name} ${detail.count}/${detail.item.target}`, 'noop', '已完成', false),
      ];
      social.cards = [steps[dialogue.step]!, ...PARTNER_DIALOGUE_LINES.slice(0, dialogue.step).map((line, index) => card(actor.name, actor.avatar, `对话记录 ${index + 1}`, line, 'noop', '', false))];
    } else if (this.tab === 'inbox') {
      const request = model.request;
      const pending = model.helpRequests.filter(r => !r.done);
      if (request?.ready) social.cards.push({ ...card('券', request.actor.avatar, '补给券已到达', `${request.actor.name}送来 1 张`, 'claim', '领取', canInteract), tone: 'claim' });
      const visible = this.expandedHelp ? pending : pending.slice(0, 1);
      social.cards.push(...visible.map(r => ({ ...card(r.actor.name, r.actor.avatar, `${r.actor.name}需要帮忙`, '不消耗补给券', `help:${r.id}`, `帮忙 +${this.config.helpCoins}`, canInteract), tone: 'help' as const })));
      if (social.cards.length) social.cards[0]!.heading = { title: `待处理 ${pending.length + Number(Boolean(request?.ready))}`,
        detail: `今日已帮助 ${model.helped}/${this.config.dailyHelpCount}`,
        ...(pending.length > 1 ? { toggle: this.expandedHelp ? '收起' : `展开全部 ${pending.length} 条` } : {}) };
      if (!request?.ready) {
        social.requestStatus = request ? { text: `等待 ${request.actor.name} 回应 · 预计 ${at(request.dueAt)}`, enabled: false }
          : model.requested ? { text: '我的求助 · 今天已求助', enabled: false }
          : { text: '向伙伴求助 · 领取补给券  ›', enabled: canInteract };
      }
      const history: SocialCard[] = model.history.filter(event => !isOutstandingAid(event, request)).map(event => {
        const { name, avatar, id } = event.actor;
        const time = at(event.at);
        if (event.kind === 'help') return { ...card(name, avatar, `我帮助了${name}`, time, 'noop', `+${socialHelpCoins(event)} 金币`, false), tone: 'complete' };
        if (event.kind === 'aid') return { ...card(name, avatar, `${name}送来补给券`, `${time} · 已存入 1 张`, 'noop', '已领取', false), tone: 'complete' };
        const available = model.partners.some(bot => bot.id === id);
        return { ...card(name, avatar, event.incoming ? `${name} · ${this.eventText(event)}` : `我 · ${this.eventText(event)} · ${name}`,
          event.message ? `${time} · ${event.message}` : time, `profile:${id}`, available ? '回访' : '已离榜', available), tone: 'activity' };
      });
      if (!history.length) history.push({ ...card('', 0, '还没有动态', '去拜访伙伴，看看他们的摊位吧', 'noop', '', false), tone: 'activity' });
      history[0]!.heading = { title: '最近动态', detail: '北京时间' };
      social.cards.push(...history);
    } else {
      const p = model.partners.find(bot => bot.id === this.partnerId);
      if (!p) { title = '伙伴已离榜'; summary = '原有记录和待领取援助仍然保留'; }
      else {
        const themes = readThemeCollections(Array.from({ length: p.cleared }, (_, i) => i + 1));
        const last = Math.min(4, Math.floor(p.cleared / 12));
        const index = this.themeIndex < 0 ? last : Math.min(this.themeIndex, last);
        social.profile = { partner: p, avatarColor: color(p.avatar), theme: themes[index]!, previous: index > 0, next: index < last,
          canFollow: canInteract && (p.followed || model.partners.filter(bot => bot.followed).length < this.config.maxFollows), canInteract,
          liked: model.liked.includes(p.id), commented: model.commented.includes(p.id), canRequest: canInteract && !model.requested && !model.request };
        title = `${p.name}的摊位`; summary = `虚拟伙伴 · 主线 ${p.cleared}/60 关${p.ranked ? '' : ' · 离榜常客'}`;
        if (this.tab === 'messages') {
          title = '给伙伴留句话';
          social.cards = this.config.messages.map((message, i) => card(p.name, p.avatar, message, '每天一次固定短句\n18–30小时后回应', `message:${i}`, '留言', canInteract && !model.commented.includes(p.id)));
          social.cards.unshift(card(p.name, p.avatar, '一起收集 · 固定对话', '问来源、一起关注目标和查看完成\n首次选择后绑定这一位系统伙伴', `dialogue-begin:${p.id}`, '一起收集'));
        }
      }
    }
    if (this.progress.socialAvailable() && !canInteract) social.footer = '时间回退：可以浏览，互动与领奖暂缓';
    return { title, summary, rows: [], layout: 'social', showBack: this.tab === 'profile' || this.tab === 'messages' || this.tab === 'dialogue', social };
  }

  public act(action: string): string {
    const [kind, value] = action.split(':');
    if (kind === 'profile') { this.openPartner(value); return ''; }
    if (kind === 'tab') {
      if (value !== 'partners' && value !== 'inbox') throw new Error('伙伴页面不存在');
      if (value === 'inbox') {
        this.progress.advanceSocial(); this.progress.markSocialRead();
        if (this.tab !== 'inbox') this.expandedHelp = false;
      }
      this.tab = value; return '';
    }
    if (kind === 'toggle-help' && this.tab === 'inbox') { this.expandedHelp = !this.expandedHelp; return ''; }
    if (kind === 'back') {
      this.tab = this.tab === 'messages' ? 'profile' : this.tab === 'profile' ? this.profileFrom : 'partners'; return '';
    }
    if (kind === 'dialogue-begin') { this.progress.beginPartnerDialogue(value); this.tab = 'dialogue'; return ''; }
    if (kind === 'dialogue-resume') {
      if (!this.progress.readPartnerDialogue()) throw new Error('固定对话尚未开始');
      this.tab = 'dialogue'; return '';
    }
    if (kind === 'dialogue') {
      if (!['ask', 'source', 'track', 'complete'].includes(value)) throw new Error('固定对话操作不存在');
      const changed = this.progress.advancePartnerDialogue(value as 'ask' | 'source' | 'track' | 'complete');
      return value === 'complete' && changed ? '一起关注的目标已完成' : '';
    }
    if (kind === 'dialogue-retrack') { this.progress.trackObject(this.dialogueObjectId()); return '已恢复共同关注的目标'; }
    if (kind === 'noop') return '';
    if (kind === 'help') return this.progress.helpPartner(Number(value)) ? `援助已送出，获得${this.config.helpCoins}金币` : '这份援助已经完成';
    if (kind === 'claim') { this.progress.claimPartnerHelp(); return '已收到1张补给券'; }
    if (kind === 'messages') { this.tab = 'messages'; return ''; }
    const p = this.progress.readSocial().partners.find(bot => bot.id === this.partnerId);
    if (!p) throw new Error('这位伙伴已离榜，历史记录仍然保留');
    if (kind === 'follow') { this.progress.followPartner(p.id, !p.followed); return p.followed ? '已取消关注' : '已关注为常客'; }
    if (kind === 'like') return this.progress.interactPartner(p.id, 'like') ? '点赞已送出' : '今天已经点过赞';
    if (kind === 'message') {
      const sent = this.progress.interactPartner(p.id, 'comment', Number(value));
      this.tab = 'profile'; return sent ? '留言已送出，约一天后收到回应' : '今天已经给这位伙伴留过言';
    }
    if (kind === 'request') { this.progress.requestPartnerHelp(p.id); return '求助已送出，18–30小时后在「消息」查看'; }
    if (kind === 'theme') {
      const index = Number(value); const last = Math.min(4, Math.floor(p.cleared / 12));
      if (!Number.isInteger(index) || index < 0 || index > last) throw new Error('伙伴尚未解锁这个主题');
      this.themeIndex = index; return '';
    }
    throw new Error('伙伴操作不存在');
  }
  private eventText(event: SocialEvent): string {
    return { visit: '拜访摊位', like: '点赞', comment: '留言', help: '送出援助', request: '请求援助', aid: '补给券已到达', thanks: '感谢援助' }[event.kind];
  }
}
