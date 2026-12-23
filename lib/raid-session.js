import {
  bearingDeg,
  cardinalDirection,
  fnv1a32,
  haversineMeters,
  latLngToMeters,
  metersToLatLng,
  pointInPolygon,
  polygonCentroid,
} from "./geo.js";
import { classifyPlaceCategory, isPointInWater } from "./osm.js";

// =========================================================
// 1. Shared Supply / Equipment Catalog
// =========================================================

export const HANDS_ITEM_DEF = {
  uid: "hands",
  id: "hands",
  kind: "hands",
  nameTh: "มือเปล่า",
  nameEn: "Bare Hands",
  icon: "✋",
};

export const BATON_ITEM_DEF = {
  uid: "baton",
  id: "baton",
  kind: "melee",
  nameTh: "ไม้กระบอง",
  nameEn: "Tactical Baton",
  icon: "🏏",
};

export const RAID_ITEM_CATALOG = {
  water: {
    id: "water",
    name: "น้ำดื่มแพ็ค (Bottled Water)",
    nameTh: "น้ำดื่มแพ็ค",
    nameEn: "Bottled Water",
    icon: "💧",
    color: 0x38bdf8,
    shape: "bottle",
    group: "drink",
    hungerRestore: 20,
  },
  noodles: {
    id: "noodles",
    name: "บะหมี่ถ้วย (Cup Noodles)",
    nameTh: "บะหมี่ถ้วย",
    nameEn: "Cup Noodles",
    icon: "🍜",
    color: 0xf97316,
    shape: "cup",
    group: "food",
    hungerRestore: 30,
  },
  canned: {
    id: "canned",
    name: "ปลากระป๋อง (Canned Food)",
    nameTh: "ปลากระป๋อง",
    nameEn: "Canned Food",
    icon: "🥫",
    color: 0xfb7185,
    shape: "can",
    group: "food",
    hungerRestore: 35,
  },
  snacks: {
    id: "snacks",
    name: "ขนมอบกรอบ (Snack Pack)",
    nameTh: "ขนมอบกรอบ",
    nameEn: "Snack Pack",
    icon: "🍿",
    color: 0xf59e0b,
    shape: "pack",
    group: "food",
    hungerRestore: 18,
  },
  energy: {
    id: "energy",
    name: "เครื่องดื่มชูกำลัง (Energy Drink)",
    nameTh: "เครื่องดื่มชูกำลัง",
    nameEn: "Energy Drink",
    icon: "⚡",
    color: 0x22c55e,
    shape: "bottle",
    group: "drink",
    hungerRestore: 15,
    staminaRestore: 45,
  },
  medkit: {
    id: "medkit",
    name: "ชุดปฐมพยาบาล (Medkit)",
    nameTh: "ชุดปฐมพยาบาล",
    nameEn: "First-Aid Kit",
    icon: "🩹",
    color: 0xef4444,
    shape: "box",
    group: "medical",
    healRestore: 45,
  },
  bandages: {
    id: "bandages",
    name: "ผ้าพันแผล (Bandages)",
    nameTh: "ผ้าพันแผล",
    nameEn: "Bandages",
    icon: "🩺",
    color: 0xe2e8f0,
    shape: "box",
    group: "medical",
    healRestore: 25,
  },
  battery: {
    id: "battery",
    name: "ถ่านไฟฉาย AA (Batteries)",
    nameTh: "ถ่านไฟฉาย AA",
    nameEn: "AA Batteries",
    icon: "🔋",
    color: 0xfacc15,
    shape: "pack",
    group: "gear",
  },
  radio: {
    id: "radio",
    name: "วิทยุสื่อสาร (Walkie-Talkie)",
    nameTh: "วิทยุสื่อสาร",
    nameEn: "Walkie-Talkie",
    icon: "📻",
    color: 0x3ddc84,
    shape: "pack",
    group: "gear",
  },
  ammo: {
    id: "ammo",
    name: "กล่องเสบียงฉุกเฉิน (Supply Case)",
    nameTh: "กล่องเสบียงฉุกเฉิน",
    nameEn: "Supply Case",
    icon: "📦",
    color: 0xa78bfa,
    shape: "box",
    group: "gear",
  },
};

// =========================================================
// 2. Category-Based Loot Tables (Quantity + Weighted Types)
// =========================================================

