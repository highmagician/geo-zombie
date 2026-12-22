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

    const isMobile =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") ||
      (navigator.maxTouchPoints > 1 && Math.min(window.innerWidth, window.innerHeight) <= 920);
    this._isMobile = isMobile;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: options.antialias ?? !isMobile,
      alpha: options.alpha ?? true,
      powerPreference: isMobile ? "default" : "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this._shadowDirty = true;

    this.theme = options.theme === "light" ? "light" : "dark";
    this.themeMode = options.themeMode || "time";
    this._lightingDate = options.date || null;
    this._lightingLat = options.lat ?? 13.75;
    this._nightGlow = this.theme === "dark" ? 1 : 0;
    this._sunSummary = "";
    this._mapMaterials = null;
    this._streetLightMaterials = null;

    // Shared procedural textures for architectural paper-model look
    this._paperTex = this._createPaperTexture();
    const winTex = this._createWindowTextures();
    this._windowEmissiveTex = winTex.emissiveTex;
    this._windowDayTex = winTex.dayFacadeTex;
    this._lightPoolTex = this._createLightPoolTexture();

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x111722, 0.0012);

    this.camera = new THREE.PerspectiveCamera(this.fov, 1, 2, 1600);
    this.updateCameraPosition();

    // World & Map Content Groups (created before lights so sun rotates with compass heading)
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.mapContentGroup = new THREE.Group();
    this.worldGroup.add(this.mapContentGroup);

    this.customLayerGroup = new THREE.Group();
    this.mapContentGroup.add(this.customLayerGroup);

    // Architectural Paper-Model Lighting (Hemisphere + Shadow-casting Sun/Moon + Soft Fill)
    this.hemiLight = new THREE.HemisphereLight(0x88b4e6, 0x1a2233, 0.65);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0x6b88ab, 0.35);
    this.scene.add(this.ambientLight);

    this.dirLight = new THREE.DirectionalLight(0x8bb6e8, 0.9);
    this.dirLight.position.set(110, 140, 90);
    this.dirLight.castShadow = true;
    const shadowSize = isMobile ? 1024 : 1536;
    this.dirLight.shadow.mapSize.set(shadowSize, shadowSize);
    const sd = this.radiusM + 15;
    this.dirLight.shadow.camera.left = -sd;
    this.dirLight.shadow.camera.right = sd;
    this.dirLight.shadow.camera.top = sd;
    this.dirLight.shadow.camera.bottom = -sd;
    this.dirLight.shadow.camera.near = 10;
    this.dirLight.shadow.camera.far = 620;
    this.dirLight.shadow.camera.updateProjectionMatrix();
    this.dirLight.shadow.bias = -0.0004;
    this.dirLight.shadow.normalBias = 0.04;
    this.dirLight.target.position.set(0, 0, 0);
    this.worldGroup.add(this.dirLight);
    this.worldGroup.add(this.dirLight.target);

    this.rimLight = new THREE.DirectionalLight(0xffb86c, 0.14);
    this.rimLight.position.set(-100, 75, -90);
    this.worldGroup.add(this.rimLight);

    // Ground (Clean Paper Board without grid lines, receiving real-time sun/moon shadows)
    this._groundPaperTex = this._paperTex.clone();
    this._groundPaperTex.needsUpdate = true;
    this._groundPaperTex.wrapS = THREE.RepeatWrapping;
    this._groundPaperTex.wrapT = THREE.RepeatWrapping;
    this._groundPaperTex.repeat.set(18, 18);

    this.groundMat = new THREE.MeshStandardMaterial({
      color: 0x131a26,
      map: this._groundPaperTex,
      roughness: 0.95,
      metalness: 0.0,
    });
    this.groundMesh = new THREE.Mesh(
      new THREE.CircleGeometry(390, 48),
      this.groundMat
    );
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.y = -0.06;
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    this.gridHelper = null;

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
      opacity: 0.12,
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

    // Apply initial theme & sun lighting
    this.setTheme(this.theme, { mode: this.themeMode, date: this._lightingDate, lat: this._lightingLat });

    // ResizeObserver
    this._resizeObserver = null;
    if (typeof ResizeObserver !== "undefined" && this.container) {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.container);
    }
    this.resize();
  }

  _createPaperTexture() {
    const THREE = this.THREE;
    const size = 256;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#f9f8f5";
    ctx.fillRect(0, 0, size, size);

    // Fine matte cardstock fiber speckle (deterministic PRNG)
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4200; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const v = 236 + Math.floor(rand() * 19);
      ctx.fillStyle = `rgb(${v},${v - 1},${v - 3})`;
      ctx.fillRect(x, y, rand() > 0.7 ? 2 : 1, 1);
    }
    // Subtle paper grain fibers
    ctx.strokeStyle = "rgba(180, 172, 160, 0.08)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 90; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 4 + rand() * 10;
      const ang = rand() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  _createWindowTextures() {
    const THREE = this.THREE;
    const size = 256;

    // 1. Night emissive map (warm glowing paper-cut windows)
    const ec = document.createElement("canvas");
    ec.width = size;
    ec.height = size;
    const ectx = ec.getContext("2d");
    ectx.fillStyle = "#000000";
    ectx.fillRect(0, 0, size, size);

    // 2. Day facade map (subtle architectural cutout window recesses on cream paper)
    const dc = document.createElement("canvas");
    dc.width = size;
    dc.height = size;
    const dctx = dc.getContext("2d");
    dctx.fillStyle = "#ffffff";
    dctx.fillRect(0, 0, size, size);

    // Floor slab paper crease lines
    const cols = 4;
    const rows = 4;
    const cellW = size / cols;
    const cellH = size / rows;

    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const warmTones = ["#ffd98e", "#ffbf5e", "#fff0c4", "#f7a84b", "#ffe3a3"];

    for (let r = 0; r < rows; r++) {
      // Subtle floor seam on daylight paper model
      dctx.fillStyle = "rgba(165, 154, 138, 0.16)";
      dctx.fillRect(0, r * cellH, size, 2);

      for (let col = 0; col < cols; col++) {
        const padX = 11;
        const padTop = 12;
        const padBot = 14;
        const wx = col * cellW + padX;
        const wy = r * cellH + padTop;
        const ww = cellW - padX * 2;
        const wh = cellH - padTop - padBot;

        // Daylight recessed paper cutout window
        dctx.fillStyle = "#dfd7c9";
        dctx.fillRect(wx, wy, ww, wh);
        // Inner top shadow inside paper cutout
        dctx.fillStyle = "#c9bfb0";
        dctx.fillRect(wx, wy, ww, 4);

        // Nighttime warm glowing window (roughly 62% lit for natural look)
        const roll = rand();
        if (roll < 0.62) {
          const tone = warmTones[Math.floor(rand() * warmTones.length)];
          const grad = ectx.createLinearGradient(wx, wy, wx, wy + wh);
          grad.addColorStop(0, tone);
          grad.addColorStop(1, "#ff9d3b");
          ectx.fillStyle = grad;
          ectx.fillRect(wx, wy, ww, wh);
        } else if (roll < 0.78) {
          // Dimly lit room
          ectx.fillStyle = "#4d3519";
          ectx.fillRect(wx, wy, ww, wh);
        }
      }
    }

    const emissiveTex = new THREE.CanvasTexture(ec);
    emissiveTex.wrapS = THREE.RepeatWrapping;
    emissiveTex.wrapT = THREE.RepeatWrapping;
    emissiveTex.repeat.set(1 / 12, 1 / 11);
    emissiveTex.needsUpdate = true;

    const dayFacadeTex = new THREE.CanvasTexture(dc);
    dayFacadeTex.wrapS = THREE.RepeatWrapping;
    dayFacadeTex.wrapT = THREE.RepeatWrapping;
    dayFacadeTex.repeat.set(1 / 12, 1 / 11);
    dayFacadeTex.needsUpdate = true;

    return { emissiveTex, dayFacadeTex };
  }

  _createLightPoolTexture() {
    const THREE = this.THREE;
    const size = 128;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0.0, "rgba(255, 226, 150, 0.90)");
    g.addColorStop(0.28, "rgba(255, 186, 86, 0.48)");
    g.addColorStop(0.62, "rgba(245, 140, 42, 0.14)");
    g.addColorStop(1.0, "rgba(245, 120, 20, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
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
    this._viewportH = h;
    // Portrait screens have a very narrow horizontal FOV; widen the vertical FOV so the whole
    // radar radius (200 m) can be framed. Landscape keeps the configured FOV.
    const a = w / h;
    const portraitT = Math.min(1, Math.max(0, (1 - a) / 0.5));
    this.camera.fov = this.fov + (80 - this.fov) * portraitT;
    this.camera.updateProjectionMatrix();
  }

  /** Camera distance at which `radiusM` metres fit the screen width (portrait) with a small margin. */
  getFitZoom(radiusM = this.radiusM) {
    const tanHalf = Math.tan(this.THREE.MathUtils.degToRad(this.camera.fov / 2));
    return (radiusM * 1.08) / (Math.max(0.2, this.camera.aspect) * tanHalf);
  }

  /** Keep flagged sprites (userData.screenPx) at a constant on-screen size regardless of zoom. */
  _updateScreenConstantSprites() {
    const grp = this.customLayerGroup;
    if (!grp || grp.children.length === 0) return;
    const h = this._viewportH || 360;
    const k = (2 * Math.tan(this.THREE.MathUtils.degToRad(this.camera.fov / 2))) / h;
    const wp = this._tmpWorldPos || (this._tmpWorldPos = new this.THREE.Vector3());
    this.camera.updateMatrixWorld();
    for (let i = 0; i < grp.children.length; i++) {
      const o = grp.children[i];
      const px = o.userData && o.userData.screenPx;
      if (!px) continue;
      o.getWorldPosition(wp);
      const d = wp.distanceTo(this.camera.position);
      const sz = px * k * d;
      o.scale.set(sz, sz, 1);
    }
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
    this.scene.fog.density = active ? 0.0048 : 0.0012;
    if (this.gridHelper) this.gridHelper.visible = !active;
  }

  setScanning(scanning) {
    this.isScanning = Boolean(scanning);
  }

  markShadowDirty() {
    this._shadowDirty = true;
  }

  setHeading(displayHeadingDeg) {
    const nextRad = this.THREE.MathUtils.degToRad(displayHeadingDeg);
    if (Math.abs(nextRad - this.worldGroup.rotation.y) > 1e-4) {
      this.worldGroup.rotation.y = nextRad;
      this._shadowDirty = true;
    }
  }

  setPlayerPosition(lat, lng, immediate = false) {
    if (!this.originCoords) {
      this.targetMapOffset.x = 0;
      this.targetMapOffset.z = 0;
      if (immediate) {
        this.currentMapOffset.x = 0;
        this.currentMapOffset.z = 0;
        this.mapContentGroup.position.set(0, 0, 0);
        this._shadowDirty = true;
      }
      return;
    }
    const off = latLngToMeters(lat, lng, this.originCoords.lat, this.originCoords.lng);
    this.targetMapOffset.x = -off.x;
    this.targetMapOffset.z = -off.z;
    if (immediate) {
      if (
        Math.abs(this.currentMapOffset.x - this.targetMapOffset.x) > 0.01 ||
        Math.abs(this.currentMapOffset.z - this.targetMapOffset.z) > 0.01
      ) {
        this._shadowDirty = true;
      }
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
      if (ch.geometry && !ch.isSprite) ch.geometry.dispose();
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
    this._shadowDirty = true;
  }

  clearCustomObjects() {
    if (this.customLayerGroup.children.length === 0) return;
    const removed = new Set();
    let hadShadowCaster = false;
    while (this.customLayerGroup.children.length > 0) {
      const obj = this.customLayerGroup.children.pop();
      removed.add(obj);
      if (obj.castShadow) hadShadowCaster = true;
      this._disposeObjectTree(obj);
    }
    if (this.clickableTargets.length > 0) {
      this.clickableTargets = this.clickableTargets.filter((t) => !removed.has(t));
    }
    if (hadShadowCaster) this._shadowDirty = true;
  }

  addCustomObject(obj, clickable = false) {
    this.customLayerGroup.add(obj);
    if (clickable) {
      this.clickableTargets.push(obj);
    }
    if (obj && obj.castShadow) this._shadowDirty = true;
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

  _mergeGeos(geos) {
    const THREE = this.THREE;
    if (!geos || geos.length === 0) return null;
    let totalPos = 0;
    let totalIdx = 0;
    let hasNormals = true;
    let hasUvs = true;
    for (let i = 0; i < geos.length; i++) {
      const g = geos[i];
      const pos = g.attributes.position;
      if (!pos) continue;
      if (!g.attributes.normal) hasNormals = false;
      if (!g.attributes.uv) hasUvs = false;
      totalPos += pos.count;
      totalIdx += g.index ? g.index.count : pos.count;
    }
    if (totalPos === 0 || totalIdx === 0) {
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
      return null;
    }
    const mergedPos = new Float32Array(totalPos * 3);
    const mergedNorm = hasNormals ? new Float32Array(totalPos * 3) : null;
    const mergedUv = hasUvs ? new Float32Array(totalPos * 2) : null;
    const useUint32 = totalPos > 65535;
    const mergedIdx = useUint32 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);

    let vOff = 0;
    let iOff = 0;
    for (let i = 0; i < geos.length; i++) {
      const g = geos[i];
      const pos = g.attributes.position;
      if (pos) {
        mergedPos.set(pos.array, vOff * 3);
        if (mergedNorm && g.attributes.normal) mergedNorm.set(g.attributes.normal.array, vOff * 3);
        if (mergedUv && g.attributes.uv) mergedUv.set(g.attributes.uv.array, vOff * 2);
        if (g.index) {
          const idxArr = g.index.array;
          for (let j = 0; j < idxArr.length; j++) {
            mergedIdx[iOff++] = idxArr[j] + vOff;
          }
        } else {
          for (let j = 0; j < pos.count; j++) {
            mergedIdx[iOff++] = vOff + j;
          }
        }
        vOff += pos.count;
      }
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(mergedPos, 3));
    if (mergedNorm) out.setAttribute("normal", new THREE.BufferAttribute(mergedNorm, 3));
    if (mergedUv) out.setAttribute("uv", new THREE.BufferAttribute(mergedUv, 2));
    out.setIndex(new THREE.BufferAttribute(mergedIdx, 1));
    out.computeBoundingSphere();
    return out;
  }

  _collectCenterlineSegments(points2D, yOffset, outPositions, outDistances = null) {
    if (!points2D || points2D.length < 2) return;
    let accum = 0;
    for (let i = 0; i < points2D.length - 1; i++) {
      const a = points2D[i];
      const b = points2D[i + 1];
      outPositions.push(a.x, yOffset, a.z, b.x, yOffset, b.z);
      if (outDistances) {
        outDistances.push(accum);
        accum += Math.hypot(b.x - a.x, b.z - a.z);
        outDistances.push(accum);
      }
    }
  }

  _buildMergedLines(positions, distances, color, opacity, dashed) {
    const THREE = this.THREE;
    if (!positions || positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    if (dashed && distances && distances.length === positions.length / 3) {
      geo.setAttribute("lineDistance", new THREE.Float32BufferAttribute(distances, 1));
    }
    const mat = dashed
      ? new THREE.LineDashedMaterial({
          color,
          dashSize: 4,
          gapSize: 3,
          transparent: true,
          opacity,
        })
      : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    return new THREE.LineSegments(geo, mat);
  }

  _buildMergedBuildings(buildings, roofMat, wallMat, edgeMat) {
    const THREE = this.THREE;
    if (!buildings || buildings.length === 0) return;

    const roofPos = [];
    const roofNorm = [];
    const roofUv = [];
    const wallPos = [];
    const wallNorm = [];
    const wallUv = [];
    const edgePos = [];

    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (!b.footprint || b.footprint.length < 3) continue;
      const shape = new THREE.Shape();
      for (let k = 0; k < b.footprint.length; k++) {
        const pt = b.footprint[k];
        if (k === 0) shape.moveTo(pt.x, -pt.z);
        else shape.lineTo(pt.x, -pt.z);
      }
      shape.closePath();

      const h = b.height || 8;
      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: h,
        bevelEnabled: false,
      });
      extrudeGeo.rotateX(-Math.PI / 2);

      const posAttr = extrudeGeo.attributes.position;
      const normAttr = extrudeGeo.attributes.normal;
      const uvAttr = extrudeGeo.attributes.uv;
      const groups =
        extrudeGeo.groups && extrudeGeo.groups.length > 0
          ? extrudeGeo.groups
          : [{ start: 0, count: posAttr.count, materialIndex: 0 }];

      for (let gi = 0; gi < groups.length; gi++) {
        const gr = groups[gi];
        const isWall = gr.materialIndex === 1;
        const dstP = isWall ? wallPos : roofPos;
        const dstN = isWall ? wallNorm : roofNorm;
        const dstU = isWall ? wallUv : roofUv;
        const end = Math.min(posAttr.count, gr.start + gr.count);
        for (let vi = gr.start; vi < end; vi++) {
          dstP.push(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
          if (normAttr) dstN.push(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi));
          if (uvAttr) dstU.push(uvAttr.getX(vi), uvAttr.getY(vi));
        }
      }

      const edgesGeo = new THREE.EdgesGeometry(extrudeGeo, 25);
      const eArr = edgesGeo.attributes.position.array;
      for (let ei = 0; ei < eArr.length; ei++) {
        edgePos.push(eArr[ei]);
      }
      edgesGeo.dispose();
      extrudeGeo.dispose();
    }

    const roofVertCount = roofPos.length / 3;
    const wallVertCount = wallPos.length / 3;
    if (roofVertCount + wallVertCount > 0) {
      const mergedPos = new Float32Array(roofPos.length + wallPos.length);
      mergedPos.set(roofPos, 0);
      mergedPos.set(wallPos, roofPos.length);

      const mergedNorm = new Float32Array(roofNorm.length + wallNorm.length);
      mergedNorm.set(roofNorm, 0);
      mergedNorm.set(wallNorm, roofNorm.length);

      const mergedUv = new Float32Array(roofUv.length + wallUv.length);
      mergedUv.set(roofUv, 0);
      mergedUv.set(wallUv, roofUv.length);

      const mergedGeo = new THREE.BufferGeometry();
      mergedGeo.setAttribute("position", new THREE.BufferAttribute(mergedPos, 3));
      mergedGeo.setAttribute("normal", new THREE.BufferAttribute(mergedNorm, 3));
      mergedGeo.setAttribute("uv", new THREE.BufferAttribute(mergedUv, 2));
      if (roofVertCount > 0) mergedGeo.addGroup(0, roofVertCount, 0);
      if (wallVertCount > 0) mergedGeo.addGroup(roofVertCount, wallVertCount, 1);
      mergedGeo.computeBoundingSphere();

      const bldgMesh = new THREE.Mesh(mergedGeo, [roofMat, wallMat]);
      bldgMesh.castShadow = true;
      bldgMesh.receiveShadow = true;
      this.mapContentGroup.add(bldgMesh);
    }

    if (edgePos.length > 0) {
      const edgeGeo = new THREE.BufferGeometry();
      edgeGeo.setAttribute("position", new THREE.Float32BufferAttribute(edgePos, 3));
      edgeGeo.computeBoundingSphere();
      this.mapContentGroup.add(new THREE.LineSegments(edgeGeo, edgeMat));
    }
  }

  /**
   * Compute solar/lunar light direction, color, and night glow intensity
   * based on active theme ("light" | "dark"), themeMode ("time" | "system" | "light" | "dark"),
   * local time, and map latitude.
   */
  _computeLightingState(theme, mode, date, lat) {
    const isLight = theme === "light";
    const now = date instanceof Date ? date : new Date();
    const hour = now.getHours() + now.getMinutes() / 60;
    const nsSign = (typeof lat === "number" && lat < 0) ? -1 : 1; // +Z South for northern hemisphere, -Z North for southern

    if (isLight) {
      // Use real-time sun arc during daytime (06:00–18:00), or a sculptural raking architectural daylight angle if user forced Light at night
      const useRealSun = hour >= 6.0 && hour <= 18.0;
      let elevDeg = 32;
      let east = 0.68;
      let nsTilt = 0.42 * nsSign;
      let sunColor = 0xfff6e6;
      let sunIntensity = 1.05;
      let hemiSky = 0xd6e6f7;
      let hemiGround = 0xd6cbb8;
      let hemiIntensity = 0.64;
      let fogColor = 0xe8e2d5;
      let nightGlow = 0.0;
      let summary = "☀️ แสงแดดจำลอง (มุมเฉียง 32° · เงาทอดไปทางตะวันตกเฉียงเหนือ)";

      if (useRealSun) {
        const p = Math.max(0.04, Math.min(0.96, (hour - 6.0) / 12.0));
        const sinP = Math.sin(p * Math.PI);
        const cosP = Math.cos(p * Math.PI); // +1 East (morning) -> -1 West (afternoon)
        elevDeg = 18 + sinP * 34; // 18° sunrise/sunset up to 52° noon
        east = cosP;
        nsTilt = 0.38 * nsSign;

        if (hour < 8.0) {
          // Morning golden hour
          const t = (hour - 6.0) / 2.0;
          sunColor = 0xffd49e;
          sunIntensity = 0.92 + t * 0.14;
          hemiSky = 0xf5dfc2;
          hemiGround = 0xcbbba4;
          fogColor = 0xefe5d6;
          nightGlow = Math.max(0, (1 - t) * 0.32);
          summary = `🌅 แดดเช้า (${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")} · เงาทอดไปทางตะวันตก)`;
        } else if (hour > 16.0) {
          // Afternoon golden hour / sunset
          const t = (hour - 16.0) / 2.0;
          sunColor = 0xffc082;
          sunIntensity = 1.02 - t * 0.14;
          hemiSky = 0xf5d6b8;
          hemiGround = 0xc7b59f;
          fogColor = 0xede0cf;
          nightGlow = Math.min(0.42, t * 0.42);
          summary = `🌇 แดดเย็น (${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")} · เงาทอดไปทางตะวันออก)`;
        } else {
          sunColor = 0xfff6e8;
          sunIntensity = 1.08;
          hemiSky = 0xd6e6f7;
          hemiGround = 0xd8cebc;
          fogColor = 0xe9e3d7;
          nightGlow = 0.0;
          const dirTh = hour < 11.5 ? "เงาทอดทางตะวันตก" : hour > 12.5 ? "เงาทอดทางตะวันออก" : "เงาสั้นใต้ตึก";
          summary = `☀️ แดดตามเวลาจริง (${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")} · ${dirTh})`;
        }
      }

      const elevRad = (elevDeg * Math.PI) / 180;
      const horiz = Math.cos(elevRad);
      const lenXZ = Math.hypot(east, nsTilt) || 1;
      const dist = 250;
      return {
        isLight: true,
        pos: {
          x: (east / lenXZ) * horiz * dist,
          y: Math.sin(elevRad) * dist,
          z: (nsTilt / lenXZ) * horiz * dist,
        },
        sunColor,
        sunIntensity,
        hemiSky,
        hemiGround,
        hemiIntensity,
        ambientColor: 0xfffaf0,
        ambientIntensity: 0.24,
        rimColor: 0x93c5fd,
        rimIntensity: 0.08,
        fogColor,
        groundColor: 0xebe4d6,
        nightGlow,
        summary,
      };
    }

    // Dark mode: architectural night diorama with gentle moonlight shadows + warm building & street lights
    const nightHour = hour >= 18 ? hour - 18 : hour + 6; // 0..12 across the night
    const mp = Math.max(0.08, Math.min(0.92, nightHour / 12));
    const moonEast = mode === "time" ? Math.cos(mp * Math.PI) : -0.55;
    const moonElev = mode === "time" ? 26 + Math.sin(mp * Math.PI) * 26 : 38;
    const elevRad = (moonElev * Math.PI) / 180;
    const horiz = Math.cos(elevRad);
    const moonNS = 0.40 * nsSign;
    const lenXZ = Math.hypot(moonEast, moonNS) || 1;
    const dist = 240;

    return {
      isLight: false,
      pos: {
        x: (moonEast / lenXZ) * horiz * dist,
        y: Math.sin(elevRad) * dist,
        z: (moonNS / lenXZ) * horiz * dist,
      },
      sunColor: 0x82addf,
      sunIntensity: 0.58,
      hemiSky: 0x3b567d,
      hemiGround: 0x161b28,
      hemiIntensity: 0.48,
      ambientColor: 0x3e526e,
      ambientIntensity: 0.18,
      rimColor: 0xffb35c,
      rimIntensity: 0.12,
      fogColor: 0x101622,
      groundColor: 0x141c29,
      nightGlow: 1.0,
      summary: "🌙 โหมดกลางคืน · เงาแสงจันทร์ + ไฟตึกและไฟถนนเปิด",
    };
  }

  getLightingSummary() {
    return this._sunSummary;
  }

  _applyMaterialTheme() {
    const isLight = this.theme === "light";
    const glow = this._nightGlow;

    if (this._mapMaterials) {
      const m = this._mapMaterials;
      m.bldgRoofMat.color.setHex(isLight ? 0xf2ece0 : 0x1e293b);
      m.bldgWallMat.color.setHex(isLight ? 0xede6d8 : 0x192334);
      m.bldgWallMat.map = isLight ? this._windowDayTex : null;
      m.bldgWallMat.emissive.setHex(0xffb854);
      m.bldgWallMat.emissiveIntensity = glow > 0.02 ? 0.82 * glow : 0.0;
      m.bldgWallMat.needsUpdate = true;

      m.bldgEdgeMat.color.setHex(isLight ? 0xa39887 : 0x4b6a8f);
      m.bldgEdgeMat.opacity = isLight ? 0.52 : 0.36;

      m.roadFootMat.color.setHex(isLight ? 0xdfd8ca : 0x202a3a);
      m.roadMinorMat.color.setHex(isLight ? 0xd2cab9 : 0x263347);
      m.roadMajorMat.color.setHex(isLight ? 0xe5ca92 : 0x3a342c);
      m.waterMat.color.setHex(isLight ? 0x67b8de : 0x154969);
    }

    if (this._streetLightMaterials) {
      const sl = this._streetLightMaterials;
      sl.poleMat.color.setHex(isLight ? 0x6b655c : 0x334155);
      sl.bulbMat.color.setHex(glow > 0.12 ? 0xffd98a : 0xcbd5e1);
      sl.poolMat.opacity = glow > 0.05 ? 0.58 * glow : 0.0;
      sl.poolMesh.visible = glow > 0.05;
    }
  }

  setTheme(theme, options = {}) {
    this.theme = theme === "light" ? "light" : "dark";
    if (options.mode) this.themeMode = options.mode;
    if (options.date !== undefined) this._lightingDate = options.date;
    if (typeof options.lat === "number") this._lightingLat = options.lat;

    const lat = this.originCoords?.lat ?? this._lightingLat;
    const state = this._computeLightingState(this.theme, this.themeMode, this._lightingDate, lat);
    this._nightGlow = state.nightGlow;
    this._sunSummary = state.summary;

    this.scene.fog.color.setHex(state.fogColor);
    this.groundMat.color.setHex(state.groundColor);

    this.hemiLight.color.setHex(state.hemiSky);
    this.hemiLight.groundColor.setHex(state.hemiGround);
    this.hemiLight.intensity = state.hemiIntensity;

    this.ambientLight.color.setHex(state.ambientColor);
    this.ambientLight.intensity = state.ambientIntensity;

    this.dirLight.position.set(state.pos.x, state.pos.y, state.pos.z);
    this.dirLight.color.setHex(state.sunColor);
    this.dirLight.intensity = state.sunIntensity;

    this.rimLight.position.set(-state.pos.x * 0.5, 75, -state.pos.z * 0.5);
    this.rimLight.color.setHex(state.rimColor);
    this.rimLight.intensity = state.rimIntensity;

    const isLight = state.isLight;
    if (this.gridHelper) {
      const gridMats = Array.isArray(this.gridHelper.material)
        ? this.gridHelper.material
        : [this.gridHelper.material];
      gridMats.forEach((m) => {
        m.opacity = isLight ? 0.10 : 0.16;
      });
    }

    if (this.sweepMat) {
      this.sweepMat.color.setHex(isLight ? 0xea580c : 0xf97316);
      this.sweepMat.opacity = isLight ? 0.08 : 0.12;
    }

    this._applyMaterialTheme();
    this._shadowDirty = true;
  }

  _buildStreetLights(roads) {
    const THREE = this.THREE;
    if (!roads || roads.length === 0) return;

    const maxLamps = 80;
    const minSpacing = 22;
    const maxRadius = this.radiusM + 10;
    const lampPositions = [];

    const isTooClose = (x, z) => {
      for (let i = 0; i < lampPositions.length; i++) {
        const dx = lampPositions[i].x - x;
        const dz = lampPositions[i].z - z;
        if (dx * dx + dz * dz < minSpacing * minSpacing) return true;
      }
      return false;
    };

    // Prioritize major roads first, then minor roads
    const majorSet = new Set([
      "motorway", "trunk", "primary", "secondary", "tertiary",
      "primary_link", "secondary_link", "tertiary_link",
    ]);
    const footSet = new Set(["footway", "path", "cycleway", "steps"]);

    const sortedRoads = [...roads]
      .filter((r) => !footSet.has(r.highway || "") && r.points && r.points.length >= 2)
      .sort((a, b) => (majorSet.has(b.highway) ? 1 : 0) - (majorSet.has(a.highway) ? 1 : 0));

    let sideFlip = 1;
    for (const r of sortedRoads) {
      if (lampPositions.length >= maxLamps) break;
      const hw = r.highway || "";
      const isMajor = majorSet.has(hw);
      const width = r.width || getRoadWidth({ highway: hw });
      const spacing = isMajor ? 24 : 30;
      let accum = spacing * 0.45;

      for (let i = 0; i < r.points.length - 1; i++) {
        if (lampPositions.length >= maxLamps) break;
        const a = r.points[i];
        const b = r.points[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 1) continue;

        const nx = -dz / segLen;
        const nz = dx / segLen;
        let distAlong = accum;
        while (distAlong <= segLen && lampPositions.length < maxLamps) {
          const t = distAlong / segLen;
          const curbOffset = (width * 0.5 + 0.6) * sideFlip;
          const px = a.x + dx * t + nx * curbOffset;
          const pz = a.z + dz * t + nz * curbOffset;
          if (Math.hypot(px, pz) <= maxRadius && !isTooClose(px, pz)) {
            lampPositions.push({ x: px, z: pz, isMajor });
            sideFlip *= -1;
          }
          distAlong += spacing;
        }
        accum = distAlong - segLen;
      }
    }

    if (lampPositions.length === 0) return;

    const count = lampPositions.length;
    const isLight = this.theme === "light";
    const glow = this._nightGlow;

    const poleGeo = new THREE.CylinderGeometry(0.13, 0.18, 4.4, 5);
    const poleMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0x6b655c : 0x334155,
      roughness: 0.85,
      metalness: 0.1,
    });
    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, count);
    poleMesh.castShadow = true;

    const bulbGeo = new THREE.SphereGeometry(0.42, 8, 6);
    const bulbMat = new THREE.MeshBasicMaterial({
      color: glow > 0.12 ? 0xffd98a : 0xcbd5e1,
    });
    const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, count);

    const poolGeo = new THREE.PlaneGeometry(16, 16);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: this._lightPoolTex,
      transparent: true,
      opacity: glow > 0.05 ? 0.58 * glow : 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, count);
    poolMesh.visible = glow > 0.05;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const lp = lampPositions[i];
      dummy.position.set(lp.x, 2.2, lp.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lp.x, 4.55, lp.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bulbMesh.setMatrixAt(i, dummy.matrix);

      const poolScale = lp.isMajor ? 1.15 : 0.9;
      dummy.position.set(lp.x, 0.24, lp.z);
      dummy.scale.set(poolScale, 1, poolScale);
      dummy.updateMatrix();
      poolMesh.setMatrixAt(i, dummy.matrix);
    }

    poleMesh.instanceMatrix.needsUpdate = true;
    bulbMesh.instanceMatrix.needsUpdate = true;
    poolMesh.instanceMatrix.needsUpdate = true;

    this.mapContentGroup.add(poleMesh);
    this.mapContentGroup.add(bulbMesh);
    this.mapContentGroup.add(poolMesh);

    this._streetLightMaterials = { poleMat, bulbMat, poolMat, poolMesh };
  }

  renderMap(mapData, originCoords) {
    const THREE = this.THREE;
    this.clearMap();
    this._mapMaterials = null;
    this._streetLightMaterials = null;

    this.originCoords = originCoords || mapData.origin || null;
    this.setMistMode(mapData.source === "MISTY VOID");

    // Recompute sun direction for the map's latitude
    if (this.originCoords && typeof this.originCoords.lat === "number") {
      this._lightingLat = this.originCoords.lat;
      this.setTheme(this.theme, { mode: this.themeMode, date: this._lightingDate, lat: this._lightingLat });
    }

    const isLight = this.theme === "light";
    const glow = this._nightGlow;

    // Paper-model building materials: [0] roof cardstock, [1] walls with paper-cutout / glowing windows
    const bldgRoofMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0xf2ece0 : 0x1e293b,
      map: this._paperTex,
      roughness: 0.92,
      metalness: 0.0,
    });
    const bldgWallMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0xede6d8 : 0x192334,
      map: isLight ? this._windowDayTex : null,
      emissive: new THREE.Color(0xffb854),
      emissiveMap: this._windowEmissiveTex,
      emissiveIntensity: glow > 0.02 ? 0.82 * glow : 0.0,
      roughness: 0.92,
      metalness: 0.0,
    });
    const bldgEdgeMat = new THREE.LineBasicMaterial({
      color: isLight ? 0xa39887 : 0x4b6a8f,
      transparent: true,
      opacity: isLight ? 0.52 : 0.36,
    });
    const roadFootMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0xdfd8ca : 0x202a3a,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const roadMinorMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0xd2cab9 : 0x263347,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const roadMajorMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0xe5ca92 : 0x3a342c,
      roughness: 0.90,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const waterMat = new THREE.MeshStandardMaterial({
      color: isLight ? 0x67b8de : 0x154969,
      roughness: 0.35,
      metalness: 0.12,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    this._mapMaterials = {
      bldgRoofMat,
      bldgWallMat,
      bldgEdgeMat,
      roadFootMat,
      roadMinorMat,
      roadMajorMat,
      waterMat,
    };

    // 1. Waterways (batched into 1 merged mesh + 1 merged centerline draw call)
    const waterGeos = [];
    const waterLinePos = [];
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
        geo.translate(0, 0.04, 0);
        waterGeos.push(geo);
      } else {
        const geo = this.buildRibbonGeometry(w.points, w.width || 11, 0.04);
        if (geo) waterGeos.push(geo);
        this._collectCenterlineSegments(w.points, 0.06, waterLinePos);
      }
    });
    const mergedWaterGeo = this._mergeGeos(waterGeos);
    if (mergedWaterGeo) {
      const mesh = new THREE.Mesh(mergedWaterGeo, waterMat);
      mesh.receiveShadow = true;
      this.mapContentGroup.add(mesh);
    }
    const mergedWaterLines = this._buildMergedLines(waterLinePos, null, 0x38bdf8, 0.45, false);
    if (mergedWaterLines) this.mapContentGroup.add(mergedWaterLines);

    // 2. Roads (batched into 3 road meshes + 2 merged centerline draw calls)
    const majorSet = new Set([
      "motorway",
      "trunk",
      "primary",
      "secondary",
      "tertiary",
      "primary_link",
      "secondary_link",
      "tertiary_link",
    ]);
    const footSet = new Set(["footway", "path", "cycleway", "steps", "pedestrian"]);
    const majorGeos = [];
    const minorGeos = [];
    const footGeos = [];
    const majorLinePos = [];
    const majorLineDist = [];
    const minorLinePos = [];

    (mapData.roads || []).forEach((r) => {
      const hw = r.highway || "";
      const isMajor = majorSet.has(hw);
      const isFoot = footSet.has(hw);
      const width = r.width || getRoadWidth({ highway: hw });
      const yOff = isMajor ? 0.16 : isFoot ? 0.09 : 0.12;

      const geo = this.buildRibbonGeometry(r.points, width, yOff);
      if (geo) {
        if (isMajor) majorGeos.push(geo);
        else if (isFoot) footGeos.push(geo);
        else minorGeos.push(geo);
      }

      if (isMajor) {
        this._collectCenterlineSegments(r.points, yOff + 0.04, majorLinePos, majorLineDist);
      } else if (!isFoot) {
        this._collectCenterlineSegments(r.points, yOff + 0.03, minorLinePos);
      }
    });

    const mergedFootGeo = this._mergeGeos(footGeos);
    if (mergedFootGeo) {
      const m = new THREE.Mesh(mergedFootGeo, roadFootMat);
      m.receiveShadow = true;
      this.mapContentGroup.add(m);
    }
    const mergedMinorGeo = this._mergeGeos(minorGeos);
    if (mergedMinorGeo) {
      const m = new THREE.Mesh(mergedMinorGeo, roadMinorMat);
      m.receiveShadow = true;
      this.mapContentGroup.add(m);
    }
    const mergedMajorGeo = this._mergeGeos(majorGeos);
    if (mergedMajorGeo) {
      const m = new THREE.Mesh(mergedMajorGeo, roadMajorMat);
      m.receiveShadow = true;
      this.mapContentGroup.add(m);
    }
    const majorLines = this._buildMergedLines(majorLinePos, majorLineDist, 0xfde047, 0.72, true);
    if (majorLines) this.mapContentGroup.add(majorLines);
    const minorLines = this._buildMergedLines(minorLinePos, null, 0x94adc4, 0.30, false);
    if (minorLines) this.mapContentGroup.add(minorLines);

    // 2.5 Street lights (already InstancedMesh — 3 draw calls total)
    this._buildStreetLights(mapData.roads);

    // 3. Buildings (batched into 1 merged Mesh + 1 merged LineSegments draw call)
    // Tap selection relies on clickable pin sprites + 2D ground-plane footprint/POI lookup.
    this._buildMergedBuildings(mapData.buildings, bldgRoofMat, bldgWallMat, bldgEdgeMat);
    this._shadowDirty = true;
  }

  /**
   * Advance animations and render frame.
   * @param {number} dt Delta time in seconds
   * @param {number} t Elapsed time in seconds
   */
  update(dt, t) {
    // Smooth GPS map position interpolation (snap when settled to stop redundant shadow updates)
    const dxOff = this.targetMapOffset.x - this.currentMapOffset.x;
    const dzOff = this.targetMapOffset.z - this.currentMapOffset.z;
    if (Math.abs(dxOff) > 0.02 || Math.abs(dzOff) > 0.02) {
      const posLerp = 1 - Math.exp(-3.6 * dt);
      this.currentMapOffset.x += dxOff * posLerp;
      this.currentMapOffset.z += dzOff * posLerp;
      this.mapContentGroup.position.set(
        this.currentMapOffset.x,
        0,
        this.currentMapOffset.z
      );
      this._shadowDirty = true;
    } else if (dxOff !== 0 || dzOff !== 0) {
      this.currentMapOffset.x = this.targetMapOffset.x;
      this.currentMapOffset.z = this.targetMapOffset.z;
      this.mapContentGroup.position.set(
        this.currentMapOffset.x,
        0,
        this.currentMapOffset.z
      );
      this._shadowDirty = true;
    }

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

    // Drifting mist (skip subtle updates when virtually invisible outside Misty Void)
    const targetMistOpacity = this.isMistyVoid ? 0.34 : 0.03;
    const curMistOp = this.mistSprites.length > 0 ? this.mistSprites[0].material.opacity : 0;
    if (this.isMistyVoid || curMistOp > 0.035) {
      for (let i = 0; i < this.mistSprites.length; i++) {
        const sp = this.mistSprites[i];
        const u = sp.userData;
        sp.material.opacity += (targetMistOpacity - sp.material.opacity) * 0.05;
        sp.position.x = u.baseX + Math.sin(t * 0.18 + u.phase) * 18 * Math.sign(u.speedX);
        sp.position.z = u.baseZ + Math.cos(t * 0.14 + u.phase) * 16 * Math.sign(u.speedZ);
        sp.position.y = u.baseY + Math.sin(t * 0.4 + u.phase) * 1.4;
      }
    }

    if (this._shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this._shadowDirty = false;
    }
    this._updateScreenConstantSprites();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    this.clearMap();
    if (this._paperTex) this._paperTex.dispose();
    if (this._groundPaperTex) this._groundPaperTex.dispose();
    if (this._windowEmissiveTex) this._windowEmissiveTex.dispose();
    if (this._windowDayTex) this._windowDayTex.dispose();
    if (this._lightPoolTex) this._lightPoolTex.dispose();
    this.renderer.dispose();
  }
}
