import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  API_ENDPOINTS,
  type MapData,
  type RaidablePlace,
  type WorldPreset,
} from '@geo-zombie/contracts';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type { MapDataGateway } from '../../ports/map-data.gateway';

@Injectable()
export class HttpMapDataGateway implements MapDataGateway {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl.replace(/\/$/, '');
  private readonly cache = new Map<string, MapData>();
  private readonly maxCacheEntries = 12;

  private cacheKey(lat: number, lng: number, radiusM: number): string {
    return `${lat.toFixed(4)}:${lng.toFixed(4)}:${Math.round(radiusM)}`;
  }

  async fetchMap(lat: number, lng: number, radiusM = 210): Promise<MapData> {
    const params = new HttpParams()
      .set('lat', String(lat))
      .set('lng', String(lng))
      .set('radiusM', String(radiusM));
    const data = await firstValueFrom(
      this.http.get<MapData>(`${this.baseUrl}${API_ENDPOINTS.map.area}`, { params })
    );
    const key = this.cacheKey(lat, lng, radiusM);
    this.cache.set(key, data);
    if (this.cache.size > this.maxCacheEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    return data;
  }

  loadCachedMap(lat: number, lng: number, radiusM = 210): MapData | null {
    return this.cache.get(this.cacheKey(lat, lng, radiusM)) ?? null;
  }

  getFallbackMap(lat: number, lng: number, _maxDistM = 320): MapData | null {
    return this.loadCachedMap(lat, lng, 210);
  }

  async prefetch(lat: number, lng: number): Promise<any> {
    try {
      return await this.fetchMap(lat, lng, 210);
    } catch {
      return null;
    }
  }

  getRaidablePlaces(
    mapData: MapData,
    playerLat: number,
    playerLng: number,
    maxRadiusM = 210
  ): Promise<RaidablePlace[]> {
    return firstValueFrom(
      this.http.post<RaidablePlace[]>(`${this.baseUrl}${API_ENDPOINTS.map.places}`, {
        mapData,
        playerLat,
        playerLng,
        maxRadiusM,
      })
    );
  }

  getWorldPresets(): Promise<Record<string, WorldPreset>> {
    return firstValueFrom(
      this.http.get<Record<string, WorldPreset>>(
        `${this.baseUrl}${API_ENDPOINTS.map.presets}`
      )
    );
  }

  async clearCaches(): Promise<void> {
    this.cache.clear();
  }
}
