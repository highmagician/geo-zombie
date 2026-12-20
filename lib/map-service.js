import {
  bearingDeg,
  cardinalDirection,
  haversineMeters,
  latLngToMeters,
  metersToLatLng,
} from "./geo.js";
import { GpsTracker } from "./gps.js";
import {
  OsmClient,
  findBuildingAtPoint,
  findNearestPoi,
  findPoisWithinRadius,
  isPointInWater,
  snapToNearestRoad,
} from "./osm.js";

/**
 * Headless, renderer-agnostic real-world GPS + OpenFreeMap Vector Tile utility service.
 *
 * Combines:
 *  - Calibrated GPS tracking (Kalman filter + stationary lock + 5-min snapshot backup)
 *  - OpenFreeMap z14 vector tile fetching (.pbf) with Overpass fallback
 *  - Multi-layer caching (in-memory z14 tile LRU + slimmed localStorage cache + last location)
 *  - Automatic range-based refresh (`autoRefreshDistanceM`)
 *  - Real-world spatial helpers (nearest road, nearby POIs, current building, water check, bearing)
 */
export class GeoMapService {
  constructor(options = {}) {
    this.radiusM = options.radiusM ?? 220;
    this.autoRefreshDistanceM = options.autoRefreshDistanceM ?? 80;
    this.cacheReuseDistanceM = options.cacheReuseDistanceM ?? 105;
    this.persistLastLocation = options.persistLastLocation ?? true;
    this.lastLocationKey =
      options.lastLocationKey || "geo_map_service_last_loc_v1";

    this._listeners = new Map();
    this.mapData = null;
    this.lastScannedCoords = null;
    this.isRefreshing = false;
    this._pendingRefresh = false;

    const savedLast = this.persistLastLocation ? this._loadLastLocation() : null;
    const initLat = options.initialLat ?? savedLast?.lat;
    const initLng = options.initialLng ?? savedLast?.lng;

    this.osm =
      options.osmClient ||
      new OsmClient({
        radiusM: this.radiusM,
        mapPaddingM: options.mapPaddingM ?? 60,
        useVectorTiles: options.useVectorTiles ?? true,
        vectorTileUrl: options.vectorTileUrl,
        vectorTileZoom: options.vectorTileZoom,
        endpoints: options.overpassEndpoints,
        classifyPoi: options.classifyPoi,
        cacheOptions: options.osmCacheOptions,
      });

    this.gps =
      options.gpsTracker ||
      new GpsTracker({
        defaultCoords: options.defaultCoords,
        mode: options.mode || "real",
        initialLat: initLat,
        initialLng: initLng,
        snapshotOptions: options.gpsSnapshotOptions,
        calibratorOptions: options.gpsCalibratorOptions,
        onStatus: (status) =>
          this._emit("status", { status, mode: this.gps.mode }),
        onError: (error) => this._emit("error", { source: "gps", error }),
        onPosition: (pos) => this._handlePosition(pos),
      });

    // Early prefetch of the starting z14 vector tile
    const startPos = this.gps.getPosition();
    if (Number.isFinite(startPos.lat) && Number.isFinite(startPos.lng)) {
      this.osm.prefetch(startPos.lat, startPos.lng);
    }
  }

