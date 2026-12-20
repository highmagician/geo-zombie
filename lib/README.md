# Geo-Zombie Map & GPS Utility Library (`lib/`)

Modular ES-Module library (zero bundler, zero external dependencies for GPS & OpenFreeMap) for real-world GPS tracking, **OpenFreeMap Vector Tiles (`z14 .pbf`)**, multi-layer caching, range-based auto-refresh, spatial place queries, and optional Three.js 3D radar rendering.

## Modules

| File | Responsibility |
| :--- | :--- |
| [`geo.js`](./geo.js) | Coordinate projection (`latLngToMeters`, `metersToLatLng`), `haversineMeters`, `bearingDeg`, `cardinalDirection`, `destinationPoint`, `getBoundingBox`, Web Mercator tile math (`lonLatToTileXY`, `latLonToTilePx`, `tilePxToLatLon`), 2D geometry (`closestPointOnSegment`, `pointInPolygon`, `polygonCentroid`, `polygonAreaMeters`), `formatDistance`, `fnv1a32` |
| [`gps.js`](./gps.js) | `GpsCalibrator` (2D Kalman filter + multipath outlier rejection + stationary anti-jitter lock), `GpsSnapshotCache` (5-min `localStorage` cache), `GpsTracker` (real/mock modes + silent background recorder) |
| [`osm.js`](./osm.js) | `decodeMVT` (zero-dependency Mapbox Vector Tile protobuf decoder), `OpenFreeMapClient` (z14 `.pbf` with LRU tile cache & pixel-space culling), `OsmCache` (slimmed `localStorage` cache with TTL & road validation), `OsmClient` (OpenFreeMap primary + Overpass `Promise.any` fallback), place & spatial helpers (`classifyPlaceCategory`, `snapToNearestRoad`, `isPointInWater`, `findBuildingAtPoint`, `findPoisWithinRadius`, `findNearestPoi`, `filterPoisByCategory`, `getRoadWidth`) |
| [`map-service.js`](./map-service.js) | **`GeoMapService`** — headless, renderer-agnostic facade combining GPS + OpenFreeMap + multi-layer cache + `autoRefreshDistanceM` + real-world place queries (no Three.js required!) |
| [`compass.js`](./compass.js) | `CompassTracker` with 4-tier sensor priority, quaternion heading extraction, `slerp` + deadband anti-shake |
| [`radar-renderer.js`](./radar-renderer.js) | `RadarRenderer` (Three.js 3D tactical radar scene) |
| [`radar-controls.js`](./radar-controls.js) | `RadarControls` (touch/mouse rotation, pinch-zoom, raycast tap) |
| [`index.js`](./index.js) | Re-exports all modules + `GeoRadarEngine` (3D Three.js facade) |

## Quick Start: Headless GPS + OpenFreeMap (`GeoMapService`)

Works in any page (DOM, 2D Canvas, Three.js, etc.) without requiring Three.js:

```html
<script type="module">
  import { GeoMapService, formatDistance } from "./lib/map-service.js";

  const geo = new GeoMapService({
    mode: "real",              // "real" (GPS) or "mock"
    radiusM: 220,              // Map & POI radius in meters
    autoRefreshDistanceM: 80,  // Auto-refresh map when player moves >= 80m
    cacheReuseDistanceM: 105,  // Reuse fresh cache within 105m
  });

  geo.on("position", (pos) => {
    console.log("GPS:", pos.lat, pos.lng, "±" + Math.round(pos.accuracy) + "m");
  });

  geo.on("map", ({ mapData, isCachePreview }) => {
    console.log(
      mapData.source,
      `roads=${mapData.roads.length}`,
      `buildings=${mapData.buildings.length}`,
      `pois=${mapData.pois.length}`,
      { isCachePreview }
    );

    const nearest7Eleven = geo.getNearestPoi("convenience");
    if (nearest7Eleven) {
      const dir = geo.getBearingTo(nearest7Eleven.lat, nearest7Eleven.lng, "th");
      console.log(
        `ใกล้สุด: ${nearest7Eleven.name} (${formatDistance(nearest7Eleven.distance)} ทางทิศ${dir.cardinal})`
      );
    }

    const road = geo.getNearestRoad();
    if (road) console.log("ถนนใกล้สุด:", road.road.name, formatDistance(road.distM));
  });

  geo.start();
</script>
```

## Quick Start: 3D Radar (`GeoRadarEngine`)

```html
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<canvas id="radar-canvas"></canvas>

<script type="module">
  import { GeoRadarEngine } from "./lib/index.js";

  const radar = new GeoRadarEngine({
    canvas: document.getElementById("radar-canvas"),
    mode: "real",
    radiusM: 200,
    rescanDistanceM: 45,
  });

  radar.on("map", ({ mapData, isCachePreview }) => {
    console.log(mapData.source, mapData.pois.length, isCachePreview);
  });

  radar.start();
</script>
```

See [`test/lib-demo.html`](../test/lib-demo.html) for a complete minimal app example.
