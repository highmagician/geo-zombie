/**
 * Geographic, angular, tile-projection, and 2D spatial geometry utilities
 * for real-world GPS and OpenFreeMap/OSM map applications.
 *
 * Local tangent plane convention:
 *   +X = East, -X = West
 *   -Z = North, +Z = South
 */

export function latLngToMeters(lat, lng, originLat, originLng) {
  const x = (lng - originLng) * 111320 * Math.cos((originLat * Math.PI) / 180);
  const z = -(lat - originLat) * 110540; // North = -Z, South = +Z
  return { x, z };
}

export function metersToLatLng(dx, dz, originLat, originLng) {
  const cosLat = Math.cos((originLat * Math.PI) / 180) || 1;
  const lat = originLat + -dz / 110540;
  const lng = originLng + dx / (111320 * cosLat);
  return { lat, lng };
}

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDeg(lat1, lng1, lat2, lng2) {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLambda = ((lng2 - lng1) * Math.PI) / 180;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return normalizeAngleDeg((Math.atan2(y, x) * 180) / Math.PI);
}

export function cardinalDirection(deg, lang = "en") {
  const dirsEn = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const dirsTh = [
    "เหนือ",
    "ตะวันออกเฉียงเหนือ",
    "ตะวันออก",
    "ตะวันออกเฉียงใต้",
    "ใต้",
    "ตะวันตกเฉียงใต้",
    "ตะวันตก",
    "ตะวันตกเฉียงเหนือ",
  ];
  const idx = Math.round(normalizeAngleDeg(deg) / 45) % 8;
  return lang === "th" ? dirsTh[idx] : dirsEn[idx];
}

export function destinationPoint(lat, lng, distanceM, bearing) {
  const R = 6371000;
  const angDist = distanceM / R;
  const brng = (bearing * Math.PI) / 180;
  const phi1 = (lat * Math.PI) / 180;
  const lam1 = (lng * Math.PI) / 180;

  const phi2 = Math.asin(
    Math.sin(phi1) * Math.cos(angDist) +
      Math.cos(phi1) * Math.sin(angDist) * Math.cos(brng)
  );
  const lam2 =
    lam1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(angDist) * Math.cos(phi1),
      Math.cos(angDist) - Math.sin(phi1) * Math.sin(phi2)
    );

  return {
    lat: (phi2 * 180) / Math.PI,
    lng: (((lam2 * 180) / Math.PI + 540) % 360) - 180,
  };
}

export function getBoundingBox(lat, lng, radiusM) {
  const dLat = radiusM / 110540;
  const cosLat = Math.cos((lat * Math.PI) / 180) || 1;
  const dLng = radiusM / (111320 * cosLat);
  return {
    minLat: lat - dLat,
    maxLat: lat + dLat,
    minLng: lng - dLng,
    maxLng: lng + dLng,
  };
}

export function shortestAngleDiff(targetDeg, currentDeg) {
  return ((targetDeg - currentDeg + 540) % 360) - 180;
}

export function normalizeAngleDeg(deg) {
  return ((deg % 360) + 360) % 360;
}

export function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// =========================================================
// Web Mercator Slippy-Map Tile Projection Helpers
// =========================================================

export function lonLatToTileXY(lon, lat, z) {
  const n = 1 << z;
  const tx = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const ty = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { tx, ty };
}

export function latLonToTilePx(lat, lon, tx, ty, z, extent = 4096) {
  const n = 1 << z;
  const fx = ((lon + 180) / 360) * n - tx;
  const latRad = (lat * Math.PI) / 180;
  const fy =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n -
    ty;
  return { px: fx * extent, py: fy * extent };
}

export function tilePxToLatLon(tx, ty, z, px, py, extent = 4096) {
  const n = 1 << z;
  const lon = ((tx + px / extent) / n) * 360 - 180;
  const mercY = Math.PI * (1 - (2 * (ty + py / extent)) / n);
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(mercY));
  return { lat, lon };
}

// =========================================================
// 2D Local-Plane Geometry Helpers (Points, Segments, Polygons)
// =========================================================

export function closestPointOnSegment(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq === 0) {
    return { x: ax, z: az, t: 0, distSq: (px - ax) ** 2 + (pz - az) ** 2 };
  }
  let t = ((px - ax) * abx + (pz - az) * abz) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * abx;
  const cz = az + t * abz;
  return { x: cx, z: cz, t, distSq: (px - cx) ** 2 + (pz - cz) ** 2 };
}

export function pointInPolygon(px, pz, polygon) {
  if (!Array.isArray(polygon) || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const zi = polygon[i].z;
    const xj = polygon[j].x;
    const zj = polygon[j].z;
    const intersect =
      zi > pz !== zj > pz &&
      px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonCentroid(pts) {
  if (!Array.isArray(pts) || pts.length === 0) return { x: 0, z: 0 };
  let sx = 0;
  let sz = 0;
  for (const p of pts) {
    sx += p.x;
    sz += p.z;
  }
  return { x: sx / pts.length, z: sz / pts.length };
}

export function polygonAreaMeters(pts) {
  if (!Array.isArray(pts) || pts.length < 3) return 0;
  let area = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    area += pts[j].x * pts[i].z - pts[i].x * pts[j].z;
  }
  return Math.abs(area) * 0.5;
}

export function formatDistance(meters, lang = "th") {
  if (!Number.isFinite(meters)) return "-";
  if (meters < 1000) {
    return lang === "th" ? `${Math.round(meters)} ม.` : `${Math.round(meters)} m`;
  }
  const km = (meters / 1000).toFixed(meters >= 10000 ? 1 : 2);
  return lang === "th" ? `${km} กม.` : `${km} km`;
}
