import { type EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { environment } from '../../../environments/environment';
import { HttpMapDataGateway } from '../gateways/http/http-map-data.gateway';
import { HttpPlayerStateGateway } from '../gateways/http/http-player-state.gateway';
import { HttpPreferencesGateway } from '../gateways/http/http-preferences.gateway';
import { HttpRaidSessionGateway } from '../gateways/http/http-raid-session.gateway';
import { LocalMapDataGateway } from '../gateways/local/local-map-data.gateway';
import { LocalPlayerStateGateway } from '../gateways/local/local-player-state.gateway';
import { LocalPreferencesGateway } from '../gateways/local/local-preferences.gateway';
import { LocalRaidSessionGateway } from '../gateways/local/local-raid-session.gateway';
import { MAP_DATA_GATEWAY } from '../ports/map-data.gateway';
import { PLAYER_STATE_GATEWAY } from '../ports/player-state.gateway';
import { PREFERENCES_GATEWAY } from '../ports/preferences.gateway';
import { RAID_SESSION_GATEWAY } from '../ports/raid-session.gateway';

export type DataSourceMode = 'local' | 'http';

export interface GameGatewayOverrides {
  playerState?: DataSourceMode;
  raidSession?: DataSourceMode;
  mapData?: DataSourceMode;
  preferences?: DataSourceMode;
}

/**
 * Wires all 4 data gateways to either local (localStorage + OpenFreeMap client-side)
 * or HTTP backend implementations. Supports a global mode or per-gateway overrides
 * for gradual backend migration.
 */
export function provideGameGateways(
  mode: DataSourceMode = environment.dataSource,
  overrides: GameGatewayOverrides = {}
): EnvironmentProviders {
  const playerMode = overrides.playerState ?? mode;
  const raidMode = overrides.raidSession ?? mode;
  const mapMode = overrides.mapData ?? mode;
  const prefMode = overrides.preferences ?? mode;

  return makeEnvironmentProviders([
    {
      provide: PLAYER_STATE_GATEWAY,
      useClass: playerMode === 'http' ? HttpPlayerStateGateway : LocalPlayerStateGateway,
    },
    {
      provide: RAID_SESSION_GATEWAY,
      useClass: raidMode === 'http' ? HttpRaidSessionGateway : LocalRaidSessionGateway,
    },
    {
      provide: MAP_DATA_GATEWAY,
      useClass: mapMode === 'http' ? HttpMapDataGateway : LocalMapDataGateway,
    },
    {
      provide: PREFERENCES_GATEWAY,
      useClass: prefMode === 'http' ? HttpPreferencesGateway : LocalPreferencesGateway,
    },
  ]);
}
