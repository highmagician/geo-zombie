import { InjectionToken } from '@angular/core';
import type { GpsMode } from '../models/map.models';
import type {
  InventoryItem,
  PlayerState,
  SavedMapPosition,
  UseItemResult,
} from '../models/player.models';

export interface PlayerStateGateway {
  getPlayerState(): Promise<PlayerState>;
  savePlayerState(state: PlayerState): Promise<PlayerState>;
  updateVitals(hp: number, hunger: number): Promise<PlayerState>;
  updateInventory(
    inventory: InventoryItem[],
    equippedUid?: string,
    prevEquippedUid?: string
  ): Promise<PlayerState>;
  useItem(uid: string): Promise<UseItemResult>;
  resetPlayerState(): Promise<PlayerState>;
  saveMapPosition(lat: number, lng: number, mode?: GpsMode): Promise<void>;
  getMapPosition(): Promise<SavedMapPosition | null>;
}

export const PLAYER_STATE_GATEWAY = new InjectionToken<PlayerStateGateway>(
  'PLAYER_STATE_GATEWAY'
);
