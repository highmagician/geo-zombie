import {
  bearingDeg,
  closestPointOnSegment,
  getBoundingBox,
  haversineMeters,
  latLngToMeters,
  latLonToTilePx,
  lonLatToTileXY,
  pointInPolygon,
  tilePxToLatLon,
} from "./geo.js";

export const DEFAULT_VECTOR_TILE_ZOOM = 14;
export const DEFAULT_OPENFREEMAP_URL =
  "https://tiles.openfreemap.org/planet/latest/{z}/{x}/{y}.pbf";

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
  "height",
  "bridge",
  "layer",
  "waterway",
  "natural",
  "leisure",
  "landuse",
  "amenity",
  "shop",
  "tourism",
  "oneway",
  "lanes",
];

export const DEFAULT_MVT_LAYERS = new Set([
  "building",
  "transportation",
  "transportation_name",
  "water",
  "waterway",
  "park",
  "landcover",
  "landuse",
  "poi",
]);

const utf8Decoder = new TextDecoder("utf-8");

// =========================================================
// 1. Pure-JS Mapbox Vector Tile (.pbf) Protobuf Decoder
// =========================================================

export function decodeMVT(buf, neededLayers = DEFAULT_MVT_LAYERS) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.length;

  function readVarint(st) {
    let val = 0;
    let shift = 0;
    let mult = 1;
    while (st.p < st.end) {
      const b = bytes[st.p++];
      if (shift < 28) {
        val |= (b & 0x7f) << shift;
        shift += 7;
        mult *= 128;
      } else {
        val += (b & 0x7f) * mult;
        mult *= 128;
      }
      if (b < 0x80) break;
    }
    return val >>> 0 === val ? val : val;
  }

  function readVarint64Signed(st) {
    let lo = 0;
    let hi = 0;
    let i = 0;
    while (st.p < st.end) {
      const b = bytes[st.p++];
      const low7 = b & 0x7f;
      if (i < 4) {
        lo |= low7 << (i * 7);
      } else if (i === 4) {
        lo |= (low7 & 0x0f) << 28;
        hi |= low7 >>> 4;
      } else if (i < 9) {
        hi |= low7 << ((i - 4) * 7 - 4);
      }
      i++;
      if (b < 0x80) break;
    }
    return hi * 4294967296 + (lo >>> 0);
  }

  function zigzag32(n) {
    return (n >>> 1) ^ -(n & 1);
  }

  function skipField(st, wt) {
    if (wt === 0) readVarint(st);
    else if (wt === 1) st.p += 8;
    else if (wt === 2) st.p += readVarint(st);
    else if (wt === 5) st.p += 4;
    else st.p = st.end;
  }

  function readPackedUint32(endPos, st) {
    const out = [];
    while (st.p < endPos) out.push(readVarint(st) >>> 0);
    return out;
  }

  function readValue(start, end) {
    const st = { p: start, end };
    let val = null;
    while (st.p < st.end) {
      const tag = readVarint(st);
      const field = tag >>> 3;
      const wt = tag & 7;
      if (field === 1 && wt === 2) {
        const l = readVarint(st);
        val = utf8Decoder.decode(bytes.subarray(st.p, st.p + l));
        st.p += l;
      } else if (field === 2 && wt === 5) {
        val = dv.getFloat32(st.p, true);
        st.p += 4;
      } else if (field === 3 && wt === 1) {
        val = dv.getFloat64(st.p, true);
        st.p += 8;
      } else if (field === 4 && wt === 0) {
        val = readVarint64Signed(st);
      } else if (field === 5 && wt === 0) {
        val = readVarint(st);
      } else if (field === 6 && wt === 0) {
        const v = readVarint(st);
        val = v % 2 === 0 ? v / 2 : -((v + 1) / 2);
      } else if (field === 7 && wt === 0) {
        val = readVarint(st) !== 0;
      } else {
        skipField(st, wt);
      }
    }
    return val;
  }

  function decodeGeom(geomInts, type) {
    const rings = [];
    let ring = null;
    let x = 0;
    let y = 0;
    let i = 0;
    const n = geomInts.length;
    while (i < n) {
      const cmdInt = geomInts[i++];
      const cmd = cmdInt & 0x7;
      const count = cmdInt >>> 3;
      if (cmd === 1) {
        for (let c = 0; c < count && i + 1 < n; c++) {
          x += zigzag32(geomInts[i++]);
          y += zigzag32(geomInts[i++]);
          if (type === 1) {
            rings.push([[x, y]]);
          } else {
            ring = [[x, y]];
            rings.push(ring);
          }
        }
      } else if (cmd === 2) {
        for (let c = 0; c < count && i + 1 < n; c++) {
          x += zigzag32(geomInts[i++]);
          y += zigzag32(geomInts[i++]);
          if (ring) ring.push([x, y]);
        }
      } else if (cmd === 7) {
        if (ring && ring.length > 0) {
          const f = ring[0];
          const l = ring[ring.length - 1];
          if (f[0] !== l[0] || f[1] !== l[1]) ring.push([f[0], f[1]]);
        }
      }
    }
    return rings;
  }

  function readFeature(start, end) {
    const st = { p: start, end };
    let id = 0;
    let type = 0;
    let tagInts = null;
    let geomInts = null;
    while (st.p < st.end) {
      const tag = readVarint(st);
      const field = tag >>> 3;
      const wt = tag & 7;
      if (field === 1 && wt === 0) {
        id = readVarint(st);
      } else if (field === 2 && wt === 2) {
        const l = readVarint(st);
        tagInts = readPackedUint32(st.p + l, st);
      } else if (field === 3 && wt === 0) {
        type = readVarint(st);
      } else if (field === 4 && wt === 2) {
        const l = readVarint(st);
        geomInts = readPackedUint32(st.p + l, st);
      } else {
        skipField(st, wt);
      }
    }
    return { id, type, tagInts, geomInts };
  }

  function readLayer(start, end) {
    const st = { p: start, end };
    let name = "";
    let extent = 4096;
    const keys = [];
    const values = [];
    const rawFeatures = [];
    while (st.p < st.end) {
      const tag = readVarint(st);
      const field = tag >>> 3;
      const wt = tag & 7;
      if (field === 1 && wt === 2) {
        const l = readVarint(st);
        name = utf8Decoder.decode(bytes.subarray(st.p, st.p + l));
        st.p += l;
      } else if (field === 2 && wt === 2) {
        const l = readVarint(st);
        rawFeatures.push(readFeature(st.p, st.p + l));
        st.p += l;
      } else if (field === 3 && wt === 2) {
        const l = readVarint(st);
        keys.push(utf8Decoder.decode(bytes.subarray(st.p, st.p + l)));
        st.p += l;
      } else if (field === 4 && wt === 2) {
        const l = readVarint(st);
        values.push(readValue(st.p, st.p + l));
        st.p += l;
      } else if (field === 5 && wt === 0) {
        extent = readVarint(st) || 4096;
      } else {
        skipField(st, wt);
      }
    }
    if (neededLayers && !neededLayers.has(name)) return null;

    const features = [];
    for (const rf of rawFeatures) {
      if (!rf.geomInts || rf.geomInts.length === 0) continue;
      const props = {};
      if (rf.tagInts) {
        for (let i = 0; i + 1 < rf.tagInts.length; i += 2) {
          const k = keys[rf.tagInts[i]];
          if (k !== undefined) props[k] = values[rf.tagInts[i + 1]];
        }
      }
      features.push({
        id: rf.id,
        type: rf.type,
        props,
        rings: decodeGeom(rf.geomInts, rf.type),
      });
    }
    return { name, extent, features };
  }

  const layers = {};
  const root = { p: 0, end: len };
  while (root.p < root.end) {
    const tag = readVarint(root);
    const field = tag >>> 3;
    const wt = tag & 7;
    if (field === 3 && wt === 2) {
      const l = readVarint(root);
      const layer = readLayer(root.p, root.p + l);
      if (layer && layer.name) layers[layer.name] = layer;
      root.p += l;
    } else {
      skipField(root, wt);
    }
  }
  return layers;
}

