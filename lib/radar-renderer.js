import { latLngToMeters } from "./geo.js";
import { getRoadWidth } from "./osm.js";

/**
 * Three.js 3D Tactical Radar Map Renderer.
 * Renders OSM roads (with seamless corner caps), waterways, extruded buildings,
 * radar rings/sweep, drifting mist, player beacon, and custom 3D marker layers.
 */
export class RadarRenderer {
  constructor(options = {}) {
    const THREE = options.THREE || globalThis.THREE;
    if (!THREE) {
      throw new Error("RadarRenderer requires Three.js (pass options.THREE or load global THREE).");
    }
    this.THREE = THREE;

    if (!options.canvas) {
      throw new Error("RadarRenderer requires a <canvas> element (options.canvas).");
    }
    this.canvas = options.canvas;
    this.container = options.container || this.canvas.parentElement;

    this.radiusM = options.radiusM ?? 200;
    this.zoomDist = options.zoomDist ?? 165;
    this.pitchDeg = options.pitchDeg ?? 50;
    this.fov = options.fov ?? 46;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: options.antialias ?? true,
      alpha: options.alpha ?? true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.theme = options.theme === "light" ? "light" : "dark";
    this._mapMaterials = null;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x060a10, 0.0013);

    this.camera = new THREE.PerspectiveCamera(this.fov, 1, 2, 1000);
    this.updateCameraPosition();

    // Lighting
    this.ambientLight = new THREE.AmbientLight(0x88a8c4, 0.95);
    this.scene.add(this.ambientLight);
    this.dirLight = new THREE.DirectionalLight(0x9bd1ff, 0.95);
    this.dirLight.position.set(80, 150, 90);
    this.scene.add(this.dirLight);
    this.rimLight = new THREE.DirectionalLight(0xf97316, 0.45);
    this.rimLight.position.set(-90, 60, -80);
    this.scene.add(this.rimLight);

    // Ground & Grid
    this.groundMat = new THREE.MeshBasicMaterial({ color: 0x060b12 });
    this.groundMesh = new THREE.Mesh(
      new THREE.CircleGeometry(380, 48),
      this.groundMat
    );
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.y = -0.2;
    this.scene.add(this.groundMesh);

