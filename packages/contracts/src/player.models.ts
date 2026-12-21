import type { GpsMode, RaidSceneType } from './map.models';

export interface InventoryItem {
  uid: string;
  id: string;
  kind: 'melee' | 'throwable' | string;
  nameTh: string;
  nameEn: string;
  icon: string;
  isSupply: boolean;
  typeId?: string;
  color?: number;
  shape?: string;
  sourcePlace?: string;
  sourceCategory?: string;
  collectedAt?: number;
}

export interface PlayerVitals {
  hp: number;
  hunger: number;
  updatedAt: number;
}

export interface RaidedPlaceRecord {
  id: string;
  name: string;
  category: string;
  targetScene: RaidSceneType;
  collectedCount: number;
  lastRaidedAt: number;
}

export interface PlayerStats {
  totalRaidsCompleted: number;
  totalItemsCollected: number;
}

export interface PlayerState {
  version: number;
  inventory: InventoryItem[];
  equippedUid: string;
  prevEquippedUid: string;
  vitals: PlayerVitals;
  raidedPlaces: Record<string, RaidedPlaceRecord>;
  stats: PlayerStats;
  updatedAt: number;
}

export interface ActiveRaidSession {
  id: string;
  name: string;
  category: string;
  labelTh: string;
  labelEn: string;
  emoji: string;
  lat: number | null;
  lng: number | null;
  distance: number;
  height?: number;
  targetScene: RaidSceneType;
  returnUrl: string;
  startedAt?: number;
  lootHintTh?: string;
  lootHintEn?: string;
}

export interface SavedMapPosition {
  lat: number;
  lng: number;
  mode: GpsMode;
  ts: number;
}

export interface UseItemResult {
  ok: boolean;
  reason?: string;
  item?: InventoryItem;
  result?: {
    applied: boolean;
    reason?: string;
    hp: number;
    hunger: number;
    hpDelta: number;
    hungerDelta: number;
  };
  state: PlayerState;
}
