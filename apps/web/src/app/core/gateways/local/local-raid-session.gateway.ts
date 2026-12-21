import { Injectable } from '@angular/core';
import {
  RaidSessionStore,
  generateRaidLootForCategory,
} from '@geo-lib/index.js';
import type { RaidSceneType, RaidablePlace } from '../../models/map.models';
import type { ActiveRaidSession, PlayerState } from '../../models/player.models';
import type { RaidSessionGateway } from '../../ports/raid-session.gateway';

@Injectable()
export class LocalRaidSessionGateway implements RaidSessionGateway {
  async startRaid(
    place: Partial<RaidablePlace>,
    returnUrl = '#/map'
  ): Promise<ActiveRaidSession> {
    return RaidSessionStore.setActiveRaid(place, returnUrl);
  }

  async getActiveRaid(defaultScene: RaidSceneType = 'store'): Promise<ActiveRaidSession> {
    return RaidSessionStore.getActiveRaid(defaultScene);
  }

  async completeRaid(
    place: Partial<ActiveRaidSession | RaidablePlace>,
    collectedCount: number
  ): Promise<PlayerState> {
    return RaidSessionStore.recordRaidComplete(place, collectedCount);
  }

  async generateLoot(category = 'other', maxSlots = 10): Promise<any[]> {
    return generateRaidLootForCategory(category, maxSlots);
  }
}
