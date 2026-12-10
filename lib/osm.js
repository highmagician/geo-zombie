import { haversineMeters, latLngToMeters } from "./geo.js";

export const DEFAULT_OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

export const DEFAULT_CACHE_KEEP_TAGS = [
  "name",
  "name:th",
  "name:en",
  "highway",
  "building",
  "building:levels",
  "waterway",
  "natural",
  "amenity",
  "shop",
  "oneway",
  "lanes",
];

export function getRoadWidth(tags) {
  const highway = tags ? tags.highway : "";
  const isOneway =
    tags &&
    (tags.oneway === "yes" || tags.oneway === "1" || tags.oneway === "true");
  if (tags && tags.lanes) {
    const lanes = parseFloat(tags.lanes);
    if (!Number.isNaN(lanes) && lanes > 0) {
      return Math.min(12.0, Math.max(2.6, lanes * 2.75));
    }
  }
  switch (highway) {
    case "motorway":
    case "trunk":
    case "primary":
    case "primary_link":
      return isOneway ? 6.4 : 9.4;
    case "secondary":
    case "secondary_link":
      return isOneway ? 5.6 : 8.2;
    case "tertiary":
    case "tertiary_link":
      return isOneway ? 4.8 : 6.8;
    case "residential":
    case "unclassified":
      return isOneway ? 4.2 : 5.2;
    case "service":
    case "living_street":
      return 3.6;
    case "footway":
    case "path":
    case "cycleway":
    case "steps":
    case "pedestrian":
      return 2.2;
    default:
      return 4.4;
  }
}

export function defaultClassifyPoi(id, tags, lat, lng, distance) {
  const t = tags || {};
  const name = t["name:th"] || t.name || t["name:en"] || "";
  let height = 8;
  if (t["building:levels"]) {
    const lv = parseFloat(t["building:levels"]);
    if (!Number.isNaN(lv) && lv > 0) {
      height = Math.min(36, Math.max(4, lv * 3.4));
    }
  }
  const isWater = Boolean(
    t.waterway ||
      t.natural === "water" ||
      t.amenity === "water_point" ||
      t.amenity === "drinking_water"
  );

  return {
    id,
    name: name || t.amenity || t.shop || t.building || id,
    tags: t,
    lat,
    lng,
    distance: Math.round(distance),
    height,
    isWater,
  };
}

/**
 * LocalStorage cache for slimmed Overpass OSM elements.
 */
export class OsmCache {
  constructor(options = {}) {
    this.storageKey = options.storageKey || "geo_radar_osm_cache_v1";
    this.maxDistanceM = options.maxDistanceM ?? 450;
    this.keepTags = options.keepTags || DEFAULT_CACHE_KEEP_TAGS;
  }

  save(lat, lng, elements) {
    try {
      const slim = elements.map((el) => {
        const tags = {};
        if (el.tags) {
          for (const k of this.keepTags) {
            if (el.tags[k] !== undefined) tags[k] = el.tags[k];
          }
        }
        const out = { type: el.type, id: el.id, tags };
        if (el.type === "node") {
          out.lat = Math.round(el.lat * 1e5) / 1e5;
          out.lon = Math.round(el.lon * 1e5) / 1e5;
        } else if (Array.isArray(el.geometry)) {
          out.geometry = el.geometry.map((g) => ({
            lat: Math.round(g.lat * 1e5) / 1e5,
            lon: Math.round(g.lon * 1e5) / 1e5,
          }));
        }
        return out;
      });
      localStorage.setItem(
        this.storageKey,
        JSON.stringify({ lat, lng, ts: Date.now(), elements: slim })
      );
      return true;
    } catch (_) {
      return false;
    }
  }

  load(lat, lng) {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        !Array.isArray(parsed.elements) ||
        parsed.elements.length === 0
      ) {
        return null;
      }
      const dist = haversineMeters(lat, lng, parsed.lat, parsed.lng);
      if (dist > this.maxDistanceM) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  clear() {
    try {
      localStorage.removeItem(this.storageKey);
    } catch (_) {}
  }
}

/**
 * Multi-endpoint Overpass API client with Promise.any mirror racing,
 * AbortController cancellation, and automatic OsmCache fallback.
 */
export class OsmClient {
  constructor(options = {}) {
    this.endpoints = options.endpoints || DEFAULT_OVERPASS_ENDPOINTS;
    this.radiusM = options.radiusM ?? 200;
    this.mapPaddingM = options.mapPaddingM ?? 60;
    this.timeoutMs = options.timeoutMs ?? 14000;
    this.cache = options.cache || new OsmCache(options.cacheOptions);
    this.classifyPoi = options.classifyPoi || defaultClassifyPoi;
  }

  buildQuery(lat, lng, radiusM = this.radiusM) {
    const mapRadius = radiusM + this.mapPaddingM;
    return `[out:json][timeout:18];(way["highway"](around:${mapRadius},${lat},${lng});way["building"](around:${mapRadius},${lat},${lng});way["waterway"](around:${mapRadius},${lat},${lng});way["natural"="water"](around:${mapRadius},${lat},${lng});node["amenity"](around:${radiusM},${lat},${lng});node["shop"](around:${radiusM},${lat},${lng});way["amenity"](around:${radiusM},${lat},${lng});way["shop"](around:${radiusM},${lat},${lng}););out geom;`;
  }