  on(event, handler) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (set) set.delete(handler);
  }

  _emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`GeoMapService listener error (${event}):`, err);
      }
    }
  }

  _loadLastLocation() {
    try {
      const raw = localStorage.getItem(this.lastLocationKey);
      if (!raw) return null;
      const p = JSON.parse(raw);
      if (
        p &&
        typeof p.lat === "number" &&
        Number.isFinite(p.lat) &&
        typeof p.lng === "number" &&
        Number.isFinite(p.lng) &&
        p.lat >= -90 &&
        p.lat <= 90 &&
        p.lng >= -180 &&
        p.lng <= 180
      ) {
        return p;
      }
    } catch (_) {}
    return null;
  }

  _saveLastLocation(lat, lng) {
    if (!this.persistLastLocation) return;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    try {
      localStorage.setItem(
        this.lastLocationKey,
        JSON.stringify({ lat, lng, ts: Date.now() })
      );
    } catch (_) {}
  }

  _handlePosition(pos) {
    this._saveLastLocation(pos.lat, pos.lng);

    // Keep POI distances & bearings fresh on every movement without network calls
    if (this.mapData && Array.isArray(this.mapData.pois)) {
      for (const poi of this.mapData.pois) {
        poi.distance = Math.round(
          haversineMeters(pos.lat, pos.lng, poi.lat, poi.lng)
        );
        poi.bearing = Math.round(bearingDeg(pos.lat, pos.lng, poi.lat, poi.lng));
      }
      this.mapData.pois.sort((a, b) => a.distance - b.distance);
    }

    this._emit("position", pos);

    const movedM = this.lastScannedCoords
      ? haversineMeters(
          this.lastScannedCoords.lat,
          this.lastScannedCoords.lng,
          pos.lat,
          pos.lng
        )
      : Infinity;

    if (pos.source === "snapshot" && (movedM > 15 || !this.mapData)) {
      this.refresh(false);
    } else if (
      (pos.isInitial &&
        (!pos.restoredFromSnapshot || movedM >= 40 || !this.mapData)) ||
      (!pos.isInitial &&
        movedM >= this.autoRefreshDistanceM &&
        !this.isRefreshing)
    ) {
      this.refresh(false);
    }
  }

  start() {
    this.gps.startSilentRecorder(false);
    if (this.gps.mode === "real") {
      this.gps.startReal();
    } else {
      this.refresh(false);
    }
    return this;
  }

  stop() {
    this.gps.stopReal();
  }

  dispose() {
    this.stop();
    this.gps.dispose();
    this._listeners.clear();
  }

  getCurrentPosition() {
    return this.gps.getPosition();
  }

  setMockPosition(lat, lng) {
    this.gps.setMockPosition(lat, lng);
  }

  moveMockBy(dxMeters, dzMeters) {
    const pos = this.gps.getPosition();
    const next = metersToLatLng(dxMeters, dzMeters, pos.lat, pos.lng);
    this.gps.setMockPosition(next.lat, next.lng);
  }

  getMapData() {
    return this.mapData;
  }

  async refresh(force = false) {
    if (this.isRefreshing) {
      this._pendingRefresh = true;
      return this.mapData;
    }

    const { lat, lng } = this.gps.getPosition();

    // Fast path: reuse fresh localStorage cache if within cacheReuseDistanceM
    if (!force) {
      const cached = this.osm.loadCachedMap(lat, lng, this.radiusM);
      if (
        cached &&
        cached.cacheMeta &&
        cached.cacheMeta.isFresh &&
        cached.cacheMeta.dist <= this.cacheReuseDistanceM
      ) {
        this.mapData = cached;
        this.lastScannedCoords = { lat, lng };
        this._emit("map", { mapData: cached, isCachePreview: false });
        return cached;
      }

      // Instant cache-first preview on first load while fresh OpenFreeMap tile loads
      if (!this.mapData && cached) {
        this.mapData = cached;
        this.lastScannedCoords = { lat, lng };
        this._emit("map", { mapData: cached, isCachePreview: true });
      }
    }

    this.isRefreshing = true;
    this._pendingRefresh = false;
    this._emit("status", { status: "LOADING MAP...", mode: this.gps.mode });

    try {
      const data = await this.osm.fetchMap(lat, lng, this.radiusM);
      this.mapData = data;
      this.lastScannedCoords = { lat, lng };
      this._emit("status", { status: data.source, mode: this.gps.mode });
      this._emit("map", { mapData: data, isCachePreview: false });
      return data;
    } catch (err) {
      this._emit("error", { source: "osm", error: err });
      return this.mapData;
    } finally {
      this.isRefreshing = false;
      if (this._pendingRefresh) {
        this._pendingRefresh = false;
        this.refresh(false);
      }
    }
  }

  // =========================================================
  // Real-World Map & Place Convenience Queries
  // =========================================================

  _getLocalPlayerXZ() {
    const pos = this.gps.getPosition();
    const origin = this.mapData?.origin || this.lastScannedCoords || pos;
    return {
      pos,
      origin,
      ...latLngToMeters(pos.lat, pos.lng, origin.lat, origin.lng),
    };
  }

  getNearbyPois(maxRadiusM = this.radiusM, category = null) {
    if (!this.mapData) return [];
    const { lat, lng } = this.gps.getPosition();
    return findPoisWithinRadius(lat, lng, this.mapData.pois, maxRadiusM, category);
  }

  getNearestPoi(category = null) {
    if (!this.mapData) return null;
    const { lat, lng } = this.gps.getPosition();
    return findNearestPoi(lat, lng, this.mapData.pois, category);
  }

  getNearestRoad() {
    if (!this.mapData || !this.mapData.roads.length) return null;
    const { x, z, origin } = this._getLocalPlayerXZ();
    const snapped = snapToNearestRoad(x, z, this.mapData.roads);
    if (!snapped) return null;
    const ll = metersToLatLng(snapped.x, snapped.z, origin.lat, origin.lng);
    return { ...snapped, lat: ll.lat, lng: ll.lng };
  }

  getCurrentBuilding() {
    if (!this.mapData || !this.mapData.buildings.length) return null;
    const { x, z } = this._getLocalPlayerXZ();
    return findBuildingAtPoint(x, z, this.mapData.buildings);
  }

  isInWater(padM = 0) {
    if (!this.mapData || !this.mapData.waterways.length) return false;
    const { x, z } = this._getLocalPlayerXZ();
    return isPointInWater(x, z, this.mapData.waterways, padM);
  }

  getDistanceTo(targetLat, targetLng) {
    const { lat, lng } = this.gps.getPosition();
    return haversineMeters(lat, lng, targetLat, targetLng);
  }

  getBearingTo(targetLat, targetLng, lang = "th") {
    const { lat, lng } = this.gps.getPosition();
    const deg = bearingDeg(lat, lng, targetLat, targetLng);
    return { deg: Math.round(deg), cardinal: cardinalDirection(deg, lang) };
  }

  clearAllCaches() {
    this.osm.clearCaches();
    this.gps.snapshotCache.clear();
    try {
      localStorage.removeItem(this.lastLocationKey);
    } catch (_) {}
  }
}
