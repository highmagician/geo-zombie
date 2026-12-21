export interface LatLng {
  lat: number;
  lng: number;
}

export type GpsMode = 'real' | 'mock';
export type GpsPresetKey = 'real' | 'city' | 'village' | 'suburb';

export interface GpsPosition extends LatLng {
  accuracy?: number;
  source?: string;
  isInitial?: boolean;
  restoredFromSnapshot?: boolean;
  ts?: number;
}

export interface MapBuilding {
  id: string;
  height: number;
  tags: Record<string, any>;
  footprint: Array<{ x: number; z: number }>;
}

export interface MapRoad {
  id?: string;
  name?: string;
  tags?: Record<string, any>;
  points: Array<{ x: number; z: number }>;
}

export interface MapWaterway {
  id?: string;
  tags?: Record<string, any>;
  points?: Array<{ x: number; z: number }>;
  footprint?: Array<{ x: number; z: number }>;
}

export interface MapPoi {
  id: string;
  name?: string;
  category: string;
  labelTh?: string;
  labelEn?: string;
  emoji?: string;
  lat: number;
  lng: number;
  distance?: number;
  bearing?: number;
  isWater?: boolean;
  tags?: Record<string, any>;
}

export interface MapData {
  source: string;
  origin: LatLng;
  buildings: MapBuilding[];
  roads: MapRoad[];
  waterways: MapWaterway[];
  pois: MapPoi[];
  cacheMeta?: {
    dist: number;
    isFresh: boolean;
    ts: number;
  };
}

export type RaidSceneType = 'house' | 'store' | 'office';

export interface RaidablePlace {
  id: string;
  buildingId?: string;
  name: string;
  category: string;
  labelTh: string;
  labelEn: string;
  emoji: string;
  lat: number;
  lng: number;
  x: number;
  z: number;
  distance: number;
  bearing?: number;
  cardinalTh: string;
  cardinalEn?: string;
  height: number;
  targetScene: RaidSceneType;
  isFallback?: boolean;
  tags?: Record<string, any>;
}

export interface WorldPreset {
  key: Exclude<GpsPresetKey, 'real'>;
  label: string;
  shortLabel: string;
  lat: number;
  lng: number;
  mapData: MapData;
}
