import { Injectable } from '@angular/core';
import { OsmClient, buildRaidablePlaces } from '@geo-lib/index.js';
import { WORLD_PRESETS, findEmbeddedPresetMap } from '@geo-presets';
import type { MapData, RaidablePlace, WorldPreset } from '../../models/map.models';
import type { MapDataGateway } from '../../ports/map-data.gateway';

@Injectable()
export class LocalMapDataGateway implements MapDataGateway {
  private readonly osm = new OsmClient({
    radiusM: 210,
    fallbackMapProvider: (lat: number, lng: number) =>
      findEmbeddedPresetMap(lat, lng, 320),
  });

  async fetchMap(lat: number, lng: number, radiusM = 210): Promise<MapData> {
    return this.osm.fetchMap(lat, lng, radiusM);
  }

  loadCachedMap(lat: number, lng: number, radiusM = 210): MapData | null {
    return this.osm.loadCachedMap(lat, lng, radiusM);
  }

  getFallbackMap(lat: number, lng: number, maxDistM = 320): MapData | null {
    return findEmbeddedPresetMap(lat, lng, maxDistM);
  }

  async prefetch(lat: number, lng: number): Promise<any> {
    return this.osm.prefetch(lat, lng);
  }

  async getRaidablePlaces(
    mapData: MapData,
    playerLat: number,
    playerLng: number,
    maxRadiusM = 210
  ): Promise<RaidablePlace[]> {
    return buildRaidablePlaces(mapData, playerLat, playerLng, maxRadiusM);
  }

  async getWorldPresets(): Promise<Record<string, WorldPreset>> {
    return WORLD_PRESETS as Record<string, WorldPreset>;
  }

  async clearCaches(): Promise<void> {
    if (typeof this.osm.clearCaches === 'function') {
      this.osm.clearCaches();
    } else if (this.osm.cache?.clear) {
      this.osm.cache.clear();
    }
  }
}
