import { Injectable } from '@angular/core';
import type { GpsPresetKey } from '../../models/map.models';
import {
  type AppLanguage,
  type AudioSettings,
  type GraphicsSettings,
  type KeybindMap,
  PREFERENCE_STORAGE_KEYS,
  type PlayerPreferences,
  type ThemeMode,
} from '../../models/settings.models';
import type { PreferencesGateway } from '../../ports/preferences.gateway';

const VALID_THEMES: ThemeMode[] = ['time', 'system', 'light', 'dark'];
const VALID_PRESETS: GpsPresetKey[] = ['real', 'city', 'village', 'suburb'];

@Injectable()
export class LocalPreferencesGateway implements PreferencesGateway {
  getRawSetting(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  setRawSetting(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // ignore storage quota errors
    }
  }

  removeRawSetting(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  }

  async getPreferences(): Promise<PlayerPreferences> {
    const rawTheme = this.getRawSetting(PREFERENCE_STORAGE_KEYS.THEME_MODE) as ThemeMode | null;
    const rawPreset = this.getRawSetting(PREFERENCE_STORAGE_KEYS.GPS_PRESET) as GpsPresetKey | null;
    const rawLang = this.getRawSetting(PREFERENCE_STORAGE_KEYS.LANG);
    const rawJoy = this.getRawSetting(PREFERENCE_STORAGE_KEYS.JOY_MODE);

    return {
      themeMode: rawTheme && VALID_THEMES.includes(rawTheme) ? rawTheme : 'time',
      gpsPresetKey: rawPreset && VALID_PRESETS.includes(rawPreset) ? rawPreset : null,
      lang: (rawLang === 'en' ? 'en' : 'th') as AppLanguage,
      joyMode: rawJoy === 'strafe' ? 'strafe' : 'clock',
      audio: this.safeParseJson<AudioSettings>(PREFERENCE_STORAGE_KEYS.AUDIO),
      graphics: this.safeParseJson<GraphicsSettings>(PREFERENCE_STORAGE_KEYS.GRAPHICS),
      keybinds: this.safeParseJson<KeybindMap>(PREFERENCE_STORAGE_KEYS.KEYBINDS),
      debugLogEnabled: this.getRawSetting(PREFERENCE_STORAGE_KEYS.DEBUG_LOG) === 'true',
      disableZombieSpawn: this.getRawSetting(PREFERENCE_STORAGE_KEYS.DISABLE_ZOMBIES) === 'true',
    };
  }

  async patchPreferences(patch: Partial<PlayerPreferences>): Promise<PlayerPreferences> {
    if (patch.themeMode !== undefined) {
      this.setRawSetting(PREFERENCE_STORAGE_KEYS.THEME_MODE, patch.themeMode);
    }
    if (patch.gpsPresetKey !== undefined) {
      if (patch.gpsPresetKey === null) {
        this.removeRawSetting(PREFERENCE_STORAGE_KEYS.GPS_PRESET);
      } else {
        this.setRawSetting(PREFERENCE_STORAGE_KEYS.GPS_PRESET, patch.gpsPresetKey);
      }
    }
    if (patch.lang !== undefined) {
      this.setRawSetting(PREFERENCE_STORAGE_KEYS.LANG, patch.lang);
    }
    if (patch.joyMode !== undefined) {
      this.setRawSetting(PREFERENCE_STORAGE_KEYS.JOY_MODE, patch.joyMode);
    }
    if (patch.audio !== undefined) {
      if (patch.audio === null) this.removeRawSetting(PREFERENCE_STORAGE_KEYS.AUDIO);
      else this.setRawSetting(PREFERENCE_STORAGE_KEYS.AUDIO, JSON.stringify(patch.audio));
    }
    if (patch.graphics !== undefined) {
      if (patch.graphics === null) this.removeRawSetting(PREFERENCE_STORAGE_KEYS.GRAPHICS);
      else this.setRawSetting(PREFERENCE_STORAGE_KEYS.GRAPHICS, JSON.stringify(patch.graphics));
    }
    if (patch.keybinds !== undefined) {
      if (patch.keybinds === null) this.removeRawSetting(PREFERENCE_STORAGE_KEYS.KEYBINDS);
      else this.setRawSetting(PREFERENCE_STORAGE_KEYS.KEYBINDS, JSON.stringify(patch.keybinds));
    }
    if (patch.debugLogEnabled !== undefined) {
      this.setRawSetting(PREFERENCE_STORAGE_KEYS.DEBUG_LOG, String(patch.debugLogEnabled));
    }
    if (patch.disableZombieSpawn !== undefined) {
      this.setRawSetting(PREFERENCE_STORAGE_KEYS.DISABLE_ZOMBIES, String(patch.disableZombieSpawn));
    }
    return this.getPreferences();
  }

  async resetPreferences(): Promise<PlayerPreferences> {
    Object.values(PREFERENCE_STORAGE_KEYS).forEach((k) => this.removeRawSetting(k));
    return this.getPreferences();
  }

  private safeParseJson<T>(key: string): T | null {
    const raw = this.getRawSetting(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
}
