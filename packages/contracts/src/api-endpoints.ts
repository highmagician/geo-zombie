/**
 * Canonical REST API endpoint paths shared between apps/web and apps/api.
 * Prefix these with `environment.apiBaseUrl` (e.g. `/api/v1`).
 */
export const API_ENDPOINTS = {
  player: {
    state: '/player/state',
    vitals: '/player/vitals',
    inventory: '/player/inventory',
    useItem: (uid: string) => `/player/inventory/${encodeURIComponent(uid)}/use`,
    reset: '/player/reset',
    position: '/player/position',
    preferences: '/player/preferences',
  },
  raids: {
    start: '/raids/start',
    active: '/raids/active',
    complete: (raidId: string) => `/raids/${encodeURIComponent(raidId)}/complete`,
    loot: '/raids/loot',
  },
  map: {
    area: '/map/area',
    places: '/map/places',
    presets: '/map/presets',
  },
} as const;