export const LOOT_PROFILES = {
  residential: {
    minCount: 4,
    maxCount: 7,
    hintTh: "อาหารบ้าน · น้ำดื่ม · ถ่านไฟฉาย · ผ้าพันแผล",
    hintEn: "Home food · Water · Batteries · Bandages",
    weights: {
      water: 18,
      canned: 18,
      noodles: 14,
      battery: 14,
      bandages: 12,
      snacks: 9,
      medkit: 7,
      energy: 4,
      radio: 2,
      ammo: 2,
    },
  },
  convenience: {
    minCount: 7,
    maxCount: 10,
    hintTh: "น้ำดื่ม · บะหมี่ถ้วย · ขนม · เครื่องดื่มชูกำลัง เยอะมาก",
    hintEn: "Abundant water, noodles, snacks & energy drinks",
    weights: {
      water: 20,
      noodles: 18,
      snacks: 18,
      energy: 15,
      canned: 12,
      battery: 8,
      bandages: 4,
      medkit: 2,
      radio: 2,
      ammo: 1,
    },
  },
  pharmacy: {
    minCount: 5,
    maxCount: 8,
    hintTh: "ชุดปฐมพยาบาล & ผ้าพันแผลหนาแน่น · น้ำดื่ม",
    hintEn: "High First-Aid Kits & Bandages · Water",
    weights: {
      medkit: 30,
      bandages: 32,
      water: 14,
      battery: 8,
      energy: 6,
      snacks: 4,
      noodles: 2,
      canned: 2,
      radio: 1,
      ammo: 1,
    },
  },
  hospital: {
    minCount: 6,
    maxCount: 9,
    hintTh: "เวชภัณฑ์สูงสุด (Medkit / ผ้าพันแผล) · กล่องฉุกเฉิน",
    hintEn: "Peak medical supplies · Emergency kits",
    weights: {
      medkit: 34,
      bandages: 30,
      water: 10,
      battery: 8,
      radio: 6,
      ammo: 6,
      energy: 4,
      canned: 1,
      noodles: 1,
      snacks: 0,
    },
  },
  restaurant: {
    minCount: 5,
    maxCount: 8,
    hintTh: "ปลากระป๋อง · น้ำดื่ม · บะหมี่ · ขนม",
    hintEn: "Canned food · Water · Noodles · Snacks",
    weights: {
      canned: 24,
      water: 24,
      noodles: 20,
      snacks: 12,
      energy: 8,
      bandages: 5,
      battery: 4,
      medkit: 2,
      radio: 1,
      ammo: 0,
    },
  },
  cafe: {
    minCount: 4,
    maxCount: 7,
    hintTh: "เครื่องดื่มชูกำลัง · น้ำดื่ม · ขนมอบกรอบ",
    hintEn: "Energy drinks · Water · Snacks",
    weights: {
      energy: 26,
      water: 24,
      snacks: 22,
      noodles: 8,
      battery: 8,
      canned: 5,
      bandages: 4,
      medkit: 2,
      radio: 1,
      ammo: 0,
    },
  },
  fuel: {
    minCount: 6,
    maxCount: 9,
    hintTh: "เครื่องดื่มชูกำลัง · ถ่านไฟฉาย · ขนม · น้ำดื่ม",
    hintEn: "Energy drinks · Batteries · Snacks · Water",
    weights: {
      energy: 22,
      water: 18,
      snacks: 16,
      battery: 15,
      noodles: 10,
      canned: 8,
      medkit: 4,
      bandages: 3,
      radio: 2,
      ammo: 2,
    },
  },
  police: {
    minCount: 5,
    maxCount: 8,
    hintTh: "กล่องเสบียงฉุกเฉิน · วิทยุสื่อสาร · ชุดปฐมพยาบาล",
    hintEn: "Supply Cases · Walkie-Talkies · Medkits",
    weights: {
      ammo: 28,
      radio: 24,
      medkit: 16,
      battery: 12,
      bandages: 8,
      water: 6,
      energy: 4,
      canned: 2,
      noodles: 0,
      snacks: 0,
    },
  },
  school: {
    minCount: 4,
    maxCount: 7,
    hintTh: "น้ำดื่ม · ขนม · ผ้าพันแผล · วิทยุสื่อสาร",
    hintEn: "Water · Snacks · Bandages · Walkie-Talkie",
    weights: {
      water: 20,
      snacks: 16,
      bandages: 15,
      medkit: 12,
      battery: 12,
      noodles: 10,
      radio: 8,
      canned: 5,
      energy: 2,
      ammo: 0,
    },
  },
  temple: {
    minCount: 4,
    maxCount: 7,
    hintTh: "น้ำดื่ม · ปลากระป๋อง · บะหมี่ · ชุดปฐมพยาบาล",
    hintEn: "Water · Canned food · Noodles · Medkits",
    weights: {
      water: 26,
      canned: 22,
      noodles: 18,
      bandages: 10,
      medkit: 9,
      battery: 8,
      snacks: 5,
      radio: 2,
      energy: 0,
      ammo: 0,
    },
  },
  commercial: {
    minCount: 5,
    maxCount: 8,
    hintTh: "อุปกรณ์ผสม · ถ่านไฟฉาย · น้ำดื่ม · วิทยุ · เสบียง",
    hintEn: "Mixed supplies · Batteries · Water · Radio",
    weights: {
      water: 16,
      snacks: 14,
      battery: 14,
      noodles: 12,
      canned: 10,
      energy: 10,
      bandages: 8,
      radio: 7,
      medkit: 5,
      ammo: 4,
    },
  },
  shop: {
    minCount: 5,
    maxCount: 9,
    hintTh: "เสบียงหลากหลาย · ขนม · น้ำ · ถ่านไฟฉาย",
    hintEn: "Varied retail supplies · Snacks · Water · Batteries",
    weights: {
      water: 16,
      snacks: 16,
      noodles: 14,
      canned: 12,
      battery: 12,
      energy: 10,
      bandages: 7,
      medkit: 5,
      radio: 4,
      ammo: 4,
    },
  },
  hotel: {
    minCount: 5,
    maxCount: 8,
    hintTh: "น้ำดื่ม · ผ้าพันแผล · ชุดปฐมพยาบาล · ถ่านไฟฉาย",
    hintEn: "Water · Bandages · Medkits · Batteries",
    weights: {
      water: 22,
      bandages: 15,
      medkit: 14,
      snacks: 12,
      battery: 12,
      noodles: 10,
      energy: 7,
      radio: 5,
      canned: 3,
      ammo: 0,
    },
  },
  bank: {
    minCount: 4,
    maxCount: 6,
    hintTh: "กล่องเสบียง · วิทยุสื่อสาร · ถ่านไฟฉาย · น้ำดื่ม",
    hintEn: "Supply Cases · Radio · Batteries · Water",
    weights: {
      ammo: 20,
      radio: 18,
      battery: 16,
      water: 16,
      medkit: 12,
      bandages: 8,
      energy: 6,
      snacks: 4,
      noodles: 0,
      canned: 0,
    },
  },
  other: {
    minCount: 5,
    maxCount: 8,
    hintTh: "เสบียงสุ่มทั่วไป (น้ำ · อาหาร · ยา · อุปกรณ์)",
    hintEn: "General mixed supplies",
    weights: {
      water: 16,
      noodles: 14,
      canned: 13,
      snacks: 12,
      battery: 11,
      energy: 10,
      bandages: 9,
      medkit: 7,
      radio: 4,
      ammo: 4,
    },
  },
};