    this.gridHelper = new THREE.GridHelper(440, 22, 0x152536, 0x0d1722);
    this.gridHelper.position.y = -0.12;
    const gridMats = Array.isArray(this.gridHelper.material)
      ? this.gridHelper.material
      : [this.gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.22;
    });
    this.scene.add(this.gridHelper);

    // Atmospheric Mist
    this.isMistyVoid = false;
    this.mistSprites = this._createMistLayer();

    // Radar Rings & Sweep
    this.outerRing = this._createRadarCircle(this.radiusM, 0xf97316, true);
    this.innerRing = this._createRadarCircle(this.radiusM * 0.5, 0x38bdf8, true);
    this.scene.add(this.outerRing);
    this.scene.add(this.innerRing);

    const sweepGeo = new THREE.CircleGeometry(this.radiusM, 48, 0, Math.PI / 5);
    sweepGeo.rotateX(-Math.PI / 2);
    this.sweepMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.radarSweep = new THREE.Mesh(sweepGeo, this.sweepMat);
    this.radarSweep.position.y = 0.28;
    this.scene.add(this.radarSweep);
    this.isScanning = false;

    // Player Beacon + Heading Cone
    this.playerGroup = new THREE.Group();
    this.scene.add(this.playerGroup);
    this._initPlayerBeacon();

    // World & Map Content Groups
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.mapContentGroup = new THREE.Group();
    this.worldGroup.add(this.mapContentGroup);

    this.customLayerGroup = new THREE.Group();
    this.mapContentGroup.add(this.customLayerGroup);

    this.highlightRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(7, 9.5, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      })
    );
    this.highlightRingMesh.rotation.x = -Math.PI / 2;
    this.highlightRingMesh.position.y = 0.6;
    this.highlightRingMesh.visible = false;
    this.mapContentGroup.add(this.highlightRingMesh);

    this.clickableTargets = [];
    this.originCoords = null;
    this.targetMapOffset = { x: 0, z: 0 };
    this.currentMapOffset = { x: 0, z: 0 };

    // ResizeObserver
    this._resizeObserver = null;
    if (typeof ResizeObserver !== "undefined" && this.container) {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.container);
    }
    this.resize();
  }

  _createMistLayer() {
    const THREE = this.THREE;
    const mistCanvas = document.createElement("canvas");
    mistCanvas.width = 128;
    mistCanvas.height = 128;
    const mCtx = mistCanvas.getContext("2d");
    const mGrad = mCtx.createRadialGradient(64, 64, 4, 64, 64, 64);
    mGrad.addColorStop(0, "rgba(170, 205, 232, 0.55)");
    mGrad.addColorStop(0.45, "rgba(110, 155, 190, 0.24)");
    mGrad.addColorStop(1, "rgba(12, 22, 34, 0)");
    mCtx.fillStyle = mGrad;
    mCtx.fillRect(0, 0, 128, 128);
    const mistTex = new THREE.CanvasTexture(mistCanvas);

    const sprites = [];
    const mistGroup = new THREE.Group();
    this.scene.add(mistGroup);

    for (let i = 0; i < 34; i++) {
      const mat = new THREE.SpriteMaterial({
        map: mistTex,
        transparent: true,
        opacity: 0.04,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const ang = (i / 34) * Math.PI * 2 + (i % 3) * 0.4;
      const rad = 25 + ((i * 37) % 190);
      const size = 55 + ((i * 23) % 65);
      sp.position.set(
        Math.cos(ang) * rad,
        3 + (i % 5) * 3.5,
        Math.sin(ang) * rad
      );
      sp.scale.set(size, size * 0.55, 1);
      sp.userData = {
        baseX: sp.position.x,
        baseZ: sp.position.z,
        baseY: sp.position.y,
        speedX: (i % 2 === 0 ? 1 : -1) * (1.2 + (i % 4) * 0.45),
        speedZ: (i % 3 === 0 ? 1 : -1) * (0.8 + (i % 3) * 0.35),
        phase: i * 0.7,
      };
      mistGroup.add(sp);
      sprites.push(sp);
    }
    return sprites;
  }

  _createRadarCircle(radius, color, dashed) {
    const THREE = this.THREE;
    const pts = [];
    const segs = 96;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, 0.35, Math.sin(a) * radius));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = dashed
      ? new THREE.LineDashedMaterial({
          color,
          dashSize: 7,
          gapSize: 5,
          transparent: true,
          opacity: 0.92,
        })
      : new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 });
    const line = new THREE.Line(geo, mat);
    if (dashed) line.computeLineDistances();
    return line;
  }

  _initPlayerBeacon() {
    const THREE = this.THREE;
    const beaconCore = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 3.4, 2.2, 16),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    beaconCore.position.y = 1.4;
    this.playerGroup.add(beaconCore);

    this.beaconHalo = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 6.2, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      })
    );
    this.beaconHalo.rotation.x = -Math.PI / 2;
    this.beaconHalo.position.y = 0.45;
    this.playerGroup.add(this.beaconHalo);

    const coneShape = new THREE.Shape();
    coneShape.moveTo(0, 0);
    coneShape.lineTo(-20, 44);
    coneShape.quadraticCurveTo(0, 52, 20, 44);
    coneShape.closePath();
    const coneGeo = new THREE.ShapeGeometry(coneShape);
    coneGeo.rotateX(-Math.PI / 2);
    const headingCone = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    headingCone.position.y = 0.4;
    this.playerGroup.add(headingCone);
  }

  resize() {
    const w = (this.container && this.container.clientWidth) || this.canvas.clientWidth || 360;
    const h = (this.container && this.container.clientHeight) || this.canvas.clientHeight || 360;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setZoom(zoomDist) {
    this.zoomDist = zoomDist;
    this.updateCameraPosition();
  }

  updateCameraPosition() {
    const pitchRad = this.THREE.MathUtils.degToRad(this.pitchDeg);
    const y = this.zoomDist * Math.sin(pitchRad);
    const z = this.zoomDist * Math.cos(pitchRad);
    this.camera.position.set(0, y, z);
    this.camera.lookAt(0, 0, -6);
  }

  setMistMode(active) {
    this.isMistyVoid = active;
    this.scene.fog.density = active ? 0.0048 : 0.0013;
    this.gridHelper.visible = !active;
  }

  setScanning(scanning) {
    this.isScanning = Boolean(scanning);
  }

  setHeading(displayHeadingDeg) {
    this.worldGroup.rotation.y = this.THREE.MathUtils.degToRad(displayHeadingDeg);
  }

  setPlayerPosition(lat, lng, immediate = false) {
    if (!this.originCoords) {
      this.targetMapOffset.x = 0;
      this.targetMapOffset.z = 0;
      if (immediate) {
        this.currentMapOffset.x = 0;
        this.currentMapOffset.z = 0;
        this.mapContentGroup.position.set(0, 0, 0);
      }
      return;
    }
    const off = latLngToMeters(lat, lng, this.originCoords.lat, this.originCoords.lng);
    this.targetMapOffset.x = -off.x;
    this.targetMapOffset.z = -off.z;
    if (immediate) {
      this.currentMapOffset.x = this.targetMapOffset.x;
      this.currentMapOffset.z = this.targetMapOffset.z;
      this.mapContentGroup.position.set(this.currentMapOffset.x, 0, this.currentMapOffset.z);
    }
  }

  focusLocation(lat, lng) {
    if (!this.originCoords) return;
    const pos = latLngToMeters(lat, lng, this.originCoords.lat, this.originCoords.lng);
    this.highlightRingMesh.position.set(pos.x, 0.65, pos.z);
    this.highlightRingMesh.visible = true;
  }

  clearFocus() {
    this.highlightRingMesh.visible = false;
  }

  _disposeObjectTree(obj) {
    obj.traverse((ch) => {
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) {
        if (Array.isArray(ch.material)) ch.material.forEach((m) => m.dispose());
        else ch.material.dispose();
      }
    });
  }

  clearMap() {
    for (let i = this.mapContentGroup.children.length - 1; i >= 0; i--) {
      const child = this.mapContentGroup.children[i];
      if (child === this.customLayerGroup || child === this.highlightRingMesh) continue;
      this.mapContentGroup.remove(child);
      this._disposeObjectTree(child);
    }
    this.clearCustomObjects();
    this.clickableTargets = [];
    this.highlightRingMesh.visible = false;
    this.targetMapOffset.x = 0;
    this.targetMapOffset.z = 0;
    this.currentMapOffset.x = 0;
    this.currentMapOffset.z = 0;
    this.mapContentGroup.position.set(0, 0, 0);
  }

  clearCustomObjects() {
    while (this.customLayerGroup.children.length > 0) {
      const obj = this.customLayerGroup.children.pop();
      this._disposeObjectTree(obj);
    }
  }

  addCustomObject(obj, clickable = false) {
    this.customLayerGroup.add(obj);
    if (clickable) {
      this.clickableTargets.push(obj);
    }
    return obj;
  }

  buildRibbonGeometry(points2D, width, yOffset) {
    const THREE = this.THREE;
    if (!points2D || points2D.length < 2) return null;
    const positions = [];
    const indices = [];
    const halfW = width * 0.5;
    let vCount = 0;

    for (let i = 0; i < points2D.length - 1; i++) {
      const a = points2D[i];
      const b = points2D[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;

      const nx = (-dz / len) * halfW;
      const nz = (dx / len) * halfW;

      positions.push(
        a.x + nx, yOffset, a.z + nz,
        a.x - nx, yOffset, a.z - nz,
        b.x + nx, yOffset, b.z + nz,
        b.x - nx, yOffset, b.z - nz
      );
      indices.push(vCount, vCount + 1, vCount + 2, vCount + 1, vCount + 3, vCount + 2);
      vCount += 4;
    }

    // Round joint caps at intermediate vertices so corners & intersections connect seamlessly
    const capSegs = 6;
    for (let i = 1; i < points2D.length - 1; i++) {
      const p = points2D[i];
      const centerIdx = vCount;
      positions.push(p.x, yOffset, p.z);
      vCount++;
      for (let s = 0; s < capSegs; s++) {
        const ang = (s / capSegs) * Math.PI * 2;
        positions.push(p.x + Math.cos(ang) * halfW, yOffset, p.z + Math.sin(ang) * halfW);
        vCount++;
      }
      for (let s = 0; s < capSegs; s++) {
        const c1 = centerIdx + 1 + s;
        const c2 = centerIdx + 1 + ((s + 1) % capSegs);
        indices.push(centerIdx, c1, c2);
      }
    }

    if (indices.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  buildCenterline(points2D, yOffset, color, opacity, dashed) {
    const THREE = this.THREE;
    if (!points2D || points2D.length < 2) return null;
    const pts = points2D.map((p) => new THREE.Vector3(p.x, yOffset, p.z));
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = dashed
      ? new THREE.LineDashedMaterial({
          color,
          dashSize: 4,
          gapSize: 3,
          transparent: true,
          opacity,
        })
      : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    const line = new THREE.Line(geo, mat);
    if (dashed) line.computeLineDistances();
    return line;
  }

  setTheme(theme) {
    this.theme = theme === "light" ? "light" : "dark";
    const isLight = this.theme === "light";

    this.scene.fog.color.setHex(isLight ? 0xdce8f4 : 0x060a10);
    this.groundMat.color.setHex(isLight ? 0xe2ecf5 : 0x060b12);
    this.ambientLight.color.setHex(isLight ? 0xffffff : 0x88a8c4);
    this.ambientLight.intensity = isLight ? 1.15 : 0.95;
    this.dirLight.color.setHex(isLight ? 0xfff7ed : 0x9bd1ff);
    this.dirLight.intensity = isLight ? 1.05 : 0.95;
    this.rimLight.color.setHex(isLight ? 0x60a5fa : 0xf97316);
    this.rimLight.intensity = isLight ? 0.35 : 0.45;

    const gridMats = Array.isArray(this.gridHelper.material)
      ? this.gridHelper.material
      : [this.gridHelper.material];
    gridMats.forEach((m) => {
      m.opacity = isLight ? 0.14 : 0.22;
    });

    if (this.sweepMat) {
      this.sweepMat.color.setHex(isLight ? 0xea580c : 0xf97316);
      this.sweepMat.opacity = isLight ? 0.10 : 0.14;
    }

    if (this._mapMaterials) {
      const m = this._mapMaterials;
      m.bldgMat.color.setHex(isLight ? 0xcbd5e1 : 0x182534);
      m.bldgEdgeMat.color.setHex(isLight ? 0x475569 : 0x6294c2);
      m.bldgEdgeMat.opacity = isLight ? 0.65 : 0.55;
      m.roadFootMat.color.setHex(isLight ? 0xb8c6d4 : 0x3b4d61);
      m.roadMinorMat.color.setHex(isLight ? 0x94a3b8 : 0x52667a);
      m.roadMajorMat.color.setHex(isLight ? 0xeab308 : 0xb58932);
      m.waterMat.color.setHex(isLight ? 0x38bdf8 : 0x1a6b94);
    }
  }

  renderMap(mapData, originCoords) {
    const THREE = this.THREE;
    this.clearMap();
    this.originCoords = originCoords || mapData.origin || null;
    this.setMistMode(mapData.source === "MISTY VOID");

    const isLight = this.theme === "light";
    const bldgMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0xcbd5e1 : 0x182534,
      roughness: 0.85,
      metalness: 0.18,
    });
    const bldgEdgeMat = new THREE.LineBasicMaterial({
      color: isLight ? 0x475569 : 0x6294c2,
      transparent: true,
      opacity: isLight ? 0.65 : 0.55,
    });
    const roadFootMat = new THREE.MeshBasicMaterial({
      color: isLight ? 0xb8c6d4 : 0x3b4d61,
      side: THREE.DoubleSide,
    });
    const roadMinorMat = new THREE.MeshBasicMaterial({
      color: isLight ? 0x94a3b8 : 0x52667a,
      side: THREE.DoubleSide,
    });
    const roadMajorMat = new THREE.MeshBasicMaterial({
      color: isLight ? 0xeab308 : 0xb58932,
      side: THREE.DoubleSide,
    });
    const waterMat = new THREE.MeshBasicMaterial({
      color: isLight ? 0x38bdf8 : 0x1a6b94,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this._mapMaterials = {
      bldgMat,
      bldgEdgeMat,
      roadFootMat,
      roadMinorMat,
      roadMajorMat,
      waterMat,
    };

    // 1. Waterways
    (mapData.waterways || []).forEach((w) => {
      if (w.isPolygon && w.points.length >= 3) {
        const shape = new THREE.Shape();
        w.points.forEach((pt, idx) => {
          if (idx === 0) shape.moveTo(pt.x, -pt.z);
          else shape.lineTo(pt.x, -pt.z);
        });
        shape.closePath();
        const geo = new THREE.ShapeGeometry(shape);
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, waterMat);
        mesh.position.y = 0.04;
        this.mapContentGroup.add(mesh);
      } else {
        const geo = this.buildRibbonGeometry(w.points, w.width || 11, 0.04);
        if (geo) this.mapContentGroup.add(new THREE.Mesh(geo, waterMat));
        const wl = this.buildCenterline(w.points, 0.06, 0x38bdf8, 0.45, false);
        if (wl) this.mapContentGroup.add(wl);
      }
    });

    // 2. Roads
    (mapData.roads || []).forEach((r) => {
      const hw = r.highway || "";
      const isMajor = [
        "motorway",
        "trunk",
        "primary",
        "secondary",
        "tertiary",
        "primary_link",
        "secondary_link",
        "tertiary_link",
      ].includes(hw);
      const isFoot = [
        "footway",
        "path",
        "cycleway",
        "steps",
        "pedestrian",
      ].includes(hw);
      const width = r.width || getRoadWidth({ highway: hw });
      const yOff = isMajor ? 0.16 : isFoot ? 0.09 : 0.12;
      const mat = isMajor ? roadMajorMat : isFoot ? roadFootMat : roadMinorMat;

      const geo = this.buildRibbonGeometry(r.points, width, yOff);
      if (geo) this.mapContentGroup.add(new THREE.Mesh(geo, mat));

      if (isMajor) {
        const center = this.buildCenterline(r.points, yOff + 0.04, 0xfde047, 0.85, true);
        if (center) this.mapContentGroup.add(center);
      } else if (!isFoot) {
        const center = this.buildCenterline(r.points, yOff + 0.03, 0x94adc4, 0.38, false);
        if (center) this.mapContentGroup.add(center);
      }
    });

    // 3. Buildings
    const poiIds = new Set((mapData.pois || []).map((p) => p.id));
    (mapData.buildings || []).forEach((b) => {
      if (!b.footprint || b.footprint.length < 3) return;
      const shape = new THREE.Shape();
      b.footprint.forEach((pt, idx) => {
        if (idx === 0) shape.moveTo(pt.x, -pt.z);
        else shape.lineTo(pt.x, -pt.z);
      });
      shape.closePath();

      const h = b.height || 8;
      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: h,
        bevelEnabled: false,
      });
      extrudeGeo.rotateX(-Math.PI / 2);

      const bldgMesh = new THREE.Mesh(extrudeGeo, bldgMat);
      bldgMesh.userData = { poiId: b.id };
      this.mapContentGroup.add(bldgMesh);
      if (poiIds.has(b.id)) {
        this.clickableTargets.push(bldgMesh);
      }
      this.mapContentGroup.add(
        new THREE.LineSegments(new THREE.EdgesGeometry(extrudeGeo, 25), bldgEdgeMat)
      );
    });

    // 4. Invisible touch-friendly POI hitboxes
    if (this.originCoords && (mapData.pois || []).length > 0) {
      const hitboxGeo = new THREE.CylinderGeometry(7, 7, 16, 8);
      const hitboxMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      for (const poi of mapData.pois) {
        const pos = latLngToMeters(
          poi.lat,
          poi.lng,
          this.originCoords.lat,
          this.originCoords.lng
        );
        if (Math.hypot(pos.x, pos.z) > this.radiusM + 15) continue;
        const hitbox = new THREE.Mesh(hitboxGeo, hitboxMat);
        hitbox.position.set(pos.x, 8, pos.z);
        hitbox.userData = { poiId: poi.id };
        this.mapContentGroup.add(hitbox);
        this.clickableTargets.push(hitbox);
      }
    }
  }

  /**
   * Advance animations and render frame.
   * @param {number} dt Delta time in seconds
   * @param {number} t Elapsed time in seconds
   */
  update(dt, t) {
    // Smooth GPS map position interpolation
    const posLerp = 1 - Math.exp(-3.6 * dt);
    this.currentMapOffset.x += (this.targetMapOffset.x - this.currentMapOffset.x) * posLerp;
    this.currentMapOffset.z += (this.targetMapOffset.z - this.currentMapOffset.z) * posLerp;
    this.mapContentGroup.position.set(
      this.currentMapOffset.x,
      0,
      this.currentMapOffset.z
    );

    // Radar sweep
    this.radarSweep.rotation.y -= this.isScanning ? 0.085 : 0.018;
    this.sweepMat.opacity = this.isScanning ? 0.28 : 0.11;

    // Player beacon pulse
    const pScale = 1 + Math.sin(t * 3.5) * 0.14;
    this.beaconHalo.scale.set(pScale, pScale, 1);

    // Highlight ring pulse
    if (this.highlightRingMesh.visible) {
      const hs = 1 + Math.sin(t * 5) * 0.15;
      this.highlightRingMesh.scale.set(hs, hs, 1);
    }

    // Drifting mist
    const targetMistOpacity = this.isMistyVoid ? 0.34 : 0.03;
    for (let i = 0; i < this.mistSprites.length; i++) {
      const sp = this.mistSprites[i];
      const u = sp.userData;
      sp.material.opacity += (targetMistOpacity - sp.material.opacity) * 0.05;
      sp.position.x = u.baseX + Math.sin(t * 0.18 + u.phase) * 18 * Math.sign(u.speedX);
      sp.position.z = u.baseZ + Math.cos(t * 0.14 + u.phase) * 16 * Math.sign(u.speedZ);
      sp.position.y = u.baseY + Math.sin(t * 0.4 + u.phase) * 1.4;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    this.clearMap();
    this.renderer.dispose();
  }
}
