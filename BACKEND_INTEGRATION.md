# Geo-Zombie Backend Integration Guide

This repository is organized as an **npm workspaces monorepo** so the Angular frontend, future backend API, shared TypeScript contracts, core JS game engine, and legacy `test/` pages coexist cleanly.

## Monorepo Structure

```text
geo-zombie/
├── package.json                  # npm workspaces root (dev:web, build:web, build:pages, test:web)
├── index.html                    # Landing page -> ./play/index.html (Angular) + all ./test/*.html links
├── apps/
│   ├── web/                      # Angular 22 frontend (Map & FPS Raid SPA)
│   │   ├── scripts/sync-assets.mjs
│   │   └── src/
│   │       ├── environments/     # dataSource: 'local' | 'http', apiBaseUrl
│   │       └── app/
│   │           ├── core/
│   │           │   ├── models/   # Re-exports @geo-zombie/contracts
│   │           │   ├── ports/    # InjectionTokens & Gateway interfaces
│   │           │   ├── gateways/
│   │           │   │   ├── local/  # localStorage + OpenFreeMap client-side
│   │           │   │   └── http/   # REST API implementations (HttpClient)
│   │           │   ├── providers/  # provideGameGateways(mode, overrides)
│   │           │   └── services/   # GameStateService & RaidEngineBridgeService
│   │           └── features/
│   │               ├── map/      # MapPageComponent (ported from test/raid-map.html)
│   │               └── raid/     # RaidPageComponent (wraps launchFpsRaid with dispose())
│   └── api/                      # Backend API workspace placeholder
├── packages/
│   └── contracts/                # @geo-zombie/contracts (DTOs & API_ENDPOINTS)
├── lib/                          # Shared zero-dependency ES-Module engine (Three.js + OSM + GPS + FPS)
├── test/                         # Standalone prototype/test pages (preserved & working)
└── play/                         # Production static build output of apps/web for GitHub Pages
```

## Switching Frontend from Local to Backend API

Open [`apps/web/src/environments/environment.ts`](apps/web/src/environments/environment.ts):

```ts
export const environment: AppEnvironment = {
  production: true,
  dataSource: 'http', // <- change from 'local' to 'http'
  apiBaseUrl: 'https://api.example.com/api/v1',
  homeUrl: '../index.html',
};
```

For **gradual migration**, pass per-gateway overrides in [`apps/web/src/app/app.config.ts`](apps/web/src/app/app.config.ts):

```ts
provideGameGateways('local', {
  playerState: 'http',
  raidSession: 'http',
  // mapData: 'http',
  // preferences: 'http',
})
```

## The 4 Gateways & REST API Contract

All route paths are exported from `API_ENDPOINTS` in `@geo-zombie/contracts`.

### 1. `PlayerStateGateway` (`PLAYER_STATE_GATEWAY`)

| Method | Endpoint | Body / Query | Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/player/state` | — | `PlayerState` |
| `PUT` | `/player/state` | `PlayerState` | `PlayerState` |
| `PATCH` | `/player/vitals` | `{ hp: number, hunger: number }` | `PlayerState` |
| `PUT` | `/player/inventory` | `{ inventory, equippedUid?, prevEquippedUid? }` | `PlayerState` |
| `POST` | `/player/inventory/:uid/use` | `{}` | `UseItemResult` |
| `POST` | `/player/reset` | `{}` | `PlayerState` |
| `PUT` | `/player/position` | `{ lat, lng, mode }` | `void` |
| `GET` | `/player/position` | — | `SavedMapPosition \| null` |

### 2. `RaidSessionGateway` (`RAID_SESSION_GATEWAY`)

| Method | Endpoint | Body / Query | Response |
| :--- | :--- | :--- | :--- |
| `POST` | `/raids/start` | `{ place: Partial<RaidablePlace>, returnUrl }` | `ActiveRaidSession` |
| `GET` | `/raids/active` | `?defaultScene=house\|store\|office` | `ActiveRaidSession` |
| `POST` | `/raids/:raidId/complete` | `{ place, collectedCount }` | `PlayerState` |
| `GET` | `/raids/loot` | `?category=...&maxSlots=10` | `InventoryItem[]` |

### 3. `MapDataGateway` (`MAP_DATA_GATEWAY`)

| Method | Endpoint | Body / Query | Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/map/area` | `?lat=...&lng=...&radiusM=210` | `MapData` |
| `POST` | `/map/places` | `{ mapData, playerLat, playerLng, maxRadiusM }` | `RaidablePlace[]` |
| `GET` | `/map/presets` | — | `Record<string, WorldPreset>` |

### 4. `PreferencesGateway` (`PREFERENCES_GATEWAY`)

| Method | Endpoint | Body / Query | Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/player/preferences` | — | `PlayerPreferences` |
| `PATCH` | `/player/preferences` | `Partial<PlayerPreferences>` | `PlayerPreferences` |
| `DELETE` | `/player/preferences` | — | `PlayerPreferences` |

> **Performance note for 60 FPS Raid Loop:** `RaidEngineBridgeService` reads from synchronous in-memory snapshots (`GameStateService` and `HttpPreferencesGateway.snapshot`) during animation frames and writes mutations through asynchronously so backend latency never drops FPS.

## Shared `lib/` Backwards Compatibility

Both `apps/web` and `test/*.html` share `lib/` directly:
- `GeoRadarEngine` accepts optional `options.osmClient` (falls back to `new OsmClient(...)`).
- `launchFpsRaid(createSceneFn, options?)` accepts optional `root`, `assetBaseUrl`, `sessionStore`, `preferencesStore`, `activeRaid`, `generateLoot`, `onExit`, `registerServiceWorker`, and returns `{ dispose() }`.
- All standalone `test/*.html` pages call `launchFpsRaid(sceneFactory)` with zero options and work unchanged.
