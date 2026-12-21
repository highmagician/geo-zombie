// =========================================================================
// 2-Story Thai Suburban House Scene Builder (1F + 2F + Stairs + Doors + Switches)
// =========================================================================

export function createHouseScene(ctx) {
  const {
    THREE,
    scene,
    camera,
    gfxSettings,
    reflectiveMats,
    glassMats,
    furnitureShadowGroup,
    furnitureDirShadows,
    softShadowTex,
    shadowPlaneGeo,
    textures,
  } = ctx;

  const {
    seededRand,
    makeFloorTextures,
    makeWallTexture,
    makeCeilingTexture,
    makeCardboardTexture,
    createDynamicStorefrontBackdrop,
  } = textures;

  function addFurnitureShadow(x, z, w, d, rotY = 0, strength = 0.52, floorY = 0.0) {
    const mat = new THREE.MeshBasicMaterial({
      map: softShadowTex,
      transparent: true,
      opacity: strength,
      depthWrite: false,
    });
    const m = new THREE.Mesh(shadowPlaneGeo, mat);
    m.position.set(x, floorY + 0.014, z);
    m.rotation.y = rotY;
    m.scale.set(w + 0.38, 1, d + 0.38);
    furnitureShadowGroup.add(m);
    furnitureDirShadows.push({ mesh: m, mat, baseX: x, baseZ: z, baseW: w + 0.38, baseStrength: strength });
  }

      const HOUSE_W = 12.0;   // X: -6.0 to +6.0
      const HOUSE_D = 11.0;   // Z: -5.5 (back) to +5.5 (front porch)
      const FLOOR1_H = 3.0;   // 1F ceiling underside
      const FLOOR2_Y = 3.2;   // 2F floor surface (0.20m slab)
      const CEIL2_Y  = 6.2;   // 2F ceiling underside
      const STORE_W = HOUSE_W;
      const STORE_D = HOUSE_D;
      const STORE_H = CEIL2_Y;

      // Staircase footprint (Right side: ascending from 1F z=+0.4 up to 2F z=-3.8)
      const STAIR_MIN_X = 4.10;
      const STAIR_MAX_X = 5.95;
      const STAIR_BOTTOM_Z = 0.40;
      const STAIR_TOP_Z = -3.80;
      // Stairwell opening in 2F slab
      const WELL_MIN_X = 4.10;
      const WELL_MAX_X = 6.00;
      const WELL_MIN_Z = -3.80;
      const WELL_MAX_Z = 0.80;

      function isInStairWell(x, z) {
        return x >= WELL_MIN_X && x <= WELL_MAX_X && z >= WELL_MIN_Z && z <= WELL_MAX_Z;
      }

      function getStairRampY(z) {
        const t = THREE.MathUtils.clamp((STAIR_BOTTOM_Z - z) / (STAIR_BOTTOM_Z - STAIR_TOP_Z), 0, 1);
        return t * FLOOR2_Y;
      }

      function getGroundY(x, z, currentGroundY = 0) {
        if (x >= STAIR_MIN_X && x <= STAIR_MAX_X && z >= STAIR_TOP_Z && z <= STAIR_BOTTOM_Z) {
          return getStairRampY(z);
        }
        return currentGroundY >= FLOOR2_Y * 0.5 ? FLOOR2_Y : 0.0;
      }

      function getFloorNum(groundY) {
        return groundY >= FLOOR2_Y * 0.5 ? 2 : 1;
      }

  const PLAYER_SPAWN = { x: 0.0, y: 1.62, z: 4.35, yaw: 0.0, pitch: -0.04 };

      // 4. ATMOSPHERIC LIGHTING (1F & 2F House Lights + Window Light + Flashlight)
      // =========================================================================
      const hemiLight = new THREE.HemisphereLight(0x637a9c, 0x2b231b, 0.30);
      scene.add(hemiLight);

      // Outdoor light spilling through 1F front sliding door/windows & 2F master window
      let windowLightBaseIntensity = 0.95;
      let windowLight2FBaseIntensity = 0.85;
      const windowLight = new THREE.PointLight(0xe6985e, 0.95, 11.5, 1.55);
      windowLight.position.set(0.0, 2.2, 4.4);
      scene.add(windowLight);

      const windowLight2F = new THREE.PointLight(0xe6985e, 0.85, 10.5, 1.55);
      windowLight2F.position.set(0.0, 5.1, 4.2);
      scene.add(windowLight2F);

      // Warm residential recessed downlights & wall-switched ceiling circuits (25% chance ON at game start!)
      const fixtureHousingMat = new THREE.MeshLambertMaterial({ color: 0x3b424c });
      const fixtureDeadMat = new THREE.MeshLambertMaterial({ color: 0x232930 });
      const fixtureSteadyTubeMat = new THREE.MeshBasicMaterial({ color: 0xfff0d4 });

      const housingGeo = new THREE.CylinderGeometry(0.18, 0.20, 0.06, 12);
      const bulbGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.03, 12);

      // 8 Independent Light Circuits across 1F, Stairwell, and 2F (1 PointLight directly beneath EACH ceiling bulb!)
      const lightCircuitDefs = [
        { id: "hall1f",     nameTh: "💡 ไฟโถงรับแขก/อาหาร (1F)", nameEn: "💡 1F Living/Dining Light",
          color: 0xffe8c2, onIntensity: 0.62, dist: 8.5, floor: 1, enclosed: false,
          bulbs: [[ 2.2, FLOOR1_H - 0.04, 2.8], [-3.2, FLOOR1_H - 0.04, 1.2]] },
        { id: "kitchen",    nameTh: "💡 ไฟห้องครัว (1F)",         nameEn: "💡 1F Kitchen Light",
          color: 0xfff2dc, onIntensity: 0.72, dist: 6.2, floor: 1, enclosed: true,
          bulbs: [[-3.4, FLOOR1_H - 0.04, -3.4]] },
        { id: "restroom1f", nameTh: "💡 ไฟห้องส้วม (1F)",         nameEn: "💡 1F Restroom Light",
          color: 0xe6f4ff, onIntensity: 0.68, dist: 4.8, floor: 1, enclosed: true,
          bulbs: [[ 2.7, FLOOR1_H - 0.04, -3.8]] },
        { id: "stairwell",  nameTh: "💡 ไฟโถงบันได (2 ทาง)",      nameEn: "💡 Stairwell Light (2-Way)",
          color: 0xffdfb0, onIntensity: 0.74, dist: 11.8, floor: 0, enclosed: false,
          bulbs: [[ 4.8, CEIL2_Y - 0.04, -4.4]] },
        { id: "hall2f",     nameTh: "💡 ไฟโถงชั้น 2 (2F)",        nameEn: "💡 2F Hallway Light",
          color: 0xffe8c2, onIntensity: 0.74, dist: 10.0, floor: 2, enclosed: false,
          bulbs: [[ 2.35, CEIL2_Y - 0.04, -0.3]] },
        { id: "master2f",   nameTh: "💡 ไฟห้องนอนใหญ่ (2F)",      nameEn: "💡 Master Bedroom Light",
          color: 0xffe6bd, onIntensity: 0.76, dist: 8.8, floor: 2, enclosed: true,
          bulbs: [[ 0.0, CEIL2_Y - 0.04,  3.2]] },
        { id: "small2f",    nameTh: "💡 ไฟห้องนอนเล็ก (2F)",      nameEn: "💡 Small Bedroom Light",
          color: 0xffe8c4, onIntensity: 0.70, dist: 6.0, floor: 2, enclosed: true,
          bulbs: [[-0.9, CEIL2_Y - 0.04, -3.45]] },
        { id: "bath2f",     nameTh: "💡 ไฟห้องน้ำฝักบัว (2F)",    nameEn: "💡 2F Bathroom Light",
          color: 0xe6f4ff, onIntensity: 0.68, dist: 5.8, floor: 2, enclosed: true,
          bulbs: [[-4.6, CEIL2_Y - 0.04, -2.5]] },
      ];

      const lightCircuits = {};
      const houseLightList = [];
      const bakedCeilingLights = []; // Exact ordered list matching PointLights added to scene (indices 2..10)
      lightCircuitDefs.forEach((def) => {
        const lights = [];
        const tubes = def.bulbs.map(([bx, by, bz]) => {
          const g = new THREE.Group();
          g.position.set(bx, by, bz);
          g.add(new THREE.Mesh(housingGeo, fixtureHousingMat));
          const tube = new THREE.Mesh(bulbGeo, fixtureDeadMat);
          tube.position.y = -0.04;
          g.add(tube);
          scene.add(g);

          // Place PointLight directly beneath the bulb fixture!
          const pt = new THREE.PointLight(def.color, 0, def.dist, 1.55);
          pt.position.set(bx, by - 0.16, bz);
          scene.add(pt);
          lights.push(pt);
          houseLightList.push(pt);
          bakedCeilingLights.push({ id: def.id, x: bx, z: bz, floor: def.floor });
          return tube;
        });
        lightCircuits[def.id] = {
          ...def,
          lights,
          light: lights[0],
          tubes,
          isOn: false,
          switches: [],
        };
      });

      // Physical Wall Light Switches (9 switches for 8 circuits, including 2-way stairwell!)
      const lightSwitches = [];
      const swPlateGeo = new THREE.BoxGeometry(0.11, 0.16, 0.022);
      const swRockerGeo = new THREE.BoxGeometry(0.046, 0.068, 0.018);
      const swLedGeo = new THREE.BoxGeometry(0.026, 0.012, 0.008);

      function addWallLightSwitch({ circuitId, x, y, z, rotY = 0, floor = 1 }) {
        const circuit = lightCircuits[circuitId];
        if (!circuit) return;
        const group = new THREE.Group();
        group.position.set(x, y, z);
        group.rotation.y = rotY;

        const plateMat = new THREE.MeshPhongMaterial({
          color: 0xe8e4dc, shininess: 30,
          emissive: new THREE.Color(0x3ddc84), emissiveIntensity: 0,
        });
        const rockerMat = new THREE.MeshPhongMaterial({
          color: 0xf8fafc, shininess: 40,
          emissive: new THREE.Color(0xfef08a), emissiveIntensity: 0,
        });
        const ledMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
        const outlineMat = new THREE.MeshBasicMaterial({
          color: 0x5ef2a8, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false,
        });

        const plate = new THREE.Mesh(swPlateGeo, plateMat);
        group.add(plate);
        const rocker = new THREE.Mesh(swRockerGeo, rockerMat);
        rocker.position.set(0, 0.005, 0.014);
        group.add(rocker);
        const led = new THREE.Mesh(swLedGeo, ledMat);
        led.position.set(0, -0.052, 0.013);
        group.add(led);

        const outlineGroup = new THREE.Group();
        outlineGroup.visible = false;
        const outPlate = new THREE.Mesh(swPlateGeo, outlineMat);
        outPlate.scale.set(1.25, 1.18, 1.9);
        outlineGroup.add(outPlate);
        group.add(outlineGroup);

        scene.add(group);
        const swObj = {
          circuitId,
          circuit,
          group,
          rocker,
          ledMat,
          outlineGroup,
          outlineMat,
          glowMats: [plateMat, rockerMat],
          floor,
          floorY: floor === 2 ? FLOOR2_Y : 0.0,
          normalX: Math.sin(rotY),
          normalZ: Math.cos(rotY),
          worldPos: new THREE.Vector3(x, y, z),
          _dist: 99,
        };
        circuit.switches.push(swObj);
        lightSwitches.push(swObj);
        return swObj;
      }

      // 1F: Living/Dining switch beside front door on living-room side (+X)
      addWallLightSwitch({ circuitId: "hall1f",     x:  1.52, y: 1.32, z:  5.37, rotY: Math.PI,      floor: 1 });
      // 1F: Inside Kitchen beside door (east inner wall)
      addWallLightSwitch({ circuitId: "kitchen",    x: -0.69, y: 1.32, z: -1.55, rotY: -Math.PI / 2, floor: 1 });
      // 1F: Inside Restroom beside door (west inner wall)
      addWallLightSwitch({ circuitId: "restroom1f", x:  1.49, y: 1.32, z: -2.55, rotY: Math.PI / 2,  floor: 1 });
      // Stairwell 2-way switch: bottom of stairs (1F) & top of stairs (2F)
      addWallLightSwitch({ circuitId: "stairwell",  x:  5.87, y: 1.32, z:  0.62, rotY: -Math.PI / 2, floor: 1 });
      addWallLightSwitch({ circuitId: "stairwell",  x:  5.87, y: FLOOR2_Y + 1.32, z: -4.15, rotY: -Math.PI / 2, floor: 2 });
      // 2F: Hallway switch on wall near stairs (east face of middle room wall)
      addWallLightSwitch({ circuitId: "hall2f",     x:  1.49, y: FLOOR2_Y + 1.32, z: -2.55, rotY: Math.PI / 2,  floor: 2 });
      // 2F: Inside Master Bedroom beside door (north inner wall)
      addWallLightSwitch({ circuitId: "master2f",   x:  1.85, y: FLOOR2_Y + 1.32, z:  0.89, rotY: 0,            floor: 2 });
      // 2F: Inside Small Bedroom (middle room) beside door (south inner wall)
      addWallLightSwitch({ circuitId: "small2f",    x:  0.05, y: FLOOR2_Y + 1.32, z: -1.49, rotY: Math.PI,      floor: 2 });
      // 2F: Inside 2F Shower Bathroom (NW room) beside door (east inner wall)
      addWallLightSwitch({ circuitId: "bath2f",     x: -3.29, y: FLOOR2_Y + 1.32, z: -1.55, rotY: -Math.PI / 2, floor: 2 });

      function setLightCircuitState(circuitId, isOn) {
        const c = lightCircuits[circuitId];
        if (!c) return;
        c.isOn = !!isOn;
        for (let i = 0; i < c.lights.length; i++) c.lights[i].intensity = c.isOn ? c.onIntensity : 0;
        const bulbMat = c.isOn ? fixtureSteadyTubeMat : fixtureDeadMat;
        for (let i = 0; i < c.tubes.length; i++) c.tubes[i].material = bulbMat;
        for (let i = 0; i < c.switches.length; i++) {
          const sw = c.switches[i];
          sw.rocker.rotation.x = c.isOn ? -0.22 : 0.22;
          sw.ledMat.color.setHex(c.isOn ? 0x4ade80 : 0xef4444);
        }
      }

      function randomizeCeilingLights() {
        // Each ceiling light circuit starts ON with 25% probability
        const keys = Object.keys(lightCircuits);
        for (let i = 0; i < keys.length; i++) {
          setLightCircuitState(keys[i], Math.random() < 0.25);
        }
      }
      randomizeCeilingLights();

      function makeHouseFloorTileTex() {
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");
        const r = seededRand(1101);
        ctx.fillStyle = "#cfc7b8";
        ctx.fillRect(0, 0, 512, 512);
        const step = 128;
        for (let gy = 0; gy < 512; gy += step) {
          for (let gx = 0; gx < 512; gx += step) {
            const v = Math.floor((r() - 0.5) * 10);
            ctx.fillStyle = `rgb(${212 + v}, ${204 + v}, ${190 + v})`;
            ctx.fillRect(gx + 2, gy + 2, step - 4, step - 4);
            // Subtle marble veining
            ctx.strokeStyle = "rgba(165, 155, 140, 0.16)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(gx + r() * step, gy + r() * step);
            ctx.lineTo(gx + r() * step, gy + r() * step);
            ctx.stroke();
          }
        }
        ctx.strokeStyle = "#9d9588";
        ctx.lineWidth = 2.5;
        for (let g = 0; g <= 512; g += step) {
          ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, 512); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(512, g); ctx.stroke();
        }
        // Subtle abandoned dust smudges
        for (let i = 0; i < 45; i++) {
          ctx.fillStyle = `rgba(60, 54, 46, ${(0.03 + r() * 0.05).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(r() * 512, r() * 512, 8 + r() * 28, 0, Math.PI * 2);
          ctx.fill();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(5, 5);
        return tex;
      }

      function makeWoodPlankTex(repeatX = 4, repeatY = 5) {
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");
        const r = seededRand(2202);
        ctx.fillStyle = "#8a623f";
        ctx.fillRect(0, 0, 512, 512);
        const plankH = 64;
        for (let row = 0; row < 8; row++) {
          const y = row * plankH;
          const offset = (row % 2) * 128;
          for (let col = -1; col < 3; col++) {
            const x = col * 256 + offset;
            const shade = Math.floor((r() - 0.5) * 22);
            ctx.fillStyle = `rgb(${144 + shade}, ${102 + Math.floor(shade * 0.7)}, ${66 + Math.floor(shade * 0.5)})`;
            ctx.fillRect(x + 1, y + 1, 254, plankH - 2);
            ctx.strokeStyle = "rgba(62, 38, 18, 0.22)";
            ctx.lineWidth = 1;
            for (let g = 0; g < 6; g++) {
              const gy = y + 6 + r() * (plankH - 12);
              ctx.beginPath(); ctx.moveTo(x + 2, gy); ctx.lineTo(x + 252, gy + (r() - 0.5) * 4); ctx.stroke();
            }
          }
          ctx.strokeStyle = "#4c321c";
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        return tex;
      }

      function makeBathTileTex() {
        const c = document.createElement("canvas");
        c.width = 256; c.height = 256;
        const ctx = c.getContext("2d");
        const r = seededRand(3303);
        ctx.fillStyle = "#b8c7d1";
        ctx.fillRect(0, 0, 256, 256);
        const s = 64;
        for (let y = 0; y < 256; y += s) {
          for (let x = 0; x < 256; x += s) {
            const v = Math.floor((r() - 0.5) * 10);
            ctx.fillStyle = `rgb(${198 + v}, ${212 + v}, ${220 + v})`;
            ctx.fillRect(x + 2, y + 2, s - 4, s - 4);
          }
        }
        ctx.strokeStyle = "#7c909e";
        ctx.lineWidth = 2;
        for (let g = 0; g <= 256; g += s) {
          ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, 256); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(256, g); ctx.stroke();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(3, 3);
        return tex;
      }

      function makeResidentialWallTex() {
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");
        const r = seededRand(4404);
        ctx.fillStyle = "#dfd9cc";
        ctx.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 180; i++) {
          ctx.fillStyle = `rgba(120, 112, 98, ${(0.015 + r() * 0.03).toFixed(3)})`;
          ctx.fillRect(r() * 512, r() * 512, 14 + r() * 50, 14 + r() * 50);
        }
        // Subtle baseboard at bottom
        ctx.fillStyle = "#7c5f44";
        ctx.fillRect(0, 488, 512, 24);
        ctx.fillStyle = "#5a432f";
        ctx.fillRect(0, 486, 512, 3);
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        return tex;
      }

      // Dual pre-rendered 256x256 per-light 2D visibility maps (Closed-doors map + Open-doors map)
      // Baked ONCE at startup with ZERO runtime rebaking! Shader blends smoothly per-door using uDoorOpen[5].
      const LMAP_RES = 256;
      function makeVisDataTex() {
        const data = new Uint8Array(LMAP_RES * LMAP_RES * 4);
        data.fill(255);
        const tex = new THREE.DataTexture(data, LMAP_RES, LMAP_RES, THREE.RGBAFormat);
        tex.magFilter = THREE.LinearFilter;
        tex.minFilter = THREE.LinearFilter;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        return tex;
      }
      const lightVisClosed0 = makeVisDataTex(); // R,G,B,A = PointLights 0..3 (all doors closed)
      const lightVisClosed1 = makeVisDataTex(); // R,G,B,A = PointLights 4..7 (all doors closed)
      const lightVisClosed2 = makeVisDataTex(); // R,G,B   = PointLights 8..10 (all doors closed)
      const lightVisOpen0   = makeVisDataTex(); // R,G,B,A = PointLights 0..3 (all doors open)
      const lightVisOpen1   = makeVisDataTex(); // R,G,B,A = PointLights 4..7 (all doors open)
      const lightVisOpen2   = makeVisDataTex(); // R,G,B   = PointLights 8..10 (all doors open)
      const doorOpenUniforms = [0, 0, 0, 0, 0]; // [kitchen, restroom1f, master2f, small2f, bath2f]
      const doorUniformIndex = { kitchen: 0, restroom1f: 1, master2f: 2, small2f: 3, bath2f: 4 };
      const lightYRanges = [
        new THREE.Vector2(-0.3, FLOOR1_H + 0.08),        // 0: windowLight (1F)
        new THREE.Vector2(FLOOR2_Y - 0.08, CEIL2_Y + 0.08), // 1: windowLight2F (2F)
        new THREE.Vector2(-0.3, FLOOR1_H + 0.08),        // 2: hall1f bulb 1 (1F)
        new THREE.Vector2(-0.3, FLOOR1_H + 0.08),        // 3: hall1f bulb 2 (1F)
        new THREE.Vector2(-0.3, FLOOR1_H + 0.08),        // 4: kitchen (1F)
        new THREE.Vector2(-0.3, FLOOR1_H + 0.08),        // 5: restroom1f (1F)
        new THREE.Vector2(-0.3, CEIL2_Y + 0.08),         // 6: stairwell (1F shaft + 2F open landing)
        new THREE.Vector2(-0.3, CEIL2_Y + 0.08),         // 7: hall2f (2F + 1F stairwell spill)
        new THREE.Vector2(FLOOR2_Y - 0.08, CEIL2_Y + 0.08), // 8: master2f (2F)
        new THREE.Vector2(FLOOR2_Y - 0.08, CEIL2_Y + 0.08), // 9: small2f (2F)
        new THREE.Vector2(FLOOR2_Y - 0.08, CEIL2_Y + 0.08), // 10: bath2f (2F)
      ];

      function applyLightMapMask(mat) {
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uLightVisClosed0 = { value: lightVisClosed0 };
          shader.uniforms.uLightVisClosed1 = { value: lightVisClosed1 };
          shader.uniforms.uLightVisClosed2 = { value: lightVisClosed2 };
          shader.uniforms.uLightVisOpen0   = { value: lightVisOpen0 };
          shader.uniforms.uLightVisOpen1   = { value: lightVisOpen1 };
          shader.uniforms.uLightVisOpen2   = { value: lightVisOpen2 };
          shader.uniforms.uLightYRange     = { value: lightYRanges };
          shader.uniforms.uDoorOpen        = { value: doorOpenUniforms };

          shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vHouseWorldPos;")
            .replace(
              "#include <worldpos_vertex>",
              "#include <worldpos_vertex>\nvHouseWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;"
            );

          const patchedLightsBegin = THREE.ShaderChunk.lights_fragment_begin.replace(
            /getPointDirectLightIrradiance\s*\(\s*pointLight\s*,\s*geometry\s*,\s*directLight\s*\)\s*;[\s\S]*?RE_Direct\s*\(\s*directLight\s*,\s*geometry\s*,\s*material\s*,\s*reflectedLight\s*\)\s*;/,
            `if ( dot( pointLight.color, vec3( 1.0 ) ) > 0.001 ) {
\t\t\tfloat lvis = getBakedLightVis( UNROLLED_LOOP_INDEX, uLightYRange[ i ], vHouseWorldPos );
\t\t\tif ( lvis > 0.001 ) {
\t\t\t\tgetPointDirectLightIrradiance( pointLight, geometry, directLight );
\t\t\t\tdirectLight.color *= lvis;
\t\t\t\tRE_Direct( directLight, geometry, material, reflectedLight );
\t\t\t}
\t\t}`
          );

          shader.fragmentShader = shader.fragmentShader
            .replace(
              "#include <common>",
              `#include <common>
uniform sampler2D uLightVisClosed0;
uniform sampler2D uLightVisClosed1;
uniform sampler2D uLightVisClosed2;
uniform sampler2D uLightVisOpen0;
uniform sampler2D uLightVisOpen1;
uniform sampler2D uLightVisOpen2;
uniform vec2 uLightYRange[11];
uniform float uDoorOpen[5];
varying vec3 vHouseWorldPos;
float stairwellDownVis( vec3 lp, vec3 wp ) {
  if ( wp.z < -3.85 || ( wp.x < 4.02 && wp.z < 0.48 ) ) return 0.0;
  float tSlab = ( lp.y - 3.05 ) / max( 0.05, lp.y - wp.y );
  vec2 hitSlab = lp.xz + tSlab * ( wp.xz - lp.xz );
  float sx = smoothstep( 3.96, 4.12, hitSlab.x );
  float sz0 = smoothstep( -3.95, -3.75, hitSlab.y );
  float sz1 = 1.0 - smoothstep( 0.72, 0.90, hitSlab.y );
  float vis = sx * sz0 * sz1;
  if ( lp.x > 4.10 && wp.x < 4.05 ) {
    float tx = ( 4.10 - lp.x ) / ( wp.x - lp.x );
    float hy = lp.y + tx * ( wp.y - lp.y );
    float hz = lp.z + tx * ( wp.z - lp.z );
    if ( hy < 3.02 ) vis *= smoothstep( 0.32, 0.48, hz );
  }
  return vis;
}
float sampleClosedVis( int idx, vec2 cuv ) {
  if ( idx == 0 ) return texture2D( uLightVisClosed0, cuv ).r;
  if ( idx == 1 ) return texture2D( uLightVisClosed0, cuv ).g;
  if ( idx == 2 ) return texture2D( uLightVisClosed0, cuv ).b;
  if ( idx == 3 ) return texture2D( uLightVisClosed0, cuv ).a;
  if ( idx == 4 ) return texture2D( uLightVisClosed1, cuv ).r;
  if ( idx == 5 ) return texture2D( uLightVisClosed1, cuv ).g;
  if ( idx == 6 ) return texture2D( uLightVisClosed1, cuv ).b;
  if ( idx == 7 ) return texture2D( uLightVisClosed1, cuv ).a;
  if ( idx == 8 ) return texture2D( uLightVisClosed2, cuv ).r;
  if ( idx == 9 ) return texture2D( uLightVisClosed2, cuv ).g;
  if ( idx == 10 ) return texture2D( uLightVisClosed2, cuv ).b;
  return 1.0;
}
float sampleOpenVis( int idx, vec2 cuv ) {
  if ( idx == 0 ) return texture2D( uLightVisOpen0, cuv ).r;
  if ( idx == 1 ) return texture2D( uLightVisOpen0, cuv ).g;
  if ( idx == 2 ) return texture2D( uLightVisOpen0, cuv ).b;
  if ( idx == 3 ) return texture2D( uLightVisOpen0, cuv ).a;
  if ( idx == 4 ) return texture2D( uLightVisOpen1, cuv ).r;
  if ( idx == 5 ) return texture2D( uLightVisOpen1, cuv ).g;
  if ( idx == 6 ) return texture2D( uLightVisOpen1, cuv ).b;
  if ( idx == 7 ) return texture2D( uLightVisOpen1, cuv ).a;
  if ( idx == 8 ) return texture2D( uLightVisOpen2, cuv ).r;
  if ( idx == 9 ) return texture2D( uLightVisOpen2, cuv ).g;
  if ( idx == 10 ) return texture2D( uLightVisOpen2, cuv ).b;
  return 1.0;
}
float getBakedLightVis( int idx, vec2 yr, vec3 wp ) {
  if ( wp.y < yr.x || wp.y > yr.y ) return 0.0;
  vec2 uv = vec2( ( wp.x + 6.0 ) / 12.0, ( wp.z + 5.5 ) / 11.0 );
  if ( uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0 ) return 0.0;
  if ( wp.y < 3.10 ) {
    if ( idx == 6 ) return stairwellDownVis( vec3( 4.8, 6.00, -4.4 ), wp );
    if ( idx == 7 ) return stairwellDownVis( vec3( 2.35, 6.00, -0.3 ), wp );
  }
  float doorMix = 0.0;
  if ( idx == 4 ) doorMix = uDoorOpen[0];
  else if ( idx == 5 ) doorMix = uDoorOpen[1];
  else if ( idx == 1 || idx == 8 ) doorMix = uDoorOpen[2];
  else if ( idx == 9 ) doorMix = uDoorOpen[3];
  else if ( idx == 10 ) doorMix = uDoorOpen[4];
  else {
    if ( wp.y < 3.10 ) {
      if ( wp.x < -0.60 && wp.z < -1.20 ) doorMix = uDoorOpen[0];
      else if ( wp.x > 1.40 && wp.x < 4.10 && wp.z < -2.20 ) doorMix = uDoorOpen[1];
    } else {
      if ( wp.z > 0.80 ) doorMix = uDoorOpen[2];
      else if ( wp.x > -3.20 && wp.x < 1.40 && wp.z < -1.40 ) doorMix = uDoorOpen[3];
      else if ( wp.x < -3.20 && wp.z < 0.80 ) doorMix = uDoorOpen[4];
    }
  }
  vec2 cuv = clamp( uv, 0.002, 0.998 );
  float raw = 0.0;
  if ( doorMix <= 0.001 ) raw = sampleClosedVis( idx, cuv );
  else if ( doorMix >= 0.999 ) raw = sampleOpenVis( idx, cuv );
  else raw = mix( sampleClosedVis( idx, cuv ), sampleOpenVis( idx, cuv ), doorMix );
  if ( raw <= 0.001 ) return 0.0;
  if ( ( ( yr.y - yr.x ) < 4.0 || idx == 6 || idx == 7 ) && wp.y > ( yr.y - 0.85 ) ) {
    return smoothstep( 0.78, 0.92, raw );
  }
  return min( 1.0, raw * 1.5 );
}`
            )
            .replace("#include <lights_fragment_begin>", patchedLightsBegin);
        };
        mat.customProgramCacheKey = () => "house_lightmask_v9";
        return mat;
      }

      const matteSpec = new THREE.Color(0x121418);
      const houseWallTex = makeResidentialWallTex();
      const houseWallMat = applyLightMapMask(new THREE.MeshPhongMaterial({ map: houseWallTex, specular: matteSpec, shininess: 4 }));
      const houseCeilMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xe2dfd7, specular: matteSpec, shininess: 3 }));
      const bathWallMat = applyLightMapMask(new THREE.MeshPhongMaterial({ map: makeBathTileTex(), specular: 0x556677, shininess: 28 }));
      reflectiveMats.push({ mat: bathWallMat, shiny: 42, specHex: 0x6a7c8c });

      const floor1Mat = applyLightMapMask(new THREE.MeshPhongMaterial({
        map: makeHouseFloorTileTex(), specular: new THREE.Color(0x4a525c), shininess: 32,
      }));
      reflectiveMats.push({ mat: floor1Mat, shiny: 54, specHex: 0x6a7888 });

      const floor2Mat = applyLightMapMask(new THREE.MeshPhongMaterial({
        map: makeWoodPlankTex(5, 5), specular: new THREE.Color(0x3a3026), shininess: 22,
      }));
      reflectiveMats.push({ mat: floor2Mat, shiny: 40, specHex: 0x5a4c3e });

      const woodDarkMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x5c3e26, shininess: 26 }));
      const woodMedMat  = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x8b623f, specular: matteSpec, shininess: 8 }));
      const woodLightMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xb68f67, specular: matteSpec, shininess: 8 }));
      const doorWoodMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x765032, shininess: 22 }));
      const trimDarkMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x262c34, shininess: 32 }));
      const porcelainMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xf1f5f9, specular: 0x778899, shininess: 55 }));
      const chromeMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xd1d9e2, specular: 0xffffff, shininess: 90 }));
      const graniteMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x333840, specular: 0x6b7785, shininess: 48 }));
      reflectiveMats.push({ mat: graniteMat, shiny: 62, specHex: 0x707e8c });
      const sofaFabricMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x4b5c6b, specular: matteSpec, shininess: 4 }));
      const cushionMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x9e7d5a, specular: matteSpec, shininess: 4 }));
      const bedSheet1Mat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xd6d2c7, specular: matteSpec, shininess: 4 }));
      const duvetMasterMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x3f5468, specular: matteSpec, shininess: 4 }));
      const duvetSmallMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x5c6f56, specular: matteSpec, shininess: 4 }));
      const pillowMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xedeae2, specular: matteSpec, shininess: 4 }));
      const windowGlassMat = new THREE.MeshPhongMaterial({
        color: 0x9ec5e6, transparent: true, opacity: 0.18, shininess: 90, side: THREE.DoubleSide, depthWrite: false,
      });
      glassMats.push(windowGlassMat);
      const frostedGlassMat = new THREE.MeshPhongMaterial({
        color: 0xc5d8e4, transparent: true, opacity: 0.58, shininess: 40, side: THREE.DoubleSide,
      });

      // 3D Colliders: { minX, maxX, minZ, maxZ, minY, maxY, floor, label, low }
      const colliders = [];
      function addCollider(cx, cz, w, d, label = "", floor = 1, low = false) {
        const minY = floor === 2 ? FLOOR2_Y : 0.0;
        const maxY = floor === 0 ? CEIL2_Y : (floor === 2 ? (low ? FLOOR2_Y + 1.05 : CEIL2_Y) : (low ? 1.05 : FLOOR1_H));
        colliders.push({
          minX: cx - w / 2, maxX: cx + w / 2,
          minZ: cz - d / 2, maxZ: cz + d / 2,
          minY, maxY, floor, label, low,
          cx, cz, w, d,
        });
      }

      // Helper to build a wall segment with automatic collider
      function addWallBox(x, yCenter, z, w, h, d, mat = houseWallMat, floor = 1, withCollider = true, label = "wall") {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set(x, yCenter, z);
        m.castShadow = true;
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        scene.add(m);
        if (withCollider) addCollider(x, z, w, d, label, floor, false);
        return m;
      }

      // Interactive interior room doors (open/close with Pickup key, block player/zombies & zombie LOS when closed!)
      const roomDoors = [];
      function addInteractiveRoomDoor({
        id, nameTh, nameEn, hingeX, floorY, hingeZ, width = 1.20,
        closedAngle = 0, openAngle = 1.62, floor = 1, axis = "x", startOpen = false,
      }) {
        const pivot = new THREE.Group();
        pivot.position.set(hingeX, floorY, hingeZ);
        pivot.rotation.y = startOpen ? openAngle : closedAngle;

        const visualGroup = new THREE.Group();
        const outlineGroup = new THREE.Group();
        outlineGroup.visible = false;
        pivot.add(visualGroup, outlineGroup);

        const leafMat = applyLightMapMask(new THREE.MeshPhongMaterial({
          color: 0x765032, shininess: 22,
          emissive: new THREE.Color(0x3ddc84), emissiveIntensity: 0,
        }));
        const trimPanelMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x5c3c24, specular: matteSpec, shininess: 8 }));
        const knobMat = new THREE.MeshPhongMaterial({
          color: 0xd9e1ea, specular: 0xffffff, shininess: 90,
          emissive: new THREE.Color(0xfef08a), emissiveIntensity: 0,
        });
        const outlineMat = new THREE.MeshBasicMaterial({
          color: 0x5ef2a8, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false,
        });

        const leafH = 2.20;
        const leafGeo = new THREE.BoxGeometry(width, leafH, 0.06);
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        leaf.position.set(width / 2, leafH / 2, 0);
        leaf.castShadow = true;
        leaf.receiveShadow = true;
        visualGroup.add(leaf);

        // Decorative recessed door panels (both sides)
        const panelGeo = new THREE.BoxGeometry(width * 0.68, 0.72, 0.072);
        const pTop = new THREE.Mesh(panelGeo, trimPanelMat);
        pTop.position.set(width / 2, 1.56, 0);
        visualGroup.add(pTop);
        const pBot = new THREE.Mesh(panelGeo, trimPanelMat);
        pBot.position.set(width / 2, 0.62, 0);
        visualGroup.add(pBot);

        // Door handles / knobs on both sides
        const knobGeo = new THREE.SphereGeometry(0.042, 8, 8);
        const knob1 = new THREE.Mesh(knobGeo, knobMat);
        knob1.position.set(width - 0.13, 1.02, 0.055);
        visualGroup.add(knob1);
        const knob2 = new THREE.Mesh(knobGeo, knobMat);
        knob2.position.set(width - 0.13, 1.02, -0.055);
        visualGroup.add(knob2);

        // Crisp outline mesh matching door leaf
        const outLeaf = new THREE.Mesh(leafGeo, outlineMat);
        outLeaf.position.set(width / 2, leafH / 2, 0);
        outLeaf.scale.set(1.025, 1.015, 1.65);
        outlineGroup.add(outLeaf);

        scene.add(pivot);

        // Compute closed doorway center & axis-aligned collider (blocks movement AND zombie LOS when closed!)
        const closedEndX = hingeX + Math.cos(closedAngle) * width;
        const closedEndZ = hingeZ - Math.sin(closedAngle) * width;
        const cx = (hingeX + closedEndX) * 0.5;
        const cz = (hingeZ + closedEndZ) * 0.5;
        const colW = axis === "x" ? width + 0.06 : 0.18;
        const colD = axis === "z" ? width + 0.06 : 0.18;

        const collider = {
          minX: cx - colW / 2, maxX: cx + colW / 2,
          minZ: cz - colD / 2, maxZ: cz + colD / 2,
          minY: floor === 2 ? FLOOR2_Y : 0.0,
          maxY: floor === 2 ? CEIL2_Y : FLOOR1_H,
          floor, label: "room_door", low: false,
          disabled: !!startOpen,
          cx, cz, w: colW, d: colD,
        };
        colliders.push(collider);

        const doorObj = {
          id, nameTh, nameEn,
          pivot, outlineGroup, outlineMat,
          glowMats: [leafMat, knobMat],
          hingeX, floorY, hingeZ, width, axis, floor,
          closedAngle, openAngle,
          isOpen: !!startOpen,
          startOpen: !!startOpen,
          openProgress: startOpen ? 1 : 0,
          collider,
          closedCenter: new THREE.Vector3(cx, floorY + 1.10, cz),
          worldCenter: new THREE.Vector3(cx, floorY + 1.10, cz),
        };
        roomDoors.push(doorObj);
        return doorObj;
      }

      // --- 1F MAIN FLOOR & BATHROOM TILE OVERLAY ---
      const floor1Mesh = new THREE.Mesh(new THREE.PlaneGeometry(HOUSE_W, HOUSE_D), floor1Mat);
      floor1Mesh.rotation.x = -Math.PI / 2;
      floor1Mesh.receiveShadow = true;
      scene.add(floor1Mesh);

      const bath1Floor = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 3.3), bathWallMat);
      bath1Floor.rotation.x = -Math.PI / 2;
      bath1Floor.position.set(2.75, 0.006, -3.85);
      bath1Floor.receiveShadow = true;
      scene.add(bath1Floor);

      // --- 2F FLOOR SLAB (3 pieces leaving exact stairwell opening x:+4.1..+6.0, z:-3.8..+0.8) ---
      function addSlab(x0, x1, z0, z1) {
        const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        const slab = new THREE.Mesh(new THREE.BoxGeometry(w, FLOOR2_Y - FLOOR1_H, d), houseCeilMat);
        slab.position.set(cx, (FLOOR1_H + FLOOR2_Y) / 2, cz);
        slab.receiveShadow = true;
        scene.add(slab);
        const topFloor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floor2Mat);
        topFloor.rotation.x = -Math.PI / 2;
        topFloor.position.set(cx, FLOOR2_Y + 0.004, cz);
        topFloor.receiveShadow = true;
        scene.add(topFloor);
      }
      addSlab(-6.0, 4.1, -5.5, 5.5);  // West main 2F slab
      addSlab( 4.1, 6.0,  0.8, 5.5);  // East-front (Master bedroom right side)
      addSlab( 4.1, 6.0, -5.5, -3.8); // East-back (Top stair landing)

      // 2F Bathroom tile floor overlay (NW corner room: x:-6.0..-3.2, z:-5.5..+0.8)
      const bath2Floor = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 6.3), bathWallMat);
      bath2Floor.rotation.x = -Math.PI / 2;
      bath2Floor.position.set(-4.6, FLOOR2_Y + 0.008, -2.35);
      bath2Floor.receiveShadow = true;
      scene.add(bath2Floor);

      // --- 2F CEILING ---
      const ceil2Mesh = new THREE.Mesh(new THREE.PlaneGeometry(HOUSE_W, HOUSE_D), houseCeilMat);
      ceil2Mesh.rotation.x = Math.PI / 2;
      ceil2Mesh.position.y = CEIL2_Y;
      ceil2Mesh.receiveShadow = true;
      scene.add(ceil2Mesh);

      // --- EXTERIOR WALLS (FULL HEIGHT 0..CEIL2_Y, ZERO SLAB GAPS, REAL CUT OPENINGS FOR ALL WINDOWS!) ---
      function addWindowPane(x, y, z, w, h, rotY = 0, mat = windowGlassMat) {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = rotY;
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        g.add(pane);
        const fTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.07, 0.24), trimDarkMat);
        fTop.position.y = h / 2; g.add(fTop);
        const fBot = fTop.clone(); fBot.position.y = -h / 2; g.add(fBot);
        const fL = new THREE.Mesh(new THREE.BoxGeometry(0.07, h, 0.24), trimDarkMat);
        fL.position.x = -w / 2; g.add(fL);
        const fR = fL.clone(); fR.position.x = w / 2; g.add(fR);
        const fMid = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.08), trimDarkMat);
        g.add(fMid);
        scene.add(g);
      }

      // Automatically cuts real rectangular openings out of a full-height (0..CEIL2_Y) exterior wall
      function buildWallWithOpenings(axis, fixedCoord, uMin, uMax, thickness, openings, mat = houseWallMat) {
        const uSet = new Set([uMin, uMax]);
        const ySet = new Set([0, CEIL2_Y]);
        for (let i = 0; i < openings.length; i++) {
          const o = openings[i];
          uSet.add(o.u0); uSet.add(o.u1);
          ySet.add(o.y0); ySet.add(o.y1);
        }
        const us = Array.from(uSet).sort((a, b) => a - b);
        const ys = Array.from(ySet).sort((a, b) => a - b);

        for (let yi = 0; yi < ys.length - 1; yi++) {
          const yA = ys[yi], yB = ys[yi + 1], h = yB - yA;
          if (h < 1e-3) continue;
          const yMid = (yA + yB) * 0.5;
          for (let ui = 0; ui < us.length - 1; ui++) {
            const uA = us[ui], uB = us[ui + 1], len = uB - uA;
            if (len < 1e-3) continue;
            const uMid = (uA + uB) * 0.5;
            let inHole = false;
            for (let k = 0; k < openings.length; k++) {
              const o = openings[k];
              if (uMid > o.u0 && uMid < o.u1 && yMid > o.y0 && yMid < o.y1) {
                inHole = true; break;
              }
            }
            if (inHole) continue;
            if (axis === "x") {
              addWallBox(uMid, yMid, fixedCoord, len, h, thickness, mat, 0, false);
            } else {
              addWallBox(fixedCoord, yMid, uMid, thickness, h, len, mat, 0, false);
            }
          }
        }

        // Place glass & frames inside each window opening
        for (let i = 0; i < openings.length; i++) {
          const o = openings[i];
          if (!o.glassMat) continue;
          const uMid = (o.u0 + o.u1) * 0.5;
          const yMid = (o.y0 + o.y1) * 0.5;
          const w = o.u1 - o.u0;
          const h = o.y1 - o.y0;
          if (axis === "x") {
            addWindowPane(uMid, yMid, fixedCoord, w, h, 0, o.glassMat);
          } else {
            addWindowPane(fixedCoord, yMid, uMid, w, h, fixedCoord > 0 ? -Math.PI / 2 : Math.PI / 2, o.glassMat);
          }
        }
      }

      // FRONT WALL (z = +5.5): 1F Entrance Door + Dining/Living Windows + 2F Master Wide Windows
      buildWallWithOpenings("x", 5.5, -6.0, 6.0, 0.22, [
        { u0: -1.1, u1:  1.1, y0: 0.00, y1: 2.35, glassMat: null }, // Front exit door (has exitDoorObj)
        { u0: -4.8, u1: -2.0, y0: 0.75, y1: 2.35, glassMat: windowGlassMat }, // 1F Dining window
        { u0:  2.0, u1:  4.8, y0: 0.75, y1: 2.35, glassMat: windowGlassMat }, // 1F Living window
        { u0: -4.2, u1:  0.0, y0: 3.90, y1: 5.65, glassMat: windowGlassMat }, // 2F Master window L
        { u0:  0.0, u1:  4.2, y0: 3.90, y1: 5.65, glassMat: windowGlassMat }, // 2F Master window R
      ]);

      // BACK WALL (z = -5.5): 1F Kitchen, 1F Restroom, 2F Bathroom (NW), 2F Small Bedroom (Middle)
      buildWallWithOpenings("x", -5.5, -6.0, 6.0, 0.22, [
        { u0: -4.5, u1: -2.3, y0: 1.12, y1: 2.28, glassMat: windowGlassMat }, // 1F Kitchen window
        { u0:  2.25, u1: 3.25, y0: 1.80, y1: 2.40, glassMat: windowGlassMat }, // 1F Restroom vent window
        { u0: -5.1, u1: -4.0, y0: 4.68, y1: 5.42, glassMat: windowGlassMat }, // 2F Bathroom back window
        { u0: -2.3, u1: -0.1, y0: 4.08, y1: 5.52, glassMat: windowGlassMat }, // 2F Small Bedroom back window
      ]);

      // LEFT WALL (x = -6.0): 1F Dining side window + 2F Bathroom side window
      buildWallWithOpenings("z", -6.0, -5.5, 5.5, 0.22, [
        { u0:  0.4, u1:  2.4, y0: 0.95, y1: 2.35, glassMat: windowGlassMat }, // 1F Dining side window
        { u0: -3.2, u1: -1.8, y0: 4.55, y1: 5.45, glassMat: windowGlassMat }, // 2F Bathroom side window
      ]);

      // RIGHT WALL (x = +6.0): Tall Stairwell window (spans cleanly across 1F->2F with ZERO slab gap!)
      buildWallWithOpenings("z", 6.0, -5.5, 5.5, 0.22, [
        { u0: -2.6, u1: -1.0, y0: 2.20, y1: 5.00, glassMat: windowGlassMat }, // Tall stairwell window
      ]);

      // --- 1F INTERIOR PARTITION WALLS & INTERACTIVE ROOM DOORS ---
      // 1F Kitchen south wall (z = -1.2, x: -6.0..-0.6) with 1.15m doorway at x: -2.05..-0.90
      addWallBox(-4.025, 1.5, -1.2, 3.95, 3.0, 0.16, houseWallMat, 1, true, "wall");
      addWallBox(-0.75,  1.5, -1.2, 0.30, 3.0, 0.16, houseWallMat, 1, true, "wall");
      addWallBox(-1.475, 2.60, -1.2, 1.15, 0.80, 0.16, houseWallMat, 1, false); // Door lintel
      addInteractiveRoomDoor({
        id: "kitchen", nameTh: "🚪 ประตูห้องครัว", nameEn: "🚪 Kitchen Door",
        hingeX: -2.05, floorY: 0.0, hingeZ: -1.2, width: 1.15,
        closedAngle: 0, openAngle: 1.62, floor: 1, axis: "x", startOpen: false,
      });
      // 1F Kitchen east wall (x = -0.6, z: -5.5..-1.2)
      addWallBox(-0.6, 1.5, -3.35, 0.16, 3.0, 4.30, houseWallMat, 1, true, "wall");

      // 1F Restroom walls (x: +1.4..+4.1, z: -5.5..-2.2) with 1.3m doorway on south at x: +1.7..+3.0
      addWallBox( 1.4, 1.5, -3.85, 0.16, 3.0, 3.30, houseWallMat, 1, true, "wall"); // West wall
      addWallBox( 1.55, 1.5, -2.2, 0.30, 3.0, 0.16, houseWallMat, 1, true, "wall"); // South-left jamb
      addWallBox( 3.55, 1.5, -2.2, 1.10, 3.0, 0.16, houseWallMat, 1, true, "wall"); // South-right wall
      addWallBox( 2.35, 2.60, -2.2, 1.30, 0.80, 0.16, houseWallMat, 1, false); // Lintel
      addInteractiveRoomDoor({
        id: "restroom1f", nameTh: "🚪 ประตูห้องส้วม (1F)", nameEn: "🚪 1F Restroom Door",
        hingeX: 3.00, floorY: 0.0, hingeZ: -2.2, width: 1.30,
        closedAngle: Math.PI, openAngle: Math.PI - 1.62, floor: 1, axis: "x", startOpen: false,
      });

      // 1F Stair side wall & enclosed under-stair storage (x = +4.1, z: -5.5..+0.4)
      addWallBox( 4.1, 1.5, -2.55, 0.16, 3.0, 5.90, houseWallMat, 1, true, "wall");
      // Under-stair closed storage wall at z = -3.8 on 1F (blocks walking under top landing)
      addWallBox( 5.05, 1.1, -4.65, 1.85, 2.2, 1.65, houseWallMat, 1, true, "wall");

      // --- 2F INTERIOR PARTITION WALLS & INTERACTIVE ROOM DOORS ---
      // Master Bedroom north wall (z = +0.8, x: -6.0..+6.0) with 1.22m doorway at x: +0.38..+1.60
      addWallBox(-2.81, FLOOR2_Y + 1.5, 0.8, 6.38, 3.0, 0.16, houseWallMat, 2, true, "wall");
      addWallBox( 3.80, FLOOR2_Y + 1.5, 0.8, 4.40, 3.0, 0.16, houseWallMat, 2, true, "wall");
      addWallBox( 0.99, FLOOR2_Y + 2.6, 0.8, 1.22, 0.80, 0.16, houseWallMat, 2, false);
      addInteractiveRoomDoor({
        id: "master2f", nameTh: "🚪 ประตูห้องนอนใหญ่ (2F)", nameEn: "🚪 Master Bedroom Door",
        hingeX: 0.38, floorY: FLOOR2_Y, hingeZ: 0.8, width: 1.22,
        closedAngle: 0, openAngle: -1.62, floor: 2, axis: "x", startOpen: false,
      });

      // 2F Bathroom (NW room: x:-6.0..-3.2, z:-5.5..+0.8) east wall at x = -3.2 with 1.20m doorway at z: -1.25..-0.05
      addWallBox(-3.2, FLOOR2_Y + 1.5, -3.375, 0.16, 3.0, 4.25, houseWallMat, 2, true, "wall");
      addWallBox(-3.2, FLOOR2_Y + 1.5,  0.375, 0.16, 3.0, 0.85, houseWallMat, 2, true, "wall");
      addWallBox(-3.2, FLOOR2_Y + 2.6, -0.650, 0.16, 0.80, 1.20, houseWallMat, 2, false);
      addInteractiveRoomDoor({
        id: "bath2f", nameTh: "🚪 ประตูห้องน้ำฝักบัว (2F)", nameEn: "🚪 2F Bathroom Door",
        hingeX: -3.2, floorY: FLOOR2_Y, hingeZ: -0.05, width: 1.20,
        closedAngle: Math.PI / 2, openAngle: Math.PI / 2 + 1.62, floor: 2, axis: "z", startOpen: false,
      });

      // Small Bedroom (Middle room: x:-3.2..+1.4, z:-5.5..-1.4) with 1.25m middle doorway on south at x: -1.50..-0.25
      addWallBox( 1.4, FLOOR2_Y + 1.5, -3.45, 0.16, 3.0, 4.10, houseWallMat, 2, true, "wall"); // East wall
      addWallBox(-2.35, FLOOR2_Y + 1.5, -1.4, 1.70, 3.0, 0.16, houseWallMat, 2, true, "wall"); // South-left
      addWallBox( 0.575, FLOOR2_Y + 1.5, -1.4, 1.65, 3.0, 0.16, houseWallMat, 2, true, "wall"); // South-right
      addWallBox(-0.875, FLOOR2_Y + 2.6, -1.4, 1.25, 0.80, 0.16, houseWallMat, 2, false);
      addInteractiveRoomDoor({
        id: "small2f", nameTh: "🚪 ประตูห้องนอนเล็ก (2F)", nameEn: "🚪 Small Bedroom Door",
        hingeX: -1.50, floorY: FLOOR2_Y, hingeZ: -1.4, width: 1.25,
        closedAngle: 0, openAngle: 1.62, floor: 2, axis: "x", startOpen: false,
      });

      // Dual pre-rendered 256x256 2D visibility lightmaps for all 11 PointLights (baked ONCE at startup!).
      // Closed map: all doors act as solid walls (zero bleed). Open map: all doorways open for natural light spill.
      // Shader smoothly blends Closed <-> Open per door via uDoorOpen[5] with ZERO runtime rebaking!
      let isWallBlocking2D = () => false;
      (function bakeDualHouseLightVisibilityMaps() {
        const bakedLights = [
          { x: windowLight.position.x,   z: windowLight.position.z,   floor: 1, idx: 0, roomClip: "hall1f" },
          { x: windowLight2F.position.x, z: windowLight2F.position.z, floor: 2, idx: 1, roomClip: "master2f" },
          ...bakedCeilingLights.map((d, i) => ({
            x: d.x, z: d.z, floor: d.floor, idx: i + 2, roomClip: d.id,
          })),
        ];

        // Extract thin wall centerlines (0.02m thick) so inside wall faces are lit and outside wall faces are 0!
        const wallPlanes = colliders
          .filter((b) => b.label === "wall")
          .map((b) => {
            const thinX = b.w < b.d;
            return {
              minX: thinX ? b.cx - 0.01 : b.minX,
              maxX: thinX ? b.cx + 0.01 : b.maxX,
              minZ: thinX ? b.minZ : b.cz - 0.01,
              maxZ: thinX ? b.maxZ : b.cz + 0.01,
              floor: b.floor,
            };
          });

        // Thin closed-door planes overlapping jambs by 4cm so closed doors seal doorways with zero pinhole leaks
        const doorPlanes = roomDoors.map((d) => {
          const c = d.collider;
          const thinX = d.axis === "z";
          return {
            minX: thinX ? c.cx - 0.01 : c.minX - 0.04,
            maxX: thinX ? c.cx + 0.01 : c.maxX + 0.04,
            minZ: thinX ? c.minZ - 0.04 : c.cz - 0.01,
            maxZ: thinX ? c.maxZ + 0.04 : c.cz + 0.01,
            floor: d.floor,
          };
        });

        // Exact 2D line segments for open door leaves at openAngle so open doors cast realistic shadows in the Open lightmap!
        const openDoorSegs = roomDoors.map((d) => ({
          ax: d.hingeX,
          az: d.hingeZ,
          bx: d.hingeX + Math.cos(d.openAngle) * d.width,
          bz: d.hingeZ - Math.sin(d.openAngle) * d.width,
          floor: d.floor,
        }));

        function rayBlocked2D(x0, z0, x1, z1, walls) {
          const dx = x1 - x0;
          const dz = z1 - z0;
          for (let i = 0; i < walls.length; i++) {
            const b = walls[i];
            let tmin = 0, tmax = 1;
            if (Math.abs(dx) < 1e-6) {
              if (x0 < b.minX || x0 > b.maxX) continue;
            } else {
              let t1 = (b.minX - x0) / dx, t2 = (b.maxX - x0) / dx;
              if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
              tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
              if (tmin > tmax) continue;
            }
            if (Math.abs(dz) < 1e-6) {
              if (z0 < b.minZ || z0 > b.maxZ) continue;
            } else {
              let t1 = (b.minZ - z0) / dz, t2 = (b.maxZ - z0) / dz;
              if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
              tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
              if (tmin > tmax) continue;
            }
            if (tmin <= tmax && tmax >= 0 && tmin <= 1) return true;
          }
          return false;
        }

        function segBlocked2D(x0, z0, x1, z1, segs) {
          const rx = x1 - x0;
          const rz = z1 - z0;
          for (let i = 0; i < segs.length; i++) {
            const s = segs[i];
            const sx = s.bx - s.ax;
            const sz = s.bz - s.az;
            const denom = rx * sz - rz * sx;
            if (Math.abs(denom) < 1e-7) continue;
            const qx = s.ax - x0;
            const qz = s.az - z0;
            const t = (qx * sz - qz * sx) / denom;
            if (t < 0 || t > 1) continue;
            const u = (qx * rz - qz * rx) / denom;
            if (u >= 0 && u <= 1) return true;
          }
          return false;
        }

        const walls1FOpen = wallPlanes.filter((w) => w.floor === 1 || w.floor === 0);
        const walls2FOpen = wallPlanes.filter((w) => w.floor === 2 || w.floor === 0);
        const walls1FClosed = walls1FOpen.concat(doorPlanes.filter((d) => d.floor === 1));
        const walls2FClosed = walls2FOpen.concat(doorPlanes.filter((d) => d.floor === 2));
        const openSegs1F = openDoorSegs.filter((s) => s.floor === 1);
        const openSegs2F = openDoorSegs.filter((s) => s.floor === 2);

        isWallBlocking2D = (x0, z0, x1, z1, floor) => {
          const walls = floor === 2 ? walls2FOpen : (floor === 1 ? walls1FOpen : wallPlanes);
          return rayBlocked2D(x0, z0, x1, z1, walls);
        };

        const inKitchen    = (x, z) => x < -0.60 && z < -1.20;
        const inRestroom1F = (x, z) => x >  1.40 && x < 4.10 && z < -2.20;
        const inMaster2F   = (x, z) => z >  0.80;
        const inSmall2F    = (x, z) => x > -3.20 && x < 1.40 && z < -1.40;
        const inBath2F     = (x, z) => x < -3.20 && z <  0.80;
        const enclosedRooms = { kitchen: true, restroom1f: true, master2f: true, small2f: true, bath2f: true };

        function isInOwnRoom(clip, x, z) {
          if (clip === "kitchen")    return inKitchen(x, z);
          if (clip === "restroom1f") return inRestroom1F(x, z);
          if (clip === "master2f")   return inMaster2F(x, z);
          if (clip === "small2f")    return inSmall2F(x, z);
          if (clip === "bath2f")     return inBath2F(x, z);
          if (clip === "hall1f")     return !inKitchen(x, z) && !inRestroom1F(x, z);
          // Both hall2f and stairwell live on 2F ceiling (stairwell 1F shaft is clipped in shader for y < 3.10)
          if (clip === "hall2f" || clip === "stairwell") {
            return !inMaster2F(x, z) && !inSmall2F(x, z) && !inBath2F(x, z);
          }
          return true;
        }

        const closedTexArr = [lightVisClosed0, lightVisClosed1, lightVisClosed2];
        const openTexArr   = [lightVisOpen0,   lightVisOpen1,   lightVisOpen2];

        for (let k = 0; k < bakedLights.length; k++) {
          const bl = bakedLights[k];
          const texIdx = Math.floor(bl.idx / 4);
          const ch = bl.idx % 4;
          const dataC = closedTexArr[texIdx].image.data;
          const dataO = openTexArr[texIdx].image.data;

          // Stairwell light is on 2F ceiling: raycast against 2F walls so 1F stair wall & under-stair box
          // NEVER cast phantom shadows onto the 2F top landing or 2F hallway!
          const use2F = bl.floor === 2 || bl.roomClip === "stairwell";
          const wallsClosed = use2F ? walls2FClosed : walls1FClosed;
          const wallsOpen   = use2F ? walls2FOpen   : walls1FOpen;
          const openSegs    = use2F ? openSegs2F    : openSegs1F;
          const isEnclosed  = !!enclosedRooms[bl.roomClip];

          for (let gz = 0; gz < LMAP_RES; gz++) {
            const wz = ((gz + 0.5) / LMAP_RES) * HOUSE_D - HOUSE_D * 0.5;
            for (let gx = 0; gx < LMAP_RES; gx++) {
              const wx = ((gx + 0.5) / LMAP_RES) * HOUSE_W - HOUSE_W * 0.5;
              const sameRoom = isInOwnRoom(bl.roomClip, wx, wz);
              const off = (gz * LMAP_RES + gx) * 4 + ch;

              if (isEnclosed) {
                if (sameRoom) {
                  dataC[off] = 255;
                  dataO[off] = 255;
                } else {
                  dataC[off] = 0;
                  const blockedO = rayBlocked2D(bl.x, bl.z, wx, wz, wallsOpen) || segBlocked2D(bl.x, bl.z, wx, wz, openSegs);
                  dataO[off] = blockedO ? 0 : 170;
                }
              } else {
                if (sameRoom) {
                  const v = rayBlocked2D(bl.x, bl.z, wx, wz, wallsClosed) ? 0 : 255;
                  dataC[off] = v;
                  dataO[off] = v;
                } else {
                  dataC[off] = 0;
                  const blockedO = rayBlocked2D(bl.x, bl.z, wx, wz, wallsOpen) || segBlocked2D(bl.x, bl.z, wx, wz, openSegs);
                  dataO[off] = blockedO ? 0 : 170;
                }
              }
            }
          }
        }
        for (let i = 0; i < 3; i++) {
          closedTexArr[i].needsUpdate = true;
          openTexArr[i].needsUpdate = true;
        }
      })();

      // --- STAIRCASE (16 Wooden Steps + Stringer + Handrail + 2F Stairwell Railing) ---
      (function buildStaircase() {
        const steps = 16;
        const stepH = FLOOR2_Y / steps;
        const stepD = (STAIR_BOTTOM_Z - STAIR_TOP_Z) / steps;
        const stairW = STAIR_MAX_X - STAIR_MIN_X;
        const stairCX = (STAIR_MIN_X + STAIR_MAX_X) / 2;

        const treadGeo = new THREE.BoxGeometry(stairW, 0.055, stepD + 0.04);
        const riserGeo = new THREE.BoxGeometry(stairW - 0.04, stepH, 0.04);
        const riserMat = new THREE.MeshLambertMaterial({ color: 0xe3dfd6 });

        for (let i = 0; i < steps; i++) {
          const yTop = (i + 1) * stepH;
          const zCenter = STAIR_BOTTOM_Z - (i + 0.5) * stepD;
          const tread = new THREE.Mesh(treadGeo, woodMedMat);
          tread.position.set(stairCX, yTop - 0.0275, zCenter);
          tread.castShadow = true;
          tread.receiveShadow = true;
          scene.add(tread);

          const riser = new THREE.Mesh(riserGeo, riserMat);
          riser.position.set(stairCX, yTop - stepH / 2, zCenter + stepD / 2 - 0.02);
          riser.receiveShadow = true;
          scene.add(riser);
        }

        // Angled wooden handrail along x = STAIR_MIN_X + 0.08
        const runLen = STAIR_BOTTOM_Z - STAIR_TOP_Z;
        const railLen = Math.hypot(runLen, FLOOR2_Y);
        const railAngle = Math.atan2(FLOOR2_Y, runLen);
        const handrail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, railLen), woodDarkMat);
        handrail.position.set(STAIR_MIN_X + 0.08, FLOOR2_Y / 2 + 0.92, (STAIR_BOTTOM_Z + STAIR_TOP_Z) / 2);
        handrail.rotation.x = railAngle;
        scene.add(handrail);

        // Baluster posts along stairs
        const postGeo = new THREE.BoxGeometry(0.04, 0.92, 0.04);
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          const pz = THREE.MathUtils.lerp(STAIR_BOTTOM_Z, STAIR_TOP_Z, t);
          const py = t * FLOOR2_Y;
          const post = new THREE.Mesh(postGeo, trimDarkMat);
          post.position.set(STAIR_MIN_X + 0.08, py + 0.46, pz);
          scene.add(post);
        }

        // 2F Open-Stairwell Railing along x = 4.10, z: -3.80..+0.80 (prevents falling off 2F!)
        const guardLen = WELL_MAX_Z - WELL_MIN_Z;
        const guardTop = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, guardLen), woodDarkMat);
        guardTop.position.set(WELL_MIN_X, FLOOR2_Y + 0.95, (WELL_MIN_Z + WELL_MAX_Z) / 2);
        scene.add(guardTop);
        const guardBase = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, guardLen), woodDarkMat);
        guardBase.position.set(WELL_MIN_X, FLOOR2_Y + 0.04, (WELL_MIN_Z + WELL_MAX_Z) / 2);
        scene.add(guardBase);
        for (let z = WELL_MIN_Z; z <= WELL_MAX_Z + 0.01; z += 0.38) {
          const bar = new THREE.Mesh(postGeo, trimDarkMat);
          bar.position.set(WELL_MIN_X, FLOOR2_Y + 0.48, z);
          scene.add(bar);
        }
        // 2F Railing collider (low = true so you can SEE over the railing into 1F, but cannot fall through!)
        addCollider(WELL_MIN_X, (WELL_MIN_Z + WELL_MAX_Z) / 2, 0.16, guardLen, "railing", 2, true);
      })();

      // --- FRONT EXIT DOOR (Glowing Interactive Sliding Glass Door at z = +5.46, x = 0) ---
      const exitDoorObj = (function buildFrontExitDoor() {
        const group = new THREE.Group();
        group.position.set(0.0, 0.0, HOUSE_D / 2 - 0.06);
        const visualGroup = new THREE.Group();
        const outlineGroup = new THREE.Group();
        outlineGroup.visible = false;
        group.add(visualGroup, outlineGroup);

        // Sliding glass panels
        const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.35), windowGlassMat);
        glassPane.position.set(0, 1.175, 0);
        visualGroup.add(glassPane);

        const glowMats = [];
        const outlineMat = new THREE.MeshBasicMaterial({
          color: 0x5ef2a8, side: THREE.BackSide, transparent: true, opacity: 0.0, depthWrite: false,
        });
        const handleMat = new THREE.MeshPhongMaterial({
          color: 0xcbd5e1, shininess: 60, emissive: new THREE.Color(0x3ddc84), emissiveIntensity: 0,
        });
        const doorFrameMat = new THREE.MeshPhongMaterial({
          color: 0x3b4452, shininess: 35, emissive: new THREE.Color(0x3ddc84), emissiveIntensity: 0,
        });
        glowMats.push(handleMat, doorFrameMat);

        function addDoorPart(geo, mat, px, py, pz, outScale) {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(px, py, pz);
          visualGroup.add(m);
          const om = new THREE.Mesh(geo, outlineMat);
          om.position.set(px, py, pz);
          om.scale.setScalar(outScale);
          outlineGroup.add(om);
        }

        const handleGeo = new THREE.BoxGeometry(0.045, 0.42, 0.07);
        addDoorPart(handleGeo, handleMat, -0.14, 1.15, -0.04, 1.2);
        addDoorPart(handleGeo, handleMat,  0.14, 1.15, -0.04, 1.2);

        const stileGeo = new THREE.BoxGeometry(0.07, 2.34, 0.08);
        addDoorPart(stileGeo, doorFrameMat, -1.08, 1.17, 0, 1.04);
        addDoorPart(stileGeo, doorFrameMat,  1.08, 1.17, 0, 1.04);
        addDoorPart(stileGeo, doorFrameMat,  0.00, 1.17, 0, 1.04);
        const railGeo = new THREE.BoxGeometry(2.22, 0.08, 0.08);
        addDoorPart(railGeo, doorFrameMat, 0, 2.32, 0, 1.04);
        addDoorPart(railGeo, doorFrameMat, 0, 0.06, 0, 1.04);

        scene.add(group);
        return {
          group, outlineGroup, outlineMat, glowMats,
          centerPos: new THREE.Vector3(0.0, 1.18, HOUSE_D / 2 - 0.14),
        };
      })();

      // =========================================================================
      // 6. EXTERIOR: THAI HOUSING ESTATE (โครงการบ้านจัดสรร) + SKY DOME
      // =========================================================================
      const streetBackdrop = createDynamicStorefrontBackdrop();
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(62, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
        new THREE.MeshBasicMaterial({ map: streetBackdrop.tex, side: THREE.BackSide, fog: false, depthWrite: false })
      );
      skyDome.position.set(0, -2.5, 0);
      scene.add(skyDome);

      function buildExteriorHousingEstate() {
        const extGroup = new THREE.Group();
        const extMats = [];
        const lampGlowMats = [];
        const windowLitMats = [];

        function makeExtMat(opts) {
          const m = new THREE.MeshBasicMaterial({ fog: false, ...opts });
          const base = new THREE.Color(opts.color !== undefined ? opts.color : 0xffffff);
          extMats.push({ mat: m, base });
          return m;
        }

        // Ground lawn & driveway
        const grassMat = makeExtMat({ color: 0x3b5936 });
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), grassMat);
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.06;
        extGroup.add(ground);

        // Front tiled porch & concrete driveway
        const porchMat = makeExtMat({ color: 0x9ca3af });
        const driveway = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.08, 6.2), porchMat);
        driveway.position.set(0, -0.02, 8.6);
        extGroup.add(driveway);

        // Housing estate paved street in front (z = +12.5..+19.5) + back lane (z = -29)
        const roadMat = makeExtMat({ color: 0x3d434c });
        const road = new THREE.Mesh(new THREE.PlaneGeometry(96, 7.0), roadMat);
        road.rotation.x = -Math.PI / 2;
        road.position.set(0, -0.03, 15.8);
        extGroup.add(road);

        // Backyard concrete laundry patio + classic Thai residential water tank
        const backPatio = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.08, 3.0), porchMat);
        backPatio.position.set(0, -0.02, -7.2);
        extGroup.add(backPatio);
        const tankMat = makeExtMat({ color: 0x2a6ea6 });
        const waterTank = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.60, 1.55, 12), tankMat);
        waterTank.position.set(-4.6, 0.78, -7.8);
        extGroup.add(waterTank);

        // Complete 4-sided Estate Perimeter Fence (Front + Gate, Back, Left, Right)
        const fenceMat = makeExtMat({ color: 0xd6d2c8 });
        const fenceCapMat = makeExtMat({ color: 0x8b929a });
        const gateMat = makeExtMat({ color: 0x2a313a });
        const fenceL = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.45, 0.22), fenceMat);
        fenceL.position.set(-7.0, 0.72, 11.6); extGroup.add(fenceL);
        const fenceR = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.45, 0.22), fenceMat);
        fenceR.position.set( 7.0, 0.72, 11.6); extGroup.add(fenceR);
        for (let gx = -3.0; gx <= 3.0; gx += 0.35) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.35, 0.05), gateMat);
          bar.position.set(gx, 0.68, 11.6); extGroup.add(bar);
        }
        // Back wall (z = -9.5) + Left wall (x = -10.6) + Right wall (x = +10.6)
        const backFence = new THREE.Mesh(new THREE.BoxGeometry(21.4, 2.0, 0.24), fenceMat);
        backFence.position.set(0, 1.0, -9.5); extGroup.add(backFence);
        const leftFence = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.0, 21.3), fenceMat);
        leftFence.position.set(-10.6, 1.0, 1.05); extGroup.add(leftFence);
        const rightFence = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.0, 21.3), fenceMat);
        rightFence.position.set( 10.6, 1.0, 1.05); extGroup.add(rightFence);
        // Fence top coping trim
        const backCap = new THREE.Mesh(new THREE.BoxGeometry(21.6, 0.08, 0.30), fenceCapMat);
        backCap.position.set(0, 2.02, -9.5); extGroup.add(backCap);

        // Reusable Detailed 2-Story Thai Housing Estate Neighbor House
        const roofMat = makeExtMat({ color: 0x5c3c31 });
        const eaveMat = makeExtMat({ color: 0x3b2c25 });
        const winDark = makeExtMat({ color: 0x1e293b });
        const neighborColors = [0xdcd5c5, 0xd4cfc4, 0xe0d8cb, 0xcfd6dc];

        function addNeighborHouse(nx, nz, rotY, colorIdx, litWin = false) {
          const hg = new THREE.Group();
          hg.position.set(nx, 0, nz);
          hg.rotation.y = rotY;
          const bodyMat = makeExtMat({ color: neighborColors[colorIdx % neighborColors.length] });
          const body = new THREE.Mesh(new THREE.BoxGeometry(10.5, 6.4, 8.5), bodyMat);
          body.position.y = 3.2; hg.add(body);
          // 1F-2F horizontal architectural band
          const band = new THREE.Mesh(new THREE.BoxGeometry(10.7, 0.22, 8.7), eaveMat);
          band.position.y = 3.15; hg.add(band);
          // Hip roof
          const roof = new THREE.Mesh(new THREE.ConeGeometry(7.9, 2.7, 4), roofMat);
          roof.position.y = 7.75; roof.rotation.y = Math.PI / 4; hg.add(roof);
          // Front & Back windows (so visible from any angle!)
          const winWarm = new THREE.MeshBasicMaterial({ color: 0xffd28a, fog: false });
          if (litWin) windowLitMats.push(winWarm);
          [-2.6, 2.6].forEach((wx) => {
            const w1f = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.5), winDark);
            w1f.position.set(wx, 1.8, -4.28); w1f.rotation.y = Math.PI; hg.add(w1f);
            const w2f = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.5), (litWin && wx > 0) ? winWarm : winDark);
            w2f.position.set(wx, 4.7, -4.28); w2f.rotation.y = Math.PI; hg.add(w2f);
            const w1b = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4), winDark);
            w1b.position.set(wx, 1.8, 4.28); hg.add(w1b);
            const w2b = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.4), winDark);
            w2b.position.set(wx, 4.7, 4.28); hg.add(w2b);
          });
          // Side windows
          [-1.8, 1.8].forEach((wz) => {
            const wsL = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.3), winDark);
            wsL.position.set(-5.28, 4.7, wz); wsL.rotation.y = -Math.PI / 2; hg.add(wsL);
            const wsR = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.3), winDark);
            wsR.position.set( 5.28, 4.7, wz); wsR.rotation.y =  Math.PI / 2; hg.add(wsR);
          });
          extGroup.add(hg);
        }

        // Front row across village street (z = +25.5)
        addNeighborHouse(-15.5, 25.5, 0, 0, false);
        addNeighborHouse(  0.0, 25.5, 0, 1, true);
        addNeighborHouse( 15.5, 25.5, 0, 2, false);

        // Back row behind backyard fence (z = -19.5) — visible from Kitchen, Small Bed, Restrooms!
        addNeighborHouse(-15.0, -19.5, Math.PI, 2, false);
        addNeighborHouse(  0.0, -19.5, Math.PI, 3, true);
        addNeighborHouse( 15.0, -19.5, Math.PI, 0, false);

        // Left & Right side neighbors (visible from Dining, Small Bed side window, and Tall Stairwell window!)
        addNeighborHouse(-17.2,  0.5,  Math.PI / 2, 1, false);
        addNeighborHouse( 17.2,  0.5, -Math.PI / 2, 3, true);

        // Hedges along perimeter walls, tropical trees & village street lamps all around
        const poleMat = makeExtMat({ color: 0x2c3440 });
        const trunkMat = makeExtMat({ color: 0x5c4330 });
        const foliageMat = makeExtMat({ color: 0x2f5a32 });
        const hedgeMat = makeExtMat({ color: 0x294d2c });

        // Manicured garden hedges inside left, right, and back fence
        [
          [-9.6, 0.55,  2.0, 0.9, 1.1, 10.0],
          [ 9.6, 0.55,  1.0, 0.9, 1.1, 11.0],
          [ 2.5, 0.55, -8.7, 9.5, 1.1,  0.9],
        ].forEach(([hx, hy, hz, hw, hh, hd]) => {
          const hedge = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, hd), hedgeMat);
          hedge.position.set(hx, hy, hz);
          extGroup.add(hedge);
        });

        // Village street lamps (front street + side/back estate glow)
        [[-8.5, 12.2], [8.5, 12.2], [-11.5, -9.8], [11.5, -9.8]].forEach(([lx, lz]) => {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.6, 7), poleMat);
          pole.position.set(lx, 2.3, lz); extGroup.add(pole);
          const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd79a, fog: false });
          lampGlowMats.push(lampMat);
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), lampMat);
          bulb.position.set(lx, 4.7, lz); extGroup.add(bulb);
        });

        // Tropical trees surrounding all 4 sides of the house
        [
          [-7.6,  8.5], [ 8.0,  9.2],
          [-7.8, -7.8], [ 6.8, -8.0], [ 0.5, -8.4],
          [-9.0, -2.2], [-8.8,  4.8],
          [ 8.8, -3.2], [ 8.8,  5.0],
        ].forEach(([tx, tz]) => {
          const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.6, 7), trunkMat);
          tr.position.set(tx, 1.3, tz); extGroup.add(tr);
          const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.65, 0), foliageMat);
          crown.position.set(tx, 3.3, tz); extGroup.add(crown);
        });

        extGroup.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
        scene.add(extGroup);
        function update(dayAmt, twilight, nightAmt) {
          const b = 0.14 + twilight * 0.28 + dayAmt * 0.80;
          for (let i = 0; i < extMats.length; i++) {
            extMats[i].mat.color.copy(extMats[i].base).multiplyScalar(b);
          }
          const lampB = 0.35 + nightAmt * 0.65 + twilight * 0.35;
          for (let i = 0; i < lampGlowMats.length; i++) {
            lampGlowMats[i].color.setRGB(1.0 * lampB, 0.84 * lampB, 0.56 * lampB);
          }
          for (let i = 0; i < windowLitMats.length; i++) {
            const wB = 0.14 + nightAmt * 0.56 + twilight * 0.28;
            windowLitMats[i].color.setRGB(1.0 * wB, 0.80 * wB, 0.45 * wB);
          }
        }
        return { group: extGroup, update };
      }
      const exteriorStreet = buildExteriorHousingEstate();

      // =========================================================================
      // 7. ROOM FURNITURE (1F: Living/Dining, Kitchen, Restroom | 2F: Master, Small, Bath+Shower)
      // =========================================================================
      const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);

      function addBox(x, y, z, w, h, d, mat, cast = true, parent = scene) {
        const m = new THREE.Mesh(unitBoxGeo, mat);
        m.scale.set(w, h, d);
        m.position.set(x, y, z);
        m.castShadow = cast;
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        parent.add(m);
        return m;
      }

      // ---- 1F LIVING ROOM (Right-front: x:+1.6..+5.5, z:+1.8..+4.8) ----
      (function buildLivingRoom() {
        // Woven area rug
        const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.4), new THREE.MeshLambertMaterial({ color: 0x6b6054 }));
        rug.rotation.x = -Math.PI / 2;
        rug.position.set(3.4, 0.008, 3.3);
        scene.add(rug);

        // Main 3-seat Sofa facing +X (toward TV on right wall)
        addBox(2.05, 0.24, 3.25, 0.85, 0.48, 2.25, sofaFabricMat); // Seat base
        addBox(1.72, 0.62, 3.25, 0.22, 0.60, 2.25, sofaFabricMat); // Backrest
        addBox(2.05, 0.48, 2.18, 0.85, 0.36, 0.18, sofaFabricMat); // Armrest L
        addBox(2.05, 0.48, 4.32, 0.85, 0.36, 0.18, sofaFabricMat); // Armrest R
        // Throw pillows
        addBox(1.94, 0.62, 2.65, 0.16, 0.32, 0.34, cushionMat);
        addBox(1.94, 0.62, 3.85, 0.16, 0.32, 0.34, cushionMat);
        addCollider(2.05, 3.25, 0.92, 2.30, "sofa", 1, true);
        addFurnitureShadow(2.05, 3.25, 0.92, 2.30, 0, 0.50, 0);

        // Coffee table
        addBox(3.45, 0.42, 3.25, 0.72, 0.06, 1.25, woodDarkMat);
        [[-0.3, -0.55], [0.3, -0.55], [-0.3, 0.55], [0.3, 0.55]].forEach(([lx, lz]) => {
          addBox(3.45 + lx, 0.21, 3.25 + lz, 0.06, 0.42, 0.06, trimDarkMat, false);
        });
        addCollider(3.45, 3.25, 0.76, 1.28, "table", 1, true);
        addFurnitureShadow(3.45, 3.25, 0.76, 1.28, 0, 0.42, 0);

        // TV Console & Flat-Screen TV against right wall (x = +5.55)
        addBox(5.55, 0.28, 3.25, 0.52, 0.56, 2.10, woodDarkMat);
        addCollider(5.55, 3.25, 0.58, 2.15, "tv_stand", 1, true);
        addFurnitureShadow(5.55, 3.25, 0.58, 2.15, 0, 0.48, 0);
        // Wall-mounted TV
        addBox(5.82, 1.32, 3.25, 0.07, 0.92, 1.56, trimDarkMat);
        addBox(5.78, 1.32, 3.25, 0.02, 0.84, 1.48, new THREE.MeshPhongMaterial({ color: 0x0b0f14, shininess: 80 }), false);

        // Potted indoor plant in corner (x:+5.45, z:+4.85)
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.42, 10), new THREE.MeshLambertMaterial({ color: 0x9a6242 }));
        pot.position.set(5.4, 0.21, 4.9); scene.add(pot);
        const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), new THREE.MeshLambertMaterial({ color: 0x2f6838 }));
        leaf.position.set(5.4, 0.88, 4.9); scene.add(leaf);
        addCollider(5.4, 4.9, 0.52, 0.52, "plant", 1, true);
      })();

      // ---- 1F DINING AREA (Left-front: x:-5.2..-1.6, z:+0.2..+2.8) ----
      (function buildDiningArea() {
        const tx = -3.4, tz = 1.65;
        // Dining table top + legs
        addBox(tx, 0.76, tz, 1.95, 0.07, 1.05, woodMedMat);
        [[-0.85, -0.42], [0.85, -0.42], [-0.85, 0.42], [0.85, 0.42]].forEach(([lx, lz]) => {
          addBox(tx + lx, 0.38, tz + lz, 0.08, 0.76, 0.08, woodDarkMat, false);
        });
        addCollider(tx, tz, 2.05, 1.25, "dining_table", 1, true);
        addFurnitureShadow(tx, tz, 2.05, 1.25, 0, 0.52, 0);

        // 4 Dining Chairs tucked neatly along both sides
        [[-0.48, -0.68, 0], [0.48, -0.68, 0], [-0.48, 0.68, Math.PI], [0.48, 0.68, Math.PI]].forEach(([cx, cz, ry]) => {
          const cg = new THREE.Group();
          cg.position.set(tx + cx, 0, tz + cz);
          cg.rotation.y = ry;
          addBox(0, 0.45, 0, 0.42, 0.05, 0.42, woodLightMat, false, cg);
          addBox(0, 0.72, -0.19, 0.42, 0.52, 0.05, woodDarkMat, false, cg);
          addBox(-0.18, 0.22, -0.18, 0.04, 0.44, 0.04, woodDarkMat, false, cg);
          addBox( 0.18, 0.22, -0.18, 0.04, 0.44, 0.04, woodDarkMat, false, cg);
          addBox(-0.18, 0.22,  0.18, 0.04, 0.44, 0.04, woodDarkMat, false, cg);
          addBox( 0.18, 0.22,  0.18, 0.04, 0.44, 0.04, woodDarkMat, false, cg);
          scene.add(cg);
        });

        // Sideboard credenza against left wall (x = -5.55)
        addBox(-5.55, 0.44, 1.65, 0.52, 0.88, 1.75, woodDarkMat);
        addCollider(-5.55, 1.65, 0.58, 1.80, "sideboard", 1, true);
        addFurnitureShadow(-5.55, 1.65, 0.58, 1.80, 0, 0.46, 0);

        // Shoe rack near front door (x = -2.2, z = +5.12)
        addBox(-2.2, 0.36, 5.12, 1.15, 0.72, 0.38, woodMedMat);
        addCollider(-2.2, 5.12, 1.20, 0.44, "shoe_rack", 1, true);
      })();

      // ---- 1F KITCHEN (x:-6.0..-0.6, z:-5.5..-1.2) ----
      (function buildKitchen() {
        // Back counter along z = -5.05 (x: -5.8..-2.0)
        addBox(-3.9, 0.43, -5.05, 3.80, 0.86, 0.68, new THREE.MeshLambertMaterial({ color: 0xe2dfd7 }));
        addBox(-3.9, 0.88, -5.05, 3.84, 0.05, 0.72, graniteMat);
        addCollider(-3.9, -5.05, 3.85, 0.74, "kitchen_counter", 1, true);

        // Left counter along x = -5.55 (z: -4.7..-1.5)
        addBox(-5.55, 0.43, -3.10, 0.68, 0.86, 3.20, new THREE.MeshLambertMaterial({ color: 0xe2dfd7 }));
        addBox(-5.55, 0.88, -3.10, 0.72, 0.05, 3.24, graniteMat);
        addCollider(-5.55, -3.10, 0.74, 3.25, "kitchen_counter", 1, true);

        // Stainless sink & faucet (on back counter x = -3.4)
        addBox(-3.4, 0.91, -5.05, 0.78, 0.02, 0.46, chromeMat, false);
        addBox(-3.4, 1.06, -5.30, 0.04, 0.28, 0.04, chromeMat, false);
        addBox(-3.4, 1.18, -5.20, 0.04, 0.04, 0.22, chromeMat, false);

        // 2-burner stove & range hood (on left counter z = -3.1)
        addBox(-5.55, 0.92, -3.1, 0.52, 0.04, 0.72, trimDarkMat, false);
        const burnerGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.02, 12);
        const b1 = new THREE.Mesh(burnerGeo, chromeMat); b1.position.set(-5.55, 0.95, -2.92); scene.add(b1);
        const b2 = new THREE.Mesh(burnerGeo, chromeMat); b2.position.set(-5.55, 0.95, -3.28); scene.add(b2);
        // Range hood
        addBox(-5.60, 2.05, -3.1, 0.55, 0.22, 0.85, chromeMat, false);
        addBox(-5.72, 2.55, -3.1, 0.28, 0.80, 0.34, chromeMat, false);

        // Upper cabinets
        addBox(-5.68, 2.15, -4.45, 0.38, 0.72, 1.55, woodLightMat, false);
        addBox(-5.68, 2.15, -1.95, 0.38, 0.72, 1.10, woodLightMat, false);

        // Tall 2-door Refrigerator (x = -1.25, z = -4.95)
        const fridgeMat = new THREE.MeshPhongMaterial({ color: 0xc2cbd4, specular: 0x8899aa, shininess: 48 });
        addBox(-1.25, 0.95, -4.95, 0.82, 1.90, 0.76, fridgeMat);
        addBox(-1.25, 1.32, -4.56, 0.80, 0.03, 0.02, trimDarkMat, false); // Freezer seam
        addBox(-1.55, 1.55, -4.55, 0.03, 0.32, 0.04, chromeMat, false);
        addBox(-1.55, 0.92, -4.55, 0.03, 0.46, 0.04, chromeMat, false);
        addCollider(-1.25, -4.95, 0.86, 0.80, "fridge", 1, false);
        addFurnitureShadow(-1.25, -4.95, 0.86, 0.80, 0, 0.55, 0);
      })();

      // ---- 1F RESTROOM / TOILET (x:+1.4..+4.1, z:-5.5..-2.2) ----
      (function buildRestroom1F() {
        // Toilet against back wall (x = +3.35, z = -5.0)
        addBox(3.35, 0.22, -4.85, 0.42, 0.44, 0.52, porcelainMat); // Bowl base
        addBox(3.35, 0.62, -5.22, 0.44, 0.44, 0.22, porcelainMat); // Cistern tank
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.18, 0.06, 12), porcelainMat);
        seat.position.set(3.35, 0.45, -4.82); scene.add(seat);
        addCollider(3.35, -4.95, 0.52, 0.76, "toilet1f", 1, true);

        // Washbasin & mirror against west wall (x = +1.75, z = -4.1)
        addBox(1.75, 0.78, -4.1, 0.46, 0.16, 0.66, porcelainMat);
        addBox(1.72, 0.38, -4.1, 0.24, 0.74, 0.28, porcelainMat, false);
        addBox(1.52, 1.48, -4.1, 0.03, 0.75, 0.56, new THREE.MeshPhongMaterial({ color: 0xb4cad8, shininess: 95 }), false);
        addCollider(1.75, -4.1, 0.52, 0.72, "sink1f", 1, true);
      })();

      // ---- 2F MASTER BEDROOM (x:-6.0..+6.0, z:+0.8..+5.5) ----
      (function buildMasterBedroom() {
        const y0 = FLOOR2_Y;
        // Bedroom area rug
        const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.8), new THREE.MeshLambertMaterial({ color: 0x73695f }));
        rug.rotation.x = -Math.PI / 2;
        rug.position.set(-2.5, y0 + 0.01, 3.1);
        scene.add(rug);

        // King-size bed against left-north wall (headboard at z = +1.05, x = -2.5)
        addBox(-2.5, y0 + 0.24, 2.15, 2.15, 0.48, 2.25, woodDarkMat); // Bed frame
        addBox(-2.5, y0 + 0.52, 2.15, 2.04, 0.24, 2.14, bedSheet1Mat); // Mattress
        addBox(-2.5, y0 + 0.58, 2.48, 2.08, 0.18, 1.48, duvetMasterMat); // Duvet
        addBox(-2.5, y0 + 0.84, 1.02, 2.22, 1.15, 0.14, woodDarkMat); // Headboard
        addBox(-3.0, y0 + 0.70, 1.38, 0.68, 0.16, 0.42, pillowMat, false); // Pillow L
        addBox(-2.0, y0 + 0.70, 1.38, 0.68, 0.16, 0.42, pillowMat, false); // Pillow R
        addCollider(-2.5, 2.15, 2.20, 2.30, "master_bed", 2, true);
        addFurnitureShadow(-2.5, 2.15, 2.20, 2.30, 0, 0.52, y0);

        // Nightstands on both sides of King bed
        [-3.95, -1.05].forEach((nx) => {
          addBox(nx, y0 + 0.28, 1.28, 0.54, 0.56, 0.48, woodMedMat);
          addCollider(nx, 1.28, 0.58, 0.52, "nightstand", 2, true);
          // Bedside lamp
          const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.16, 0.22, 10), new THREE.MeshLambertMaterial({ color: 0xefe6d5 }));
          lampShade.position.set(nx, y0 + 0.76, 1.28); scene.add(lampShade);
        });

        // Large Wardrobe Closet along west wall (x = -5.55, z = 2.8)
        addBox(-5.55, y0 + 1.12, 2.85, 0.64, 2.24, 2.40, woodDarkMat);
        addCollider(-5.55, 2.85, 0.70, 2.45, "wardrobe_master", 2, false);
        addFurnitureShadow(-5.55, 2.85, 0.70, 2.45, 0, 0.52, y0);

        // Vanity Dresser + Mirror against east wall (x = +5.55, z = 3.2)
        addBox(5.55, y0 + 0.42, 3.2, 0.55, 0.84, 1.85, woodMedMat);
        addBox(5.82, y0 + 1.38, 3.2, 0.04, 0.92, 1.25, new THREE.MeshPhongMaterial({ color: 0xb4cad8, shininess: 95 }), false);
        addCollider(5.55, 3.2, 0.60, 1.90, "dresser_master", 2, true);
        addFurnitureShadow(5.55, 3.2, 0.60, 1.90, 0, 0.48, y0);

        // Bedroom lounge armchair (x = +3.3, z = 4.5)
        addBox(3.3, y0 + 0.24, 4.5, 0.82, 0.48, 0.82, sofaFabricMat);
        addBox(3.3, y0 + 0.60, 4.82, 0.82, 0.52, 0.18, sofaFabricMat);
        addCollider(3.3, 4.5, 0.88, 0.88, "armchair", 2, true);
      })();

      // ---- 2F SMALL BEDROOM (Middle room: x:-3.2..+1.4, z:-5.5..-1.4) ----
      (function buildSmallBedroom() {
        const y0 = FLOOR2_Y;
        // Single bed against back-right corner (x = +0.55, z = -4.20)
        addBox(0.55, y0 + 0.22, -4.20, 1.22, 0.44, 2.10, woodMedMat);
        addBox(0.55, y0 + 0.48, -4.20, 1.14, 0.20, 2.00, bedSheet1Mat);
        addBox(0.55, y0 + 0.53, -3.90, 1.16, 0.14, 1.38, duvetSmallMat);
        addBox(0.55, y0 + 0.64, -4.90, 0.65, 0.15, 0.38, pillowMat, false);
        addCollider(0.55, -4.20, 1.28, 2.16, "small_bed", 2, true);
        addFurnitureShadow(0.55, -4.20, 1.28, 2.16, 0, 0.48, y0);

        // Study Desk + Chair against back wall under window (x = -1.65, z = -5.02)
        addBox(-1.65, y0 + 0.74, -5.02, 1.48, 0.06, 0.68, woodLightMat);
        addBox(-2.31, y0 + 0.37, -5.02, 0.08, 0.74, 0.62, woodDarkMat, false);
        addBox(-0.99, y0 + 0.37, -5.02, 0.08, 0.74, 0.62, woodDarkMat, false);
        addBox(-1.90, y0 + 0.79, -5.05, 0.36, 0.03, 0.25, trimDarkMat, false);
        addCollider(-1.65, -5.02, 1.54, 0.76, "study_desk", 2, true);
        addFurnitureShadow(-1.65, -5.02, 1.54, 0.76, 0, 0.45, y0);

        // Study chair
        addBox(-1.60, y0 + 0.44, -4.35, 0.44, 0.06, 0.44, trimDarkMat, false);
        addBox(-1.60, y0 + 0.72, -4.15, 0.44, 0.50, 0.05, trimDarkMat, false);

        // Wardrobe & Bookshelf against west wall of small bedroom (x = -2.82)
        addBox(-2.82, y0 + 1.05, -3.55, 0.58, 2.10, 1.45, woodDarkMat);
        addCollider(-2.82, -3.55, 0.64, 1.50, "wardrobe_small", 2, false);
        addBox(-2.88, y0 + 0.90, -2.10, 0.42, 1.80, 1.05, woodMedMat);
        addCollider(-2.88, -2.10, 0.48, 1.10, "bookshelf", 2, false);
      })();

      // ---- 2F BATHROOM WITH TOILET & SHOWER (NW room: x:-6.0..-3.2, z:-5.5..+0.8) ----
      (function buildBathroom2F() {
        const y0 = FLOOR2_Y;
        // Walk-in Glass Shower Stall in back-left corner (x: -5.92..-4.55, z: -5.38..-3.90)
        addBox(-5.24, y0 + 0.05, -3.90, 1.38, 0.10, 0.08, porcelainMat, false);
        addBox(-4.55, y0 + 0.05, -4.64, 0.08, 0.10, 1.48, porcelainMat, false);
        const showerGlass = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.05, 1.44), windowGlassMat);
        showerGlass.position.set(-4.55, y0 + 1.05, -4.64);
        scene.add(showerGlass);
        addBox(-4.55, y0 + 2.08, -4.64, 0.05, 0.05, 1.46, chromeMat, false);
        addCollider(-4.55, -4.64, 0.12, 1.46, "shower_glass", 2, false);

        // Chrome Shower Column + Rain Showerhead + Faucet Mixer (on back wall z = -5.35)
        addBox(-5.25, y0 + 1.45, -5.32, 0.04, 1.35, 0.04, chromeMat, false);
        addBox(-5.25, y0 + 2.12, -5.16, 0.04, 0.04, 0.34, chromeMat, false);
        const showerHead = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.03, 14), chromeMat);
        showerHead.position.set(-5.25, y0 + 2.08, -5.00); scene.add(showerHead);
        addBox(-5.25, y0 + 1.05, -5.30, 0.22, 0.08, 0.08, chromeMat, false);
        const drain = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.01, 0.14), chromeMat);
        drain.position.set(-5.25, y0 + 0.015, -4.75); scene.add(drain);

        // 2F Western Toilet (x = -3.85, z = -4.95)
        addBox(-3.85, y0 + 0.22, -4.82, 0.42, 0.44, 0.52, porcelainMat);
        addBox(-3.85, y0 + 0.62, -5.20, 0.44, 0.44, 0.22, porcelainMat);
        const seat2 = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.18, 0.06, 12), porcelainMat);
        seat2.position.set(-3.85, y0 + 0.45, -4.80); scene.add(seat2);
        addCollider(-3.85, -4.95, 0.52, 0.76, "toilet2f", 2, true);

        // 2F Vanity Sink Counter + Mirror (against west wall x = -5.55, z = -1.55)
        addBox(-5.55, y0 + 0.42, -1.55, 0.52, 0.84, 1.15, woodLightMat);
        addBox(-5.55, y0 + 0.86, -1.55, 0.55, 0.05, 1.18, porcelainMat);
        addBox(-5.84, y0 + 1.50, -1.55, 0.03, 0.82, 0.90, new THREE.MeshPhongMaterial({ color: 0xb4cad8, shininess: 95 }), false);
        addCollider(-5.55, -1.55, 0.58, 1.20, "vanity2f", 2, true);
      })();

      // =========================================================================
      // 9. ABANDONED HOUSEHOLD DEBRIS (Cardboard Moving Boxes & Scattered Cans)
      // =========================================================================
      const cardboardMat = new THREE.MeshLambertMaterial({ map: makeCardboardTexture() });
      const debrisBoxSpots = [
        [-5.35, 0.0,  4.85, 0.55, 0.42, 0.48,  0.18, 1],
        [-4.55, 0.0,  4.95, 0.46, 0.34, 0.42, -0.26, 1],
        [ 1.85, FLOOR2_Y, -5.15, 0.50, 0.38, 0.44, 0.22, 2],
        [-5.45, FLOOR2_Y,  0.30, 0.44, 0.36, 0.42, -0.15, 2],
      ];
      debrisBoxSpots.forEach(([x, fy, z, w, h, d, ry]) => {
        const m = new THREE.Mesh(unitBoxGeo, cardboardMat);
        m.scale.set(w, h, d);
        m.position.set(x, fy + h / 2, z);
        m.rotation.y = ry;
        m.castShadow = true; m.receiveShadow = true;
        scene.add(m);
      });


      const lootSpecs = [
        // 1F Living / Dining
        { id: "water",    name: "น้ำดื่มแพ็ค (Bottled Water)",     nameTh: "น้ำดื่มแพ็ค",       nameEn: "Bottled Water",  loc: "โต๊ะอาหาร (1F)",         locTh: "โต๊ะอาหาร (1F)",         locEn: "1F Dining Table",      pos: [-3.10, 0.80,  1.65], rotY:  0.22, color: 0x38bdf8, shape: "bottle", support: "none" },
        { id: "battery",  name: "ถ่านไฟฉาย AA (Batteries)",         nameTh: "ถ่านไฟฉาย AA",      nameEn: "AA Batteries",   loc: "ตู้วางทีวีห้องรับแขก (1F)", locTh: "ตู้วางทีวีห้องรับแขก (1F)", locEn: "1F Living TV Stand",   pos: [ 5.50, 0.56,  2.65], rotY: -0.35, color: 0xfacc15, shape: "pack",   support: "none" },
        // 1F Kitchen
        { id: "canned",   name: "ปลากระป๋อง (Canned Food)",         nameTh: "ปลากระป๋อง",        nameEn: "Canned Food",    loc: "เคาน์เตอร์ครัว (1F)",      locTh: "เคาน์เตอร์ครัว (1F)",      locEn: "1F Kitchen Counter",   pos: [-4.55, 0.91, -5.00], rotY:  0.50, color: 0xfb7185, shape: "can",    support: "none" },
        { id: "noodles",  name: "บะหมี่ถ้วย (Cup Noodles)",         nameTh: "บะหมี่ถ้วย",        nameEn: "Cup Noodles",    loc: "เคาน์เตอร์ครัวซ้าย (1F)",  locTh: "เคาน์เตอร์ครัวซ้าย (1F)",  locEn: "1F Kitchen Side",      pos: [-5.48, 0.91, -2.15], rotY: -0.40, color: 0xf97316, shape: "cup",    support: "none" },
        { id: "snacks",   name: "ขนมอบกรอบ (Snack Pack)",           nameTh: "ขนมอบกรอบ",         nameEn: "Snack Pack",     loc: "โต๊ะกลางห้องรับแขก (1F)", locTh: "โต๊ะกลางห้องรับแขก (1F)", locEn: "1F Coffee Table",      pos: [ 3.45, 0.45,  3.15], rotY:  0.18, color: 0xf59e0b, shape: "pack",   support: "none" },
        // 1F Restroom
        { id: "bandages", name: "ผ้าพันแผล (Bandages)",             nameTh: "ผ้าพันแผล",         nameEn: "Bandages",       loc: "อ่างล้างมือห้องส้วม (1F)", locTh: "อ่างล้างมือห้องส้วม (1F)", locEn: "1F Restroom Sink",     pos: [ 1.78, 0.86, -4.10], rotY: -0.28, color: 0xe2e8f0, shape: "box",    support: "none" },
        // 2F Master Bedroom
        { id: "medkit",   name: "ชุดปฐมพยาบาล (Medkit)",            nameTh: "ชุดปฐมพยาบาล",      nameEn: "First-Aid Kit",  loc: "โต๊ะข้างเตียงห้องนอนใหญ่ (2F)", locTh: "โต๊ะข้างเตียงห้องนอนใหญ่ (2F)", locEn: "2F Master Nightstand", pos: [-1.05, FLOOR2_Y + 0.56, 1.28], rotY: 0.25, color: 0xef4444, shape: "box", support: "none" },
        { id: "radio",    name: "วิทยุสื่อสาร (Walkie-Talkie)",     nameTh: "วิทยุสื่อสาร",      nameEn: "Walkie-Talkie",  loc: "โต๊ะเครื่องแป้งห้องนอนใหญ่ (2F)", locTh: "โต๊ะเครื่องแป้งห้องนอนใหญ่ (2F)", locEn: "2F Master Dresser", pos: [ 5.50, FLOOR2_Y + 0.84, 3.35], rotY: 0.45, color: 0x3ddc84, shape: "pack", support: "none" },
        // 2F Small Bedroom (Middle room)
        { id: "energy",   name: "เครื่องดื่มชูกำลัง (Energy Drink)", nameTh: "เครื่องดื่มชูกำลัง", nameEn: "Energy Drink",   loc: "โต๊ะทำงานห้องนอนเล็ก (2F)", locTh: "โต๊ะทำงานห้องนอนเล็ก (2F)", locEn: "2F Small Bed Desk",    pos: [-1.40, FLOOR2_Y + 0.77, -5.00], rotY: -0.22, color: 0x22c55e, shape: "bottle", support: "none" },
        // 2F Bathroom (NW room, Toilet & Shower)
        { id: "ammo",     name: "กล่องเสบียงฉุกเฉิน (Supply Case)",  nameTh: "กล่องเสบียงฉุกเฉิน", nameEn: "Supply Case",    loc: "เคาน์เตอร์ห้องน้ำฝักบัว (2F)", locTh: "เคาน์เตอร์ห้องน้ำฝักบัว (2F)", locEn: "2F Shower Bath Vanity", pos: [-5.50, FLOOR2_Y + 0.89, -1.55], rotY: -0.30, color: 0xa78bfa, shape: "box", support: "none" },
      ];

  const lootSlots = lootSpecs.map((s) => ({
    pos: s.pos.slice(),
    rotY: s.rotY,
    loc: s.loc,
    locTh: s.locTh,
    locEn: s.locEn,
  }));
  lootSlots.push(
    { pos: [-5.52, 0.88,  1.50], rotY:  0.15, loc: "ตู้ข้างโต๊ะอาหาร (1F)",     locTh: "ตู้ข้างโต๊ะอาหาร (1F)",     locEn: "1F Dining Sideboard" },
    { pos: [-3.95, FLOOR2_Y + 0.56, 1.28], rotY: -0.20, loc: "โต๊ะข้างเตียงซ้าย (2F)", locTh: "โต๊ะข้างเตียงซ้าย (2F)", locEn: "2F Master Nightstand L" },
    { pos: [-2.70, 0.91, -5.00], rotY:  0.30, loc: "ข้างซิงค์ห้องครัว (1F)",     locTh: "ข้างซิงค์ห้องครัว (1F)",     locEn: "1F Kitchen Sink" },
    { pos: [ 3.30, FLOOR2_Y + 0.49, 4.45], rotY:  0.12, loc: "เก้าอี้ห้องนอนใหญ่ (2F)",  locTh: "เก้าอี้ห้องนอนใหญ่ (2F)",  locEn: "2F Master Armchair" }
  );

      const ZOMBIE_AVG_COUNT = 3;
      const ZOMBIE_SPAWN_POINTS = [
        // 1F (4 spots): Behind dining table (1), Kitchen (2), Restroom (1)
        { x: -3.40, y: 0.0,      z: -0.15, axis: "x", range: 1.2, variant: 0, label: "1F Behind Dining Table" },
        { x: -4.20, y: 0.0,      z: -3.55, axis: "x", range: 1.0, variant: 1, label: "1F Kitchen (West)" },
        { x: -2.10, y: 0.0,      z: -2.90, axis: "z", range: 1.0, variant: 2, label: "1F Kitchen (East)" },
        { x:  2.75, y: 0.0,      z: -3.55, axis: "z", range: 0.8, variant: 0, label: "1F Restroom" },
        // 2F (4 spots): Hallway far inner end (1), Master bedroom (2), Small bedroom (1)
        { x: -2.25, y: FLOOR2_Y, z: -0.35, axis: "x", range: 1.0, variant: 1, label: "2F Hallway (inner end)" },
        { x: -2.40, y: FLOOR2_Y, z:  4.35, axis: "x", range: 1.4, variant: 2, label: "2F Master Bedroom (West)" },
        { x:  3.40, y: FLOOR2_Y, z:  2.35, axis: "z", range: 1.4, variant: 0, label: "2F Master Bedroom (East)" },
        { x: -0.90, y: FLOOR2_Y, z: -3.15, axis: "z", range: 1.2, variant: 1, label: "2F Small Bedroom" },
      ];

      function hasLineOfSight(x0, z0, x1, z1, y0 = 1.35, y1 = 1.35) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const dz = z1 - z0;

        // Check if ray crosses the 2F floor slab (y = 3.0..3.2) outside the stairwell opening
        if ((y0 < FLOOR1_H && y1 > FLOOR2_Y) || (y1 < FLOOR1_H && y0 > FLOOR2_Y)) {
          const tSlab = (3.1 - y0) / (dy || 1e-6);
          if (tSlab >= 0 && tSlab <= 1) {
            const sx = x0 + dx * tSlab;
            const sz = z0 + dz * tSlab;
            if (!isInStairWell(sx, sz)) return false;
          }
        }

        for (let i = 0; i < colliders.length; i++) {
          const b = colliders[i];
          if (b.disabled || b.low) continue; // Open doors & low furniture do not block LOS
          let tmin = 0, tmax = 1;

          if (Math.abs(dx) < 1e-6) {
            if (x0 < b.minX || x0 > b.maxX) continue;
          } else {
            let t1 = (b.minX - x0) / dx, t2 = (b.maxX - x0) / dx;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
            if (tmin > tmax) continue;
          }

          if (Math.abs(dy) < 1e-6) {
            if (y0 < b.minY || y0 > b.maxY) continue;
          } else {
            let t1 = (b.minY - y0) / dy, t2 = (b.maxY - y0) / dy;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
            if (tmin > tmax) continue;
          }

          if (Math.abs(dz) < 1e-6) {
            if (z0 < b.minZ || z0 > b.maxZ) continue;
          } else {
            let t1 = (b.minZ - z0) / dz, t2 = (b.maxZ - z0) / dz;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
            if (tmin > tmax) continue;
          }

          if (tmin <= tmax && tmax >= 0 && tmin <= 1) return false;
        }
        return true;
      }

      function isSpotClear(x, z, pad = 0.5, floorY = 0.0) {
        const halfW = HOUSE_W / 2 - pad - 0.16;
        const halfD = HOUSE_D / 2 - pad - 0.16;
        if (x < -halfW || x > halfW || z < -halfD || z > halfD) return false;
        // Avoid spawning inside stairwell hole
        if (isInStairWell(x, z)) return false;
        for (let i = 0; i < colliders.length; i++) {
          const b = colliders[i];
          if (b.disabled) continue;
          if (b.maxY <= floorY + 0.1 || b.minY >= floorY + 1.7) continue;
          if (x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad) {
            return false;
          }
        }
        return true;
      }

      function resolveEntityCollisions(pos, radius, entityGroundY = 0.0) {
        const halfW = HOUSE_W / 2 - radius - 0.14;
        const halfD = HOUSE_D / 2 - radius - 0.14;
        pos.x = THREE.MathUtils.clamp(pos.x, -halfW, halfW);
        pos.z = THREE.MathUtils.clamp(pos.z, -halfD, halfD);

        for (let pass = 0; pass < 2; pass++) {
          for (let i = 0; i < colliders.length; i++) {
            const b = colliders[i];
            if (b.disabled) continue;
            if (b.maxY <= entityGroundY + 0.12 || b.minY >= entityGroundY + 1.65) continue;
            const closestX = THREE.MathUtils.clamp(pos.x, b.minX, b.maxX);
            const closestZ = THREE.MathUtils.clamp(pos.z, b.minZ, b.maxZ);
            const dx = pos.x - closestX;
            const dz = pos.z - closestZ;
            const distSq = dx * dx + dz * dz;
            if (distSq < radius * radius) {
              if (distSq > 1e-6) {
                const dist = Math.sqrt(distSq);
                const push = radius - dist;
                pos.x += (dx / dist) * push;
                pos.z += (dz / dist) * push;
              } else {
                const dl = Math.abs(pos.x - b.minX);
                const dr = Math.abs(b.maxX - pos.x);
                const dt = Math.abs(pos.z - b.minZ);
                const db = Math.abs(b.maxZ - pos.z);
                const m = Math.min(dl, dr, dt, db);
                if (m === dl) pos.x = b.minX - radius;
                else if (m === dr) pos.x = b.maxX + radius;
                else if (m === dt) pos.z = b.minZ - radius;
                else pos.z = b.maxZ + radius;
              }
            }
          }
        }
        return getGroundY(pos.x, pos.z, entityGroundY);
      }

      function checkMeleeWallHit(fwd) {
        const halfW = HOUSE_W / 2 - 0.14;
        const halfD = HOUSE_D / 2 - 0.14;
        for (let step = 0.4; step <= 1.85; step += 0.18) {
          const sx = camera.position.x + fwd.x * step;
          const sy = camera.position.y + fwd.y * step;
          const sz = camera.position.z + fwd.z * step;
          if (sy < 0.05 || sy > CEIL2_Y - 0.08) return { x: sx, y: sy, z: sz };
          if (sy >= FLOOR1_H - 0.06 && sy <= FLOOR2_Y + 0.06 && !isInStairWell(sx, sz)) return { x: sx, y: sy, z: sz };
          if (sx <= -halfW || sx >= halfW || sz <= -halfD || sz >= halfD) return { x: sx, y: sy, z: sz };
          for (let i = 0; i < colliders.length; i++) {
            const b = colliders[i];
            if (b.disabled) continue;
            if (sx >= b.minX && sx <= b.maxX && sz >= b.minZ && sz <= b.maxZ && sy >= b.minY && sy <= b.maxY) {
              return { x: sx, y: sy, z: sz };
            }
          }
        }
        return null;
      }

      function getMultiFloorSteerTarget(zx, zy, zz, tx, ty, tz) {
        const zFloor = getFloorNum(zy);
        const tFloor = getFloorNum(ty);
        if (zFloor === tFloor) return { x: tx, z: tz };
        const stairCX = (STAIR_MIN_X + STAIR_MAX_X) * 0.5;
        if (zFloor === 1) {
          // Go to bottom of stairs, then up!
          if (zx >= STAIR_MIN_X - 0.1 && zx <= STAIR_MAX_X + 0.1 && zz <= STAIR_BOTTOM_Z + 0.5) {
            return { x: stairCX, z: STAIR_TOP_Z - 0.7 };
          }
          return { x: stairCX, z: STAIR_BOTTOM_Z + 0.65 };
        } else {
          // Go to top landing, then down!
          if (zx >= STAIR_MIN_X - 0.1 && zx <= STAIR_MAX_X + 0.1 && zz >= STAIR_TOP_Z - 0.5) {
            return { x: stairCX, z: STAIR_BOTTOM_Z + 0.7 };
          }
          return { x: stairCX, z: STAIR_TOP_Z - 0.75 };
        }
      }

  const tmpColorA = new THREE.Color();
  const tmpColorB = new THREE.Color();
  const colNightWin = new THREE.Color(0x5575ad);
  const colDawnWin = new THREE.Color(0xe89962);
  const colDuskWin = new THREE.Color(0xe68449);
  const colDayWin = new THREE.Color(0xfff4de);
  const colNightHemi = new THREE.Color(0x3a4d6e);
  const colDayHemi = new THREE.Color(0x9fb8d8);
  const colNightFog = new THREE.Color(0x060a12);
  const colDayFog = new THREE.Color(0x1f2836);
  let lastBackdropHour = -999;

  function applyTimeOfDay({ dayAmt, twilight, nightAmt, dawnPeak, duskPeak, hour, syncAtmosphericFog }) {
    tmpColorA.copy(colNightWin).lerp(colDawnWin, dawnPeak).lerp(colDuskWin, duskPeak);
    tmpColorB.copy(tmpColorA).lerp(colDayWin, dayAmt);
    windowLight.color.copy(tmpColorB);
    windowLightBaseIntensity = 0.11 + twilight * 0.42 + dayAmt * 1.32;
    windowLight.intensity = windowLightBaseIntensity;
    windowLight2F.color.copy(tmpColorB);
    windowLight2FBaseIntensity = 0.09 + twilight * 0.38 + dayAmt * 1.22;
    windowLight2F.intensity = windowLight2FBaseIntensity;

    hemiLight.color.copy(colNightHemi).lerp(colDayHemi, dayAmt);
    hemiLight.intensity = 0.045 + twilight * 0.10 + dayAmt * 0.46;

    scene.fog.color.copy(colNightFog).lerp(colDayFog, dayAmt * 0.85);
    syncAtmosphericFog();
    scene.background.copy(scene.fog.color);

    exteriorStreet.update(dayAmt, twilight, nightAmt);

    const dirShiftZ = -(0.05 + twilight * 0.14 + dayAmt * 0.20);
    const dirOpMult = 0.72 + twilight * 0.16 + dayAmt * 0.32;
    for (let i = 0; i < furnitureDirShadows.length; i++) {
      const fs = furnitureDirShadows[i];
      fs.mesh.position.z = fs.baseZ + dirShiftZ;
      fs.mat.opacity = Math.min(0.75, fs.baseStrength * dirOpMult);
    }

    if (Math.abs(hour - lastBackdropHour) >= 0.08) {
      lastBackdropHour = hour;
      streetBackdrop.redraw(hour);
    }
  }

  function drawMinimapScene(rCtx, scale, curFloor) {
    // House outline
    rCtx.fillStyle = curFloor === 2 ? "rgba(180, 165, 220, 0.14)" : "rgba(180, 200, 220, 0.14)";
    rCtx.strokeStyle = "rgba(220, 235, 250, 0.52)";
    rCtx.lineWidth = 1.6;
    rCtx.fillRect((-HOUSE_W / 2) * scale, (-HOUSE_D / 2) * scale, HOUSE_W * scale, HOUSE_D * scale);
    rCtx.strokeRect((-HOUSE_W / 2) * scale, (-HOUSE_D / 2) * scale, HOUSE_W * scale, HOUSE_D * scale);

    // Staircase step stripes
    rCtx.fillStyle = "rgba(250, 204, 21, 0.18)";
    rCtx.fillRect(STAIR_MIN_X * scale, STAIR_TOP_Z * scale, (STAIR_MAX_X - STAIR_MIN_X) * scale, (STAIR_BOTTOM_Z - STAIR_TOP_Z) * scale);
    rCtx.strokeStyle = "rgba(250, 204, 21, 0.45)";
    rCtx.lineWidth = 1;
    for (let sz = STAIR_TOP_Z + 0.5; sz < STAIR_BOTTOM_Z; sz += 0.55) {
      rCtx.beginPath();
      rCtx.moveTo(STAIR_MIN_X * scale, sz * scale);
      rCtx.lineTo(STAIR_MAX_X * scale, sz * scale);
      rCtx.stroke();
    }

    // Current floor walls, closed room doors & furniture
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (b.disabled) continue;
      if (b.floor !== 0 && b.floor !== curFloor) continue;
      if (b.label === "room_door") rCtx.fillStyle = "rgba(245, 158, 11, 0.85)";
      else rCtx.fillStyle = b.low ? "rgba(190, 210, 230, 0.24)" : "rgba(220, 232, 245, 0.58)";
      rCtx.fillRect(b.minX * scale, b.minZ * scale, (b.maxX - b.minX) * scale, (b.maxZ - b.minZ) * scale);
    }

    // Front door indicator on 1F
    if (curFloor === 1) {
      rCtx.fillStyle = "#3ddc84";
      rCtx.fillRect(-1.0 * scale, (HOUSE_D / 2 - 0.15) * scale, 2.0 * scale, 3);
    }
  }

  return {
    id: "house",
    sceneLabelTh: "ฉากบ้านเดี่ยว 2 ชั้น",
    sceneLabelEn: "2-Story House Scene",
    exitHintTh: "เก็บของแล้วออกทางประตูหน้าบ้าน",
    width: HOUSE_W,
    depth: HOUSE_D,
    height: CEIL2_Y,
    floor1H: FLOOR1_H,
    floor2Y: FLOOR2_Y,
    hasSecondFloor: true,
    radarScale: 8.4,
    playerSpawn: PLAYER_SPAWN,
    colliders,
    roomDoors,
    lightSwitches,
    doorOpenUniforms,
    doorUniformIndex,
    exitDoorObj,
    lootSlots,
    getExtraLootSlots: () => [],
    zombieSpawnPoints: ZOMBIE_SPAWN_POINTS,
    zombieAvgCount: ZOMBIE_AVG_COUNT,
    getFloorNum,
    getGroundY,
    isInStairWell,
    isOnStair: (x, z) => x >= STAIR_MIN_X && x <= STAIR_MAX_X && z >= STAIR_TOP_Z && z <= STAIR_BOTTOM_Z,
    getStairRampY,
    resolveEntityCollisions,
    hasLineOfSight,
    isWallBlocking2D: (x0, z0, x1, z1, floor) => isWallBlocking2D(x0, z0, x1, z1, floor),
    isSpotClear,
    checkMeleeWallHit,
    getMultiFloorSteerTarget,
    setLightCircuitState,
    randomizeCeilingLights,
    getActiveLights: () => [windowLight, windowLight2F, ...houseLightList],
    getPrimaryWindowLight: () => windowLight,
    applyTimeOfDay,
    drawMinimapScene,
    i18nOverrides: {
      th: {
        hudObjDesc: "เก็บเสบียงฉุกเฉินในบ้านพักอาศัย 2 ชั้น",
        exitModalBadge: "🚪 ประตูหน้าบ้าน",
        exitModalTitle: "ยืนยันการออกจากบ้าน?",
        btnConfirmExit: "🚪 หลบหนีออกจากบ้าน",
        debugLightsTitle: "💡 ทดสอบระบบแสงในบ้าน",
        btnDebugLights: "สุ่มไฟในบ้านที่ยังติดอยู่ใหม่ 🎲",
      },
      en: {
        hudObjDesc: "Scavenge emergency supplies across both floors of the house",
        exitModalBadge: "🚪 FRONT DOOR",
        exitModalTitle: "Leave the House?",
        btnConfirmExit: "🚪 Escape House",
        debugLightsTitle: "💡 House Lights Debug",
        btnDebugLights: "Randomize Working House Lights 🎲",
      },
    },
  };
}