function ringSignedArea(ring) {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return a * 0.5;
}

function ringTouchesPxBox(ring, minPx, maxPx, minPy, maxPy) {
  let rMinX = Infinity;
  let rMaxX = -Infinity;
  let rMinY = Infinity;
  let rMaxY = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const x = ring[i][0];
    const y = ring[i][1];
    if (x < rMinX) rMinX = x;
    if (x > rMaxX) rMaxX = x;
    if (y < rMinY) rMinY = y;
    if (y > rMaxY) rMaxY = y;
  }
  return !(rMaxX < minPx || rMinX > maxPx || rMaxY < minPy || rMinY > maxPy);
}

async function maybeGunzipBytes(bytes) {
  if (
    bytes.length >= 2 &&
    bytes[0] === 0x1f &&
    bytes[1] === 0x8b &&
    typeof DecompressionStream !== "undefined"
  ) {
    const ds = new DecompressionStream("gzip");
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }
  return bytes;
}

function mapOpenMapTilesPoiTags(props) {
  const name =
    props["name:th"] || props.name || props["name:latin"] || props["name:en"] || "";
  const cls = String(props.class || "").toLowerCase();
  const sub = String(props.subclass || cls).toLowerCase();
  const tags = {};
  if (name) tags.name = String(name);
  if (props["name:th"]) tags["name:th"] = String(props["name:th"]);
  if (props["name:en"]) tags["name:en"] = String(props["name:en"]);

  if (sub === "bus_stop" || cls === "bus") {
    tags.highway = "bus_stop";
  } else if (sub === "place_of_worship" || cls === "place_of_worship") {
    tags.amenity = "place_of_worship";
  } else if (
    ["hospital", "clinic", "doctors", "dentist", "pharmacy"].includes(sub) ||
    cls === "hospital"
  ) {
    tags.amenity = sub === "hospital" || cls === "hospital" ? "hospital" : sub;
  } else if (
    ["school", "university", "college", "kindergarten"].includes(sub) ||
    cls === "school" ||
    cls === "college"
  ) {
    tags.amenity = ["school", "university", "college", "kindergarten"].includes(sub)
      ? sub
      : cls;
  } else if (
    [
      "cafe",
      "restaurant",
      "fast_food",
      "food_court",
      "bar",
      "pub",
      "bank",
      "atm",
      "fuel",
      "police",
      "post_office",
      "marketplace",
      "parking",
      "toilets",
      "library",
      "cinema",
      "theatre",
    ].includes(sub)
  ) {
    tags.amenity = sub;
  } else if (
    cls === "lodging" ||
    ["hotel", "hostel", "motel", "guest_house", "museum", "attraction"].includes(
      sub
    )
  ) {
    tags.tourism = [
      "hotel",
      "hostel",
      "motel",
      "guest_house",
      "museum",
      "attraction",
    ].includes(sub)
      ? sub
      : "hotel";
  } else if (
    cls === "park" ||
    ["park", "garden", "playground", "stadium", "sports_centre"].includes(sub)
  ) {
    tags.leisure = sub || "park";
  } else if (
    cls === "shop" ||
    cls === "grocery" ||
    cls === "clothing_store" ||
    cls === "alcohol_shop" ||
    cls === "laundry" ||
    [
      "convenience",
      "supermarket",
      "mall",
      "department_store",
      "bakery",
      "clothes",
      "beauty",
      "hairdresser",
      "electronics",
      "mobile_phone",
      "hardware",
      "books",
      "kiosk",
    ].includes(sub)
  ) {
    tags.shop = sub || "convenience";
  } else if (sub) {
    tags.amenity = sub;
  }
  return tags;
}

