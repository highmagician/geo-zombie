import { Injectable, inject } from '@angular/core';
import type {
  ActiveRaidSession,
  GpsMode,
  InventoryItem,
  PlayerState,
  RaidSceneType,
  RaidablePlace,
} from '@geo-zombie/contracts';
import { MAP_DATA_GATEWAY } from '../ports/map-data.gateway';
import { PLAYER_STATE_GATEWAY } from '../ports/player-state.gateway';
import { PREFERENCES_GATEWAY } from '../ports/preferences.gateway';
import { RAID_SESSION_GATEWAY } from '../ports/raid-session.gateway';
import { GameStateService } from './game-state.service';

/**
 * Bridges Angular's async Gateway/Repository layer into the synchronous/callback
 * APIs expected by the shared Three.js engines (`GeoRadarEngine` and `launchFpsRaid`).
 *
 * All reads during the 60 FPS loop come from the in-memory snapshot managed by
 * GameStateService / PreferencesGateway, while mutations write through asynchronously
 * to whichever gateway implementation is active ('local' or 'http').
 */
@Injectable({ providedIn: 'root' })
export class RaidEngineBridgeService {
  private readonly mapGateway = inject(MAP_DATA_GATEWAY);
  private readonly playerGateway = inject(PLAYER_STATE_GATEWAY);
  private readonly raidGateway = inject(RAID_SESSION_GATEWAY);
  private readonly prefsGateway = inject(PREFERENCES_GATEWAY);
  private readonly gameState = inject(GameStateService);

  /**
   * Duck-typed OsmClient adapter injected into `new GeoRadarEngine({ osmClient })`.
   */
  createOsmClientAdapter() {
    const gateway = this.mapGateway;
    return {
      fallbackMapProvider: (lat: number, lng: number, radiusM?: number) =>
        gateway.getFallbackMap(lat, lng, radiusM ?? 320),
      prefetch: (lat: number, lng: number) => gateway.prefetch(lat, lng),
      loadCachedMap: (lat: number, lng: number, radiusM = 210) =>
        gateway.loadCachedMap(lat, lng, radiusM),
      fetchMap: (lat: number, lng: number, radiusM = 210) =>
        gateway.fetchMap(lat, lng, radiusM),
      clearCaches: () => gateway.clearCaches(),
    };
  }

  /**
   * Synchronous in-memory + async write-through adapter matching `RaidSessionStore`
   * for `launchFpsRaid(sceneFactory, { sessionStore })`.
   */
  createRaidSessionStoreAdapter() {
    const gameState = this.gameState;
    const playerGateway = this.playerGateway;
    const raidGateway = this.raidGateway;

    return {
      loadState: (): PlayerState => gameState.getSnapshot(),

      saveState: (state: PlayerState): PlayerState => {
        void gameState.updateLocalStateSnapshot(state);
        void playerGateway.savePlayerState(state).then((saved) => {
          void gameState.updateLocalStateSnapshot(saved);
        });
        return state;
      },

      saveVitals: (hp: number, hunger: number): PlayerState => {
        const next = gameState.optimisticUpdateVitals(hp, hunger);
        void playerGateway.updateVitals(next.vitals.hp, next.vitals.hunger).then((saved) => {
          void gameState.updateLocalStateSnapshot(saved);
        });
        return next;
      },

      saveInventory: (
        inventory: InventoryItem[],
        equippedUid?: string,
        prevEquippedUid?: string
      ): PlayerState => {
        const next = gameState.optimisticUpdateInventory(
          inventory,
          equippedUid,
          prevEquippedUid
        );
        void playerGateway
          .updateInventory(next.inventory, next.equippedUid, next.prevEquippedUid)
          .then((saved) => {
            void gameState.updateLocalStateSnapshot(saved);
          });
        return next;
      },

      recordRaidComplete: (
        place: Partial<ActiveRaidSession | RaidablePlace>,
        collectedCount: number
      ): PlayerState => {
        const current = gameState.getSnapshot();
        const nextRaided = { ...current.raidedPlaces };
        if (place.id) {
          nextRaided[place.id] = {
            id: place.id,
            name: place.name || 'สถานที่',
            category: place.category || 'other',
            targetScene: (place.targetScene || 'store') as RaidSceneType,
            collectedCount: Number(collectedCount) || 0,
            lastRaidedAt: Date.now(),
          };
        }
        const optimistic: PlayerState = {
          ...current,
          raidedPlaces: nextRaided,
          stats: {
            totalRaidsCompleted: (current.stats.totalRaidsCompleted || 0) + 1,
            totalItemsCollected:
              (current.stats.totalItemsCollected || 0) + (Number(collectedCount) || 0),
          },
          updatedAt: Date.now(),
        };
        void gameState.updateLocalStateSnapshot(optimistic);
        void raidGateway.completeRaid(place, collectedCount).then((saved) => {
          void gameState.updateLocalStateSnapshot(saved);
        });
        return optimistic;
      },

      getActiveRaid: (defaultScene: RaidSceneType = 'store') => {
        return gameState.getCachedActiveRaid() || {
          id: `direct_${defaultScene}`,
          name: defaultScene === 'house' ? 'บ้านเดี่ยว 2 ชั้น' : 'ร้านสะดวกซื้อร้าง',
          category: defaultScene === 'house' ? 'residential' : 'convenience',
          labelTh: defaultScene === 'house' ? 'บ้านพักอาศัย' : 'ร้านสะดวกซื้อ',
          labelEn: defaultScene === 'house' ? 'Residential House' : 'Convenience Store',
          emoji: defaultScene === 'house' ? '🏠' : '🏪',
          lat: null,
          lng: null,
          distance: 0,
          targetScene: defaultScene,
          returnUrl: '#/map',
        };
      },

      setActiveRaid: (place: Partial<RaidablePlace>, returnUrl = '#/map') => {
        void raidGateway.startRaid(place, returnUrl).then((session) => {
          gameState.setCachedActiveRaid(session);
        });
        return gameState.getCachedActiveRaid();
      },

      saveMapPosition: (lat: number, lng: number, mode: GpsMode = 'mock') => {
        void gameState.saveMapPosition(lat, lng, mode);
      },

      loadMapPosition: () => gameState.getCachedMapPosition(),

      resetState: () => {
        void gameState.resetState();
      },
    };
  }

  /**
   * Synchronous adapter for `launchFpsRaid(..., { preferencesStore })`.
   */
  createPreferencesAdapter() {
    const gateway = this.prefsGateway;
    return {
      get: (key: string) => gateway.getRawSetting(key),
      set: (key: string, value: string) => gateway.setRawSetting(key, value),
      remove: (key: string) => gateway.removeRawSetting(key),
    };
  }
}
