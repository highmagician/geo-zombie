/**
 * Geographic, angular, and deterministic hash utilities for 3D local-tangent radar maps.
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
  const lat = originLat + -dz / 110540;
  const lng = originLng + dx / (111320 * Math.cos((originLat * Math.PI) / 180));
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