// =========================================================
// 2. OpenFreeMap Vector Tile Client (z14 .pbf + LRU Memory Cache)
// =========================================================

export class OpenFreeMapClient {
  constructor(options = {}) {
    this.urlTemplate = options.urlTemplate || DEFAULT_OPENFREEMAP_URL;
    this.zoom = options.zoom ?? DEFAULT_VECTOR_TILE_ZOOM;
    this.timeoutMs = options.timeoutMs ?? 7000;
    this.maxCachedTiles = options.maxCachedTiles ?? 16;
    this.neededLayers = options.neededLayers || DEFAULT_MVT_LAYERS;
    this.tileCache = new Map();
    this._inFlight = new Map();
  }

  prefetchTile(lat, lng) {
    const { tx, ty } = lonLatToTileXY(lng, lat, this.zoom);
    return this.fetchTile(tx, ty, this.zoom).catch(() => null);
  }

  async fetchTile(tx, ty, z = this.zoom) {
    const key = `${z}/${tx}/${ty}`;
    if (this.tileCache.has(key)) return this.tileCache.get(key);
    if (this._inFlight.has(key)) return this._inFlight.get(key);

    const url = this.urlTemplate
      .replace("{z}", z)
      .replace("{x}", tx)
      .replace("{y}", ty);

    const promise = (async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        if (res.status === 204 || res.status === 404) {
          const empty = {};
          this.tileCache.set(key, empty);
          return empty;
        }
        if (!res.ok) throw new Error(`Vector tile HTTP ${res.status}`);
        const rawBytes = new Uint8Array(await res.arrayBuffer());
        const pbfBytes = await maybeGunzipBytes(rawBytes);
        const layers = decodeMVT(pbfBytes, this.neededLayers);
        if (this.tileCache.size >= this.maxCachedTiles) {
          const oldest = this.tileCache.keys().next().value;
          this.tileCache.delete(oldest);
        }
        this.tileCache.set(key, layers);
        return layers;
      } finally {
        clearTimeout(timer);
        this._inFlight.delete(key);
      }
    })();

    this._inFlight.set(key, promise);
    return promise;
  }

  clearTileCache() {
    this.tileCache.clear();
  }

  async fetchElements(lat, lng, radiusM = 240) {
    const z = this.zoom;
    const { minLat, maxLat, minLng, maxLng } = getBoundingBox(
      lat,
      lng,
      radiusM + 48
    );

    const tMin = lonLatToTileXY(minLng, maxLat, z);
    const tMax = lonLatToTileXY(maxLng, minLat, z);
    const tileCoords = [];
    for (let tx = tMin.tx; tx <= tMax.tx; tx++) {
      for (let ty = tMin.ty; ty <= tMax.ty; ty++) {
        tileCoords.push({ tx, ty });
      }
    }

    const decodedTiles = await Promise.all(
      tileCoords.map(async ({ tx, ty }) => ({
        tx,
        ty,
        layers: await this.fetchTile(tx, ty, z),
      }))
    );

    const elements = [];
    let synthId = 1;
    const seenBuildings = new Set();
    const roadNameLines = [];
    const roadElements = [];

    const projectRing = (ring, tx, ty, extent) =>
      ring.map(([px, py]) => tilePxToLatLon(tx, ty, z, px, py, extent));

    const getTilePxBox = (tx, ty, extent) => {
      const tl = latLonToTilePx(maxLat, minLng, tx, ty, z, extent);
      const br = latLonToTilePx(minLat, maxLng, tx, ty, z, extent);
      return { minPx: tl.px, maxPx: br.px, minPy: tl.py, maxPy: br.py };
    };

    // Pass A: Collect road names from transportation_name
    for (const { tx, ty, layers } of decodedTiles) {
      const tn = layers.transportation_name;
      if (!tn) continue;
      const pb = getTilePxBox(tx, ty, tn.extent);
      for (const feat of tn.features) {
        const name =
          feat.props["name:th"] ||
          feat.props.name ||
          feat.props["name:latin"] ||
          feat.props["name:en"];
        if (!name) continue;
        for (const ring of feat.rings) {
          if (
            ring.length < 2 ||
            !ringTouchesPxBox(ring, pb.minPx, pb.maxPx, pb.minPy, pb.maxPy)
          ) {
            continue;
          }
          const geom = projectRing(ring, tx, ty, tn.extent);
          roadNameLines.push({ name: String(name), geom });
        }
      }
    }

    // Pass B: Convert OpenMapTiles layers into OSM-compatible elements
    for (const { tx, ty, layers } of decodedTiles) {
      // 1. Buildings
      const bLayer = layers.building;
      if (bLayer) {
        const pb = getTilePxBox(tx, ty, bLayer.extent);
        for (const feat of bLayer.features) {
          if (feat.type !== 3 || feat.props.hide_3d) continue;
          const outerRings = [];
          for (const r of feat.rings) {
            if (
              r.length >= 4 &&
              ringTouchesPxBox(r, pb.minPx, pb.maxPx, pb.minPy, pb.maxPy) &&
              ringSignedArea(r) > 0
            ) {
              outerRings.push(r);
            }
          }
          if (outerRings.length === 0 && feat.rings.length > 0) {
            let bestR = null;
            let bestA = 0;
            for (const r of feat.rings) {
              if (
                r.length < 4 ||
                !ringTouchesPxBox(r, pb.minPx, pb.maxPx, pb.minPy, pb.maxPy)
              ) {
                continue;
              }
              const a = Math.abs(ringSignedArea(r));
              if (a > bestA) {
                bestA = a;
                bestR = r;
              }
            }
            if (bestR) outerRings.push(bestR);
          }

          for (const r of outerRings) {
            const geom = projectRing(r, tx, ty, bLayer.extent);
            let cLat = 0;
            let cLon = 0;
            const cnt = geom.length - 1;
            for (let i = 0; i < cnt; i++) {
              cLat += geom[i].lat;
              cLon += geom[i].lon;
            }
            cLat /= cnt;
            cLon /= cnt;
            const bKey = `${Math.round(cLat * 50000)},${Math.round(cLon * 50000)}`;
            if (seenBuildings.has(bKey)) continue;
            seenBuildings.add(bKey);

            const tags = { building: feat.props.class || "yes" };
            if (
              typeof feat.props.render_height === "number" &&
              feat.props.render_height > 0
            ) {
              tags.height = String(feat.props.render_height);
              tags["building:levels"] = String(
                Math.max(1, Math.round(feat.props.render_height / 3.4))
              );
            }
            elements.push({
              type: "way",
              id: feat.id || synthId++,
              tags,
              geometry: geom,
            });
          }
        }
      }

      // 2. Transportation (Roads, Alleys, Bridges, Footpaths)
      const tLayer = layers.transportation;
      if (tLayer) {
        const pb = getTilePxBox(tx, ty, tLayer.extent);
        for (const feat of tLayer.features) {
          if (feat.type !== 2) continue;
          const cls = String(feat.props.class || "").toLowerCase();
          if (["rail", "transit", "ferry", "aerialway", "raceway"].includes(cls)) {
            continue;
          }
          const sub = String(feat.props.subclass || "").toLowerCase();
          let highway = cls;
          if (cls === "minor" || cls === "track") highway = "residential";
          else if (cls === "busway") highway = "secondary";
          else if (cls === "path") {
            if (sub === "steps") highway = "steps";
            else if (sub === "cycleway") highway = "cycleway";
            else highway = "footway";
          }
          if (!highway) continue;

          for (const r of feat.rings) {
            if (
              r.length < 2 ||
              !ringTouchesPxBox(r, pb.minPx, pb.maxPx, pb.minPy, pb.maxPy)
            ) {
              continue;
            }
            const geom = projectRing(r, tx, ty, tLayer.extent);
            const tags = { highway };
            if (feat.props.brunnel === "bridge") tags.bridge = "yes";
            if (feat.props.layer !== undefined) tags.layer = String(feat.props.layer);
            if (feat.props.oneway === 1 || feat.props.oneway === -1) {
              tags.oneway = "yes";
            }
            const roadEl = {
              type: "way",
              id: feat.id || synthId++,
              tags,
              geometry: geom,
            };
            roadElements.push(roadEl);
            elements.push(roadEl);
          }
        }
      }

      // 3. Water polygons
      const wLayer = layers.water;
      if (wLayer) {
        const pb = getTilePxBox(tx, ty, wLayer.extent);
        for (const feat of wLayer.features) {
          if (feat.type !== 3) continue;
          for (const r of feat.rings) {
            if (
              r.length < 4 ||
              !ringTouchesPxBox(r, pb.minPx, pb.maxPx, pb.minPy, pb.maxPy) ||
              ringSignedArea(r) <= 0
            ) {
              continue;
            }
            elements.push({
              type: "way",
              id: feat.id || synthId++,
              tags: { natural: "water", water: feat.props.class || "river" },
              geometry: projectRing(r, tx, ty, wLayer.extent),
            });
          }
        }
      }

      // 4. Waterways
      const wwLayer = layers.waterway;
      if (wwLayer) {
        const pb = getTilePxBox(tx, ty, wwLayer.extent);
        for (const feat of wwLayer.features) {
          if (feat.type !== 2) continue;
          for (const r of feat.rings) {
            if (
              r.length < 2 ||
              !ringTouchesPxBox(r, pb.minPx, pb.maxPx, pb.minPy, pb.maxPy)
            ) {
              continue;
            }
            const tags = { waterway: feat.props.class || "canal" };
            const wName = feat.props["name:th"] || feat.props.name;
            if (wName) tags.name = String(wName);
            elements.push({
              type: "way",
              id: feat.id || synthId++,
              tags,
              geometry: projectRing(r, tx, ty, wwLayer.extent),
            });
          }
        }
      }

      // 5. Parks, Landcover & Landuse
      for (const lname of ["park", "landcover", "landuse"]) {
        const lLayer = layers[lname];
        if (!lLayer) continue;
        const pb = getTilePxBox(tx, ty, lLayer.extent);
        for (const feat of lLayer.features) {
          if (feat.type !== 3) continue;
          const cls = String(feat.props.class || "").toLowerCase();
          let tags = null;
          if (lname === "park") tags = { leisure: "park" };
          else if (lname === "landcover" && ["grass", "wood", "wetland"].includes(cls)) {
            tags = cls === "wood" ? { natural: "wood" } : { landuse: "grass" };
          } else if (
            lname === "landuse" &&
            [
              "park",
              "cemetery",
              "stadium",
              "pitch",
              "playground",
              "school",
              "university",
              "hospital",
              "residential",
              "commercial",
              "retail",
              "industrial",
            ].includes(cls)
          ) {
            tags = { landuse: cls };
          }
          if (!tags) continue;
          for (const r of feat.rings) {
            if (
              r.length < 4 ||
              !ringTouchesPxBox(r, pb.minPx, pb.maxPx, pb.minPy, pb.maxPy) ||
              ringSignedArea(r) <= 0
            ) {
              continue;
            }
            elements.push({
              type: "way",
              id: feat.id || synthId++,
              tags,
              geometry: projectRing(r, tx, ty, lLayer.extent),
            });
          }
        }
      }

      // 6. POIs
      const pLayer = layers.poi;
      if (pLayer) {
        const pb = getTilePxBox(tx, ty, pLayer.extent);
        for (const feat of pLayer.features) {
          if (feat.type !== 1) continue;
          for (const r of feat.rings) {
            if (!r[0]) continue;
            const px = r[0][0];
            const py = r[0][1];
            if (px < pb.minPx || px > pb.maxPx || py < pb.minPy || py > pb.maxPy) {
              continue;
            }
            const pt = tilePxToLatLon(tx, ty, z, px, py, pLayer.extent);
            const tags = mapOpenMapTilesPoiTags(feat.props);
            if (Object.keys(tags).length > 0) {
              elements.push({
                type: "node",
                id: feat.id || synthId++,
                lat: pt.lat,
                lon: pt.lon,
                tags,
              });
            }
          }
        }
      }
    }

    // Pass C: Attach road names from transportation_name
    if (roadNameLines.length > 0 && roadElements.length > 0) {
      const cosLat = Math.cos((lat * Math.PI) / 180) || 1;
      for (const rEl of roadElements) {
        if (rEl.tags.name) continue;
        const mid = rEl.geometry[Math.floor(rEl.geometry.length / 2)];
        let bestName = null;
        let bestDistSq = 24 * 24;
        for (const rn of roadNameLines) {
          for (let i = 0; i < rn.geom.length; i++) {
            const p = rn.geom[i];
            const dy = (p.lat - mid.lat) * 110540;
            const dx = (p.lon - mid.lon) * 111320 * cosLat;
            const dSq = dx * dx + dy * dy;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestName = rn.name;
            }
          }
        }
        if (bestName) rEl.tags.name = bestName;
      }
    }

    return elements;
  }
}

