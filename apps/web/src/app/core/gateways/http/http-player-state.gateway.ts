import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  API_ENDPOINTS,
  type GpsMode,
  type InventoryItem,
  type PlayerState,
  type SavedMapPosition,
  type UseItemResult,
} from '@geo-zombie/contracts';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import type { PlayerStateGateway } from '../../ports/player-state.gateway';

@Injectable()
export class HttpPlayerStateGateway implements PlayerStateGateway {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl.replace(/\/$/, '');

  getPlayerState(): Promise<PlayerState> {
    return firstValueFrom(
      this.http.get<PlayerState>(`${this.baseUrl}${API_ENDPOINTS.player.state}`)
    );
  }

  savePlayerState(state: PlayerState): Promise<PlayerState> {
    return firstValueFrom(
      this.http.put<PlayerState>(`${this.baseUrl}${API_ENDPOINTS.player.state}`, state)
    );
  }

  updateVitals(hp: number, hunger: number): Promise<PlayerState> {
    return firstValueFrom(
      this.http.patch<PlayerState>(`${this.baseUrl}${API_ENDPOINTS.player.vitals}`, {
        hp,
        hunger,
      })
    );
  }

  updateInventory(
    inventory: InventoryItem[],
    equippedUid?: string,
    prevEquippedUid?: string
  ): Promise<PlayerState> {
    return firstValueFrom(
      this.http.put<PlayerState>(`${this.baseUrl}${API_ENDPOINTS.player.inventory}`, {
        inventory,
        equippedUid,
        prevEquippedUid,
      })
    );
  }

  useItem(uid: string): Promise<UseItemResult> {
    return firstValueFrom(
      this.http.post<UseItemResult>(
        `${this.baseUrl}${API_ENDPOINTS.player.useItem(uid)}`,
        {}
      )
    );
  }

  resetPlayerState(): Promise<PlayerState> {
    return firstValueFrom(
      this.http.post<PlayerState>(`${this.baseUrl}${API_ENDPOINTS.player.reset}`, {})
    );
  }

  async saveMapPosition(lat: number, lng: number, mode: GpsMode = 'mock'): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${this.baseUrl}${API_ENDPOINTS.player.position}`, {
        lat,
        lng,
        mode,
      })
    );
  }

  async getMapPosition(): Promise<SavedMapPosition | null> {
    try {
      return await firstValueFrom(
        this.http.get<SavedMapPosition | null>(
          `${this.baseUrl}${API_ENDPOINTS.player.position}`
        )
      );
    } catch {
      return null;
    }
  }
}
