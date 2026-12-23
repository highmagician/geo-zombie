import { Injectable, computed, inject, signal } from '@angular/core';
import type {
  ActiveRaidSession,
  GpsMode,
  GpsPresetKey,
  InventoryItem,
  PlayerPreferences,
  PlayerState,
  RaidablePlace,
  ResolvedTheme,
  SavedMapPosition,
  ThemeMode,
  UseItemResult,
} from '@geo-zombie/contracts';
import { advanceVitals, createDebugInventoryItem } from '@geo-lib/index.js';
import { PLAYER_STATE_GATEWAY } from '../ports/player-state.gateway';
import { PREFERENCES_GATEWAY } from '../ports/preferences.gateway';
import { RAID_SESSION_GATEWAY } from '../ports/raid-session.gateway';

const DEFAULT_PREFS: PlayerPreferences = {
  themeMode: 'time',
  gpsPresetKey: null,
  lang: 'th',
  joyMode: 'clock',
  audio: null,
  graphics: null,
  keybinds: null,
  debugLogEnabled: false,
  disableZombieSpawn: false,
};

function createEmptyPlayerState(): PlayerState {
  const now = Date.now();
  return {
    version: 2,
    inventory: [],
    equippedUid: 'baton',
    prevEquippedUid: 'hands',
    vitals: { hp: 100, hunger: 100, updatedAt: now },
    raidedPlaces: {},
    stats: { totalRaidsCompleted: 0, totalItemsCollected: 0 },
    updatedAt: now,
  };
}

@Injectable({ providedIn: 'root' })
export class GameStateService {
  private readonly playerGateway = inject(PLAYER_STATE_GATEWAY);
  private readonly raidGateway = inject(RAID_SESSION_GATEWAY);
  private readonly prefsGateway = inject(PREFERENCES_GATEWAY);

  private readonly systemDarkMql =
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  private initialized = false;
  private cachedMapPosition: SavedMapPosition | null = null;
  private cachedActiveRaid: ActiveRaidSession | null = null;

  readonly playerState = signal<PlayerState>(createEmptyPlayerState());
  readonly preferences = signal<PlayerPreferences>(DEFAULT_PREFS);
  readonly activeTheme = signal<ResolvedTheme>(this.resolveTheme('time'));

  readonly vitals = computed(() => this.playerState().vitals);
  readonly inventory = computed(() => this.playerState().inventory);
  readonly carriedCount = computed(
    () => this.playerState().inventory.filter((it) => it.kind === 'throwable').length
  );
  readonly themeMode = computed(() => this.preferences().themeMode);
  readonly gpsPresetKey = computed(() => this.preferences().gpsPresetKey);

  async init(force = false): Promise<void> {
    if (this.initialized && !force) return;
    const [state, prefs, savedPos] = await Promise.all([
      this.playerGateway.getPlayerState(),
      this.prefsGateway.getPreferences(),
      this.playerGateway.getMapPosition(),
    ]);
    this.playerState.set(state);
    this.preferences.set(prefs);
    this.cachedMapPosition = savedPos;
    this.activeTheme.set(this.resolveTheme(prefs.themeMode));
    this.initialized = true;
  }

  getSnapshot(): PlayerState {
    return this.playerState();
  }

  getCachedMapPosition(): SavedMapPosition | null {
    return this.cachedMapPosition;
  }

  getCachedActiveRaid(): ActiveRaidSession | null {
    return this.cachedActiveRaid;
  }

  setCachedActiveRaid(session: ActiveRaidSession | null): void {
    this.cachedActiveRaid = session;
  }

  async refreshState(): Promise<PlayerState> {
    const state = await this.playerGateway.getPlayerState();
    this.playerState.set(state);
    return state;
  }

  refreshVitalsLocal(force = false): PlayerState {
    const current = this.playerState();
    const advanced = advanceVitals(current.vitals, Date.now());
    if (
      !force &&
      Math.round(advanced.hp) === Math.round(current.vitals.hp) &&
      Math.round(advanced.hunger) === Math.round(current.vitals.hunger)
    ) {
      return current;
    }
    const next: PlayerState = {
      ...current,
      vitals: advanced,
    };
    this.playerState.set(next);
    return next;
  }

  async updateLocalStateSnapshot(next: PlayerState): Promise<void> {
    this.playerState.set(next);
  }

  async useItem(uid: string): Promise<UseItemResult> {
    const res = await this.playerGateway.useItem(uid);
    this.playerState.set(res.state);
    return res;
  }

  async resetState(): Promise<PlayerState> {
    const next = await this.playerGateway.resetPlayerState();
    this.cachedActiveRaid = null;
    this.playerState.set(next);
    return next;
  }

  async setDebugVitals(hp: number, hunger: number): Promise<PlayerState> {
    const next = this.optimisticUpdateVitals(hp, hunger);
    const saved = await this.playerGateway.updateVitals(next.vitals.hp, next.vitals.hunger);
    this.playerState.set(saved);
    return saved;
  }