export function getLootProfile(category) {
  return LOOT_PROFILES[category] || LOOT_PROFILES.other;
}

function pickWeightedItemId(weights, rng = Math.random) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  if (total <= 0) return "water";
  let r = rng() * total;
  for (const [id, w] of entries) {
    r -= w;
    if (r <= 0) return id;
  }
  return entries[entries.length - 1][0];
}

/**
 * Generates a randomized list of loot item specs for a raid scene based on location category.
 * Quantity and item types both vary randomly according to the location's loot profile.
 *
 * @param {string} category Location category (e.g. "residential", "convenience", "pharmacy", ...)
 * @param {number} maxSlots Maximum number of available spawn slots in the 3D scene
 * @returns {Array<object>} Array of loot specs ready to instantiate in the 3D raid scene
 */
export function generateRaidLootForCategory(category = "other", maxSlots = 10) {
  const profile = getLootProfile(category);
  const minC = Math.max(1, Math.min(profile.minCount, maxSlots));
  const maxC = Math.max(minC, Math.min(profile.maxCount, maxSlots));
  const count = minC + Math.floor(Math.random() * (maxC - minC + 1));

  const typeCounts = {};
  const specs = [];

  for (let i = 0; i < count; i++) {
    const typeId = pickWeightedItemId(profile.weights);
    const def = RAID_ITEM_CATALOG[typeId] || RAID_ITEM_CATALOG.water;
    typeCounts[typeId] = (typeCounts[typeId] || 0) + 1;
    const seq = typeCounts[typeId];
    specs.push({
      ...def,
      id: `${typeId}_${i + 1}`,
      typeId,
      seq,
      pos: [0, 0, 0],
      rotY: 0,
      loc: "",
      locTh: "",
      locEn: "",
      support: "none",
    });
  }

  return specs;
}

// =========================================================
// 3. Place Classification & Scene Routing
// =========================================================

const RESIDENTIAL_BUILDING_TAGS = new Set([
  "residential",
  "house",
  "detached",
  "semidetached_house",
  "terrace",
  "bungalow",
  "apartments",
  "dormitory",
  "cabin",
  "farm",
  "static_caravan",
  "villa",
]);

const OFFICE_CLINIC_CATEGORIES = new Set([
  "hospital",
  "commercial",
  "school",
  "hotel",
  "bank",
  "police",
]);

const OFFICE_CLINIC_BUILDING_TAGS = new Set([
  "office",
  "hospital",
  "clinic",
  "commercial",
  "civic",
  "public",
  "school",
  "university",
  "college",
  "hotel",
  "government",
]);

/**
 * Determine which FPS raid scene a place should open.
 * Rules:
 *   - Residential / house buildings         -> "house"  (./raid-house.html)
 *   - Hospital / office / commercial / etc. -> "office" (./raid-office.html)
 *   - Shops / convenience / food / other    -> "store"  (./raid-store.html)
 */
export function resolveRaidScene(place) {
  if (!place) return "store";
  if (place.category === "residential") return "house";
  const bTag = String(place.tags?.building || "").toLowerCase();
  if (RESIDENTIAL_BUILDING_TAGS.has(bTag)) return "house";
  if (OFFICE_CLINIC_CATEGORIES.has(place.category) || OFFICE_CLINIC_BUILDING_TAGS.has(bTag)) {
    return "office";
  }
  return "store";
}

export function getRaidPageUrl(sceneType) {
  if (sceneType === "house") return "./raid-house.html";
  if (sceneType === "office") return "./raid-office.html";
  return "./raid-store.html";
}

/**
 * Combines OpenFreeMap buildings and POIs into a unified list of raidable places
 * around the player, associating POIs with overlapping/nearby building footprints
 * and classifying unnamed buildings into residential vs commercial.
 */
