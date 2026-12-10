import assert from 'node:assert/strict';
import test from 'node:test';
import { PlayerProgress, PROGRESS_CALENDAR_START } from '../../assets/Colony/scripts/application/playerProgress';
import { SocialPresentation } from '../../assets/Colony/scripts/presentation/social/socialPresentation';
import { leaderboardTestConfig, socialTestConfig } from '../ant/support/leaderboardTestConfig';

function setup(cleared: number) {
  const memory = new Map<string, string>();
  const progress = new PlayerProgress({ read: key => memory.get(key) ?? null, write: (key, value) => { memory.set(key, value); } },
    { now: () => PROGRESS_CALENDAR_START }, leaderboardTestConfig, socialTestConfig);
  for (let level = 1; level <= cleared; level++) {
    const round = progress.startRound(level);
    progress.settleRound(round.id, 'SUCCESS', 1);
  }
  return { progress, page: new SocialPresentation(progress, socialTestConfig, leaderboardTestConfig) };
}

function checkCompactList(): void {
  const { progress, page } = setup(3);
  const [regular] = progress.readSocial().partners;
  progress.followPartner(regular!.id, true);
  const before = progress.snapshot();
  const list = page.read();
  assert.equal(list.summary, '');
  const partners = progress.readSocial().partners;
  assert.deepEqual(list.social!.cards.map(card => [card.title, card.detail, card.badge, card.action, card.button]),
    partners.map(partner => [partner.name, `${partner.cleared}关`, partner.followed ? '常客' : '', `profile:${partner.id}`, '拜访']));
  assert.deepEqual(progress.snapshot(), before, 'simplified cards do not record visits or edit the player profile');
  page.act(`profile:${regular!.id}`);
  assert.equal(page.read().social!.profile!.partner.id, regular!.id);
  assert.equal(progress.readSocial().history.filter(event => !event.incoming && event.kind === 'visit').length, 1);
  page.act('back');
  assert.equal(page.read().social!.tab, 'partners');
}

test('partner list keeps real regulars and visit actions but no self card, role boilerplate or second caption line', checkCompactList);

function checkRemainingPages(): void {
  const locked = setup(2).page.read();
  assert.equal(locked.summary, '通关第3关后解锁伙伴');
  const { progress, page } = setup(3);
  const partner = progress.readSocial().partners[0]!;
  progress.beginPartnerDialogue(partner.id);
  assert.equal(page.read().social!.cards[0]!.action, 'dialogue-resume');
  page.act('tab:inbox');
  const inbox = page.read().social!;
  assert.ok(inbox.cards.some(card => card.heading?.title === '最近动态'));
  assert.equal(inbox.cards.filter(card => card.action.startsWith('help:')).length, 1);
  assert.equal(inbox.requestStatus!.enabled, true);
  page.act('toggle-help');
  assert.equal(page.read().social!.cards.filter(card => card.action.startsWith('help:')).length, 10);
}

test('removing the generic partner subtitle leaves the unlock hint, activity, help and fixed dialogue intact', checkRemainingPages);
