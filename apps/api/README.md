# Geo-Zombie Backend API (`apps/api`)

Placeholder workspace for the upcoming Geo-Zombie backend service inside this monorepo.

## Monorepo Layout

- `apps/web/` — Angular 22 frontend (Map & FPS Raid pages)
- `apps/api/` — Backend REST API service (to be implemented here)
- `packages/contracts/` — Shared TypeScript DTOs, domain models, and REST endpoint paths (`@geo-zombie/contracts`)
- `lib/` — Shared zero-dependency ES-Module game/map/FPS engine (used by both `apps/web` and `test/`)
- `test/` — Standalone prototype/test HTML pages (preserved as-is and still openable directly)
- `play/` — Production static build output of `apps/web` for GitHub Pages (`npm run build:pages`)

## Sharing Contracts

When implementing the backend (e.g. NestJS, Express, Fastify, or Hono), import shared types and route paths directly from `@geo-zombie/contracts`:

```ts
import {
  API_ENDPOINTS,
  type PlayerState,
  type ActiveRaidSession,
  type MapData,
  type PlayerPreferences,
} from '@geo-zombie/contracts';
```

## Required REST Resource Groups

1. **Player** (`/api/v1/player/*`): `state`, `vitals`, `inventory`, `inventory/:uid/use`, `reset`, `position`
2. **Raids** (`/api/v1/raids/*`): `start`, `active`, `:id/complete`, `loot`
3. **Map** (`/api/v1/map/*`): `area`, `places`, `presets`
4. **Preferences** (`/api/v1/player/preferences`)

See [`../../BACKEND_INTEGRATION.md`](../../BACKEND_INTEGRATION.md) for the full contract table and how to switch `apps/web` from `'local'` to `'http'`.
