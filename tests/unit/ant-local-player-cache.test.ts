import assert from 'node:assert/strict';
import test from 'node:test';
import { ProductStorage } from '../../assets/shell/productStorage';
import { replaceAntLocalCache } from '../../assets/Colony/scripts/application/localPlayerCache';
import { PROGRESS_SAVE_KEY, PROGRESS_BACKUP_KEY, PlayerProgress } from '../../assets/Colony/scripts/application/playerProgress';
import { PROFILE_SAVE_KEY, PlayerProfile } from '../../assets/Colony/scripts/application/playerProfile';
import { INSTALLATION_ID_KEY, INSTALLATION_ID_BACKUP_KEY, InstallationIdentity } from '../../assets/Colony/scripts/application/installationIdentity';
import { GM_BUTTON_POSITION_KEY, GM_PREFERENCES_KEY, GmPreferences, SETTINGS_KEY, UserSettings } from '../../assets/Colony/scripts/application/userSettings';
import { leaderboardTestConfig, socialTestConfig } from '../ant/support/leaderboardTestConfig';

function fixture() {
  const data = new Map<string, string>();
  const failure: { fail: ((key: string, operation: 'write' | 'delete') => boolean) | null } = { fail: null };
  const backend = { getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { if (failure.fail?.(key, 'write')) throw Error('write failure'); data.set(key, value); },
    removeItem: (key: string) => { if (failure.fail?.(key, 'delete')) throw Error('delete failure'); data.delete(key); } };
  const ant = new ProductStorage(backend, 'ant'), cook = new ProductStorage(backend, 'cook'), shell = new ProductStorage(backend, 'shell');
  cook.setItem(PROGRESS_SAVE_KEY, 'cook'); shell.setItem(PROFILE_SAVE_KEY, 'shell'); backend.setItem('other-work', 'unrelated');
  const initialize = (digit: number) => {
    const now = () => Date.UTC(2026, 9, 5);
    const progress = new PlayerProgress(ant, { now }, leaderboardTestConfig, socialTestConfig);
    const profile = new PlayerProfile(ant, leaderboardTestConfig.avatarColors.length, () => `local-${String(digit).repeat(32)}`, now, false);
    const installation = new InstallationIdentity(ant, () => new Uint8Array(16).fill(digit)).read();
    return { progress, profile, installation, settings: new UserSettings(ant) };
  };
  const old = initialize(1);
  old.progress.settleRound(old.progress.startRound(1).id, 'SUCCESS', 1);
  old.profile.save('测试玩家', 1);
  old.settings.toggleSound(); ant.setItem(GM_BUTTON_POSITION_KEY, JSON.stringify({ x: 0, y: 1 }));
  new GmPreferences(ant).update({ isolated: true, levelInfoVisible: true });
  new GmPreferences(cook).update({ isolated: true });
  return { ant, cook, shell, data, failure, initialize, old };
}

test('confirmed local cache replacement creates new Ant identities, progress and defaults without touching other scopes', () => {
  const { ant, cook, shell, data, initialize, old } = fixture();
  const fresh = replaceAntLocalCache(ant, () => {
    for (const key of [PROGRESS_SAVE_KEY, PROGRESS_BACKUP_KEY, PROFILE_SAVE_KEY, INSTALLATION_ID_KEY, INSTALLATION_ID_BACKUP_KEY,
      SETTINGS_KEY, GM_BUTTON_POSITION_KEY, GM_PREFERENCES_KEY]) {
      assert.equal(ant.getItem(key), null, key);
    }
    return initialize(2);
  });
  assert.notEqual(fresh.profile.snapshot().playerId, old.profile.snapshot().playerId);
  assert.notEqual(fresh.installation, old.installation);
  assert.equal(ant.getItem(INSTALLATION_ID_BACKUP_KEY), fresh.installation);
  assert.deepEqual(fresh.progress.wallet(), { coins: 0, diamonds: 0 });
  assert.equal(fresh.progress.nextLevel(), 1);
  assert.deepEqual(fresh.settings.snapshot(), { soundEnabled: true, musicEnabled: true });
  assert.equal(ant.getItem(GM_BUTTON_POSITION_KEY), null);
  const gm = new GmPreferences(ant);
  assert.equal(gm.isolated, false); assert.equal(gm.levelInfoVisible, false);
  assert.equal(new GmPreferences(cook).isolated, true);
  assert.equal(cook.getItem(PROGRESS_SAVE_KEY), 'cook');
  assert.equal(shell.getItem(PROFILE_SAVE_KEY), 'shell');
  assert.equal(data.get('other-work'), 'unrelated');
  assert.equal(initialize(3).profile.snapshot().playerId, fresh.profile.snapshot().playerId);
});

test('failure during deleting or new-player initialization rolls all available cache keys back to their original bytes', () => {
  for (const operation of ['delete', 'write'] as const) {
    const { ant, data, failure, initialize } = fixture();
    const previous = [...data].sort();
    failure.fail = (key, step) => {
      if (step === operation && key.endsWith(PROFILE_SAVE_KEY)) { failure.fail = null; return true; }
      return false;
    };
    assert.throws(() => replaceAntLocalCache(ant, () => initialize(2)), /原本机数据已保留/);
    assert.deepEqual([...data].sort(), previous);
  }
});
