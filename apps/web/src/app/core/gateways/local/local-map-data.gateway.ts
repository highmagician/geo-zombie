import { Injectable } from '@angular/core';
import { OsmClient, buildRaidablePlaces } from '@geo-lib/index.js';
import type { MapData, RaidablePlace, WorldPreset } from '../../models/map.models';
import type { MapDataGateway } from '../../ports/map-data.gateway';

interface PresetModule {
  WORLD_PRESETS: Record<string, WorldPreset>;
  findEmbeddedPresetMap: (lat: number, lng: number, maxDistM?: number) => MapData | null;
}

const PRESET_META: Record<string, WorldPreset> = {
  city: {
    key: 'city',
    label: '🏙️ กลางเมือง: สามย่าน (ห้าง·ออฟฟิศ·รพ.)',
    shortLabel: '🏙️ สามย่าน',
    lat: 13.7337,
    lng: 100.5285,
    mapData: null as any,
  },
  village: {
    key: 'village',
    label: '🏡 หมู่บ้านยุโรป: Grindelwald, Switzerland',
    shortLabel: '🏡 ยุโรป',
    lat: 46.6242,
    lng: 8.0413,
    mapData: null as any,
  },
  suburb: {
    key: 'suburb',
    label: '🏘️ ชานเมืองแอฟริกา: Swakopmund, Namibia',
    shortLabel: '🏘️ แอฟริกา',
    lat: -22.6783,
    lng: 14.5283,
    mapData: null as any,
  },
};

@Injectable()
export class LocalMapDataGateway implements MapDataGateway {
  private loadedPresets: PresetModule | null = null;
  private presetsPromise: Promise<PresetModule | null> | null = null;

  private readonly osm = new OsmClient({
    radiusM: 210,
    fallbackMapProvider: (lat: number, lng: number) =>
      this.loadedPresets?.findEmbeddedPresetMap(lat, lng, 320) ?? null,
  });

  private preloadPresets(): Promise<PresetModule | null> {
    if (this.loadedPresets) return Promise.resolve(this.loadedPresets);
    if (!this.presetsPromise) {
      this.presetsPromise = import('@geo-presets')
        .then((mod) => {
          this.loadedPresets = mod as PresetModule;
          return this.loadedPresets;
        })
        .catch(() => null);
    }
    return this.presetsPromise;
  }

  async fetchMap(lat: number, lng: number, radiusM = 210): Promise<MapData> {
    const data = await this.osm.fetchMap(lat, lng, radiusM);
    if (data?.source === 'MISTY VOID') {
      const mod = await this.preloadPresets();
      const fallback = mod?.findEmbeddedPresetMap(lat, lng, 320);
      if (fallback) return fallback;
    }
    return data;
  }

  loadCachedMap(lat: number, lng: number, radiusM = 210): MapData | null {
    return this.osm.loadCachedMap(lat, lng, radiusM);
  }

  getFallbackMap(lat: number, lng: number, maxDistM = 320): MapData | null {
    return this.loadedPresets?.findEmbeddedPresetMap(lat, lng, maxDistM) ?? null;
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
    void this.preloadPresets();
    return PRESET_META;
  }

  async clearCaches(): Promise<void> {
    if (typeof this.osm.clearCaches === 'function') {
      this.osm.clearCaches();
    } else if (this.osm.cache?.clear) {
      this.osm.cache.clear();
    }
  }
}