// =========================================================
// 3. Road Width, Place Classification & Spatial Query Utilities
// =========================================================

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

export function classifyPlaceCategory(tags = {}) {
  const a = String(tags.amenity || "").toLowerCase();
  const s = String(tags.shop || "").toLowerCase();
  const t = String(tags.tourism || "").toLowerCase();
  const l = String(tags.leisure || "").toLowerCase();
  const b = String(tags.building || "").toLowerCase();

  if (tags.waterway || tags.natural === "water") {
    return { category: "water", labelTh: "แหล่งน้ำ", labelEn: "Water", emoji: "💧" };
  }
  if (tags.highway === "bus_stop" || a === "bus_station") {
    return { category: "bus_stop", labelTh: "ป้ายรถเมล์", labelEn: "Bus Stop", emoji: "🚌" };
  }
  if (a === "hospital" || a === "clinic" || a === "doctors" || a === "dentist") {
    return { category: "hospital", labelTh: "สถานพยาบาล", labelEn: "Hospital", emoji: "🏥" };
  }
  if (a === "pharmacy" || s === "chemist") {
    return { category: "pharmacy", labelTh: "ร้านขายยา", labelEn: "Pharmacy", emoji: "💊" };
  }
  if (a === "place_of_worship" || b === "temple" || b === "church" || b === "mosque") {
    return { category: "temple", labelTh: "ศาสนสถาน", labelEn: "Temple", emoji: "🛕" };
  }
  if (["school", "university", "college", "kindergarten"].includes(a)) {
    return { category: "school", labelTh: "สถานศึกษา", labelEn: "School", emoji: "🏫" };
  }
  if (["convenience", "supermarket", "grocery", "kiosk", "department_store", "mall"].includes(s)) {
    return { category: "convenience", labelTh: "ร้านสะดวกซื้อ", labelEn: "Convenience", emoji: "🏪" };
  }
  if (a === "cafe" || s === "coffee" || s === "bakery") {
    return { category: "cafe", labelTh: "คาเฟ่", labelEn: "Cafe", emoji: "☕" };
  }
  if (["restaurant", "fast_food", "food_court", "bar", "pub"].includes(a)) {
    return { category: "restaurant", labelTh: "ร้านอาหาร", labelEn: "Restaurant", emoji: "🍽️" };
  }
  if (["hotel", "hostel", "motel", "guest_house"].includes(t)) {
    return { category: "hotel", labelTh: "ที่พัก", labelEn: "Hotel", emoji: "🏨" };
  }
  if (a === "bank" || a === "atm") {
    return { category: "bank", labelTh: "ธนาคาร", labelEn: "Bank", emoji: "🏦" };
  }
  if (a === "fuel") {
    return { category: "fuel", labelTh: "ปั๊มน้ำมัน", labelEn: "Fuel", emoji: "⛽" };
  }
  if (a === "police") {
    return { category: "police", labelTh: "สถานีตำรวจ", labelEn: "Police", emoji: "🚓" };
  }
  if (l === "park" || l === "garden" || l === "playground" || l === "stadium") {
    return { category: "park", labelTh: "สวนสาธารณะ", labelEn: "Park", emoji: "🌳" };
  }
  if (s) {
    return { category: "shop", labelTh: "ร้านค้า", labelEn: "Shop", emoji: "🛍️" };
  }
  if (b === "residential" || b === "house" || b === "apartments") {
    return { category: "residential", labelTh: "ที่พักอาศัย", labelEn: "Residential", emoji: "🏠" };
  }
  if (b === "commercial" || b === "retail" || b === "office") {
    return { category: "commercial", labelTh: "อาคารพาณิชย์", labelEn: "Commercial", emoji: "🏢" };
  }
  return { category: "other", labelTh: "สถานที่", labelEn: "Place", emoji: "📍" };
}