function hasRealPlaceName(tags, candidateName, labelTh, labelEn) {
  const t = tags || {};
  const explicitName = t["name:th"] || t.name || t["name:en"] || t["name:latin"];
  if (typeof explicitName === "string" && explicitName.trim().length > 0) {
    return true;
  }
  const cand = typeof candidateName === "string" ? candidateName.trim() : "";
  if (!cand) return false;
  if (
    cand === labelTh ||
    cand === labelEn ||
    cand === "สถานที่" ||
    cand === "Place"
  ) {
    return false;
  }
  if (cand === t.amenity || cand === t.shop || cand === t.building) {
    return false;
  }
  if (/^(node|way|relation)\/\d+$/i.test(cand)) return false;
  if (/^.+ #\d+$/.test(cand)) return false;
  return true;
}

export function buildRaidablePlaces(mapData, playerLat, playerLng, maxRadiusM = 210) {
  if (!mapData || !mapData.origin) return [];
  const origin = mapData.origin;
  const rawBuildings = Array.isArray(mapData.buildings) ? mapData.buildings : [];
  const rawPois = Array.isArray(mapData.pois) ? mapData.pois : [];

  // Filter out non-enterable water/bus_stop/park POIs from raid targets
  const raidablePois = rawPois.filter(
    (p) => !p.isWater && p.category !== "water" && p.category !== "bus_stop" && p.category !== "park"
  );

  // Precompute local XZ for each POI
  const poiWithXZ = raidablePois.map((p) => {
    const xz = latLngToMeters(p.lat, p.lng, origin.lat, origin.lng);
    return { poi: p, x: xz.x, z: xz.z, claimed: false };
  });

  const places = [];
  let houseCounter = 0;
  let bldgCounter = 0;

  for (const b of rawBuildings) {
    if (!b.footprint || b.footprint.length < 3) continue;
    const centroid = polygonCentroid(b.footprint);
    const ll = metersToLatLng(centroid.x, centroid.z, origin.lat, origin.lng);
    const dist = Math.round(haversineMeters(playerLat, playerLng, ll.lat, ll.lng));
    if (dist > maxRadiusM) continue;

    // Check if any POI lies inside this building footprint or within 14m of its centroid
    let matchedPoiEntry = null;
    let bestPoiDist = 14;
    for (const entry of poiWithXZ) {
      if (entry.claimed) continue;
      if (pointInPolygon(entry.x, entry.z, b.footprint)) {
        matchedPoiEntry = entry;
        bestPoiDist = 0;
        break;
      }
      const d = Math.hypot(entry.x - centroid.x, entry.z - centroid.z);
      if (d < bestPoiDist) {
        bestPoiDist = d;
        matchedPoiEntry = entry;
      }
    }

    const tags = { ...(b.tags || {}) };
    let name = "";
    let category = "other";
    let labelTh = "สถานที่";
    let labelEn = "Place";
    let emoji = "📍";
    let id = b.id;

    if (matchedPoiEntry) {
      matchedPoiEntry.claimed = true;
      const p = matchedPoiEntry.poi;
      Object.assign(tags, p.tags || {});
      const meta = classifyPlaceCategory(tags);
      name = p.name || meta.labelTh;
      category = p.category || meta.category;
      labelTh = meta.labelTh;
      labelEn = meta.labelEn;
      emoji = p.emoji || meta.emoji;
      id = p.id || b.id;
    } else {
      const meta = classifyPlaceCategory(tags);
      const bTag = String(tags.building || "yes").toLowerCase();
      const h = Number(b.height) || 8;
      if (meta.category !== "other") {
        category = meta.category;
        labelTh = meta.labelTh;
        labelEn = meta.labelEn;
        emoji = meta.emoji;
      } else if (RESIDENTIAL_BUILDING_TAGS.has(bTag) || (bTag === "yes" && h <= 12)) {
        category = "residential";
        labelTh = "บ้านพักอาศัย";
        labelEn = "Residential House";
        emoji = "🏠";
      } else {
        category = "commercial";
        labelTh = "อาคารพาณิชย์";
        labelEn = "Commercial Building";
        emoji = "🏢";
      }

      const rawName = tags["name:th"] || tags.name || tags["name:en"] || "";
      if (rawName) {
        name = rawName;
      } else if (category === "residential") {
        houseCounter++;
        name = `บ้านพักอาศัย #${houseCounter}`;
      } else {
        bldgCounter++;
        name = `${labelTh} #${bldgCounter}`;
      }
    }

    const isUnnamedNumbered = !hasRealPlaceName(
      tags,
      matchedPoiEntry ? matchedPoiEntry.poi.name : "",
      labelTh,
      labelEn
    );
    const deg = bearingDeg(playerLat, playerLng, ll.lat, ll.lng);
    const targetScene = resolveRaidScene({ category, tags });

    places.push({
      id,
      buildingId: b.id,
      name,
      category,
      labelTh,
      labelEn,
      emoji,
      tags,
      lat: ll.lat,
      lng: ll.lng,
      x: centroid.x,
      z: centroid.z,
      height: Number(b.height) || 8,
      distance: dist,
      bearingDeg: Math.round(deg),
      cardinalTh: cardinalDirection(deg, "th"),
      cardinalEn: cardinalDirection(deg, "en"),
      targetScene,
      isFromBuilding: true,
      isUnnamedNumbered,
    });
  }

  // Add remaining standalone POIs that were not merged into a building footprint
  for (const entry of poiWithXZ) {
    if (entry.claimed) continue;
    const p = entry.poi;
    const dist = Math.round(haversineMeters(playerLat, playerLng, p.lat, p.lng));
    if (dist > maxRadiusM) continue;
    const meta = classifyPlaceCategory(p.tags || {});
    const deg = bearingDeg(playerLat, playerLng, p.lat, p.lng);
    const category = p.category || meta.category;
    const targetScene = resolveRaidScene({ category, tags: p.tags });
    const isUnnamedNumbered = !hasRealPlaceName(
      p.tags,
      p.name,
      meta.labelTh,
      meta.labelEn
    );

    places.push({
      id: p.id,
      buildingId: null,
      name: p.name || meta.labelTh,
      category,
      labelTh: meta.labelTh,
      labelEn: meta.labelEn,
      emoji: p.emoji || meta.emoji,
      tags: p.tags || {},
      lat: p.lat,
      lng: p.lng,
      x: entry.x,
      z: entry.z,
      height: Number(p.height) || 8,
      distance: dist,
      bearingDeg: Math.round(deg),
      cardinalTh: cardinalDirection(deg, "th"),
      cardinalEn: cardinalDirection(deg, "en"),
      targetScene,
      isFromBuilding: false,
      isUnnamedNumbered,
    });
  }

  // Thin unnamed numbered buildings (e.g. "บ้านพักอาศัย #N", "อาคารพาณิชย์ #N"):
  // If a category has > 10 unnamed buildings in range, randomly sample 5-10 well-spread ones
  // using deterministic farthest-point sampling so they stay evenly distributed & stable.
  const cellLatThin = Number.isFinite(playerLat) ? Math.floor(playerLat * 700) : 0;
  const cellLngThin = Number.isFinite(playerLng) ? Math.floor(playerLng * 700) : 0;
  const keptNamed = [];
  const unnamedByCategory = new Map();
  for (const pl of places) {
    if (pl.isUnnamedNumbered) {
      if (!unnamedByCategory.has(pl.category)) unnamedByCategory.set(pl.category, []);
      unnamedByCategory.get(pl.category).push(pl);
    } else {
      keptNamed.push(pl);
    }
  }

  const thinnedUnnamed = [];
  for (const [cat, list] of unnamedByCategory.entries()) {
    let picked = list;
    if (list.length > 10) {
      let seed = fnv1a32(`thin_${cat}_${cellLatThin}_${cellLngThin}`) || 4242;
      const nextRand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const maxKeep = Math.min(10, list.length);
      const targetCount = 5 + Math.floor(nextRand() * (maxKeep - 5 + 1)); // 5..10

      // Sort by stable id before sampling so input order never changes results
      const pool = list
        .slice()
        .sort(
          (a, b) =>
            String(a.id).localeCompare(String(b.id)) ||
            a.x - b.x ||
            a.z - b.z
        );
      const selected = [];
      const firstIdx = Math.floor(nextRand() * pool.length);
      selected.push(pool.splice(firstIdx, 1)[0]);

      while (selected.length < targetCount && pool.length > 0) {
        let bestIdx = 0;
        let bestScore = -1;
        for (let i = 0; i < pool.length; i++) {
          const cand = pool[i];
          let minD = Infinity;
          for (let j = 0; j < selected.length; j++) {
            const d = Math.hypot(cand.x - selected[j].x, cand.z - selected[j].z);
            if (d < minD) minD = d;
          }
          // Farthest-point score with mild deterministic jitter for organic spread
          const score = minD * (0.82 + 0.36 * nextRand());
          if (score > bestScore) {
            bestScore = score;
            bestIdx = i;
          }
        }
        selected.push(pool.splice(bestIdx, 1)[0]);
      }
      picked = selected;
    }

    // Re-number cleanly #1..#N sorted by distance from player
    picked.sort((a, b) => a.distance - b.distance);
    picked.forEach((pl, idx) => {
      pl.name = cat === "residential" ? `บ้านพักอาศัย #${idx + 1}` : `${pl.labelTh} #${idx + 1}`;
      thinnedUnnamed.push(pl);
    });
  }

  places.length = 0;
  places.push(...keptNamed, ...thinnedUnnamed);
  houseCounter = places.filter((p) => p.category === "residential" && p.isUnnamedNumbered).length;

  // Fallback: guarantee at least 3 residential houses around the player so every location is playable
  const minResidential = 3;
  const existingHouses = places.filter((p) => p.targetScene === "house").length;
  if (existingHouses < minResidential && Number.isFinite(playerLat) && Number.isFinite(playerLng)) {
    const needed = minResidential - existingHouses;
    const cellLat = Math.floor(playerLat * 700); // ~160m spatial cell so fallback houses stay stable in same area
    const cellLng = Math.floor(playerLng * 700);
    let seed = fnv1a32(`fallback_houses_${cellLat}_${cellLng}`) || 1337;
    const nextRand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const baseAngle = nextRand() * Math.PI * 2;
    const waterways = Array.isArray(mapData.waterways) ? mapData.waterways : [];
    const playerXZ = latLngToMeters(playerLat, playerLng, origin.lat, origin.lng);

    for (let k = 0; k < needed; k++) {
      let chosen = null;
      for (let attempt = 0; attempt < 18; attempt++) {
        const ang = baseAngle + (k * ((Math.PI * 2) / Math.max(1, needed))) + (nextRand() - 0.5) * 0.85 + attempt * 0.35;
        const distM = 34 + nextRand() * Math.min(82, Math.max(35, maxRadiusM - 45));
        const dx = Math.cos(ang) * distM;
        const dz = Math.sin(ang) * distM;
        const localX = playerXZ.x + dx;
        const localZ = playerXZ.z + dz;
        if (waterways.length && isPointInWater(localX, localZ, waterways, 4)) continue;
        if (places.some((pl) => Math.hypot(pl.x - localX, pl.z - localZ) < 22)) continue;
        chosen = { localX, localZ };
        break;
      }
      if (!chosen) {
        const ang = baseAngle + k * ((Math.PI * 2) / Math.max(1, needed));
        const distM = 45 + k * 22;
        chosen = { localX: playerXZ.x + Math.cos(ang) * distM, localZ: playerXZ.z + Math.sin(ang) * distM };
      }

      const ll = metersToLatLng(chosen.localX, chosen.localZ, origin.lat, origin.lng);
      const dist = Math.round(haversineMeters(playerLat, playerLng, ll.lat, ll.lng));
      const deg = bearingDeg(playerLat, playerLng, ll.lat, ll.lng);
      houseCounter++;

      places.push({
        id: `fallback/house_${cellLat}_${cellLng}_${k + 1}`,
        buildingId: null,
        name: `บ้านพักอาศัย #${houseCounter}`,
        category: "residential",
        labelTh: "บ้านพักอาศัย (สุ่มพื้นที่)",
        labelEn: "Residential House (Fallback)",
        emoji: "🏠",
        tags: { building: "house", fallback: "yes" },
        lat: ll.lat,
        lng: ll.lng,
        x: chosen.localX,
        z: chosen.localZ,
        height: 7.2,
        distance: dist,
        bearingDeg: Math.round(deg),
        cardinalTh: cardinalDirection(deg, "th"),
        cardinalEn: cardinalDirection(deg, "en"),
        targetScene: "house",
        isFromBuilding: false,
        isFallback: true,
      });
    }
  }

  places.sort((a, b) => a.distance - b.distance);
  return places;
}

// =========================================================
// 4. Real-Time Vitals Engine (HP & Hunger) & Consumables
// =========================================================

export const VITALS_DAY_SECONDS = 86400; // 24 hours
export const VITALS_RATE_PER_SEC = 100 / VITALS_DAY_SECONDS; // 100% per 24h

export function getItemUseEffect(item) {
  if (!item) return { usable: false, hungerRestore: 0, healRestore: 0, staminaRestore: 0 };
  const key = item.typeId || item.id;
  const def = RAID_ITEM_CATALOG[key] || item;
  const hungerRestore = Number(def.hungerRestore) || 0;
  const healRestore = Number(def.healRestore) || 0;
  const staminaRestore = Number(def.staminaRestore) || 0;
  const usable = hungerRestore > 0 || healRestore > 0;

  let actionLabelTh = "ใช้";
  let actionLabelEn = "Use";
  const partsTh = [];
  const partsEn = [];
  if (healRestore > 0) {
    actionLabelTh = "รักษา";
    actionLabelEn = "Heal";
    partsTh.push(`+${healRestore}% HP`);
    partsEn.push(`+${healRestore}% HP`);
  }
  if (hungerRestore > 0) {
    actionLabelTh = def.group === "drink" ? "ดื่ม" : "กิน";
    actionLabelEn = def.group === "drink" ? "Drink" : "Eat";
    partsTh.push(`+${hungerRestore}% อิ่ม`);
    partsEn.push(`+${hungerRestore}% Hunger`);
  }
  if (staminaRestore > 0) {
    partsTh.push(`+${staminaRestore}% แรง`);
    partsEn.push(`+${staminaRestore}% Stamina`);
  }

  return {
    usable,
    hungerRestore,
    healRestore,
    staminaRestore,
    actionLabelTh,
    actionLabelEn,
    effectLabelTh: partsTh.join(" · "),
    effectLabelEn: partsEn.join(" · "),
  };
}

/**
 * Unified auto-sort order for backpack items (no separate category headers):
 *   0 = Bare Hands, 1 = Weapons (melee), 2 = Medicine (healRestore > 0),
 *   3 = Food/Drink (hungerRestore > 0), 4 = Throwable-only items.
 */
export function getInventorySortRank(item) {
  if (!item) return 9;
  if (item.kind === "hands") return 0;
  if (item.kind === "melee") return 1;
  const eff = getItemUseEffect(item);
  if (eff.healRestore > 0) return 2;
  if (eff.hungerRestore > 0) return 3;
  return 4;
}

export function createDebugInventoryItem(category) {
  const ts = Date.now();
  const rnd = Math.floor(Math.random() * 10000);
  if (category === "med") {
    const def = RAID_ITEM_CATALOG.medkit;
    return {
      uid: `dbg_med_${ts}_${rnd}`,
      id: def.id,
      typeId: def.id,
      kind: "throwable",
      nameTh: def.nameTh,
      nameEn: def.nameEn,
      icon: def.icon,
      color: def.color,
      shape: def.shape,
      isSupply: true,
      collectedAt: ts,
    };
  }
  if (category === "food") {
    const def = RAID_ITEM_CATALOG.canned;
    return {
      uid: `dbg_food_${ts}_${rnd}`,
      id: def.id,
      typeId: def.id,
      kind: "throwable",
      nameTh: def.nameTh,
      nameEn: def.nameEn,
      icon: def.icon,
      color: def.color,
      shape: def.shape,
      isSupply: true,
      collectedAt: ts,
    };
  }
  return {
    uid: `dbg_throw_${ts}_${rnd}`,
    id: "empty_can",
    typeId: "empty_can",
    kind: "throwable",
    nameTh: "กระป๋องเปล่า",
    nameEn: "Empty Can",
    icon: "🥫",
    color: 0xcbd5e1,
    shape: "can",
    isSupply: true,
    collectedAt: ts,
  };
}

/**
 * Advances HP and Hunger continuously over real-world elapsed time:
 * - Hunger decays from 100 -> 0 in exactly 24 hours.
 * - Health regenerates at 100% per 24 hours while (hunger > 0 OR hp < 25).
 */
export function advanceVitals(vitals, nowMs = Date.now()) {
  const prevHp = Number.isFinite(vitals?.hp) ? Math.max(0, Math.min(100, vitals.hp)) : 100;
  const prevHunger = Number.isFinite(vitals?.hunger) ? Math.max(0, Math.min(100, vitals.hunger)) : 100;
  const prevAt = Number.isFinite(vitals?.updatedAt) ? vitals.updatedAt : nowMs;
  const dtSec = Math.max(0, (nowMs - prevAt) / 1000);

  let hp = prevHp;
  let hunger = prevHunger;

  if (dtSec > 0) {
    const R = VITALS_RATE_PER_SEC;
    // Phase 1: while hunger > 0, hunger decays and HP regenerates toward 100%
    const tHunger = Math.min(dtSec, hunger / R);
    if (tHunger > 0) {
      hunger = Math.max(0, hunger - tHunger * R);
      hp = Math.min(100, hp + tHunger * R);
    }
    // Phase 2: remaining time with hunger === 0 -> HP still regens up to 25%
    const tRem = dtSec - tHunger;
    if (tRem > 0 && hp < 25) {
      hp = Math.min(25, hp + tRem * R);
    }
  }

  return {
    hp,
    hunger,
    updatedAt: nowMs,
    isRegening: hp < 100 && (hp < 25 || hunger > 0),
  };
}

export function applyConsumableEffect(vitals, item) {
  const eff = getItemUseEffect(item);
  if (!eff.usable) {
    return { applied: false, reason: "not_usable", hp: vitals.hp, hunger: vitals.hunger, hpDelta: 0, hungerDelta: 0, staminaRestore: 0 };
  }
  const curHp = Math.max(0, Math.min(100, Number(vitals.hp) || 0));
  const curHunger = Math.max(0, Math.min(100, Number(vitals.hunger) || 0));

  if (eff.healRestore > 0 && eff.hungerRestore === 0 && curHp >= 99.9) {
    return { applied: false, reason: "hp_full", hp: curHp, hunger: curHunger, hpDelta: 0, hungerDelta: 0, staminaRestore: 0 };
  }
  if (eff.hungerRestore > 0 && eff.healRestore === 0 && curHunger >= 99.9) {
    return { applied: false, reason: "hunger_full", hp: curHp, hunger: curHunger, hpDelta: 0, hungerDelta: 0, staminaRestore: 0 };
  }

  const nextHp = Math.min(100, curHp + eff.healRestore);
  const nextHunger = Math.min(100, curHunger + eff.hungerRestore);

  return {
    applied: true,
    reason: "ok",
    hp: nextHp,
    hunger: nextHunger,
    hpDelta: Math.round(nextHp - curHp),
    hungerDelta: Math.round(nextHunger - curHunger),
    staminaRestore: eff.staminaRestore,
  };
}

// =========================================================
// 5. Persistent Backpack, Vitals, Active Raid & Save Store
// =========================================================

const STORAGE_KEYS = {
  STATE: "geo_zombie_survival_state_v1",
  ACTIVE_RAID: "geo_zombie_active_raid_v1",
  MAP_POS: "geo_zombie_map_pos_v1",
};

function createStarterInventory() {
  return [
    { ...BATON_ITEM_DEF },
    {
      uid: "can_1",
      id: "empty_can",
      typeId: "empty_can",
      kind: "throwable",
      nameTh: "กระป๋องเปล่า",
      nameEn: "Empty Can",
      icon: "🥫",
      color: 0xcbd5e1,
      shape: "can",
      isSupply: true,
    },
    {
      uid: "can_2",
      id: "empty_can",
      typeId: "empty_can",
      kind: "throwable",
      nameTh: "กระป๋องเปล่า",
      nameEn: "Empty Can",
      icon: "🥫",
      color: 0xcbd5e1,
      shape: "can",
      isSupply: true,
    },
    {
      uid: "can_3",
      id: "empty_can",
      typeId: "empty_can",
      kind: "throwable",
      nameTh: "กระป๋องเปล่า",
      nameEn: "Empty Can",
      icon: "🥫",
      color: 0xcbd5e1,
      shape: "can",
      isSupply: true,
    },
  ];
}

function createDefaultState() {
  const now = Date.now();
  return {
    version: 2,
    inventory: createStarterInventory(),
    equippedUid: "baton",
    prevEquippedUid: "hands",
    vitals: {
      hp: 100,
      hunger: 100,
      updatedAt: now,
    },
    raidedPlaces: {},
    stats: {
      totalRaidsCompleted: 0,
      totalItemsCollected: 0,
    },
    updatedAt: now,
  };
}

function sanitizeInventoryItem(it) {
  if (!it || typeof it !== "object" || !it.uid) return null;
  const kind = it.kind || "throwable";
  const id = String(it.id || "item");
  const isLegacyCan = id === "empty_can";
  const clean = {
    uid: String(it.uid),
    id,
    kind,
    nameTh: isLegacyCan ? "กระป๋องเปล่า" : (it.nameTh || it.name || id || "ไอเท็ม"),
    nameEn: isLegacyCan ? "Empty Can" : (it.nameEn || it.name || id || "Item"),
    icon: it.icon || "📦",
    isSupply: kind === "throwable" ? true : Boolean(it.isSupply),
  };
  if (it.typeId || isLegacyCan) clean.typeId = String(it.typeId || id);
  if (typeof it.color === "number") clean.color = it.color;
  if (it.shape) clean.shape = String(it.shape);
  if (it.sourcePlace) clean.sourcePlace = String(it.sourcePlace);
  if (it.sourceCategory) clean.sourceCategory = String(it.sourceCategory);
  if (it.collectedAt) clean.collectedAt = Number(it.collectedAt);
  return clean;
}

export const RaidSessionStore = {
  loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STATE);
      if (!raw) {
        const def = createDefaultState();
        this.saveState(def);
        return def;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.inventory)) {
        const def = createDefaultState();
        this.saveState(def);
        return def;
      }
      const cleanedInv = parsed.inventory.map(sanitizeInventoryItem).filter(Boolean);
      if (!cleanedInv.some((x) => x.uid === "baton")) {
        cleanedInv.unshift({ ...BATON_ITEM_DEF });
      }
      const rawVitals = parsed.vitals || {
        hp: 100,
        hunger: 100,
        updatedAt: parsed.updatedAt || Date.now(),
      };
      const vitals = advanceVitals(rawVitals, Date.now());
      return {
        version: 2,
        inventory: cleanedInv,
        equippedUid: parsed.equippedUid || "baton",
        prevEquippedUid: parsed.prevEquippedUid || "hands",
        vitals: {
          hp: vitals.hp,
          hunger: vitals.hunger,
          updatedAt: vitals.updatedAt,
        },
        raidedPlaces: parsed.raidedPlaces && typeof parsed.raidedPlaces === "object" ? parsed.raidedPlaces : {},
        stats: {
          totalRaidsCompleted: Number(parsed.stats?.totalRaidsCompleted) || 0,
          totalItemsCollected: Number(parsed.stats?.totalItemsCollected) || 0,
        },
        updatedAt: parsed.updatedAt || Date.now(),
      };
    } catch (_) {
      return createDefaultState();
    }
  },

  saveState(state) {
    try {
      const now = Date.now();
      const v = state.vitals || { hp: 100, hunger: 100, updatedAt: now };
      const payload = {
        version: 2,
        inventory: (state.inventory || []).map(sanitizeInventoryItem).filter(Boolean),
        equippedUid: state.equippedUid || "baton",
        prevEquippedUid: state.prevEquippedUid || "hands",
        vitals: {
          hp: Math.max(0, Math.min(100, Number.isFinite(v.hp) ? v.hp : 100)),
          hunger: Math.max(0, Math.min(100, Number.isFinite(v.hunger) ? v.hunger : 100)),
          updatedAt: Number.isFinite(v.updatedAt) ? v.updatedAt : now,
        },
        raidedPlaces: state.raidedPlaces || {},
        stats: state.stats || { totalRaidsCompleted: 0, totalItemsCollected: 0 },
        updatedAt: now,
      };
      localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(payload));
      return payload;
    } catch (_) {
      return state;
    }
  },

  saveVitals(hp, hunger) {
    const st = this.loadState();
    st.vitals = {
      hp: Math.max(0, Math.min(100, Number.isFinite(hp) ? hp : st.vitals.hp)),
      hunger: Math.max(0, Math.min(100, Number.isFinite(hunger) ? hunger : st.vitals.hunger)),
      updatedAt: Date.now(),
    };
    return this.saveState(st);
  },

  saveInventory(inventory, equippedUid, prevEquippedUid) {
    const st = this.loadState();
    st.inventory = (inventory || []).map(sanitizeInventoryItem).filter(Boolean);
    if (equippedUid) st.equippedUid = equippedUid;
    if (prevEquippedUid) st.prevEquippedUid = prevEquippedUid;
    return this.saveState(st);
  },

  useItemByUid(uid) {
    const st = this.loadState();
    const idx = st.inventory.findIndex((x) => x.uid === uid);
    if (idx === -1) return { ok: false, reason: "not_found", state: st };
    const item = st.inventory[idx];
    const res = applyConsumableEffect(st.vitals, item);
    if (!res.applied) {
      return { ok: false, reason: res.reason, item, result: res, state: st };
    }
    st.inventory.splice(idx, 1);
    if (st.equippedUid === uid) st.equippedUid = "baton";
    if (st.prevEquippedUid === uid) st.prevEquippedUid = "hands";
    st.vitals = {
      hp: res.hp,
      hunger: res.hunger,
      updatedAt: Date.now(),
    };
    const saved = this.saveState(st);
    return { ok: true, item, result: res, state: saved };
  },

  recordRaidComplete(place, collectedInThisRaid) {
    const st = this.loadState();
    st.stats.totalRaidsCompleted = (st.stats.totalRaidsCompleted || 0) + 1;
    st.stats.totalItemsCollected = (st.stats.totalItemsCollected || 0) + (Number(collectedInThisRaid) || 0);
    if (place && place.id) {
      st.raidedPlaces[place.id] = {
        id: place.id,
        name: place.name || "สถานที่",
        category: place.category || "other",
        targetScene: place.targetScene || resolveRaidScene(place),
        collectedCount: Number(collectedInThisRaid) || 0,
        lastRaidedAt: Date.now(),
      };
    }
    return this.saveState(st);
  },

  resetState() {
    const def = createDefaultState();
    this.saveState(def);
    try {
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_RAID);
    } catch (_) {}
    return def;
  },

  setActiveRaid(place, returnUrl = "./raid-map.html") {
    const targetScene = place?.targetScene || resolveRaidScene(place);
    const defaultName = targetScene === "house"
      ? "บ้านพักอาศัย"
      : (targetScene === "office" ? "อาคารสำนักงาน / คลินิก 3 ชั้น" : "ร้านค้าใกล้เคียง");
    const defaultCat = targetScene === "house"
      ? "residential"
      : (targetScene === "office" ? "hospital" : "convenience");
    const defaultLabelTh = targetScene === "house"
      ? "บ้านพักอาศัย"
      : (targetScene === "office" ? "อาคารสำนักงาน / คลินิก" : "ร้านสะดวกซื้อ");
    const defaultLabelEn = targetScene === "house"
      ? "Residential House"
      : (targetScene === "office" ? "Office / Clinic (3F)" : "Convenience Store");
    const defaultEmoji = targetScene === "house" ? "🏠" : (targetScene === "office" ? "🏥" : "🏪");
    const payload = {
      id: place?.id || `place_${Date.now()}`,
      name: place?.name || defaultName,
      category: place?.category || defaultCat,
      labelTh: place?.labelTh || defaultLabelTh,
      labelEn: place?.labelEn || defaultLabelEn,
      emoji: place?.emoji || defaultEmoji,
      lat: place?.lat ?? null,
      lng: place?.lng ?? null,
      distance: place?.distance ?? 0,
      height: place?.height ?? 8,
      targetScene,
      returnUrl,
      startedAt: Date.now(),
    };
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_RAID, JSON.stringify(payload));
    } catch (_) {}
    return payload;
  },

  getActiveRaid(defaultScene = "store") {
    // Allow optional URL overrides (?name=...&category=...) for direct testing
    const params = new URLSearchParams(window.location.search);
    const qCat = params.get("category");
    const qName = params.get("name");
    let stored = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.ACTIVE_RAID);
      if (raw) stored = JSON.parse(raw);
    } catch (_) {}
    if (stored && stored.targetScene && stored.targetScene !== defaultScene) {
      stored = null;
    }

    const fallbackCat = defaultScene === "house"
      ? "residential"
      : (defaultScene === "office" ? "hospital" : "convenience");
    const category = qCat || stored?.category || fallbackCat;
    const meta = classifyPlaceCategory(
      category === "residential"
        ? { building: "residential" }
        : (category === "hospital" ? { amenity: "hospital" } : { shop: category === "convenience" ? "convenience" : "" })
    );
    const profile = getLootProfile(category);

    const fallbackName = defaultScene === "house"
      ? "บ้านเดี่ยว 2 ชั้น (หมู่บ้านจัดสรร)"
      : (defaultScene === "office" ? "อาคารสำนักงาน / คลินิก 3 ชั้น (2 คูหา)" : "ร้านสะดวกซื้อร้าง");

    return {
      id: params.get("id") || stored?.id || `direct_${defaultScene}`,
      name: qName || stored?.name || fallbackName,
      category,
      labelTh: stored?.labelTh || (category === "residential" ? "บ้านพักอาศัย" : meta.labelTh),
      labelEn: stored?.labelEn || (category === "residential" ? "Residential House" : meta.labelEn),
      emoji: stored?.emoji || (category === "residential" ? "🏠" : meta.emoji),
      lat: stored?.lat ?? null,
      lng: stored?.lng ?? null,
      distance: stored?.distance ?? 0,
      targetScene: defaultScene,
      returnUrl: stored?.returnUrl || "./raid-map.html",
      lootHintTh: profile.hintTh,
      lootHintEn: profile.hintEn,
    };
  },

  saveMapPosition(lat, lng, mode = "mock") {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    try {
      localStorage.setItem(
        STORAGE_KEYS.MAP_POS,
        JSON.stringify({ lat, lng, mode, ts: Date.now() })
      );
    } catch (_) {}
  },

  loadMapPosition() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.MAP_POS);
      if (!raw) return null;
      const p = JSON.parse(raw);
      if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
        return p;
      }
    } catch (_) {}
    return null;
  },
};
