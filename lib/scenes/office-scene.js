// =========================================================================
// 3-Story Office / Clinic Scene Builder (1F Lobby + 2F/3F Corridors + 14 Rooms + 3F Stairs)
// Extracted from test/raid-office.html for shared launchFpsRaid engine.
// =========================================================================

export function createOfficeScene(ctx) {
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


      // 2-Bay Thai Shophouse (ตึกแถว 2 คูหา): 8.4m wide x 16.0m deep x 3 Floors!

      // 2-Bay Thai Shophouse (ตึกแถว 2 คูหา): 8.4m wide x 16.0m deep x 3 Floors!
      const HOUSE_W  = 8.4;   // X: -4.2 to +4.2
      const HOUSE_D  = 16.0;  // Z: -8.0 (back stairwell) to +8.0 (front lobby entrance)
      const FLOOR1_H = 3.0;   // 1F ceiling underside
      const FLOOR2_Y = 3.2;   // 2F floor surface (0.20m slab)
      const FLOOR2_H = 6.2;   // 2F ceiling underside
      const FLOOR3_Y = 6.4;   // 3F floor surface (0.20m slab)
      const CEIL3_Y  = 9.4;   // 3F ceiling underside
      const CEIL2_Y  = CEIL3_Y; // Alias for top ceiling checks
      const STORE_W  = HOUSE_W;
      const STORE_D  = HOUSE_D;
      const STORE_H  = CEIL3_Y;

      // 3-Floor Dog-Leg Back Stairwell (Z: -8.0 to -4.0):
      // Flight 1 (1F -> 2F): Z in [-7.95, -6.65], ascends East->West from X=+2.20 (Y=0.0) to X=-2.20 (Y=3.2)
      const STAIR1_Z0 = -7.95;
      const STAIR1_Z1 = -6.65;
      const STAIR1_X_BOT =  2.20;
      const STAIR1_X_TOP = -2.20;
      // Well 1 opening in 2F slab
      const WELL1_X0 = -2.20, WELL1_X1 = 2.45, WELL1_Z0 = -8.00, WELL1_Z1 = -6.60;

      // Flight 2 (2F -> 3F): Z in [-6.55, -5.25], ascends West->East from X=-2.20 (Y=3.2) to X=+2.20 (Y=6.4)
      const STAIR2_Z0 = -6.55;
      const STAIR2_Z1 = -5.25;
      const STAIR2_X_BOT = -2.20;
      const STAIR2_X_TOP =  2.20;
      // Well 2 opening in 3F slab
      const WELL2_X0 = -2.45, WELL2_X1 = 2.20, WELL2_Z0 = -6.60, WELL2_Z1 = -5.25;

      function isInWell1(x, z) {
        return x >= WELL1_X0 && x <= WELL1_X1 && z >= WELL1_Z0 && z <= WELL1_Z1;
      }

      function isInWell2(x, z) {
        return x >= WELL2_X0 && x <= WELL2_X1 && z >= WELL2_Z0 && z <= WELL2_Z1;
      }

      function isInAnyStairWell(x, z) {
        return isInWell1(x, z) || isInWell2(x, z);
      }

      function hitsFloorSlab(x, y, z) {
        if (y >= FLOOR1_H - 0.06 && y <= FLOOR2_Y + 0.06 && !isInWell1(x, z)) return true;
        if (y >= FLOOR2_H - 0.06 && y <= FLOOR3_Y + 0.06 && !isInWell2(x, z)) return true;
        return false;
      }

      function getStair1RampY(x) {
        const t = THREE.MathUtils.clamp((STAIR1_X_BOT - x) / (STAIR1_X_BOT - STAIR1_X_TOP), 0, 1);
        return t * FLOOR2_Y;
      }

      function getStair2RampY(x) {
        const t = THREE.MathUtils.clamp((x - STAIR2_X_BOT) / (STAIR2_X_TOP - STAIR2_X_BOT), 0, 1);
        return FLOOR2_Y + t * (FLOOR3_Y - FLOOR2_Y);
      }

      function getFloorNum(groundY) {
        if (groundY >= (FLOOR2_Y + FLOOR3_Y) * 0.5) return 3;
        if (groundY >= FLOOR2_Y * 0.5) return 2;
        return 1;
      }

      function getFloorBaseY(floorNum) {
        return floorNum === 3 ? FLOOR3_Y : (floorNum === 2 ? FLOOR2_Y : 0.0);
      }

      function getGroundY(x, z, currentGroundY = 0) {
        if (currentGroundY < FLOOR2_Y + 0.85 && x >= STAIR1_X_TOP && x <= STAIR1_X_BOT && z >= STAIR1_Z0 && z <= STAIR1_Z1) {
          return getStair1RampY(x);
        }
        if (currentGroundY >= FLOOR2_Y - 0.85 && x >= STAIR2_X_BOT && x <= STAIR2_X_TOP && z >= STAIR2_Z0 && z <= STAIR2_Z1) {
          return getStair2RampY(x);
        }
        return getFloorBaseY(getFloorNum(currentGroundY));
      }

      let gameWon = false;
      // Spawn inside 1F Lobby entrance looking toward reception, waiting lounge & back stairwell
      const PLAYER_SPAWN = { x: 0.0, y: 1.62, z: 6.75, yaw: 0.0, pitch: -0.03 };


      // =========================================================================
      const hemiLight = new THREE.HemisphereLight(0x708aa8, 0x252d36, 0.34);
      scene.add(hemiLight);

      // Outdoor light spilling through 1F Lobby glass storefront & 2F/3F front corridor windows
      let windowLightBaseIntensity = 0.95;
      let windowLight2FBaseIntensity = 0.78;
      const windowLight = new THREE.PointLight(0xe6985e, 0.95, 11.5, 1.5);
      windowLight.position.set(0.0, 2.25, 6.8);
      scene.add(windowLight);

      const windowLight2F = new THREE.PointLight(0xe6985e, 0.78, 10.0, 1.5);
      windowLight2F.position.set(0.0, FLOOR2_Y + 2.1, 6.8);
      scene.add(windowLight2F);

      const windowLight3F = new THREE.PointLight(0xe6985e, 0.78, 10.0, 1.5);
      windowLight3F.position.set(0.0, FLOOR3_Y + 2.1, 6.8);
      scene.add(windowLight3F);

      // Cool clinical/office recessed fluorescent panel fixtures
      const fixtureHousingMat = new THREE.MeshLambertMaterial({ color: 0x3b4450 });
      const fixtureDeadMat = new THREE.MeshLambertMaterial({ color: 0x1e252e });
      const fixtureSteadyTubeMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });

      const housingGeo = new THREE.BoxGeometry(0.36, 0.05, 1.15);
      const bulbGeo = new THREE.BoxGeometry(0.24, 0.025, 1.04);

      // 6 Independent Fluorescent Light Circuits across 1F, 2F, 3F & Stairwell (8 PointLights total -> fast 60 FPS!)
      const lightCircuitDefs = [
        { id: "lobby1f",   nameTh: "💡 ไฟล็อบบี้ชั้น 1 (1F)",         nameEn: "💡 1F Lobby Fluorescents",
          color: 0xe6f4ff, onIntensity: 0.85, dist: 12.0, floor: 1,
          bulbs: [[ 0.0, FLOOR1_H - 0.04, 4.2], [ 0.0, FLOOR1_H - 0.04, -0.6]] },
        { id: "hall2f",    nameTh: "💡 ไฟโถงทางเดินชั้น 2 (2F)",      nameEn: "💡 2F Corridor Lights",
          color: 0xdff2ff, onIntensity: 0.82, dist: 11.5, floor: 2,
          bulbs: [[ 0.0, FLOOR2_H - 0.04, 4.5], [ 0.0, FLOOR2_H - 0.04, -1.2]] },
        { id: "hall3f",    nameTh: "💡 ไฟโถงทางเดินชั้น 3 (3F)",      nameEn: "💡 3F Corridor Lights",
          color: 0xdff2ff, onIntensity: 0.82, dist: 11.5, floor: 3,
          bulbs: [[ 0.0, CEIL3_Y  - 0.04, 4.5], [ 0.0, CEIL3_Y  - 0.04, -1.2]] },
        { id: "stairwell", nameTh: "💡 ไฟโถงบันได (1F–3F)",           nameEn: "💡 Stairwell Lights (1F–3F)",
          color: 0xfff0d4, onIntensity: 0.78, dist: 10.5, floor: 0,
          bulbs: [[ 0.0, FLOOR2_H - 0.04, -6.9], [ 0.0, CEIL3_Y - 0.04, -5.9]] },
      ];

      // Decorative dead/dim room ceiling fixtures (visual only, zero extra PointLight overhead!)
      function addDecorativeRoomFixture(x, ceilY, z, dimGlow = false) {
        const g = new THREE.Group();
        g.position.set(x, ceilY - 0.03, z);
        g.add(new THREE.Mesh(housingGeo, fixtureHousingMat));
        const tube = new THREE.Mesh(bulbGeo, dimGlow ? new THREE.MeshBasicMaterial({ color: 0x627488 }) : fixtureDeadMat);
        tube.position.y = -0.03;
        g.add(tube);
        scene.add(g);
      }

      const lightCircuits = {};
      const houseLightList = [];
      const lightYRangeList = [
        new THREE.Vector2(-0.3, FLOOR1_H + 0.08),              // 0: windowLight (1F)
        new THREE.Vector2(FLOOR2_Y - 0.08, FLOOR2_H + 0.08),   // 1: windowLight2F (2F)
        new THREE.Vector2(FLOOR3_Y - 0.08, CEIL3_Y  + 0.08),   // 2: windowLight3F (3F)
      ];

      lightCircuitDefs.forEach((def) => {
        const lights = [];
        const tubes = def.bulbs.map(([bx, by, bz], bi) => {
          const g = new THREE.Group();
          g.position.set(bx, by, bz);
          g.add(new THREE.Mesh(housingGeo, fixtureHousingMat));
          const tube = new THREE.Mesh(bulbGeo, fixtureDeadMat);
          tube.position.y = -0.035;
          g.add(tube);
          scene.add(g);

          const pt = new THREE.PointLight(def.color, 0, def.dist, 1.45);
          pt.position.set(bx, by - 0.18, bz);
          scene.add(pt);
          lights.push(pt);
          houseLightList.push(pt);

          if (def.floor === 1) lightYRangeList.push(new THREE.Vector2(-0.3, FLOOR1_H + 0.08));
          else if (def.floor === 2) lightYRangeList.push(new THREE.Vector2(FLOOR2_Y - 0.08, FLOOR2_H + 0.08));
          else if (def.floor === 3) lightYRangeList.push(new THREE.Vector2(FLOOR3_Y - 0.08, CEIL3_Y + 0.08));
          else if (bi === 0) lightYRangeList.push(new THREE.Vector2(-0.3, FLOOR2_H + 0.08)); // stairwell lower
          else lightYRangeList.push(new THREE.Vector2(FLOOR2_Y - 0.08, CEIL3_Y + 0.08));   // stairwell upper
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

      // Physical Wall Light Switches (1F Lobby, 2F Corridor, 3F Corridor + 3-Way Stairwell!)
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
          color: 0xe8ecf0, shininess: 30,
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
          floorY: getFloorBaseY(floor),
          normalX: Math.sin(rotY),
          normalZ: Math.cos(rotY),
          worldPos: new THREE.Vector3(x, y, z),
          _dist: 99,
        };
        circuit.switches.push(swObj);
        lightSwitches.push(swObj);
        return swObj;
      }

      // 1F: Lobby switch beside front glass entrance (+X) & Stairwell switch near Flight 1 entry
      addWallLightSwitch({ circuitId: "lobby1f",   x:  1.45, y: 1.32, z:  7.87, rotY: Math.PI,      floor: 1 });
      addWallLightSwitch({ circuitId: "stairwell", x:  4.08, y: 1.32, z: -5.45, rotY: -Math.PI / 2, floor: 1 });
      // 2F: Corridor switch & Stairwell 2F switch on West Landing
      addWallLightSwitch({ circuitId: "hall2f",    x: -1.00, y: FLOOR2_Y + 1.32, z: -3.90, rotY: Math.PI / 2, floor: 2 });
      addWallLightSwitch({ circuitId: "stairwell", x: -4.08, y: FLOOR2_Y + 1.32, z: -5.45, rotY: Math.PI / 2, floor: 2 });
      // 3F: Corridor switch & Stairwell 3F switch on East Landing
      addWallLightSwitch({ circuitId: "hall3f",    x:  1.00, y: FLOOR3_Y + 1.32, z: -3.90, rotY: -Math.PI / 2, floor: 3 });
      addWallLightSwitch({ circuitId: "stairwell", x:  4.08, y: FLOOR3_Y + 1.32, z: -5.45, rotY: -Math.PI / 2, floor: 3 });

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
        // Each corridor/lobby circuit starts ON with 45% probability so the 3-story building has eerie lit & dark floors
        const keys = Object.keys(lightCircuits);
        for (let i = 0; i < keys.length; i++) {
          setLightCircuitState(keys[i], Math.random() < 0.45);
        }
      }


      function makeLobbyTerrazzoTex() {
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");
        const r = seededRand(5101);
        ctx.fillStyle = "#cfd6dc";
        ctx.fillRect(0, 0, 512, 512);
        const step = 128;
        for (let gy = 0; gy < 512; gy += step) {
          for (let gx = 0; gx < 512; gx += step) {
            const v = Math.floor((r() - 0.5) * 10);
            ctx.fillStyle = `rgb(${210 + v}, ${216 + v}, ${222 + v})`;
            ctx.fillRect(gx + 2, gy + 2, step - 4, step - 4);
            for (let k = 0; k < 18; k++) {
              ctx.fillStyle = r() > 0.5 ? "rgba(120,136,150,0.22)" : "rgba(250,252,255,0.28)";
              ctx.fillRect(gx + 4 + r() * (step - 10), gy + 4 + r() * (step - 10), 3 + r() * 4, 2 + r() * 4);
            }
          }
        }
        ctx.strokeStyle = "#8d9aa6";
        ctx.lineWidth = 2;
        for (let g = 0; g <= 512; g += step) {
          ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, 512); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(512, g); ctx.stroke();
        }
        for (let i = 0; i < 40; i++) {
          ctx.fillStyle = `rgba(45, 55, 65, ${(0.03 + r() * 0.05).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(r() * 512, r() * 512, 10 + r() * 26, 0, Math.PI * 2);
          ctx.fill();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(4, 8);
        return tex;
      }

      function makeClinicVinylTex(baseR = 198, baseG = 208, baseB = 212) {
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");
        const r = seededRand(5202 + baseR);
        ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
        ctx.fillRect(0, 0, 512, 512);
        const step = 64;
        for (let gy = 0; gy < 512; gy += step) {
          for (let gx = 0; gx < 512; gx += step) {
            const v = Math.floor((r() - 0.5) * 10);
            ctx.fillStyle = `rgb(${baseR + v},${baseG + v},${baseB + v})`;
            ctx.fillRect(gx + 1, gy + 1, step - 2, step - 2);
          }
        }
        ctx.strokeStyle = "rgba(110, 126, 136, 0.35)";
        ctx.lineWidth = 1.5;
        for (let g = 0; g <= 512; g += step) {
          ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, 512); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(512, g); ctx.stroke();
        }
        // Scuff marks & abandoned dust
        for (let i = 0; i < 55; i++) {
          ctx.fillStyle = `rgba(40, 48, 56, ${(0.025 + r() * 0.045).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(r() * 512, r() * 512, 8 + r() * 22, 0, Math.PI * 2);
          ctx.fill();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(4, 8);
        return tex;
      }

      function makeOfficeWallTex(stripeColor = "#3b7a8c") {
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");
        const r = seededRand(5303);
        // Clean clinical off-white upper wall
        ctx.fillStyle = "#e3e8ec";
        ctx.fillRect(0, 0, 512, 330);
        // Hospital/office wainscot lower wall
        ctx.fillStyle = "#cbd6dc";
        ctx.fillRect(0, 330, 512, 182);
        // Accent bumper rail stripe (classic hospital/office corridor trim!)
        ctx.fillStyle = stripeColor;
        ctx.fillRect(0, 322, 512, 14);
        // Dark rubber baseboard
        ctx.fillStyle = "#3c4652";
        ctx.fillRect(0, 488, 512, 24);
        // Subtle weathered grime patches
        for (let i = 0; i < 120; i++) {
          ctx.fillStyle = `rgba(80, 92, 102, ${(0.015 + r() * 0.028).toFixed(3)})`;
          ctx.fillRect(r() * 512, r() * 512, 16 + r() * 48, 14 + r() * 42);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        return tex;
      }

      function makeAcousticCeilingTex() {
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");
        const r = seededRand(5404);
        ctx.fillStyle = "#d9dfe4";
        ctx.fillRect(0, 0, 512, 512);
        const s = 64;
        ctx.strokeStyle = "#adb7c2";
        ctx.lineWidth = 2;
        for (let g = 0; g <= 512; g += s) {
          ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, 512); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, g); ctx.lineTo(512, g); ctx.stroke();
        }
        for (let i = 0; i < 24; i++) {
          ctx.fillStyle = `rgba(110, 96, 74, ${(0.04 + r() * 0.07).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(r() * 512, r() * 512, 12 + r() * 28, 0, Math.PI * 2);
          ctx.fill();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(4, 8);
        return tex;
      }

      function makeSignTexture(title, subtitle = "", bg = "#0f2942", fg = "#f8fafc", accent = "#38bdf8") {
        const c = document.createElement("canvas");
        c.width = 512; c.height = 192;
        const ctx = c.getContext("2d");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 512, 192);
        ctx.fillStyle = accent;
        ctx.fillRect(0, 0, 18, 192);
        ctx.fillRect(0, 178, 512, 14);
        ctx.fillStyle = fg;
        ctx.font = "bold 54px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(title, 265, subtitle ? 92 : 114);
        if (subtitle) {
          ctx.fillStyle = "#cbd5e1";
          ctx.font = "600 28px system-ui, sans-serif";
          ctx.fillText(subtitle, 265, 142);
        }
        return new THREE.CanvasTexture(c);
      }

      // Lightweight floor-Y-range PointLight clipper (prevents 1F/2F/3F ceiling lights from bleeding through concrete slabs!)
      const doorOpenUniforms = [];
      const doorUniformIndex = {};
      function applyLightMapMask(mat) {
        const numLights = lightYRangeList.length;
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uLightYRange = { value: lightYRangeList };
          shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vBldgWorldPos;")
            .replace(
              "#include <worldpos_vertex>",
              "#include <worldpos_vertex>\nvBldgWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;"
            );
          const patchedLightsBegin = THREE.ShaderChunk.lights_fragment_begin.replace(
            /getPointDirectLightIrradiance\s*\(\s*pointLight\s*,\s*geometry\s*,\s*directLight\s*\)\s*;[\s\S]*?RE_Direct\s*\(\s*directLight\s*,\s*geometry\s*,\s*material\s*,\s*reflectedLight\s*\)\s*;/,
            `if ( dot( pointLight.color, vec3( 1.0 ) ) > 0.001 ) {
			vec2 yr = uLightYRange[ i ];
			if ( vBldgWorldPos.y >= yr.x && vBldgWorldPos.y <= yr.y ) {
				getPointDirectLightIrradiance( pointLight, geometry, directLight );
				RE_Direct( directLight, geometry, material, reflectedLight );
			}
		}`
          );
          shader.fragmentShader = shader.fragmentShader
            .replace(
              "#include <common>",
              `#include <common>\nuniform vec2 uLightYRange[${numLights}];\nvarying vec3 vBldgWorldPos;`
            )
            .replace("#include <lights_fragment_begin>", patchedLightsBegin);
        };
        mat.customProgramCacheKey = () => `office_floorclip_${numLights}`;
        return mat;
      }

      const matteSpec = new THREE.Color(0x14181e);
      const wall1FMat = applyLightMapMask(new THREE.MeshPhongMaterial({ map: makeOfficeWallTex("#2e6f8e"), specular: matteSpec, shininess: 6 }));
      const wall2FMat = applyLightMapMask(new THREE.MeshPhongMaterial({ map: makeOfficeWallTex("#2d8a78"), specular: matteSpec, shininess: 6 }));
      const wall3FMat = applyLightMapMask(new THREE.MeshPhongMaterial({ map: makeOfficeWallTex("#476b9e"), specular: matteSpec, shininess: 6 }));
      const houseWallMat = wall1FMat;
      const houseCeilMat = applyLightMapMask(new THREE.MeshPhongMaterial({ map: makeAcousticCeilingTex(), specular: matteSpec, shininess: 4 }));
      const concreteMat  = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x9aa4ae, specular: matteSpec, shininess: 8 }));

      const floor1Mat = applyLightMapMask(new THREE.MeshPhongMaterial({
        map: makeLobbyTerrazzoTex(), specular: new THREE.Color(0x52606e), shininess: 38,
      }));
      reflectiveMats.push({ mat: floor1Mat, shiny: 58, specHex: 0x728496 });

      const floor2Mat = applyLightMapMask(new THREE.MeshPhongMaterial({
        map: makeClinicVinylTex(196, 208, 210), specular: new THREE.Color(0x465460), shininess: 28,
      }));
      reflectiveMats.push({ mat: floor2Mat, shiny: 48, specHex: 0x647888 });

      const floor3Mat = applyLightMapMask(new THREE.MeshPhongMaterial({
        map: makeClinicVinylTex(192, 200, 212), specular: new THREE.Color(0x44505e), shininess: 28,
      }));
      reflectiveMats.push({ mat: floor3Mat, shiny: 48, specHex: 0x627284 });

      const woodDarkMat  = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x4b382a, shininess: 24 }));
      const woodMedMat   = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x826348, specular: matteSpec, shininess: 10 }));
      const woodLightMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xbda184, specular: matteSpec, shininess: 8 }));
      const trimDarkMat  = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x262e38, shininess: 36 }));
      const steelMat     = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x8c98a6, specular: 0xcbd5e1, shininess: 65 }));
      const chromeMat    = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xd5dde6, specular: 0xffffff, shininess: 90 }));
      const porcelainMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xf1f5f9, specular: 0x778899, shininess: 55 }));
      const deskTopMat   = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xd8dee4, specular: 0x485460, shininess: 26 }));
      const receptionMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x2b455e, specular: 0x4a647a, shininess: 32 }));
      const chairBlueMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x2f5f7e, specular: matteSpec, shininess: 8 }));
      const chairDarkMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x262c34, specular: matteSpec, shininess: 10 }));
      const bedSheetMat  = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0xdce7ec, specular: matteSpec, shininess: 4 }));
      const blanketMat   = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x3b7a86, specular: matteSpec, shininess: 4 }));
      const cabinetMat   = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x6b7785, specular: 0x94a3b8, shininess: 30 }));
      const screenOffMat = new THREE.MeshPhongMaterial({ color: 0x111827, specular: 0x64748b, shininess: 70 });
      const windowGlassMat = new THREE.MeshPhongMaterial({
        color: 0x9ec5e6, transparent: true, opacity: 0.20, shininess: 90, side: THREE.DoubleSide, depthWrite: false,
      });
      glassMats.push(windowGlassMat);
      const frostedGlassMat = new THREE.MeshPhongMaterial({
        color: 0xc5dce6, transparent: true, opacity: 0.56, shininess: 40, side: THREE.DoubleSide,
      });

      // 3D Colliders: { minX, maxX, minZ, maxZ, minY, maxY, floor, label, low }
      const colliders = [];
      function addCollider(cx, cz, w, d, label = "", floor = 1, low = false) {
        const baseY = floor === 0 ? 0.0 : getFloorBaseY(floor);
        const ceilY = floor === 0 ? CEIL3_Y : (floor === 3 ? CEIL3_Y : (floor === 2 ? FLOOR2_H : FLOOR1_H));
        const maxY = low ? (baseY + 1.05) : ceilY;
        colliders.push({
          minX: cx - w / 2, maxX: cx + w / 2,
          minZ: cz - d / 2, maxZ: cz + d / 2,
          minY: baseY, maxY, floor, label, low,
          cx, cz, w, d,
        });
      }

      function addWallBox(x, yCenter, z, w, h, d, mat = wall1FMat, floor = 1, withCollider = true, label = "wall") {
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

      // Interactive interior office/clinic doors (with frosted vision glass strip & room number plaque!)
      const roomDoors = [];
      function addInteractiveRoomDoor({
        id, nameTh, nameEn, roomCode = "", hingeX, floorY, hingeZ, width = 1.10,
        closedAngle = 0, openAngle = 1.58, floor = 1, axis = "z", startOpen = false,
      }) {
        const pivot = new THREE.Group();
        pivot.position.set(hingeX, floorY, hingeZ);
        pivot.rotation.y = startOpen ? openAngle : closedAngle;

        const visualGroup = new THREE.Group();
        const outlineGroup = new THREE.Group();
        outlineGroup.visible = false;
        pivot.add(visualGroup, outlineGroup);

        const leafMat = applyLightMapMask(new THREE.MeshPhongMaterial({
          color: floor === 1 ? 0x5c6d7e : (floor === 2 ? 0x627a84 : 0x5d6e82),
          shininess: 22,
          emissive: new THREE.Color(0x3ddc84), emissiveIntensity: 0,
        }));
        const knobMat = new THREE.MeshPhongMaterial({
          color: 0xd9e1ea, specular: 0xffffff, shininess: 90,
          emissive: new THREE.Color(0xfef08a), emissiveIntensity: 0,
        });
        const outlineMat = new THREE.MeshBasicMaterial({
          color: 0x5ef2a8, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false,
        });

        const leafH = 2.18;
        const leafGeo = new THREE.BoxGeometry(width, leafH, 0.055);
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        leaf.position.set(width / 2, leafH / 2, 0);
        leaf.castShadow = true;
        leaf.receiveShadow = true;
        visualGroup.add(leaf);

        // Hospital/office vertical frosted vision glass strip
        const glassStrip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.92, 0.064), frostedGlassMat);
        glassStrip.position.set(width * 0.68, 1.48, 0);
        visualGroup.add(glassStrip);

        // Aluminum kickplate at bottom
        const kick = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, 0.24, 0.062), steelMat);
        kick.position.set(width / 2, 0.14, 0);
        visualGroup.add(kick);

        // Lever door handles on both sides
        const leverGeo = new THREE.BoxGeometry(0.12, 0.026, 0.055);
        const h1 = new THREE.Mesh(leverGeo, knobMat);
        h1.position.set(width - 0.14, 1.00, 0.048);
        visualGroup.add(h1);
        const h2 = new THREE.Mesh(leverGeo, knobMat);
        h2.position.set(width - 0.14, 1.00, -0.048);
        visualGroup.add(h2);

        const outLeaf = new THREE.Mesh(leafGeo, outlineMat);
        outLeaf.position.set(width / 2, leafH / 2, 0);
        outLeaf.scale.set(1.025, 1.015, 1.65);
        outlineGroup.add(outLeaf);

        scene.add(pivot);

        const closedEndX = hingeX + Math.cos(closedAngle) * width;
        const closedEndZ = hingeZ - Math.sin(closedAngle) * width;
        const cx = (hingeX + closedEndX) * 0.5;
        const cz = (hingeZ + closedEndZ) * 0.5;
        const colW = axis === "x" ? width + 0.06 : 0.18;
        const colD = axis === "z" ? width + 0.06 : 0.18;

        const baseY = getFloorBaseY(floor);
        const ceilY = floor === 3 ? CEIL3_Y : (floor === 2 ? FLOOR2_H : FLOOR1_H);
        const collider = {
          minX: cx - colW / 2, maxX: cx + colW / 2,
          minZ: cz - colD / 2, maxZ: cz + colD / 2,
          minY: baseY, maxY: ceilY,
          floor, label: "room_door", low: false,
          disabled: !!startOpen,
          cx, cz, w: colW, d: colD,
        };
        colliders.push(collider);

        // Optional corridor room plaque mounted above doorway
        if (roomCode) {
          const plaqueTex = makeSignTexture(roomCode, "", "#142638", "#f8fafc", floor === 2 ? "#2dd4bf" : "#38bdf8");
          const plaque = new THREE.Mesh(
            new THREE.PlaneGeometry(0.42, 0.16),
            new THREE.MeshBasicMaterial({ map: plaqueTex })
          );
          if (axis === "z") {
            const side = cx < 0 ? 1 : -1;
            plaque.position.set(cx + side * 0.10, floorY + 2.34, cz);
            plaque.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
          } else {
            plaque.position.set(cx, floorY + 2.34, cz + 0.10);
          }
          scene.add(plaque);
        }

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

      // --- 1F MAIN FLOOR ---
      const floor1Mesh = new THREE.Mesh(new THREE.PlaneGeometry(HOUSE_W, HOUSE_D), floor1Mat);
      floor1Mesh.rotation.x = -Math.PI / 2;
      floor1Mesh.receiveShadow = true;
      scene.add(floor1Mesh);

      // Helper to build concrete floor slabs with exact stairwell openings
      function addFloorSlab(x0, x1, z0, z1, botY, topY, topMat) {
        const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        const slab = new THREE.Mesh(new THREE.BoxGeometry(w, topY - botY, d), houseCeilMat);
        slab.position.set(cx, (botY + topY) / 2, cz);
        slab.receiveShadow = true;
        scene.add(slab);
        const topFloor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), topMat);
        topFloor.rotation.x = -Math.PI / 2;
        topFloor.position.set(cx, topY + 0.004, cz);
        topFloor.receiveShadow = true;
        scene.add(topFloor);
      }

      // --- 2F FLOOR SLAB (leaving exact Well 1 opening: X:-2.20..+2.45, Z:-8.00..-6.60) ---
      addFloorSlab(-4.20,  4.20, -6.60,  8.00, FLOOR1_H, FLOOR2_Y, floor2Mat); // Main 2F + Flight 2 support + cross-corridor
      addFloorSlab(-4.20, -2.20, -8.00, -6.60, FLOOR1_H, FLOOR2_Y, floor2Mat); // 2F West top landing
      addFloorSlab( 2.45,  4.20, -8.00, -6.60, FLOOR1_H, FLOOR2_Y, floor2Mat); // 2F East corner slab

      // --- 3F FLOOR SLAB (leaving exact Well 2 opening: X:-2.45..+2.20, Z:-6.60..-5.25) ---
      addFloorSlab(-4.20,  4.20, -5.25,  8.00, FLOOR2_H, FLOOR3_Y, floor3Mat); // Main 3F corridor & 6 rooms + cross-corridor
      addFloorSlab(-4.20,  4.20, -8.00, -6.60, FLOOR2_H, FLOOR3_Y, floor3Mat); // 3F Solid back walkway above Flight 1!
      addFloorSlab(-4.20, -2.45, -6.60, -5.25, FLOOR2_H, FLOOR3_Y, floor3Mat); // 3F West corner
      addFloorSlab( 2.20,  4.20, -6.60, -5.25, FLOOR2_H, FLOOR3_Y, floor3Mat); // 3F East top landing

      // --- 3F TOP CEILING ---
      const ceil3Mesh = new THREE.Mesh(new THREE.PlaneGeometry(HOUSE_W, HOUSE_D), houseCeilMat);
      ceil3Mesh.rotation.x = Math.PI / 2;
      ceil3Mesh.position.y = CEIL3_Y;
      ceil3Mesh.receiveShadow = true;
      scene.add(ceil3Mesh);

      // --- EXTERIOR WALLS (FULL 3-FLOOR HEIGHT 0..CEIL3_Y WITH REAL CUT WINDOW OPENINGS!) ---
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

      function buildWallWithOpenings(axis, fixedCoord, uMin, uMax, thickness, openings, mat = wall1FMat) {
        const uSet = new Set([uMin, uMax]);
        const ySet = new Set([0, CEIL3_Y]);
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

      // FRONT FACADE (z = +8.0): 1F Glass Storefront Lobby + 2F/3F Front Room & Corridor Windows
      buildWallWithOpenings("x", 8.0, -4.2, 4.2, 0.22, [
        { u0: -1.10, u1:  1.10, y0: 0.00, y1: 2.38, glassMat: null },            // 1F Lobby Exit Glass Door
        { u0: -3.85, u1: -1.45, y0: 0.55, y1: 2.40, glassMat: windowGlassMat },  // 1F Lobby West Glass
        { u0:  1.45, u1:  3.85, y0: 0.55, y1: 2.40, glassMat: windowGlassMat },  // 1F Lobby East Glass
        { u0: -3.70, u1: -1.60, y0: FLOOR2_Y + 0.85, y1: FLOOR2_Y + 2.35, glassMat: windowGlassMat }, // 2F Room 201
        { u0: -0.75, u1:  0.75, y0: FLOOR2_Y + 0.90, y1: FLOOR2_Y + 2.35, glassMat: windowGlassMat }, // 2F Hallway Front
        { u0:  1.60, u1:  3.70, y0: FLOOR2_Y + 0.85, y1: FLOOR2_Y + 2.35, glassMat: windowGlassMat }, // 2F Room 202
        { u0: -3.70, u1: -1.60, y0: FLOOR3_Y + 0.85, y1: FLOOR3_Y + 2.35, glassMat: windowGlassMat }, // 3F Room 301
        { u0: -0.75, u1:  0.75, y0: FLOOR3_Y + 0.90, y1: FLOOR3_Y + 2.35, glassMat: windowGlassMat }, // 3F Hallway Front
        { u0:  1.60, u1:  3.70, y0: FLOOR3_Y + 0.85, y1: FLOOR3_Y + 2.35, glassMat: windowGlassMat }, // 3F Room 302
      ], wall1FMat);

      // BACK FACADE (z = -8.0): Tall Stairwell Vent Windows across 1F–3F
      buildWallWithOpenings("x", -8.0, -4.2, 4.2, 0.22, [
        { u0: -1.20, u1:  1.20, y0: 1.50, y1: 2.55, glassMat: frostedGlassMat },
        { u0: -1.20, u1:  1.20, y0: FLOOR2_Y + 1.10, y1: FLOOR2_Y + 2.45, glassMat: frostedGlassMat },
        { u0: -1.20, u1:  1.20, y0: FLOOR3_Y + 1.10, y1: FLOOR3_Y + 2.45, glassMat: frostedGlassMat },
      ], concreteMat);

      // LEFT & RIGHT PARTY WALLS (Shophouse shared walls at x = -4.2 and x = +4.2 — solid concrete!)
      addWallBox(-4.2, CEIL3_Y * 0.5, 0.0, 0.22, CEIL3_Y, HOUSE_D, wall1FMat, 0, false);
      addWallBox( 4.2, CEIL3_Y * 0.5, 0.0, 0.22, CEIL3_Y, HOUSE_D, wall1FMat, 0, false);

      // =========================================================================
      // 1F INTERIOR PARTITIONS (Lobby + Back-Left Pharmacy/Admin + Back-Right Restroom)
      // =========================================================================
      // 1F Pharmacy/Admin Room (X: -4.2..-1.1, Z: -4.0..-0.4), doorway on East wall X=-1.1 at Z:-2.75..-1.65
      addWallBox(-2.65, 1.5, -0.40, 3.10, 3.0, 0.14, wall1FMat, 1, true, "wall"); // South wall
      addWallBox(-2.65, 1.5, -4.00, 3.10, 3.0, 0.14, wall1FMat, 1, true, "wall"); // North wall (separates stairwell cross-hall)
      addWallBox(-1.10, 1.5, -1.025, 0.14, 3.0, 1.25, wall1FMat, 1, true, "wall"); // East south jamb
      addWallBox(-1.10, 1.5, -3.375, 0.14, 3.0, 1.25, wall1FMat, 1, true, "wall"); // East north jamb
      addWallBox(-1.10, 2.59, -2.20, 0.14, 0.82, 1.10, wall1FMat, 1, false);       // Lintel
      addInteractiveRoomDoor({
        id: "pharmacy1f", nameTh: "🚪 ประตูห้องจ่ายยา / เอกสาร (1F)", nameEn: "🚪 1F Pharmacy / Admin Door",
        roomCode: "101 PHARMACY", hingeX: -1.10, floorY: 0.0, hingeZ: -1.65, width: 1.10,
        closedAngle: Math.PI / 2, openAngle: Math.PI / 2 + 1.55, floor: 1, axis: "z", startOpen: false,
      });

      // 1F Restroom (X: +1.6..+4.2, Z: -4.0..-1.2), doorway on West wall X=+1.6 at Z:-3.15..-2.05
      addWallBox(2.90, 1.5, -1.20, 2.60, 3.0, 0.14, wall1FMat, 1, true, "wall"); // South wall
      addWallBox(2.90, 1.5, -4.00, 2.60, 3.0, 0.14, wall1FMat, 1, true, "wall"); // North wall
      addWallBox(1.60, 1.5, -1.625, 0.14, 3.0, 0.85, wall1FMat, 1, true, "wall"); // West south jamb
      addWallBox(1.60, 1.5, -3.575, 0.14, 3.0, 0.85, wall1FMat, 1, true, "wall"); // West north jamb
      addWallBox(1.60, 2.59, -2.60, 0.14, 0.82, 1.10, wall1FMat, 1, false);       // Lintel
      addInteractiveRoomDoor({
        id: "restroom1f", nameTh: "🚪 ประตูห้องน้ำชั้น 1 (1F)", nameEn: "🚪 1F Restroom Door",
        roomCode: "102 WC", hingeX: 1.60, floorY: 0.0, hingeZ: -2.05, width: 1.10,
        closedAngle: Math.PI / 2, openAngle: Math.PI / 2 - 1.55, floor: 1, axis: "z", startOpen: false,
      });

      // 1F Under-stair closed utility/elevator facade (X: -4.2..-2.2, Z: -8.0..-6.60)
      addWallBox(-3.20, 1.5, -6.60, 2.00, 3.0, 0.16, concreteMat, 1, true, "wall");
      addWallBox(-2.20, 1.5, -7.30, 0.16, 3.0, 1.40, concreteMat, 1, true, "wall");

      // =========================================================================
      // 2F & 3F CORRIDOR LAYOUT (Central Hallway X:-1.1..+1.1 + 3 Rooms Left + 3 Rooms Right!)
      // =========================================================================
      function buildCorridorFloor(floorNum, floorY, wallMat, roomDefs) {
        // Cross-partition walls dividing 3 rooms on Left (X:-4.2..-1.1) and 3 rooms on Right (X:+1.1..+4.2)
        // Rooms span Z: [-4.0..0.0], [0.0..+4.0], [+4.0..+8.0]
        [-4.0, 0.0, 4.0].forEach((zSplit) => {
          addWallBox(-2.65, floorY + 1.5, zSplit, 3.10, 3.0, 0.14, wallMat, floorNum, true, "wall");
          addWallBox( 2.65, floorY + 1.5, zSplit, 3.10, 3.0, 0.14, wallMat, floorNum, true, "wall");
        });

        // Corridor walls along X = -1.1 (Left rooms) and X = +1.1 (Right rooms) with 1.10m doorway per room!
        roomDefs.forEach((rd) => {
          const wallX = rd.side === "L" ? -1.10 : 1.10;
          const doorZ0 = rd.zCenter - 0.55;
          const doorZ1 = rd.zCenter + 0.55;
          const seg1Len = doorZ0 - rd.zMin;
          const seg2Len = rd.zMax - doorZ1;
          addWallBox(wallX, floorY + 1.5, (rd.zMin + doorZ0) * 0.5, 0.14, 3.0, seg1Len, wallMat, floorNum, true, "wall");
          addWallBox(wallX, floorY + 1.5, (doorZ1 + rd.zMax) * 0.5, 0.14, 3.0, seg2Len, wallMat, floorNum, true, "wall");
          addWallBox(wallX, floorY + 2.59, rd.zCenter, 0.14, 0.82, 1.10, wallMat, floorNum, false);

          // Swings inward into each room so open doors never block the central corridor!
          const isLeft = rd.side === "L";
          addInteractiveRoomDoor({
            id: rd.id,
            nameTh: `🚪 ${rd.nameTh}`,
            nameEn: `🚪 ${rd.nameEn}`,
            roomCode: rd.code,
            hingeX: wallX,
            floorY,
            hingeZ: doorZ1,
            width: 1.10,
            closedAngle: Math.PI / 2,
            openAngle: isLeft ? (Math.PI / 2 + 1.55) : (Math.PI / 2 - 1.55),
            floor: floorNum,
            axis: "z",
            startOpen: !!rd.startOpen,
          });

          // Decorative ceiling fluorescent housing inside each room
          addDecorativeRoomFixture(isLeft ? -2.65 : 2.65, floorY + 3.0, rd.zCenter, Math.random() < 0.35);
        });
      }

      buildCorridorFloor(2, FLOOR2_Y, wall2FMat, [
        { id: "room201", side: "L", zMin:  4.0, zMax: 8.0, zCenter:  6.0, code: "201 EXAM",   nameTh: "ห้องตรวจ 201 (2F)",      nameEn: "Room 201 Exam",       startOpen: false },
        { id: "room202", side: "R", zMin:  4.0, zMax: 8.0, zCenter:  6.0, code: "202 OFFICE", nameTh: "ห้องบัญชี 202 (2F)",     nameEn: "Room 202 Office",     startOpen: true  },
        { id: "room203", side: "L", zMin:  0.0, zMax: 4.0, zCenter:  2.0, code: "203 NURSE",  nameTh: "ห้องพยาบาล 203 (2F)",    nameEn: "Room 203 Nurse",      startOpen: false },
        { id: "room204", side: "R", zMin:  0.0, zMax: 4.0, zCenter:  2.0, code: "204 MEET",   nameTh: "ห้องประชุม 204 (2F)",    nameEn: "Room 204 Meeting",    startOpen: false },
        { id: "room205", side: "L", zMin: -4.0, zMax: 0.0, zCenter: -2.0, code: "205 LAB",    nameTh: "ห้องแล็บ 205 (2F)",      nameEn: "Room 205 Lab",        startOpen: false },
        { id: "room206", side: "R", zMin: -4.0, zMax: 0.0, zCenter: -2.0, code: "206 PANTRY", nameTh: "ห้องน้ำ/แพนทรี 206 (2F)", nameEn: "Room 206 Pantry/WC",  startOpen: true  },
      ]);

      buildCorridorFloor(3, FLOOR3_Y, wall3FMat, [
        { id: "room301", side: "L", zMin:  4.0, zMax: 8.0, zCenter:  6.0, code: "301 CHIEF",  nameTh: "ห้องผู้บริหาร 301 (3F)",  nameEn: "Room 301 Director",   startOpen: false },
        { id: "room302", side: "R", zMin:  4.0, zMax: 8.0, zCenter:  6.0, code: "302 WARD A", nameTh: "ห้องพักฟื้น 302 (3F)",   nameEn: "Room 302 Ward A",     startOpen: true  },
        { id: "room303", side: "L", zMin:  0.0, zMax: 4.0, zCenter:  2.0, code: "303 IT/SEC", nameTh: "ห้องเซิร์ฟเวอร์ 303 (3F)", nameEn: "Room 303 IT/Server",  startOpen: false },
        { id: "room304", side: "R", zMin:  0.0, zMax: 4.0, zCenter:  2.0, code: "304 WARD B", nameTh: "ห้องพักฟื้น 304 (3F)",   nameEn: "Room 304 Ward B",     startOpen: false },
        { id: "room305", side: "L", zMin: -4.0, zMax: 0.0, zCenter: -2.0, code: "305 ARCHIVE",nameTh: "ห้องเก็บเอกสาร 305 (3F)", nameEn: "Room 305 Archive",    startOpen: false },
        { id: "room306", side: "R", zMin: -4.0, zMax: 0.0, zCenter: -2.0, code: "306 SUPPLY", nameTh: "ห้องคลังฉุกเฉิน 306 (3F)",nameEn: "Room 306 Supply",     startOpen: false },
      ]);

      // 2D Wall Blocker for Wall Light Switch interaction LOS checks
      let isWallBlocking2D = (() => {
        const wallBoxes = colliders.filter((b) => b.label === "wall");
        return (x0, z0, x1, z1, floor) => {
          const dx = x1 - x0, dz = z1 - z0;
          for (let i = 0; i < wallBoxes.length; i++) {
            const b = wallBoxes[i];
            if (b.floor !== 0 && b.floor !== floor) continue;
            let tmin = 0, tmax = 1;
            if (Math.abs(dx) < 1e-6) { if (x0 < b.minX || x0 > b.maxX) continue; }
            else {
              let t1 = (b.minX - x0) / dx, t2 = (b.maxX - x0) / dx;
              if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
              tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
              if (tmin > tmax) continue;
            }
            if (Math.abs(dz) < 1e-6) { if (z0 < b.minZ || z0 > b.maxZ) continue; }
            else {
              let t1 = (b.minZ - z0) / dz, t2 = (b.maxZ - z0) / dz;
              if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
              tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
              if (tmin > tmax) continue;
            }
            if (tmin <= tmax && tmax >= 0 && tmin <= 1) return true;
          }
          return false;
        };
      })();

      // =========================================================================
      // 3-FLOOR DOG-LEG STAIRCASE (Flight 1: 1F->2F, Flight 2: 2F->3F + Guardrails + Floor Signs)
      // =========================================================================
      (function buildThreeFloorStairwell() {
        const steps = 16;
        const treadMat = applyLightMapMask(new THREE.MeshPhongMaterial({ color: 0x7e8a96, specular: 0x44505c, shininess: 22 }));
        const nosingMat = new THREE.MeshLambertMaterial({ color: 0xd9a036 }); // Yellow safety stair nosing!
        const riserMat = new THREE.MeshLambertMaterial({ color: 0x56606a });
        const railMat = trimDarkMat;
        const postGeo = new THREE.BoxGeometry(0.045, 0.94, 0.045);

        function buildFlightX(xBot, xTop, yBot, yTop, z0, z1) {
          const rise = yTop - yBot;
          const stepH = rise / steps;
          const run = xTop - xBot; // signed
          const stepW = Math.abs(run) / steps;
          const dir = Math.sign(run);
          const stairD = z1 - z0;
          const stairCZ = (z0 + z1) * 0.5;

          const treadGeo = new THREE.BoxGeometry(stepW + 0.04, 0.06, stairD);
          const noseGeo  = new THREE.BoxGeometry(0.035, 0.064, stairD - 0.04);
          const riserGeo = new THREE.BoxGeometry(0.04, stepH, stairD - 0.04);

          for (let i = 0; i < steps; i++) {
            const yt = yBot + (i + 1) * stepH;
            const xc = xBot + dir * (i + 0.5) * stepW;
            const tread = new THREE.Mesh(treadGeo, treadMat);
            tread.position.set(xc, yt - 0.03, stairCZ);
            tread.castShadow = true; tread.receiveShadow = true;
            scene.add(tread);

            const nose = new THREE.Mesh(noseGeo, nosingMat);
            nose.position.set(xc - dir * (stepW * 0.5), yt - 0.028, stairCZ);
            scene.add(nose);

            const riser = new THREE.Mesh(riserGeo, riserMat);
            riser.position.set(xc - dir * (stepW * 0.5 - 0.02), yt - stepH * 0.5, stairCZ);
            scene.add(riser);
          }

          // Steel handrail along the inner (south) side of the flight
          const railLen = Math.hypot(Math.abs(run), rise);
          const railAngle = Math.atan2(rise, Math.abs(run)) * dir;
          const railZ = z1 - 0.07;
          const handrail = new THREE.Mesh(new THREE.BoxGeometry(railLen, 0.06, 0.065), railMat);
          handrail.position.set((xBot + xTop) * 0.5, (yBot + yTop) * 0.5 + 0.92, railZ);
          handrail.rotation.z = railAngle;
          scene.add(handrail);

          for (let i = 0; i <= 7; i++) {
            const t = i / 7;
            const px = THREE.MathUtils.lerp(xBot, xTop, t);
            const py = THREE.MathUtils.lerp(yBot, yTop, t);
            const post = new THREE.Mesh(postGeo, steelMat);
            post.position.set(px, py + 0.46, railZ);
            scene.add(post);
          }
        }

        // Flight 1 (1F -> 2F): X:+2.20 -> -2.20, Z:-7.95..-6.65
        buildFlightX(STAIR1_X_BOT, STAIR1_X_TOP, 0.0, FLOOR2_Y, STAIR1_Z0, STAIR1_Z1);
        // Flight 2 (2F -> 3F): X:-2.20 -> +2.20, Z:-6.55..-5.25
        buildFlightX(STAIR2_X_BOT, STAIR2_X_TOP, FLOOR2_Y, FLOOR3_Y, STAIR2_Z0, STAIR2_Z1);

        function addGuardrail(x0, z0, x1, z1, floorNum, floorY) {
          const dx = x1 - x0, dz = z1 - z0;
          const len = Math.hypot(dx, dz);
          const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
          const isX = Math.abs(dx) >= Math.abs(dz);
          const topBar = new THREE.Mesh(new THREE.BoxGeometry(isX ? len : 0.08, 0.065, isX ? 0.08 : len), railMat);
          topBar.position.set(cx, floorY + 0.96, cz);
          scene.add(topBar);
          const midBar = new THREE.Mesh(new THREE.BoxGeometry(isX ? len : 0.05, 0.045, isX ? 0.05 : len), steelMat);
          midBar.position.set(cx, floorY + 0.50, cz);
          scene.add(midBar);
          const count = Math.max(2, Math.round(len / 0.55));
          for (let i = 0; i <= count; i++) {
            const t = i / count;
            const p = new THREE.Mesh(postGeo, steelMat);
            p.position.set(THREE.MathUtils.lerp(x0, x1, t), floorY + 0.48, THREE.MathUtils.lerp(z0, z1, t));
            scene.add(p);
          }
          addCollider(cx, cz, isX ? len : 0.16, isX ? 0.16 : len, "railing", floorNum, true);
        }

        // 2F Guardrails around Well 1 + side guard of Flight 2 (guides player onto Flight 2 from West Landing)
        addGuardrail(WELL1_X0, WELL1_Z1, WELL1_X1, WELL1_Z1, 2, FLOOR2_Y);
        addGuardrail(WELL1_X1, WELL1_Z0, WELL1_X1, WELL1_Z1, 2, FLOOR2_Y);
        addGuardrail(STAIR2_X_BOT, STAIR2_Z1, STAIR2_X_TOP, STAIR2_Z1, 2, FLOOR2_Y);

        // 3F Guardrails around Well 2
        addGuardrail(WELL2_X0, WELL2_Z1, WELL2_X1, WELL2_Z1, 3, FLOOR3_Y);
        addGuardrail(WELL2_X0, WELL2_Z0, WELL2_X1, WELL2_Z0, 3, FLOOR3_Y);
        addGuardrail(WELL2_X0, WELL2_Z0, WELL2_X0, WELL2_Z1, 3, FLOOR3_Y);

        // Stairwell Floor Directory Signs ("1F LOBBY", "2F OFFICES / CLINIC", "3F WARDS / ADMIN")
        [
          { y: 1.85, z: -7.86, title: "1F", sub: "LOBBY / PHARMACY", col: "#10b981" },
          { y: FLOOR2_Y + 1.85, z: -7.86, title: "2F", sub: "ROOMS 201–206", col: "#38bdf8" },
          { y: FLOOR3_Y + 1.85, z: -7.86, title: "3F", sub: "ROOMS 301–306", col: "#f59e0b" },
        ].forEach((s) => {
          const sign = new THREE.Mesh(
            new THREE.PlaneGeometry(1.15, 0.44),
            new THREE.MeshBasicMaterial({ map: makeSignTexture(s.title, s.sub, "#102234", "#ffffff", s.col) })
          );
          sign.position.set(0.0, s.y, s.z);
          scene.add(sign);
        });

        // Decorative Out-of-Order Elevator Door facade on West stairwell wall (2F & 3F) & 1F under-stair front
        const elevFrameMat = trimDarkMat;
        const elevDoorMat = steelMat;
        const elevOutTex = makeSignTexture("OUT OF ORDER", "ลิฟต์ขัดข้อง — ใช้บันได", "#7f1d1d", "#fef2f2", "#ef4444");
        [
          { x: -3.20, y: 0.0, z: -6.51, rotY: 0 },
          { x: -4.08, y: FLOOR2_Y, z: -4.62, rotY: Math.PI / 2 },
          { x: -4.08, y: FLOOR3_Y, z: -4.62, rotY: Math.PI / 2 },
        ].forEach((e) => {
          const g = new THREE.Group();
          g.position.set(e.x, e.y, e.z);
          g.rotation.y = e.rotY;
          const frame = new THREE.Mesh(new THREE.BoxGeometry(1.36, 2.26, 0.06), elevFrameMat);
          frame.position.set(0, 1.13, 0); g.add(frame);
          const dL = new THREE.Mesh(new THREE.BoxGeometry(0.58, 2.14, 0.07), elevDoorMat);
          dL.position.set(-0.31, 1.07, 0.01); g.add(dL);
          const dR = dL.clone(); dR.position.x = 0.31; g.add(dR);
          const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.24), new THREE.MeshBasicMaterial({ map: elevOutTex }));
          sign.position.set(0, 1.48, 0.052); g.add(sign);
          scene.add(g);
        });
      })();

      // --- FRONT EXIT DOOR (Glowing Interactive Double Glass Lobby Door at z = +7.94, x = 0) ---
      const exitDoorObj = (function buildFrontExitDoor() {
        const group = new THREE.Group();
        group.position.set(0.0, 0.0, HOUSE_D / 2 - 0.06);
        const visualGroup = new THREE.Group();
        const outlineGroup = new THREE.Group();
        outlineGroup.visible = false;
        group.add(visualGroup, outlineGroup);

        const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.38), windowGlassMat);
        glassPane.position.set(0, 1.19, 0);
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

        const handleGeo = new THREE.BoxGeometry(0.045, 0.46, 0.07);
        addDoorPart(handleGeo, handleMat, -0.14, 1.15, -0.04, 1.2);
        addDoorPart(handleGeo, handleMat,  0.14, 1.15, -0.04, 1.2);

        const stileGeo = new THREE.BoxGeometry(0.07, 2.36, 0.08);
        addDoorPart(stileGeo, doorFrameMat, -1.08, 1.18, 0, 1.04);
        addDoorPart(stileGeo, doorFrameMat,  1.08, 1.18, 0, 1.04);
        addDoorPart(stileGeo, doorFrameMat,  0.00, 1.18, 0, 1.04);
        const railGeo = new THREE.BoxGeometry(2.22, 0.08, 0.08);
        addDoorPart(railGeo, doorFrameMat, 0, 2.34, 0, 1.04);
        addDoorPart(railGeo, doorFrameMat, 0, 0.06, 0, 1.04);

        // Glowing green EXIT sign above lobby door
        const exitSign = new THREE.Mesh(
          new THREE.BoxGeometry(0.56, 0.18, 0.06),
          new THREE.MeshBasicMaterial({ map: makeSignTexture("EXIT", "ทางออก", "#065f46", "#ecfdf5", "#34d399") })
        );
        exitSign.position.set(0, 2.58, -0.08);
        exitSign.rotation.y = Math.PI;
        visualGroup.add(exitSign);

        scene.add(group);
        return {
          group, outlineGroup, outlineMat, glowMats,
          centerPos: new THREE.Vector3(0.0, 1.18, HOUSE_D / 2 - 0.14),
        };
      })();

      // =========================================================================
      // 6. EXTERIOR: THAI URBAN SHOPHOUSE STREET + SKY DOME
      // =========================================================================
      const streetBackdrop = createDynamicStorefrontBackdrop();
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(68, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
        new THREE.MeshBasicMaterial({ map: streetBackdrop.tex, side: THREE.BackSide, fog: false, depthWrite: false })
      );
      skyDome.position.set(0, -2.5, 0);
      scene.add(skyDome);

      function buildExteriorUrbanStreet() {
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

        const asphaltMat = makeExtMat({ color: 0x343a44 });
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), asphaltMat);
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.06;
        extGroup.add(ground);

        // Front tiled sidewalk
        const walkMat = makeExtMat({ color: 0x8e98a4 });
        const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(40, 0.10, 4.2), walkMat);
        sidewalk.position.set(0, -0.02, 10.1);
        extGroup.add(sidewalk);

        // Neighboring shophouses across the street (z = +24..+32)
        const bldgColors = [0x9aa4ae, 0xb8afa2, 0x8fa0ad, 0xa89f96];
        for (let i = -2; i <= 2; i++) {
          const mat = makeExtMat({ color: bldgColors[(i + 4) % bldgColors.length] });
          const b = new THREE.Mesh(new THREE.BoxGeometry(8.2, 10.2, 8.0), mat);
          b.position.set(i * 8.6, 5.1, 25.5);
          extGroup.add(b);
          // Warm lit windows on opposite buildings
          for (let fl = 0; fl < 3; fl++) {
            if ((i + fl) % 2 === 0) {
              const wm = new THREE.MeshBasicMaterial({ color: 0x665533, fog: false });
              windowLitMats.push(wm);
              const w = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.3), wm);
              w.position.set(i * 8.6, 1.8 + fl * 3.2, 21.45);
              w.rotation.y = Math.PI;
              extGroup.add(w);
            }
          }
        }

        // Street lamps along the curb
        const poleMat = makeExtMat({ color: 0x3f4752 });
        [-7.5, 7.5].forEach((lx) => {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 5.8, 7), poleMat);
          pole.position.set(lx, 2.9, 12.1); extGroup.add(pole);
          const lm = new THREE.MeshBasicMaterial({ color: 0xffd699, fog: false });
          lampGlowMats.push(lm);
          const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.28), lm);
          bulb.position.set(lx, 5.85, 12.6); extGroup.add(bulb);
        });

        extGroup.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
        scene.add(extGroup);
        function update(dayAmt, twilight, nightAmt) {
          const b = 0.14 + twilight * 0.28 + dayAmt * 0.80;
          for (let i = 0; i < extMats.length; i++) extMats[i].mat.color.copy(extMats[i].base).multiplyScalar(b);
          const lampB = 0.35 + nightAmt * 0.65 + twilight * 0.35;
          for (let i = 0; i < lampGlowMats.length; i++) lampGlowMats[i].color.setRGB(1.0 * lampB, 0.84 * lampB, 0.56 * lampB);
          for (let i = 0; i < windowLitMats.length; i++) {
            const wB = 0.14 + nightAmt * 0.56 + twilight * 0.28;
            windowLitMats[i].color.setRGB(1.0 * wB, 0.80 * wB, 0.45 * wB);
          }
        }
        return { group: extGroup, update };
      }
      const exteriorStreet = buildExteriorUrbanStreet();

      // =========================================================================
      // 7. OFFICE & CLINIC FURNITURE ACROSS ALL 3 FLOORS (1F Lobby + 2F/3F 12 Rooms)
      // =========================================================================
      const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);

      function addBox(x, y, z, w, h, d, mat, parent = scene) {
        const m = new THREE.Mesh(unitBoxGeo, mat);
        m.scale.set(w, h, d);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        parent.add(m);
        return m;
      }

      function buildOfficeDesk(x, y0, z, rotY, floorNum, withMonitor = true) {
        const g = new THREE.Group();
        g.position.set(x, y0, z);
        g.rotation.y = rotY;
        addBox(0, 0.74, 0, 1.32, 0.05, 0.68, deskTopMat, g);
        addBox(-0.56, 0.36, 0, 0.06, 0.72, 0.60, cabinetMat, g);
        addBox( 0.46, 0.36, 0, 0.36, 0.72, 0.60, cabinetMat, g);
        if (withMonitor) {
          addBox(-0.08, 0.99, -0.18, 0.54, 0.34, 0.04, screenOffMat, g);
          addBox(-0.08, 0.80, -0.18, 0.10, 0.08, 0.10, trimDarkMat, g);
          addBox(-0.08, 0.775, 0.08, 0.38, 0.02, 0.14, trimDarkMat, g);
        }
        scene.add(g);
        const isRot = Math.abs(Math.sin(rotY)) > 0.7;
        addCollider(x, z, isRot ? 0.72 : 1.36, isRot ? 1.36 : 0.72, "desk", floorNum, true);
        addFurnitureShadow(x, z, isRot ? 0.7 : 1.3, isRot ? 1.3 : 0.7, 0, 0.42, y0);
      }

      function buildOfficeChair(x, y0, z, rotY = 0) {
        const g = new THREE.Group();
        g.position.set(x, y0, z);
        g.rotation.y = rotY;
        addBox(0, 0.46, 0, 0.48, 0.07, 0.46, chairDarkMat, g);
        addBox(0, 0.76, -0.20, 0.44, 0.54, 0.06, chairDarkMat, g);
        addBox(0, 0.24, 0, 0.07, 0.42, 0.07, chromeMat, g);
        addBox(0, 0.04, 0, 0.44, 0.05, 0.44, trimDarkMat, g);
        scene.add(g);
      }

      function buildHospitalBed(x, y0, z, rotY, floorNum) {
        const g = new THREE.Group();
        g.position.set(x, y0, z);
        g.rotation.y = rotY;
        // Metal frame & rails
        addBox(0, 0.44, 0, 0.96, 0.10, 2.02, chromeMat, g);
        addBox(0, 0.58, 0, 0.92, 0.18, 1.94, bedSheetMat, g);
        addBox(0, 0.61, 0.36, 0.94, 0.15, 1.05, blanketMat, g);
        addBox(0, 0.71, -0.74, 0.58, 0.11, 0.34, porcelainMat, g); // Pillow
        addBox(0, 0.72, -1.00, 0.98, 0.64, 0.05, steelMat, g);     // Headboard
        addBox(0, 0.62,  1.00, 0.98, 0.44, 0.05, steelMat, g);     // Footboard
        [-0.45, 0.45].forEach((lx) => [-0.90, 0.90].forEach((lz) => addBox(lx, 0.22, lz, 0.06, 0.44, 0.06, steelMat, g)));
        scene.add(g);
        const isRot = Math.abs(Math.sin(rotY)) > 0.7;
        addCollider(x, z, isRot ? 2.04 : 1.00, isRot ? 1.00 : 2.04, "bed", floorNum, true);
        addFurnitureShadow(x, z, isRot ? 2.0 : 1.0, isRot ? 1.0 : 2.0, 0, 0.48, y0);
      }

      function buildFilingCabinet(x, y0, z, w, h, d, floorNum, mat = cabinetMat) {
        addBox(x, y0 + h * 0.5, z, w, h, d, mat);
        addCollider(x, z, w + 0.04, d + 0.04, "cabinet", floorNum, h < 1.15);
        addFurnitureShadow(x, z, w, d, 0, 0.40, y0);
      }

      function buildMedicalTrolley(x, y0, z, floorNum) {
        const g = new THREE.Group();
        g.position.set(x, y0, z);
        addBox(0, 0.84, 0, 0.68, 0.04, 0.46, chromeMat, g);
        addBox(0, 0.44, 0, 0.66, 0.04, 0.44, chromeMat, g);
        [-0.31, 0.31].forEach((lx) => [-0.20, 0.20].forEach((lz) => addBox(lx, 0.44, lz, 0.035, 0.88, 0.035, steelMat, g)));
        scene.add(g);
        addCollider(x, z, 0.72, 0.50, "trolley", floorNum, true);
      }

      // --- 1F LOBBY FURNITURE ---
      (function build1FLobby() {
        // West Reception Desk (L-shaped counter at X:-3.8..-1.7, Z:+1.2..+4.6)
        addBox(-1.95, 0.54, 2.90, 0.58, 1.08, 3.20, receptionMat);
        addBox(-1.95, 1.10, 2.90, 0.66, 0.05, 3.28, deskTopMat);
        addCollider(-1.95, 2.90, 0.68, 3.28, "reception", 1, true);
        addBox(-2.95, 0.54, 4.35, 1.55, 1.08, 0.56, receptionMat);
        addBox(-2.95, 1.10, 4.35, 1.62, 0.05, 0.62, deskTopMat);
        addCollider(-2.95, 4.35, 1.62, 0.64, "reception", 1, true);
        // Reception monitors
        addBox(-2.02, 1.32, 2.25, 0.05, 0.34, 0.52, screenOffMat);
        addBox(-2.02, 1.32, 3.45, 0.05, 0.34, 0.52, screenOffMat);
        buildOfficeChair(-3.05, 0.0, 2.85, Math.PI / 2);

        // Clinic / Office Directory Sign behind Reception on West wall
        const dirSign = new THREE.Mesh(
          new THREE.PlaneGeometry(2.40, 0.90),
          new THREE.MeshBasicMaterial({ map: makeSignTexture("MED-CORP CLINIC & OFFICE", "1F LOBBY · 2F CLINIC · 3F WARDS", "#0e293d", "#f0f9ff", "#2dd4bf") })
        );
        dirSign.position.set(-4.07, 1.95, 2.90);
        dirSign.rotation.y = Math.PI / 2;
        scene.add(dirSign);

        // East Waiting Lounge: 2 rows of linked clinic chairs + magazine table + water dispenser
        [2.35, 4.45].forEach((wz) => {
          addBox(3.45, 0.42, wz, 0.56, 0.08, 1.65, chairBlueMat);
          addBox(3.68, 0.72, wz, 0.08, 0.56, 1.65, chairBlueMat);
          addBox(3.45, 0.20, wz - 0.68, 0.44, 0.40, 0.06, chromeMat);
          addBox(3.45, 0.20, wz + 0.68, 0.44, 0.40, 0.06, chromeMat);
          addCollider(3.48, wz, 0.62, 1.70, "waiting_bench", 1, true);
        });
        // Magazine Coffee Table in Waiting Area
        addBox(2.25, 0.42, 3.40, 0.72, 0.05, 1.15, woodMedMat);
        addBox(2.25, 0.21, 3.40, 0.56, 0.40, 0.95, trimDarkMat);
        addCollider(2.25, 3.40, 0.76, 1.18, "coffee_table", 1, true);
        // Water Dispenser near waiting corner
        addBox(3.72, 0.52, 0.65, 0.42, 1.04, 0.42, porcelainMat);
        addBox(3.72, 1.24, 0.65, 0.30, 0.42, 0.30, windowGlassMat);
        addCollider(3.72, 0.65, 0.46, 0.46, "water_cooler", 1, false);

        // 1F Pharmacy / Admin Room (X:-4.2..-1.1, Z:-4.0..-0.4)
        buildFilingCabinet(-3.82, 0.0, -2.20, 0.52, 1.85, 2.60, 1, cabinetMat); // Medicine/records shelf
        buildOfficeDesk(-2.45, 0.0, -3.45, 0, 1, true);
        // 1F Restroom (X:+1.6..+4.2, Z:-4.0..-1.2)
        addBox(3.78, 0.84, -2.60, 0.56, 0.08, 1.45, porcelainMat); // Sink vanity
        addCollider(3.78, -2.60, 0.60, 1.50, "vanity", 1, true);
        addBox(2.65, 0.42, -3.55, 0.44, 0.44, 0.62, porcelainMat); // Toilet
        addCollider(2.65, -3.55, 0.50, 0.68, "toilet", 1, true);
      })();

      // --- 2F ROOMS FURNITURE (Rooms 201–206) ---
      (function build2FRooms() {
        const y0 = FLOOR2_Y;
        // 201 Front-Left: Examination Room
        buildHospitalBed(-3.45, y0, 6.20, 0, 2);
        buildOfficeDesk(-2.35, y0, 4.55, 0, 2, true);
        buildOfficeChair(-2.35, y0, 5.20, Math.PI);
        // 202 Front-Right: Accounting Office
        buildOfficeDesk(3.35, y0, 6.85, -Math.PI / 2, 2, true);
        buildOfficeDesk(3.35, y0, 4.95, -Math.PI / 2, 2, true);
        buildOfficeChair(2.55, y0, 6.85, Math.PI / 2);
        buildFilingCabinet(1.65, y0, 7.62, 0.90, 1.35, 0.50, 2);
        // 203 Mid-Left: Nurse / Treatment Room
        buildMedicalTrolley(-2.55, y0, 2.35, 2);
        buildFilingCabinet(-3.82, y0, 2.00, 0.52, 1.80, 2.40, 2, porcelainMat);
        buildOfficeDesk(-2.40, y0, 0.55, 0, 2, false);
        // 204 Mid-Right: Conference Room (Long table + chairs)
        addBox(2.75, y0 + 0.74, 2.00, 1.10, 0.06, 2.45, woodMedMat);
        addBox(2.75, y0 + 0.37, 2.00, 0.55, 0.70, 1.80, trimDarkMat);
        addCollider(2.75, 2.00, 1.15, 2.50, "conf_table", 2, true);
        buildOfficeChair(1.95, y0, 1.40, Math.PI / 2);
        buildOfficeChair(1.95, y0, 2.60, Math.PI / 2);
        buildOfficeChair(3.55, y0, 2.00, -Math.PI / 2);
        // 205 Back-Left: Lab / Storage Room
        addBox(-3.65, y0 + 0.86, -2.00, 0.76, 0.06, 3.10, deskTopMat);
        addBox(-3.65, y0 + 0.43, -2.00, 0.68, 0.82, 2.95, cabinetMat);
        addCollider(-3.65, -2.00, 0.80, 3.15, "lab_bench", 2, true);
        buildFilingCabinet(-2.25, y0, -3.62, 1.40, 1.65, 0.50, 2);
        // 206 Back-Right: Pantry & Restroom
        addBox(3.68, y0 + 0.86, -1.80, 0.68, 0.06, 2.20, deskTopMat);
        addBox(3.68, y0 + 0.43, -1.80, 0.62, 0.82, 2.10, woodLightMat);
        addCollider(3.68, -1.80, 0.72, 2.25, "pantry", 2, true);
        buildFilingCabinet(3.65, y0, -3.45, 0.70, 1.72, 0.68, 2, porcelainMat); // Fridge
      })();

      // --- 3F ROOMS FURNITURE (Rooms 301–306) ---
      (function build3FRooms() {
        const y0 = FLOOR3_Y;
        // 301 Front-Left: Director / Chief Office
        buildOfficeDesk(-2.75, y0, 6.25, 0, 3, true);
        buildOfficeChair(-2.75, y0, 6.95, Math.PI);
        buildFilingCabinet(-3.82, y0, 5.30, 0.50, 1.90, 1.85, 3, woodDarkMat);
        // 302 Front-Right: Patient Recovery Ward A
        buildHospitalBed(3.35, y0, 6.55, 0, 3);
        buildFilingCabinet(2.25, y0, 7.50, 0.55, 0.66, 0.48, 3, porcelainMat); // Bedside nightstand
        buildMedicalTrolley(2.35, y0, 4.65, 3);
        // 303 Mid-Left: Server / IT & Security Room
        [-3.72].forEach((rx) => {
          [1.05, 2.05, 3.05].forEach((rz) => {
            buildFilingCabinet(rx, y0, rz, 0.68, 2.05, 0.72, 3, trimDarkMat);
            // Blinking status LEDs on server rack front
            const led = new THREE.Mesh(
              new THREE.BoxGeometry(0.03, 0.16, 0.08),
              new THREE.MeshBasicMaterial({ color: rz > 2.5 ? 0xef4444 : 0x22c55e })
            );
            led.position.set(rx + 0.35, y0 + 1.55, rz);
            scene.add(led);
          });
        });
        buildOfficeDesk(-2.35, y0, 0.55, 0, 3, true);
        // 304 Mid-Right: Patient Recovery Ward B
        buildHospitalBed(3.35, y0, 2.20, 0, 3);
        buildMedicalTrolley(2.35, y0, 0.65, 3);
        // 305 Back-Left: Archive / Records Room
        buildFilingCabinet(-3.75, y0, -2.00, 0.56, 1.95, 2.90, 3, cabinetMat);
        buildOfficeDesk(-2.25, y0, -3.45, 0, 3, false);
        // 306 Back-Right: Emergency Supply / Linen Storage
        buildFilingCabinet(3.75, y0, -2.00, 0.58, 1.95, 2.90, 3, steelMat);
        addBox(2.45, y0 + 0.45, -3.45, 1.15, 0.90, 0.60, woodMedMat);
        addCollider(2.45, -3.45, 1.20, 0.64, "supply_crate", 3, true);
      })();

      // =========================================================================
      // 9. ABANDONED OFFICE / CLINIC DEBRIS (Archive Boxes across 1F–3F)
      // =========================================================================
      const cardboardMat = new THREE.MeshLambertMaterial({ map: makeCardboardTexture() });
      [
        [-3.55, 0.0,       7.25, 0.46, 0.36, 0.42,  0.18, 1],
        [ 3.55, 0.0,      -4.75, 0.48, 0.38, 0.44, -0.22, 1],
        [-0.78, FLOOR2_Y,  7.40, 0.42, 0.34, 0.40,  0.12, 2],
        [ 3.60, FLOOR2_Y, -4.70, 0.46, 0.36, 0.42, -0.15, 2],
        [-3.55, FLOOR3_Y, -4.65, 0.48, 0.38, 0.44,  0.24, 3],
        [ 0.78, FLOOR3_Y,  7.42, 0.42, 0.34, 0.40, -0.18, 3],
      ].forEach(([bx, by, bz, bw, bh, bd, ry, fl]) => {
        const box = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), cardboardMat);
        box.position.set(bx, by + bh / 2, bz);
        box.rotation.y = ry;
        box.castShadow = true; box.receiveShadow = true;
        scene.add(box);
        addCollider(bx, bz, bw, bd, "box", fl, true);
      });

      // =========================================================================
      // 10. LOOTABLE SUPPLIES (Grounded Across 1F Lobby, 2F & 3F Rooms!)
      // =========================================================================
      const lootSpecs = [
        // 1F Lobby & Back Rooms
        { id: "water",    name: "น้ำดื่มแพ็ค (Bottled Water)",     nameTh: "น้ำดื่มแพ็ค",       nameEn: "Bottled Water",  loc: "เคาน์เตอร์ต้อนรับ (1F)",      locTh: "เคาน์เตอร์ต้อนรับ (1F)",      locEn: "1F Reception Desk",    pos: [-1.95, 1.13,  2.85], rotY:  0.20, color: 0x38bdf8, shape: "bottle", support: "none" },
        { id: "snacks",   name: "ขนมอบกรอบ (Snack Pack)",           nameTh: "ขนมอบกรอบ",         nameEn: "Snack Pack",     loc: "โต๊ะกลางโถงรอตรวจ (1F)",     locTh: "โต๊ะกลางโถงรอตรวจ (1F)",     locEn: "1F Waiting Table",     pos: [ 2.25, 0.45,  3.35], rotY: -0.25, color: 0xf59e0b, shape: "pack",   support: "none" },
        { id: "medkit",   name: "ชุดปฐมพยาบาล (Medkit)",            nameTh: "ชุดปฐมพยาบาล",      nameEn: "First-Aid Kit",  loc: "ห้องจ่ายยา 101 (1F)",         locTh: "ห้องจ่ายยา 101 (1F)",         locEn: "1F Pharmacy Desk",     pos: [-2.45, 0.77, -3.40], rotY:  0.30, color: 0xef4444, shape: "box",    support: "none" },
        { id: "bandages", name: "ผ้าพันแผล (Bandages)",             nameTh: "ผ้าพันแผล",         nameEn: "Bandages",       loc: "เคาน์เตอร์ห้องน้ำ 102 (1F)",   locTh: "เคาน์เตอร์ห้องน้ำ 102 (1F)",   locEn: "1F Restroom Vanity",   pos: [ 3.72, 0.89, -2.55], rotY: -0.20, color: 0xe2e8f0, shape: "box",    support: "none" },
        // 2F Clinic & Office Rooms
        { id: "medkit2",  name: "ชุดปฐมพยาบาล (Medkit)",            nameTh: "ชุดปฐมพยาบาล",      nameEn: "First-Aid Kit",  loc: "โต๊ะหมอ ห้องตรวจ 201 (2F)",   locTh: "โต๊ะหมอ ห้องตรวจ 201 (2F)",   locEn: "2F Room 201 Desk",     pos: [-2.35, FLOOR2_Y + 0.77, 4.55], rotY: 0.15, color: 0xef4444, shape: "box",    support: "none" },
        { id: "battery",  name: "ถ่านไฟฉาย AA (Batteries)",         nameTh: "ถ่านไฟฉาย AA",      nameEn: "AA Batteries",   loc: "โต๊ะบัญชี ห้อง 202 (2F)",     locTh: "โต๊ะบัญชี ห้อง 202 (2F)",     locEn: "2F Room 202 Desk",     pos: [ 3.35, FLOOR2_Y + 0.77, 4.95], rotY: -0.35, color: 0xfacc15, shape: "pack",   support: "none" },
        { id: "bandages2",name: "ผ้าพันแผล (Bandages)",             nameTh: "ผ้าพันแผล",         nameEn: "Bandages",       loc: "รถเข็นพยาบาล ห้อง 203 (2F)", locTh: "รถเข็นพยาบาล ห้อง 203 (2F)", locEn: "2F Room 203 Trolley",  pos: [-2.55, FLOOR2_Y + 0.87, 2.35], rotY: 0.40, color: 0xe2e8f0, shape: "box",    support: "none" },
        { id: "energy",   name: "เครื่องดื่มชูกำลัง (Energy Drink)", nameTh: "เครื่องดื่มชูกำลัง", nameEn: "Energy Drink",   loc: "โต๊ะประชุม ห้อง 204 (2F)",    locTh: "โต๊ะประชุม ห้อง 204 (2F)",    locEn: "2F Room 204 Table",    pos: [ 2.75, FLOOR2_Y + 0.78, 2.00], rotY: 0.22, color: 0x22c55e, shape: "bottle", support: "none" },
        { id: "canned",   name: "ปลากระป๋อง (Canned Food)",         nameTh: "ปลากระป๋อง",        nameEn: "Canned Food",    loc: "เคาน์เตอร์แพนทรี 206 (2F)",   locTh: "เคาน์เตอร์แพนทรี 206 (2F)",   locEn: "2F Room 206 Pantry",   pos: [ 3.65, FLOOR2_Y + 0.90, -1.75], rotY: -0.30, color: 0xfb7185, shape: "can",    support: "none" },
        // 3F Director, Wards, IT & Emergency Supply
        { id: "radio",    name: "วิทยุสื่อสาร (Walkie-Talkie)",     nameTh: "วิทยุสื่อสาร",      nameEn: "Walkie-Talkie",  loc: "โต๊ะผู้บริหาร ห้อง 301 (3F)",  locTh: "โต๊ะผู้บริหาร ห้อง 301 (3F)",  locEn: "3F Room 301 Desk",     pos: [-2.75, FLOOR3_Y + 0.77, 6.25], rotY: 0.35, color: 0x3ddc84, shape: "pack",   support: "none" },
        { id: "ammo",     name: "กล่องเสบียงฉุกเฉิน (Supply Case)",  nameTh: "กล่องเสบียงฉุกเฉิน", nameEn: "Supply Case",    loc: "ห้องคลังฉุกเฉิน 306 (3F)",    locTh: "ห้องคลังฉุกเฉิน 306 (3F)",    locEn: "3F Room 306 Supply",   pos: [ 2.45, FLOOR3_Y + 0.91, -3.45], rotY: -0.25, color: 0xa78bfa, shape: "box",    support: "none" },
        { id: "noodles",  name: "บะหมี่ถ้วย (Cup Noodles)",         nameTh: "บะหมี่ถ้วย",        nameEn: "Cup Noodles",    loc: "โต๊ะเซิร์ฟเวอร์ ห้อง 303 (3F)", locTh: "โต๊ะเซิร์ฟเวอร์ ห้อง 303 (3F)", locEn: "3F Room 303 IT Desk",  pos: [-2.35, FLOOR3_Y + 0.77, 0.55], rotY: 0.18, color: 0xf97316, shape: "cup",    support: "none" },
      ];


      // Fixed Zombie Spawn Points across all 3 Floors (N = 12 spots; average n = 4)
      const ZOMBIE_AVG_COUNT = 4;
      const ZOMBIE_SPAWN_POINTS = [
        // 1F (3 spots)
        { x:  0.40, y: 0.0,      z:  0.80, axis: "z", range: 1.4, variant: 0, label: "1F Lobby Center" },
        { x:  0.20, y: 0.0,      z: -3.10, axis: "x", range: 0.8, variant: 1, label: "1F Back Corridor" },
        { x: -2.50, y: 0.0,      z: -1.85, axis: "z", range: 0.8, variant: 2, label: "1F Pharmacy 101" },
        // 2F (5 spots)
        { x:  0.00, y: FLOOR2_Y, z:  3.60, axis: "z", range: 2.2, variant: 1, label: "2F Central Hallway" },
        { x: -2.10, y: FLOOR2_Y, z:  6.40, axis: "z", range: 0.8, variant: 0, label: "2F Room 201 Exam" },
        { x:  2.15, y: FLOOR2_Y, z:  5.85, axis: "z", range: 1.0, variant: 2, label: "2F Room 202 Office" },
        { x:  2.20, y: FLOOR2_Y, z:  0.55, axis: "x", range: 0.7, variant: 1, label: "2F Room 204 Meeting" },
        { x: -2.35, y: FLOOR2_Y, z: -1.85, axis: "z", range: 0.9, variant: 0, label: "2F Room 205 Lab" },
        // 3F (4 spots)
        { x:  0.00, y: FLOOR3_Y, z:  2.20, axis: "z", range: 2.4, variant: 2, label: "3F Central Hallway" },
        { x:  2.10, y: FLOOR3_Y, z:  5.80, axis: "z", range: 0.9, variant: 0, label: "3F Room 302 Ward A" },
        { x: -2.30, y: FLOOR3_Y, z:  2.35, axis: "z", range: 0.9, variant: 1, label: "3F Room 303 IT" },
        { x: -2.45, y: FLOOR3_Y, z: -1.80, axis: "z", range: 0.9, variant: 2, label: "3F Room 305 Archive" },
      ];

      // 3D ray-vs-AABB + 2F floor slab Line-of-Sight check
      function hasLineOfSight(x0, z0, x1, z1, y0 = 1.35, y1 = 1.35) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const dz = z1 - z0;

        // Check if ray crosses 1F/2F slab (y=3.1) or 2F/3F slab (y=6.3) outside their stairwell openings
        if ((y0 < FLOOR1_H && y1 > FLOOR2_Y) || (y1 < FLOOR1_H && y0 > FLOOR2_Y)) {
          const tSlab = (3.1 - y0) / (dy || 1e-6);
          if (tSlab >= 0 && tSlab <= 1) {
            if (!isInWell1(x0 + dx * tSlab, z0 + dz * tSlab)) return false;
          }
        }
        if ((y0 < FLOOR2_H && y1 > FLOOR3_Y) || (y1 < FLOOR2_H && y0 > FLOOR3_Y)) {
          const tSlab = (6.3 - y0) / (dy || 1e-6);
          if (tSlab >= 0 && tSlab <= 1) {
            if (!isInWell2(x0 + dx * tSlab, z0 + dz * tSlab)) return false;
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
        if (isInAnyStairWell(x, z)) return false;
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

      // Floor-aware 3D collision resolver for both player and zombies (with smooth stairs!)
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
          if (hitsFloorSlab(sx, sy, sz)) return { x: sx, y: sy, z: sz };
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
        const s1CZ = (STAIR1_Z0 + STAIR1_Z1) * 0.5;
        const s2CZ = (STAIR2_Z0 + STAIR2_Z1) * 0.5;
        if (zFloor === 1) {
          // Need to go UP Flight 1 (East->West)
          if (zz <= STAIR1_Z1 + 0.15 && zx <= STAIR1_X_BOT + 0.65) return { x: STAIR1_X_TOP - 0.85, z: s1CZ };
          if (zx >= STAIR1_X_BOT + 0.25 && zz <= -4.2) return { x: STAIR1_X_BOT + 0.45, z: s1CZ };
          return { x: STAIR1_X_BOT + 0.75, z: -4.60 };
        } else if (zFloor === 2) {
          if (tFloor === 3) {
            // Need to go UP Flight 2 (West->East)
            if (zz >= STAIR2_Z0 - 0.15 && zz <= STAIR2_Z1 + 0.15 && zx >= STAIR2_X_BOT - 0.65) return { x: STAIR2_X_TOP + 0.85, z: s2CZ };
            if (zx <= STAIR2_X_BOT - 0.25 && zz <= -4.2) return { x: STAIR2_X_BOT - 0.45, z: s2CZ };
            return { x: STAIR2_X_BOT - 0.75, z: -4.60 };
          } else {
            // Need to go DOWN Flight 1 (West->East)
            if (zz <= STAIR1_Z1 + 0.15 && zx >= STAIR1_X_TOP - 0.65) return { x: STAIR1_X_BOT + 0.85, z: s1CZ };
            if (zx <= STAIR1_X_TOP - 0.25 && zz <= -4.2) return { x: STAIR1_X_TOP - 0.45, z: s1CZ };
            return { x: STAIR1_X_TOP - 0.75, z: -4.60 };
          }
        } else {
          // On 3F -> need to go DOWN Flight 2 (East->West)
          if (zz >= STAIR2_Z0 - 0.15 && zz <= STAIR2_Z1 + 0.15 && zx <= STAIR2_X_TOP + 0.65) return { x: STAIR2_X_BOT - 0.85, z: s2CZ };
          if (zx >= STAIR2_X_TOP + 0.25 && zz <= -4.2) return { x: STAIR2_X_TOP + 0.45, z: s2CZ };
          return { x: STAIR2_X_TOP + 0.75, z: -4.60 };
        }
      }

  const lootSlots = lootSpecs;

  const tmpColorA = new THREE.Color();
  const tmpColorB = new THREE.Color();
  const colNightWin = new THREE.Color(0x526b90);
  const colDawnWin  = new THREE.Color(0xffb57a);
  const colDuskWin  = new THREE.Color(0xff9452);
  const colDayWin   = new THREE.Color(0xfffaf0);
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
    windowLight3F.color.copy(tmpColorB);
    windowLight3F.intensity = windowLight2FBaseIntensity;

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
    rCtx.fillStyle = curFloor === 3
      ? "rgba(245, 158, 11, 0.12)"
      : (curFloor === 2 ? "rgba(56, 189, 248, 0.13)" : "rgba(61, 220, 132, 0.12)");
    rCtx.strokeStyle = "rgba(220, 235, 250, 0.55)";
    rCtx.lineWidth = 1.6;
    rCtx.fillRect((-HOUSE_W / 2) * scale, (-HOUSE_D / 2) * scale, HOUSE_W * scale, HOUSE_D * scale);
    rCtx.strokeRect((-HOUSE_W / 2) * scale, (-HOUSE_D / 2) * scale, HOUSE_W * scale, HOUSE_D * scale);

    if (curFloor <= 2) {
      rCtx.fillStyle = "rgba(250, 204, 21, 0.22)";
      rCtx.fillRect(STAIR1_X_TOP * scale, STAIR1_Z0 * scale, (STAIR1_X_BOT - STAIR1_X_TOP) * scale, (STAIR1_Z1 - STAIR1_Z0) * scale);
      rCtx.strokeStyle = "rgba(250, 204, 21, 0.50)";
      rCtx.lineWidth = 1;
      for (let sx = STAIR1_X_TOP + 0.45; sx < STAIR1_X_BOT; sx += 0.55) {
        rCtx.beginPath();
        rCtx.moveTo(sx * scale, STAIR1_Z0 * scale);
        rCtx.lineTo(sx * scale, STAIR1_Z1 * scale);
        rCtx.stroke();
      }
    }
    if (curFloor >= 2) {
      rCtx.fillStyle = "rgba(56, 189, 248, 0.22)";
      rCtx.fillRect(STAIR2_X_BOT * scale, STAIR2_Z0 * scale, (STAIR2_X_TOP - STAIR2_X_BOT) * scale, (STAIR2_Z1 - STAIR2_Z0) * scale);
      rCtx.strokeStyle = "rgba(56, 189, 248, 0.55)";
      rCtx.lineWidth = 1;
      for (let sx = STAIR2_X_BOT + 0.45; sx < STAIR2_X_TOP; sx += 0.55) {
        rCtx.beginPath();
        rCtx.moveTo(sx * scale, STAIR2_Z0 * scale);
        rCtx.lineTo(sx * scale, STAIR2_Z1 * scale);
        rCtx.stroke();
      }
    }

    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (b.disabled) continue;
      if (b.floor !== 0 && b.floor !== curFloor) continue;
      if (b.label === "room_door") rCtx.fillStyle = "rgba(245, 158, 11, 0.88)";
      else rCtx.fillStyle = b.low ? "rgba(190, 210, 230, 0.24)" : "rgba(220, 232, 245, 0.62)";
      rCtx.fillRect(b.minX * scale, b.minZ * scale, (b.maxX - b.minX) * scale, (b.maxZ - b.minZ) * scale);
    }

    if (curFloor === 1) {
      rCtx.fillStyle = "#3ddc84";
      rCtx.fillRect(-1.1 * scale, (HOUSE_D / 2 - 0.18) * scale, 2.2 * scale, 3);
    }
  }

  return {
    id: "office",
    sceneLabelTh: "ฉากอาคารสำนักงาน / คลินิก 3 ชั้น",
    sceneLabelEn: "3-Story Office / Clinic Scene",
    exitHintTh: "เก็บของแล้วออกทางประตูล็อบบี้ชั้น 1",
    width: HOUSE_W,
    depth: HOUSE_D,
    height: CEIL3_Y,
    floor1H: FLOOR1_H,
    floor2Y: FLOOR2_Y,
    floor2H: FLOOR2_H,
    floor3Y: FLOOR3_Y,
    hasSecondFloor: true,
    hasThirdFloor: true,
    radarScale: 6.8,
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
    isInStairWell: isInAnyStairWell,
    hitsFloorSlab,
    isOnStair: (x, z) => (
      (x >= STAIR1_X_TOP && x <= STAIR1_X_BOT && z >= STAIR1_Z0 && z <= STAIR1_Z1) ||
      (x >= STAIR2_X_BOT && x <= STAIR2_X_TOP && z >= STAIR2_Z0 && z <= STAIR2_Z1)
    ),
    getStairRampY: (z, x = 0, currentY = 0) => getGroundY(x, z, currentY),
    resolveEntityCollisions,
    hasLineOfSight,
    isWallBlocking2D: (x0, z0, x1, z1, floor) => isWallBlocking2D(x0, z0, x1, z1, floor),
    isSpotClear,
    checkMeleeWallHit,
    getMultiFloorSteerTarget,
    setLightCircuitState,
    randomizeCeilingLights,
    getActiveLights: () => [windowLight, windowLight2F, windowLight3F, ...houseLightList],
    getPrimaryWindowLight: () => windowLight,
    applyTimeOfDay,
    drawMinimapScene,
    i18nOverrides: {
      th: {
        btnStart: "เริ่มสำรวจอาคาร 3 ชั้น",
        hudObjDesc: "เก็บเสบียงฉุกเฉินในอาคารสำนักงาน / คลินิก 3 ชั้น",
        missionName: "ปฏิบัติการ: อาคารสำนักงาน / คลินิก 3 ชั้น",
        missionLocation: "📍 อาคารพาณิชย์ 2 คูหา 3 ชั้น (โถงล็อบบี้ + 14 ห้องตรวจ/สำนักงาน)",
        journalDiary: "“เสบียงและเวชภัณฑ์ในที่หลบภัยใกล้หมดแล้ว คืนนี้ฉันต้องแอบเข้ามาค้นหาของภายในอาคารสำนักงาน/คลินิก 3 ชั้นแห่งนี้ ทั้งชั้นล็อบบี้ ห้องตรวจชั้น 2 และห้องผู้บริหารชั้น 3 เงียบผิดปกติและมีเงาผู้ติดเชื้ออยู่ตามโถงทางเดิน ระวังแสงไฟฉายและเสียงฝีเท้าให้ดี รีบเก็บเสบียงแล้วหนีออกทางประตูล็อบบี้ชั้น 1”",
        journalObjText: "สำรวจทั้ง 3 ชั้น เก็บเสบียงและเวชภัณฑ์ฉุกเฉินแล้วหลบหนีออกทางประตูล็อบบี้ชั้น 1",
        doorInteractName: "🚪 ประตูล็อบบี้ชั้น 1 (ทางออก)",
        exitModalBadge: "🚪 ประตูทางออกอาคาร",
        exitModalTitle: "ยืนยันการออกจากอาคาร?",
        btnConfirmExit: "🚪 หลบหนีออกจากอาคาร",
        debugLightsTitle: "💡 ทดสอบระบบแสงในอาคาร 3 ชั้น",
        btnDebugLights: "สุ่มไฟในอาคารที่ยังติดอยู่ใหม่ 🎲",
      },
      en: {
        btnStart: "Start 3-Story Raid",
        hudObjDesc: "Scavenge emergency supplies across all 3 floors of the clinic/office",
        missionName: "Operation: 3-Story Office / Clinic",
        missionLocation: "📍 3-Story Commercial Clinic Building (Lobby + 14 Rooms)",
        journalDiary: "“Our shelter is running low on medicine and emergency supplies. Tonight I slipped into this 3-story office and clinic building. Every floor is eerily quiet, with infected silhouettes lingering down the corridors. Keep your flashlight and noise low—grab what you can and escape through the 1F lobby door.”",
        journalObjText: "Explore all 3 floors, scavenge medical & emergency supplies, and escape via the 1F lobby exit.",
        doorInteractName: "🚪 1F Lobby Exit Door",
        exitModalBadge: "🚪 BUILDING EXIT",
        exitModalTitle: "Leave the Building?",
        btnConfirmExit: "🚪 Escape Building",
        debugLightsTitle: "💡 3-Story Building Lights Debug",
        btnDebugLights: "Randomize Working Lights 🎲",
      },
    },
  };
}