export function defaultClassifyPoi(id, tags, lat, lng, distance) {
  const t = tags || {};
  const name = t["name:th"] || t.name || t["name:en"] || "";
  const meta = classifyPlaceCategory(t);
  let height = 8;
  if (t.height) {
    const h = parseFloat(t.height);
    if (!Number.isNaN(h) && h > 0) height = Math.min(60, Math.max(3.5, h));
  } else if (t["building:levels"]) {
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
    name: name || meta.labelTh || t.amenity || t.shop || t.building || id,
    category: meta.category,
    emoji: meta.emoji,
    tags: t,
    lat,
    lng,
    distance: Math.round(distance),
    height,
    isWater,
  };
}

export function snapToNearestRoad(x, z, roads = []) {
  let best = null;
  for (const road of roads) {
    const pts = road.points || road.pts || [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const cp = closestPointOnSegment(x, z, a.x, a.z, b.x, b.z);
      if (!best || cp.distSq < best.distSq) {
        best = {
          x: cp.x,
          z: cp.z,
          distM: Math.sqrt(cp.distSq),
          distSq: cp.distSq,
          road,
        };
      }
    }
  }
  return best;
}

export function isPointInWater(x, z, waterways = [], padM = 0) {
  for (const w of waterways) {
    const pts = w.points || w.pts || [];
    if (w.isPolygon && pts.length >= 3) {
      if (pointInPolygon(x, z, pts)) return true;
      if (padM > 0) {
        const padSq = padM * padM;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          if (closestPointOnSegment(x, z, a.x, a.z, b.x, b.z).distSq < padSq) {
            return true;
          }
        }
      }
    } else if (pts.length >= 2) {
      const halfW = (w.width || 8) * 0.5 + padM;
      const halfWSq = halfW * halfW;
      for (let i = 0; i < pts.length - 1; i++) {
        if (
          closestPointOnSegment(x, z, pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z)
            .distSq < halfWSq
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

export function findBuildingAtPoint(x, z, buildings = []) {
  for (const b of buildings) {
    const poly = b.footprint || b.pts;
    if (poly && poly.length >= 3 && pointInPolygon(x, z, poly)) {
      return b;
    }
  }
  return null;
}

export function filterPoisByCategory(pois = [], categories) {
  if (!categories) return pois.slice();
  const catSet = new Set(Array.isArray(categories) ? categories : [categories]);
  return pois.filter((p) => {
    const cat = p.category || classifyPlaceCategory(p.tags).category;
    return catSet.has(cat);
  });
}

export function findPoisWithinRadius(lat, lng, pois = [], maxRadiusM = 200, category = null) {
  const filtered = category ? filterPoisByCategory(pois, category) : pois;
  const out = [];
  for (const poi of filtered) {
    const d = haversineMeters(lat, lng, poi.lat, poi.lng);
    if (d <= maxRadiusM) {
      out.push({
        ...poi,
        distance: Math.round(d),
        bearing: Math.round(bearingDeg(lat, lng, poi.lat, poi.lng)),
      });
    }
  }
  out.sort((a, b) => a.distance - b.distance);
  return out;
}

export function findNearestPoi(lat, lng, pois = [], category = null) {
  const filtered = category ? filterPoisByCategory(pois, category) : pois;
  let best = null;
  let bestDist = Infinity;
  for (const poi of filtered) {
    const d = haversineMeters(lat, lng, poi.lat, poi.lng);
    if (d < bestDist) {
      bestDist = d;
      best = {
        ...poi,
        distance: Math.round(d),
        bearing: Math.round(bearingDeg(lat, lng, poi.lat, poi.lng)),
      };
    }
  }
  return best;
}

// =========================================================
// 4. LocalStorage Cache for Slimmed OSM Elements
// =========================================================

export class OsmCache {
  constructor(options = {}) {
    this.storageKey = options.storageKey || "geo_radar_osm_cache_v2";
    this.maxDistanceM = options.maxDistanceM ?? 450;
    this.freshMs = options.freshMs ?? 15 * 60 * 1000; // 15 min
    this.keepTags = options.keepTags || DEFAULT_CACHE_KEEP_TAGS;
  }

  save(lat, lng, elements) {
    try {
      if (!Array.isArray(elements) || elements.length === 0) return false;
      const hasRoads = elements.some((el) => el.tags && el.tags.highway);
      if (!hasRoads) return false;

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
      return {
        ...parsed,
        dist,
        isFresh: Date.now() - (parsed.ts || 0) < this.freshMs,
      };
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

// =========================================================
// 5. OsmClient: OpenFreeMap Vector (Primary) + Overpass (Fallback) + Cache
// =========================================================

export class OsmClient {
  constructor(options = {}) {
    this.useVectorTiles = options.useVectorTiles ?? true;
    this.vectorClient =
      options.vectorClient ||
      new OpenFreeMapClient({
        urlTemplate: options.vectorTileUrl || DEFAULT_OPENFREEMAP_URL,
        zoom: options.vectorTileZoom ?? DEFAULT_VECTOR_TILE_ZOOM,
        timeoutMs: options.vectorTimeoutMs ?? 7000,
        maxCachedTiles: options.maxCachedTiles ?? 16,
      });
    this.endpoints = options.endpoints || DEFAULT_OVERPASS_ENDPOINTS;
    this.radiusM = options.radiusM ?? 200;
    this.mapPaddingM = options.mapPaddingM ?? 60;
    this.timeoutMs = options.timeoutMs ?? 14000;
    this.cache = options.cache || new OsmCache(options.cacheOptions);
    this.classifyPoi = options.classifyPoi || defaultClassifyPoi;
    this.fallbackMapProvider =
      typeof options.fallbackMapProvider === "function"
        ? options.fallbackMapProvider
        : null;
  }

  prefetch(lat, lng) {
    if (this.useVectorTiles) {
      return this.vectorClient.prefetchTile(lat, lng);
    }
    return Promise.resolve(null);
  }

  buildQuery(lat, lng, radiusM = this.radiusM) {
    const mapRadius = radiusM + this.mapPaddingM;
    return `[out:json][timeout:18];(way["highway"](around:${mapRadius},${lat},${lng});way["building"](around:${mapRadius},${lat},${lng});way["waterway"](around:${mapRadius},${lat},${lng});way["natural"="water"](around:${mapRadius},${lat},${lng});node["amenity"](around:${radiusM},${lat},${lng});node["shop"](around:${radiusM},${lat},${lng});way["amenity"](around:${radiusM},${lat},${lng});way["shop"](around:${radiusM},${lat},${lng}););out geom;`;
  }

  loadCachedMap(lat, lng, radiusM = this.radiusM) {
    const cached = this.cache.load(lat, lng);
    if (!cached) return null;
    const parsed = this.parseElements(
      cached.elements,
      lat,
      lng,
      "CACHED OSM",
      radiusM
    );
    parsed.cacheMeta = { dist: cached.dist, isFresh: cached.isFresh, ts: cached.ts };
    return parsed;
  }

  async _fetchOverpassElements(lat, lng, radiusM) {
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

    return Promise.any(attempts);
  }

  async fetchMap(lat, lng, radiusM = this.radiusM) {
    // 1. Primary: OpenFreeMap OSM Vector Tiles (z14 .pbf)
    if (this.useVectorTiles) {
      try {
        const elements = await this.vectorClient.fetchElements(
          lat,
          lng,
          radiusM + this.mapPaddingM
        );
        if (elements.length > 0) {
          setTimeout(() => this.cache.save(lat, lng, elements), 0);
          return this.parseElements(elements, lat, lng, "OPENFREEMAP VECTOR", radiusM);
        }
      } catch (vecErr) {
        console.warn("OpenFreeMap vector fetch failed, trying Overpass fallback:", vecErr);
      }
    }

    // 2. Secondary Fallback: Overpass API mirror racing
    try {
      const elements = await this._fetchOverpassElements(lat, lng, radiusM);
      setTimeout(() => this.cache.save(lat, lng, elements), 0);
      return this.parseElements(elements, lat, lng, "LIVE OSM", radiusM);
    } catch (_) {
      const cached = this.loadCachedMap(lat, lng, radiusM);
      if (cached) return cached;
      if (this.fallbackMapProvider) {
        try {
          const embedded = this.fallbackMapProvider(lat, lng, radiusM);
          if (embedded) return embedded;
        } catch (fbErr) {
          console.warn("fallbackMapProvider error:", fbErr);
        }
      }
      return {
        source: "MISTY VOID",
        origin: { lat, lng },
        buildings: [],
        roads: [],
        waterways: [],
        parks: [],
        pois: [],
      };
    }
  }

  clearCaches() {
    this.vectorClient.clearTileCache();
    this.cache.clear();
  }

  parseElements(
    elements,
    originLat,
    originLng,
    sourceLabel = "OPENFREEMAP VECTOR",
    radiusM = this.radiusM
  ) {
    const buildings = [];
    const roads = [];
    const waterways = [];
    const parks = [];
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
            isBridge: Boolean(tags.bridge && tags.bridge !== "no"),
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

        if (
          (tags.leisure === "park" ||
            tags.landuse === "grass" ||
            tags.natural === "wood") &&
          !tags.building &&
          pts.length >= 3
        ) {
          parks.push({
            id: osmId,
            name: tags.name || tags["name:th"] || "",
            points: pts,
            tags,
          });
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
              tags,
            });
          }
          if (dist <= radiusM && (tags.amenity || tags.shop || tags.tourism || tags.name)) {
            poiMap.set(osmId, poi);
          }
        }
      } else if (
        el.type === "node" &&
        typeof el.lat === "number" &&
        typeof el.lon === "number"
      ) {
        if (tags.amenity || tags.shop || tags.tourism || tags.leisure || tags.highway === "bus_stop") {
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

    if (poiMap.size === 0 && roads.length === 0 && buildings.length === 0) {
      return {
        source: "MISTY VOID",
        origin: { lat: originLat, lng: originLng },
        buildings: [],
        roads: [],
        waterways: [],
        parks: [],
        pois: [],
      };
    }

    return {
      source: sourceLabel,
      origin: { lat: originLat, lng: originLng },
      buildings,
      roads,
      waterways,
      parks,
      pois: Array.from(poiMap.values()).sort((a, b) => a.distance - b.distance),
    };
  }
}
