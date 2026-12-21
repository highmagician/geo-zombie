export * from "./geo.js";
export * from "./gps.js";
export * from "./compass.js";
export * from "./osm.js";
export * from "./map-service.js";
export * from "./radar-renderer.js";
export * from "./radar-controls.js";
export * from "./raid-session.js";

import { haversineMeters } from "./geo.js";
import { GpsTracker } from "./gps.js";
import { CompassTracker } from "./compass.js";
import { OsmClient } from "./osm.js";
import { RadarRenderer } from "./radar-renderer.js";
import { RadarControls } from "./radar-controls.js";

/**
 * High-level GeoRadarEngine facade integrating GPS (Kalman + 5-min snapshot cache),
 * Compass/Gyro (Quaternion + anti-shake), OpenStreetMap (multi-mirror Overpass + cache),
 * Three.js 3D RadarRenderer, and RadarControls.
 */
export class GeoRadarEngine {
  constructor(options = {}) {
    const THREE = options.THREE || globalThis.THREE;
    if (!THREE) {
      throw new Error("GeoRadarEngine requires Three.js (pass options.THREE or load global THREE).");
    }
    this.THREE = THREE;
    this.radiusM = options.radiusM ?? 200;
    this.rescanDistanceM = options.rescanDistanceM ?? 45;

    this._listeners = new Map();
    this._rafId = null;
    this._clock = new THREE.Clock();

    this.pois = [];
    this.lastScannedCoords = null;
    this.lastMapData = null;
    this.isScanning = false;
    this._pendingRescan = false;

    this.renderer = new RadarRenderer({
      THREE,
      canvas: options.canvas,
      container: options.container,
      radiusM: this.radiusM,
      zoomDist: options.zoomDist ?? 165,
      pitchDeg: options.pitchDeg ?? 50,
      fov: options.fov ?? 46,
    });

    this.osm =
      options.osmClient ||
      new OsmClient({
        radiusM: this.radiusM,
        classifyPoi: options.classifyPoi,
        endpoints: options.overpassEndpoints,
        cacheOptions: options.osmCacheOptions,
        fallbackMapProvider: options.fallbackMapProvider,
      });

    this.compass = new CompassTracker({
      THREE,
      initialHeading: options.initialHeading ?? 0,
      onChange: (heading, displayHeading) => {
        this._emit("heading", {
          heading,
          displayHeading,
          sensorSource: this.compass.sensorSource,
        });
      },
      onStateChange: (active, sensorSource) => {
        this._emit("compassState", { active, sensorSource });
      },
    });

    this.gps = new GpsTracker({
      defaultCoords: options.defaultCoords,
      mode: options.mode || "mock",
      initialLat: options.initialLat,
      initialLng: options.initialLng,
      snapshotOptions: options.gpsSnapshotOptions,
      calibratorOptions: options.gpsCalibratorOptions,
      onStatus: (status) => this._emit("status", { status, mode: this.gps.mode }),
      onError: (error) => this._emit("error", { source: "gps", error }),
      onPosition: (pos) => this._handleGpsPosition(pos),
    });

    this.controls = new RadarControls({
      THREE,
      radarRenderer: this.renderer,
      getHeading: () => this.compass.heading,
      getPois: () => this.pois,
      onDragStart: () => {
        if (this.compass.active) this.compass.stop();
      },
      onRotate: (nextHeading) => {
        this.compass.setHeading(nextHeading, true);
      },
      onZoom: (zoomDist) => {
        this._emit("zoom", { zoomDist });
      },
      onTap: (tapInfo) => {
        if (tapInfo.poi) {
          this.renderer.focusLocation(tapInfo.poi.lat, tapInfo.poi.lng);
        }
        this._emit("tap", tapInfo);
      },
    });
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
        console.error(`GeoRadarEngine listener error (${event}):`, err);
      }
    }
  }

  _handleGpsPosition(pos) {
    this.renderer.setPlayerPosition(pos.lat, pos.lng, pos.isInitial && pos.source === "snapshot");

    // Update POI distances immediately without hammering Overpass
    if (this.pois.length > 0) {
      for (const poi of this.pois) {
        poi.distance = Math.round(
          haversineMeters(pos.lat, pos.lng, poi.lat, poi.lng)
        );
      }
      this.pois.sort((a, b) => a.distance - b.distance);
    }

    this._emit("position", pos);

    const movedFromLoaded = this.lastScannedCoords
      ? haversineMeters(
          this.lastScannedCoords.lat,
          this.lastScannedCoords.lng,
          pos.lat,
          pos.lng
        )
      : 999;

    if (
      pos.source === "snapshot" &&
      (movedFromLoaded > 15 || this.pois.length === 0)
    ) {
      this.scan();
    } else if (
      (pos.isInitial && (!pos.restoredFromSnapshot || movedFromLoaded >= 40 || this.pois.length === 0)) ||
      (!pos.isInitial && movedFromLoaded >= this.rescanDistanceM && !this.isScanning)
    ) {
      this.scan();
    }
  }

  async scan() {
    if (this.isScanning) {
      this._pendingRescan = true;
      return null;
    }
    this.isScanning = true;
    this._pendingRescan = false;
    this.renderer.setScanning(true);

    const { lat, lng } = this.gps.getPosition();

    // Instant cache-first or embedded-preset preview so the radar is never blank while network loads
    if (!this.lastMapData) {
      const preview =
        this.osm.loadCachedMap(lat, lng, this.radiusM) ||
        (this.osm.fallbackMapProvider
          ? this.osm.fallbackMapProvider(lat, lng, this.radiusM)
          : null);
      if (preview) {
        const previewOrigin = preview.origin || { lat, lng };
        this.pois = preview.pois;
        this.lastMapData = preview;
        this.lastScannedCoords = previewOrigin;
        this.renderer.renderMap(preview, previewOrigin);
        this.renderer.setPlayerPosition(lat, lng, true);
        this._emit("map", { mapData: preview, isCachePreview: true });
      }
    }

    this._emit("status", { status: "SCANNING...", mode: this.gps.mode });
    const mapData = await this.osm.fetchMap(lat, lng, this.radiusM);

    const mapOrigin = mapData.origin || { lat, lng };
    this.pois = mapData.pois;
    this.lastMapData = mapData;
    this.lastScannedCoords = mapOrigin;
    this.isScanning = false;
    this.renderer.setScanning(false);

    this.renderer.renderMap(mapData, mapOrigin);
    this.renderer.setPlayerPosition(this.gps.lat, this.gps.lng, true);

    const isRealOsm =
      mapData.source === "OPENFREEMAP VECTOR" ||
      mapData.source === "LIVE OSM" ||
      mapData.source === "CACHED OSM" ||
      mapData.source === "OFFLINE PRESET";
    this._emit("status", {
      status: isRealOsm
        ? mapData.source === "CACHED OSM"
          ? "CACHED OSM"
          : mapData.source === "OFFLINE PRESET"
          ? "OFFLINE PRESET"
          : "RADAR LOCKED"
        : "MISTY VOID (NO OSM)",
      mode: this.gps.mode,
    });
    this._emit("map", { mapData, isCachePreview: false });

    if (this._pendingRescan) {
      this._pendingRescan = false;
      return this.scan();
    }
    return mapData;
  }

  start() {
    if (this._rafId !== null) return;
    this._clock.start();
    const loop = () => {
      this._rafId = requestAnimationFrame(loop);
      if (typeof document !== "undefined" && document.hidden) {
        this._clock.getDelta();
        return;
      }
      const dt = Math.min(0.1, this._clock.getDelta());
      const t = this._clock.elapsedTime;
      const { displayHeading } = this.compass.update(dt);
      this.renderer.setHeading(displayHeading);
      this.renderer.update(dt, t);
    };
    loop();

    this.gps.startSilentRecorder(false);
    if (this.gps.mode === "real") {
      this.gps.startReal();
    } else {
      this.scan();
    }
  }

  stop() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this.gps.stopReal();
    this.compass.stop();
  }

  dispose() {
    this.stop();
    this.gps.dispose();
    this.compass.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this._listeners.clear();
  }
}
