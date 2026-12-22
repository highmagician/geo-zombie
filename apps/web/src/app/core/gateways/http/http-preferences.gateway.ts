import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  API_ENDPOINTS,
  PREFERENCE_STORAGE_KEYS,
  type PlayerPreferences,
} from '@geo-zombie/contracts';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type { PreferencesGateway } from '../../ports/preferences.gateway';

@Injectable()
export class HttpPreferencesGateway implements PreferencesGateway {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl.replace(/\/$/, '');
  private readonly snapshot = new Map<string, string>();

  async getPreferences(): Promise<PlayerPreferences> {
    const prefs = await firstValueFrom(
      this.http.get<PlayerPreferences>(`${this.baseUrl}${API_ENDPOINTS.player.preferences}`)
    );
    this.syncSnapshotFromPrefs(prefs);
    return prefs;
  }

  async patchPreferences(patch: Partial<PlayerPreferences>): Promise<PlayerPreferences> {
    const prefs = await firstValueFrom(
      this.http.patch<PlayerPreferences>(
        `${this.baseUrl}${API_ENDPOINTS.player.preferences}`,
        patch
      )
    );
    this.syncSnapshotFromPrefs(prefs);
    return prefs;
  }

  async resetPreferences(): Promise<PlayerPreferences> {
    const prefs = await firstValueFrom(
      this.http.delete<PlayerPreferences>(
        `${this.baseUrl}${API_ENDPOINTS.player.preferences}`
      )
    );
    this.snapshot.clear();
    this.syncSnapshotFromPrefs(prefs);
    return prefs;
  }

  getRawSetting(key: string): string | null {
    return this.snapshot.get(key) ?? null;
  }

  setRawSetting(key: string, value: string): void {
    this.snapshot.set(key, value);
    const patch = this.keyValueToPatch(key, value);
    if (patch) {
      this.patchPreferences(patch).catch(() => {
        // Keep optimistic local snapshot; caller can retry/sync later
      });
    }
  }

  removeRawSetting(key: string): void {
    this.snapshot.delete(key);
    const patch = this.keyValueToPatch(key, null);
    if (patch) {
      this.patchPreferences(patch).catch(() => {
        // Keep optimistic local snapshot
      });
    }
  }

  private syncSnapshotFromPrefs(prefs: PlayerPreferences): void {
    this.snapshot.set(PREFERENCE_STORAGE_KEYS.THEME_MODE, prefs.themeMode);
    if (prefs.gpsPresetKey) {
      this.snapshot.set(PREFERENCE_STORAGE_KEYS.GPS_PRESET, prefs.gpsPresetKey);
    }
    this.snapshot.set(PREFERENCE_STORAGE_KEYS.LANG, prefs.lang);
    this.snapshot.set(PREFERENCE_STORAGE_KEYS.JOY_MODE, prefs.joyMode || 'clock');
    if (prefs.audio) {
      this.snapshot.set(PREFERENCE_STORAGE_KEYS.AUDIO, JSON.stringify(prefs.audio));
    }
    if (prefs.graphics) {
      this.snapshot.set(PREFERENCE_STORAGE_KEYS.GRAPHICS, JSON.stringify(prefs.graphics));
    }
    if (prefs.keybinds) {
      this.snapshot.set(PREFERENCE_STORAGE_KEYS.KEYBINDS, JSON.stringify(prefs.keybinds));
    }
    this.snapshot.set(PREFERENCE_STORAGE_KEYS.DEBUG_LOG, String(prefs.debugLogEnabled));
    this.snapshot.set(PREFERENCE_STORAGE_KEYS.DISABLE_ZOMBIES, String(prefs.disableZombieSpawn));
  }

  private keyValueToPatch(key: string, value: string | null): Partial<PlayerPreferences> | null {
    switch (key) {
      case PREFERENCE_STORAGE_KEYS.THEME_MODE:
        return value
          ? { themeMode: value as PlayerPreferences['themeMode'] }
          : { themeMode: 'time' };
      case PREFERENCE_STORAGE_KEYS.GPS_PRESET:
        return { gpsPresetKey: (value as PlayerPreferences['gpsPresetKey']) ?? null };
      case PREFERENCE_STORAGE_KEYS.LANG:
        return { lang: value === 'en' ? 'en' : 'th' };
      case PREFERENCE_STORAGE_KEYS.JOY_MODE:
        return { joyMode: value === 'strafe' ? 'strafe' : 'clock' };
      case PREFERENCE_STORAGE_KEYS.AUDIO:
        return { audio: value ? JSON.parse(value) : null };
      case PREFERENCE_STORAGE_KEYS.GRAPHICS:
        return { graphics: value ? JSON.parse(value) : null };
      case PREFERENCE_STORAGE_KEYS.KEYBINDS:
        return { keybinds: value ? JSON.parse(value) : null };
      case PREFERENCE_STORAGE_KEYS.DEBUG_LOG:
        return { debugLogEnabled: value === 'true' };
      case PREFERENCE_STORAGE_KEYS.DISABLE_ZOMBIES:
        return { disableZombieSpawn: value === 'true' };
      default:
        return null;
    }
  }
}
