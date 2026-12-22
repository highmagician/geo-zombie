import type { GpsPresetKey } from './map.models';

export type ThemeMode = 'time' | 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';
export type AppLanguage = 'th' | 'en';
export type JoystickMode = 'clock' | 'strafe';

export interface AudioChannelSetting {
  volume: number;
  muted: boolean;
}

export interface AudioSettings {
  music: AudioChannelSetting;
  effect: AudioChannelSetting;
  ambient: AudioChannelSetting;
}

export interface GraphicsSettings {
  preset: 'lite' | 'medium' | 'max' | string;
  maxDpr: number;
  groundShadows: boolean;
  flashShadows: boolean;
  volumetricFog: boolean;
  reflections: boolean;
  shadowMapSize: number;
}

export type KeybindMap = Record<string, string>;

export interface PlayerPreferences {
  themeMode: ThemeMode;
  gpsPresetKey: GpsPresetKey | null;
  lang: AppLanguage;
  joyMode: JoystickMode;
  audio: AudioSettings | null;
  graphics: GraphicsSettings | null;
  keybinds: KeybindMap | null;
  debugLogEnabled: boolean;
  disableZombieSpawn: boolean;
}

export const PREFERENCE_STORAGE_KEYS = {
  THEME_MODE: 'geo_zombie_theme_mode_v1',
  GPS_PRESET: 'geo_zombie_gps_preset_v1',
  LANG: 'geo_zombie_lang_v1',
  JOY_MODE: 'geo_zombie_joymode_v1',
  AUDIO: 'geo_zombie_audio_v1',
  GRAPHICS: 'geo_zombie_graphics_v1',
  KEYBINDS: 'geo_zombie_keybinds_v1',
  DEBUG_LOG: 'geo_zombie_debug_log_v1',
  DISABLE_ZOMBIES: 'geo_zombie_disable_zombies_v1',
} as const;
