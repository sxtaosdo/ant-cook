import type { LocalStoragePort } from '../../../shell/contracts';
import { INSTALLATION_ID_BACKUP_KEY, INSTALLATION_ID_KEY } from './installationIdentity';
import { PROFILE_SAVE_KEY } from './playerProfile';
import { PROGRESS_BACKUP_KEY, PROGRESS_SAVE_KEY } from './playerProgress';
import { GM_BUTTON_POSITION_KEY, GM_PREFERENCES_KEY, SETTINGS_KEY } from './userSettings';

const LOCAL_CACHE_KEYS = [PROGRESS_SAVE_KEY, PROGRESS_BACKUP_KEY, PROFILE_SAVE_KEY, SETTINGS_KEY,
  INSTALLATION_ID_KEY, INSTALLATION_ID_BACKUP_KEY, GM_BUTTON_POSITION_KEY, GM_PREFERENCES_KEY] as const;

/** Operates on Ant's scoped port only. Keep its original bytes available until the new local identity is saved. */
export function replaceAntLocalCache<T>(storage: LocalStoragePort, initialize: () => T): T {
  const previous = LOCAL_CACHE_KEYS.map(key => [key, storage.getItem(key)] as const);
  try {
    for (const [key, value] of previous) if (value !== null) storage.removeItem(key);
    return initialize();
  } catch (cause) {
    const failed: unknown[] = [];
    for (const [key, original] of previous) {
      try {
        if (storage.getItem(key) === original) continue;
        if (original === null) storage.removeItem(key);
        else storage.setItem(key, original);
      } catch (rollback) { failed.push(rollback); }
    }
    if (failed.length) throw new AggregateError([cause, ...failed], '清除缓存中断，部分写入未能还原，请检查本机存储');
    throw new Error('清除缓存失败，原本机数据已保留', { cause });
  }
}
