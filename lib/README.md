# Geo-Radar 3D Library (`lib/`)

Modular ES-Module library extracted from `test/outbreak-radar.html` for building real-world GPS + Compass/Gyro + OpenStreetMap 3D tactical radar apps (zero bundler required, works directly in browser & GitHub Pages).

## Modules

| File | Responsibility |
| :--- | :--- |
| [`geo.js`](./geo.js) | Local-tangent coordinate math (`latLngToMeters`, `metersToLatLng`), `haversineMeters`, `shortestAngleDiff`, `normalizeAngleDeg`, `fnv1a32` |
| [`gps.js`](./gps.js) | `GpsCalibrator` (2D Kalman filter + multipath spike outlier rejection + stationary anti-jitter lock), `GpsSnapshotCache` (5-min `localStorage` cache), `GpsTracker` (real/mock modes + silent background recorder) |
| [`compass.js`](./compass.js) | `CompassTracker` with 4-tier sensor priority (`AbsoluteOrientationSensor` > `deviceorientationabsolute` > `webkitCompassHeading` > relative `deviceorientation`), quaternion heading extraction (with flat-phone fallback), `slerp` + deadband + adaptive gain anti-shake |
| [`osm.js`](./osm.js) | `OsmClient` (multi-mirror Overpass API racing via `Promise.any` + `AbortController`), `OsmCache` (slimmed `localStorage` cache with 450m invalidation), `getRoadWidth`, `parseElements` with customizable `classifyPoi` hook |
| [`radar-renderer.js`](./radar-renderer.js) | `RadarRenderer` (Three.js scene, 50° bird's-eye camera, mist void mode, radar rings/sweep, player beacon, seamless ribbon roads with round corner caps, extruded buildings, smooth GPS offset interpolation, custom 3D layer API) |
| [`radar-controls.js`](./radar-controls.js) | `RadarControls` (single-pointer snap-to-finger ground-plane rotation, two-finger pinch-zoom, mouse wheel zoom, tap detection with 3D raycast + 15m ground fallback) |
| [`index.js`](./index.js) | Re-exports all modules + `GeoRadarEngine` high-level facade integrating everything |

## Quick Start

```html
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<canvas id="radar-canvas"></canvas>

<script type="module">
  import { GeoRadarEngine } from "./lib/index.js";

  const radar = new GeoRadarEngine({
    canvas: document.getElementById("radar-canvas"),
    mode: "real", // or "mock"
    radiusM: 200,
    classifyPoi: (id, tags, lat, lng, distance) => ({
      id,
      name: tags["name:th"] || tags.name || id,
      tags,
      lat,
      lng,
      distance: Math.round(distance),
      height: 10,
      isWater: Boolean(tags.waterway || tags.natural === "water"),
    }),
  });

  radar.on("map", ({ mapData, isCachePreview }) => {
    console.log(mapData.source, mapData.pois.length, isCachePreview);
  });

  radar.on("tap", ({ poi }) => {
    if (poi) console.log("Tapped POI:", poi);
  });

  radar.start();
</script>
```

See [`test/lib-demo.html`](../test/lib-demo.html) for a complete minimal app example.