  loadCachedMap(lat, lng, radiusM = this.radiusM) {
    const cached = this.cache.load(lat, lng);
    if (!cached) return null;
    return this.parseElements(cached.elements, lat, lng, "CACHED OSM", radiusM);
  }

  async fetchMap(lat, lng, radiusM = this.radiusM) {
    const query = this.buildQuery(lat, lng, radiusM);
    const controllers = this.endpoints.map(() => new AbortController());

    const attempts = this.endpoints.map((endpoint, idx) => {
      const controller = controllers[idx];
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      return fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "application/json",
        },
        body: "data=" + encodeURIComponent(query),
        signal: controller.signal,
      })
        .then(async (res) => {
          clearTimeout(timer);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const text = await res.text();
          if (!text.trim().startsWith("{")) throw new Error("Non-JSON response");
          const data = JSON.parse(text);
          if (!Array.isArray(data.elements) || data.elements.length === 0) {
            throw new Error("Empty OSM response");
          }
          // Abort slower mirrors once we have a winner
          controllers.forEach((c, j) => {
            if (j !== idx) c.abort();
          });
          return data.elements;
        })
        .catch((err) => {
          clearTimeout(timer);
          throw err;
        });
    });

    try {
      const elements = await Promise.any(attempts);
      this.cache.save(lat, lng, elements);
      return this.parseElements(elements, lat, lng, "LIVE OSM", radiusM);
    } catch (_) {
      const cached = this.loadCachedMap(lat, lng, radiusM);
      if (cached) return cached;
      return {
        source: "MISTY VOID",
        origin: { lat, lng },
        buildings: [],
        roads: [],
        waterways: [],
        pois: [],
      };
    }
  }

  parseElements(
    elements,
    originLat,
    originLng,
    sourceLabel = "LIVE OSM",
    radiusM = this.radiusM
  ) {
    const buildings = [];
    const roads = [];
    const waterways = [];
    const poiMap = new Map();

    for (const el of elements) {
      const tags = el.tags || {};
      const osmId = `${el.type}/${el.id}`;

      if (
        el.type === "way" &&
        Array.isArray(el.geometry) &&
        el.geometry.length >= 2
      ) {
        const pts = el.geometry.map((g) =>
          latLngToMeters(g.lat, g.lon, originLat, originLng)
        );

        if (tags.highway) {
          roads.push({
            id: osmId,
            highway: tags.highway,
            width: getRoadWidth(tags),
            name: tags.name || tags["name:th"] || "",
            points: pts,
          });
          continue;
        }

        if (tags.waterway || tags.natural === "water") {
          const first = el.geometry[0];
          const last = el.geometry[el.geometry.length - 1];
          const isClosed =
            el.geometry.length >= 4 &&
            first.lat === last.lat &&
            first.lon === last.lon;
          const isPolygon = tags.natural === "water" || isClosed;
          const width =
            tags.waterway === "river"
              ? 36
              : tags.waterway === "canal"
              ? 13
              : 9;
          waterways.push({ id: osmId, points: pts, width, isPolygon });

          const mid = el.geometry[Math.floor(el.geometry.length / 2)];
          const dist = haversineMeters(originLat, originLng, mid.lat, mid.lon);
          if (dist <= radiusM + 10) {
            poiMap.set(
              osmId,
              this.classifyPoi(osmId, tags, mid.lat, mid.lon, dist)
            );
          }
          continue;
        }

        if (tags.building || tags.amenity || tags.shop) {
          const avgLat =
            el.geometry.reduce((s, g) => s + g.lat, 0) / el.geometry.length;
          const avgLng =
            el.geometry.reduce((s, g) => s + g.lon, 0) / el.geometry.length;
          const dist = haversineMeters(originLat, originLng, avgLat, avgLng);
          const poi = this.classifyPoi(osmId, tags, avgLat, avgLng, dist);

          if (tags.building && pts.length >= 3) {
            buildings.push({
              id: osmId,
              footprint: pts,
              height: poi.height ?? 8,
            });
          }
          if (dist <= radiusM) {
            poiMap.set(osmId, poi);
          }
        }
      } else if (
        el.type === "node" &&
        typeof el.lat === "number" &&
        typeof el.lon === "number"
      ) {
        if (tags.amenity || tags.shop) {
          const dist = haversineMeters(originLat, originLng, el.lat, el.lon);
          if (dist <= radiusM) {
            poiMap.set(
              osmId,
              this.classifyPoi(osmId, tags, el.lat, el.lon, dist)
            );
          }
        }
      }
    }

    if (poiMap.size === 0 && roads.length === 0) {
      return {
        source: "MISTY VOID",
        origin: { lat: originLat, lng: originLng },
        buildings: [],
        roads: [],
        waterways: [],
        pois: [],
      };
    }

    return {
      source: sourceLabel,
      origin: { lat: originLat, lng: originLng },
      buildings,
      roads,
      waterways,
      pois: Array.from(poiMap.values()).sort((a, b) => a.distance - b.distance),
    };
  }
}
