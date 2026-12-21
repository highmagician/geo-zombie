import { Injectable } from '@angular/core';
import { RaidSessionStore } from '@geo-lib/index.js';
import type { GpsMode } from '../../models/map.models';
import type {
  InventoryItem,
  PlayerState,
  SavedMapPosition,
  UseItemResult,
} from '../../models/player.models';
import type { PlayerStateGateway } from '../../ports/player-state.gateway';

@Injectable()
export class LocalPlayerStateGateway implements PlayerStateGateway {
  async getPlayerState(): Promise<PlayerState> {
    return RaidSessionStore.loadState();
  }

  async savePlayerState(state: PlayerState): Promise<PlayerState> {
    return RaidSessionStore.saveState(state);
  }

  async updateVitals(hp: number, hunger: number): Promise<PlayerState> {
    return RaidSessionStore.saveVitals(hp, hunger);
  }

  async updateInventory(
    inventory: InventoryItem[],
    equippedUid?: string,
    prevEquippedUid?: string
  ): Promise<PlayerState> {
    return RaidSessionStore.saveInventory(inventory, equippedUid, prevEquippedUid);
  }

  async useItem(uid: string): Promise<UseItemResult> {
    return RaidSessionStore.useItemByUid(uid);
  }

  async resetPlayerState(): Promise<PlayerState> {
    return RaidSessionStore.resetState();
  }

  async saveMapPosition(lat: number, lng: number, mode: GpsMode = 'mock'): Promise<void> {
    RaidSessionStore.saveMapPosition(lat, lng, mode);
  }

  async getMapPosition(): Promise<SavedMapPosition | null> {
    const pos = RaidSessionStore.loadMapPosition();
    if (!pos) return null;
    return {
      lat: pos.lat,
      lng: pos.lng,
      mode: pos.mode === 'real' ? 'real' : 'mock',
      ts: pos.ts,
    };
  }
}
