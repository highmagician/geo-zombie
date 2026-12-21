import { InjectionToken } from '@angular/core';
import type { RaidSceneType, RaidablePlace } from '../models/map.models';
import type { ActiveRaidSession, PlayerState } from '../models/player.models';

export interface RaidSessionGateway {
  startRaid(place: Partial<RaidablePlace>, returnUrl?: string): Promise<ActiveRaidSession>;
  getActiveRaid(defaultScene?: RaidSceneType): Promise<ActiveRaidSession>;
  completeRaid(
    place: Partial<ActiveRaidSession | RaidablePlace>,
    collectedCount: number
  ): Promise<PlayerState>;
  generateLoot(category: string, maxSlots: number): Promise<any[]>;
}

export const RAID_SESSION_GATEWAY = new InjectionToken<RaidSessionGateway>(
  'RAID_SESSION_GATEWAY'
);
