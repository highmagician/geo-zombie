import { InjectionToken } from '@angular/core';
import type { PlayerPreferences } from '../models/settings.models';

export interface PreferencesGateway {
  getPreferences(): Promise<PlayerPreferences>;
  patchPreferences(patch: Partial<PlayerPreferences>): Promise<PlayerPreferences>;
  resetPreferences(): Promise<PlayerPreferences>;
  getRawSetting(key: string): string | null;
  setRawSetting(key: string, value: string): void;
  removeRawSetting(key: string): void;
}

export const PREFERENCES_GATEWAY = new InjectionToken<PreferencesGateway>(
  'PREFERENCES_GATEWAY'
);
