import { InjectionToken } from '@angular/core';
import type { MapData, RaidablePlace, WorldPreset } from '../models/map.models';

export interface MapDataGateway {
  fetchMap(lat: number, lng: number, radiusM?: number): Promise<MapData>;
  loadCachedMap(lat: number, lng: number, radiusM?: number): MapData | null;
  getFallbackMap(lat: number, lng: number, maxDistM?: number): MapData | null;
  prefetch(lat: number, lng: number): Promise<any>;
  getRaidablePlaces(
    mapData: MapData,
    playerLat: number,
    playerLng: number,
    maxRadiusM?: number
  ): Promise<RaidablePlace[]>;
  getWorldPresets(): Promise<Record<string, WorldPreset>>;
  clearCaches(): Promise<void>;
}

export const MAP_DATA_GATEWAY = new InjectionToken<MapDataGateway>('MAP_DATA_GATEWAY');