  async addDebugItem(category: 'med' | 'food' | 'throwable'): Promise<InventoryItem> {
    const item = createDebugInventoryItem(category) as InventoryItem;
    const cur = this.playerState();
    const nextInv = [...cur.inventory, item];
    this.optimisticUpdateInventory(nextInv, cur.equippedUid, cur.prevEquippedUid);
    const saved = await this.playerGateway.updateInventory(
      nextInv,
      cur.equippedUid,
      cur.prevEquippedUid
    );
    this.playerState.set(saved);
    return item;
  }

  async dropItem(uid: string): Promise<InventoryItem | null> {
    const cur = this.playerState();
    const idx = cur.inventory.findIndex((it) => it.uid === uid && it.kind === 'throwable');
    if (idx === -1) return null;
    const removed = cur.inventory[idx];
    const nextInv = cur.inventory.filter((_, i) => i !== idx);
    const nextEquipped = cur.equippedUid === uid ? 'hands' : cur.equippedUid;
    const nextPrev = cur.prevEquippedUid === uid ? 'hands' : cur.prevEquippedUid;
    this.optimisticUpdateInventory(nextInv, nextEquipped, nextPrev);
    const saved = await this.playerGateway.updateInventory(nextInv, nextEquipped, nextPrev);
    this.playerState.set(saved);
    return removed;
  }

  async resetAllData(): Promise<void> {
    await Promise.all([this.resetState(), this.resetPreferences()]);
  }

  async saveMapPosition(lat: number, lng: number, mode: GpsMode = 'mock'): Promise<void> {
    this.cachedMapPosition = { lat, lng, mode, ts: Date.now() };
    await this.playerGateway.saveMapPosition(lat, lng, mode);
  }

  async getMapPosition(): Promise<SavedMapPosition | null> {
    const pos = await this.playerGateway.getMapPosition();
    this.cachedMapPosition = pos;
    return pos;
  }

  async startRaid(
    place: Partial<RaidablePlace>,
    returnUrl = '#/map'
  ): Promise<ActiveRaidSession> {
    const session = await this.raidGateway.startRaid(place, returnUrl);
    this.cachedActiveRaid = session;
    return session;
  }

  async setThemeMode(mode: ThemeMode, persist = true): Promise<ResolvedTheme> {
    const resolved = this.resolveTheme(mode);
    this.preferences.update((prev) => ({ ...prev, themeMode: mode }));
    this.activeTheme.set(resolved);
    if (persist) {
      const saved = await this.prefsGateway.patchPreferences({ themeMode: mode });
      this.preferences.set(saved);
    }
    return resolved;
  }

  refreshResolvedTheme(): ResolvedTheme {
    const resolved = this.resolveTheme(this.preferences().themeMode);
    this.activeTheme.set(resolved);
    return resolved;
  }

  async setGpsPreset(key: GpsPresetKey): Promise<void> {
    this.preferences.update((prev) => ({ ...prev, gpsPresetKey: key }));
    const saved = await this.prefsGateway.patchPreferences({ gpsPresetKey: key });
    this.preferences.set(saved);
  }

  async refreshPreferences(): Promise<PlayerPreferences> {
    const prefs = await this.prefsGateway.getPreferences();
    this.preferences.set(prefs);
    this.activeTheme.set(this.resolveTheme(prefs.themeMode));
    return prefs;
  }

  async patchPreferences(patch: Partial<PlayerPreferences>): Promise<PlayerPreferences> {
    this.preferences.update((prev) => ({ ...prev, ...patch }));
    if (patch.themeMode !== undefined) {
      this.activeTheme.set(this.resolveTheme(patch.themeMode));
    }
    const saved = await this.prefsGateway.patchPreferences(patch);
    this.preferences.set(saved);
    return saved;
  }

  async resetPreferences(): Promise<PlayerPreferences> {
    const saved = await this.prefsGateway.resetPreferences();
    this.preferences.set(saved);
    this.activeTheme.set(this.resolveTheme(saved.themeMode));
    return saved;
  }

  optimisticUpdateVitals(hp: number, hunger: number): PlayerState {
    const current = this.playerState();
    const next: PlayerState = {
      ...current,
      vitals: {
        hp: Math.max(0, Math.min(100, Number.isFinite(hp) ? hp : current.vitals.hp)),
        hunger: Math.max(
          0,
          Math.min(100, Number.isFinite(hunger) ? hunger : current.vitals.hunger)
        ),
        updatedAt: Date.now(),
      },
      updatedAt: Date.now(),
    };
    this.playerState.set(next);
    return next;
  }

  optimisticUpdateInventory(
    inventory: InventoryItem[],
    equippedUid?: string,
    prevEquippedUid?: string
  ): PlayerState {
    const current = this.playerState();
    const next: PlayerState = {
      ...current,
      inventory: inventory.map((it) => ({ ...it })),
      equippedUid: equippedUid || current.equippedUid,
      prevEquippedUid: prevEquippedUid || current.prevEquippedUid,
      updatedAt: Date.now(),
    };
    this.playerState.set(next);
    return next;
  }

  resolveTheme(mode: ThemeMode): ResolvedTheme {
    if (mode === 'light' || mode === 'dark') return mode;
    if (mode === 'system') {
      return this.systemDarkMql && this.systemDarkMql.matches ? 'dark' : 'light';
    }
    const hour = new Date().getHours();
    return hour >= 6 && hour < 18 ? 'light' : 'dark';
  }
}
