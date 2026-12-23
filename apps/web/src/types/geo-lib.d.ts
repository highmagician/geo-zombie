declare const THREE: any;

declare module '@geo-lib/index.js' {
  export class GeoRadarEngine {
    constructor(options: Record<string, any>);
    renderer: any;
    osm: any;
    compass: any;
    gps: any;
    controls: any;
    pois: any[];
    lastScannedCoords: { lat: number; lng: number } | null;
    lastMapData: any;
    isScanning: boolean;
    on(event: string, handler: (payload: any) => void): () => void;
    off(event: string, handler: (payload: any) => void): void;
    scan(): Promise<any>;
    start(): void;
    stop(): void;
    dispose(): void;
  }

  export class OsmClient {
    constructor(options?: Record<string, any>);
    fallbackMapProvider: ((lat: number, lng: number, radiusM?: number) => any) | null;
    prefetch(lat: number, lng: number): Promise<any>;
    loadCachedMap(lat: number, lng: number, radiusM?: number): any;
    fetchMap(lat: number, lng: number, radiusM?: number): Promise<any>;
    clearCaches?: () => void;
    cache?: { clear?: () => void };
  }

  export const RaidSessionStore: {
    loadState(): any;
    saveState(state: any): any;
    saveVitals(hp: number, hunger: number): any;
    saveInventory(inventory: any[], equippedUid?: string, prevEquippedUid?: string): any;
    useItemByUid(uid: string): any;
    recordRaidComplete(place: any, collectedInThisRaid: number): any;
    resetState(): any;
    setActiveRaid(place: any, returnUrl?: string): any;
    getActiveRaid(defaultScene?: string): any;
    saveMapPosition(lat: number, lng: number, mode?: string): void;
    loadMapPosition(): { lat: number; lng: number; mode: string; ts: number } | null;
  };

  export function buildRaidablePlaces(
    mapData: any,
    playerLat: number,
    playerLng: number,
    maxRadiusM?: number
  ): any[];

  export function findBuildingAtPoint(x: number, z: number, buildings: any[]): any;
  export function formatDistance(meters: number): string;
  export function getItemUseEffect(item: any): {
    usable: boolean;
    healRestore: number;
    hungerRestore: number;
    effectLabelTh: string;
    effectLabelEn: string;
    actionLabelTh: string;
    actionLabelEn: string;
  };
  export function getInventorySortRank(item: any): number;
  export function createDebugInventoryItem(category: 'med' | 'food' | 'throwable'): any;
  export function getLootProfile(category: string): {
    minCount: number;
    maxCount: number;
    hintTh: string;
    hintEn: string;
    pool?: any[];
  };
  export function generateRaidLootForCategory(category?: string, maxSlots?: number): any[];
  export function getRaidPageUrl(sceneType: string): string;
  export function resolveRaidScene(place: any): 'house' | 'store' | 'office';
  export function latLngToMeters(
    lat: number,
    lng: number,
    originLat: number,
    originLng: number
  ): { x: number; z: number };
  export function advanceVitals(vitals: any, nowMs?: number): {
    hp: number;
    hunger: number;
    updatedAt: number;
  };
}

declare module '@geo-lib/fps-raid-engine.js' {
  export interface FpsRaidLaunchOptions {
    root?: HTMLElement;
    assetBaseUrl?: string;
    sessionStore?: any;
    preferencesStore?: {
      get(key: string): string | null;
      set(key: string, value: string): void;
      remove(key: string): void;
    };
    activeRaid?: any;
    generateLoot?: (category: string, maxSlots: number) => any[];
    onExit?: (returnUrl: string) => void;
    registerServiceWorker?: boolean;
  }

  export interface FpsRaidHandle {
    dispose(): void;
  }

  export function launchFpsRaid(
    createSceneFn: (ctx: any) => any,
    options?: FpsRaidLaunchOptions
  ): FpsRaidHandle;
}

declare module '@geo-lib/scenes/house-scene.js' {
  export function createHouseScene(ctx: any): any;
}

declare module '@geo-lib/scenes/store-scene.js' {
  export function createStoreScene(ctx: any): any;
}

declare module '@geo-lib/scenes/office-scene.js' {
  export function createOfficeScene(ctx: any): any;
}

declare module '@geo-presets' {
  export const WORLD_PRESETS: Record<string, {
    key: string;
    label: string;
    shortLabel: string;
    lat: number;
    lng: number;
    mapData: any;
  }>;
  export function findEmbeddedPresetMap(lat: number, lng: number, maxDistM?: number): any;
}
