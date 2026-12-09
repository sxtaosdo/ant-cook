import type { LocalStoragePort } from '../../../shell/contracts';

export interface SettingsSavePort {
  read(key: string): string | null;
  write(key: string, value: string): void;
}

export interface UserSettingsSnapshot {
  readonly soundEnabled: boolean;
  readonly musicEnabled: boolean;
}

export const SETTINGS_KEY = 'colony.settings.v1';
export const GM_BUTTON_POSITION_KEY = 'colony.gm-button-position.v1';
export const GM_PREFERENCES_KEY = 'colony.gm-preferences.v1';

interface GmPreferenceSnapshot {
  readonly isolated: boolean;
  readonly levelInfoVisible: boolean;
}

/** Developer checkboxes only. Never persist a test round, save owner or auto-run state here. */
export class GmPreferences {
  private data: GmPreferenceSnapshot;

  public constructor(private readonly storage?: Pick<LocalStoragePort, 'getItem' | 'setItem'>) {
    this.data = this.load();
  }

  public get isolated(): boolean { return this.data.isolated; }
  public get levelInfoVisible(): boolean { return this.data.levelInfoVisible; }

  public update(changes: Partial<GmPreferenceSnapshot>): void {
    const next = { ...this.data, ...changes };
    try { this.storage?.setItem(GM_PREFERENCES_KEY, JSON.stringify(next)); }
    catch (cause) { throw new Error('GM 设置未能保存，请重试', { cause }); }
    this.data = next;
  }

  private load(): GmPreferenceSnapshot {
    try {
      const value = this.storage?.getItem(GM_PREFERENCES_KEY);
      const saved: unknown = value ? JSON.parse(value) : null;
      if (saved && typeof saved === 'object') return {
        isolated: 'isolated' in saved && saved.isolated === true,
        levelInfoVisible: 'levelInfoVisible' in saved && saved.levelInfoVisible === true,
      };
    } catch { /* Unreadable preferences use the same defaults as a new local save. */ }
    return { isolated: false, levelInfoVisible: false };
  }
}

/** Small local preference store. It contains no gameplay or paid balance. */
export class UserSettings {
  private data: UserSettingsSnapshot;

  public constructor(private readonly port: SettingsSavePort) {
    this.data = this.load();
  }

  public snapshot(): UserSettingsSnapshot { return { ...this.data }; }

  public toggleSound(): UserSettingsSnapshot {
    return this.save({ ...this.data, soundEnabled: !this.data.soundEnabled });
  }

  public toggleMusic(): UserSettingsSnapshot {
    return this.save({ ...this.data, musicEnabled: !this.data.musicEnabled });
  }

  private save(next: UserSettingsSnapshot): UserSettingsSnapshot {
    this.port.write(SETTINGS_KEY, JSON.stringify(next));
    this.data = next;
    return this.snapshot();
  }

  private load(): UserSettingsSnapshot {
    try {
      const value = this.port.read(SETTINGS_KEY);
      if (!value) return { soundEnabled: true, musicEnabled: true };
      const parsed = JSON.parse(value) as Partial<UserSettingsSnapshot>;
      return { soundEnabled: parsed.soundEnabled !== false, musicEnabled: parsed.musicEnabled !== false };
    } catch {
      return { soundEnabled: true, musicEnabled: true };
    }
  }
}
