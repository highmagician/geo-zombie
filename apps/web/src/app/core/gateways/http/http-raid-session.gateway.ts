import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  API_ENDPOINTS,
  type ActiveRaidSession,
  type PlayerState,
  type RaidSceneType,
  type RaidablePlace,
} from '@geo-zombie/contracts';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type { RaidSessionGateway } from '../../ports/raid-session.gateway';

@Injectable()
export class HttpRaidSessionGateway implements RaidSessionGateway {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl.replace(/\/$/, '');

  startRaid(
    place: Partial<RaidablePlace>,
    returnUrl = '#/map'
  ): Promise<ActiveRaidSession> {
    return firstValueFrom(
      this.http.post<ActiveRaidSession>(`${this.baseUrl}${API_ENDPOINTS.raids.start}`, {
        place,
        returnUrl,
      })
    );
  }

  getActiveRaid(defaultScene: RaidSceneType = 'store'): Promise<ActiveRaidSession> {
    const params = new HttpParams().set('defaultScene', defaultScene);
    return firstValueFrom(
      this.http.get<ActiveRaidSession>(`${this.baseUrl}${API_ENDPOINTS.raids.active}`, {
        params,
      })
    );
  }

  completeRaid(
    place: Partial<ActiveRaidSession | RaidablePlace>,
    collectedCount: number
  ): Promise<PlayerState> {
    return firstValueFrom(
      this.http.post<PlayerState>(
        `${this.baseUrl}${API_ENDPOINTS.raids.complete(place.id || 'unknown')}`,
        { place, collectedCount }
      )
    );
  }

  generateLoot(category = 'other', maxSlots = 10): Promise<any[]> {
    const params = new HttpParams()
      .set('category', category)
      .set('maxSlots', String(maxSlots));
    return firstValueFrom(
      this.http.get<any[]>(`${this.baseUrl}${API_ENDPOINTS.raids.loot}`, { params })
    );
  }
}
