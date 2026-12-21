// =========================================================================
// Abandoned Thai Convenience Store Scene Builder (1F Shelves, Coolers, Counter)
// =========================================================================

export function createStoreScene(ctx) {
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
    makeShelfProductsTexture,
    makeCoolerDoorTexture,
    makeCardboardTexture,
    createDynamicStorefrontBackdrop,
  } = textures;

  function addFurnitureShadow(x, z, w, d, rotY = 0, strength = 0.56, castDir = true) {
    const mat = new THREE.MeshBasicMaterial({
      map: softShadowTex,
      transparent: true,
      opacity: strength,
      depthWrite: false,
    });
    const m = new THREE.Mesh(shadowPlaneGeo, mat);
    m.position.set(x, 0.013, z);
    m.rotation.y = rotY;
    m.scale.set(w + 0.44, 1, d + 0.44);
    furnitureShadowGroup.add(m);
    if (castDir) {
      furnitureDirShadows.push({ mesh: m, mat, baseX: x, baseZ: z, baseW: w + 0.44, baseStrength: strength });
    }
  }

      const STORE_W = 14;   // X: -7 to +7
      const STORE_D = 18;   // Z: -9 (back coolers) to +9 (front wall)
      const STORE_H = 3.5;

      let gameWon = false;
      const PLAYER_SPAWN = { x: -6.05, y: 1.62, z: 4.5, yaw: -1.35, pitch: -0.04 };

      // 4. ATMOSPHERIC LIGHTING + RANDOM CEILING LIGHTS + TIME-OF-DAY WINDOW LIGHT
      // =========================================================================
      const hemiLight = new THREE.HemisphereLight(0x5b7294, 0x261f18, 0.28);
      scene.add(hemiLight);

      // Dynamic outdoor light spilling through the left storefront glass windows
      const windowLight = new THREE.PointLight(0xe08e54, 0.92, 16, 1.35);
      windowLight.position.set(-5.3, 2.2, 1.5);
      scene.add(windowLight);

      // Crisp cool-white glow from back beverage coolers (contrasting warm dusk window!)
      const coolerLight = new THREE.PointLight(0xa4e2ff, 0.78, 13, 1.55);
      coolerLight.position.set(1.2, 2.0, -7.2);
      scene.add(coolerLight);

      // Ceiling fluorescent fixtures: randomly pick 2 working lights (1 steady + 1 flickering)
      // for authentic partial-power mood while keeping total light count low (60 FPS on mobile!)
      const fixtureHousingMat = new THREE.MeshLambertMaterial({ color: 0x3a424a });
      const fixtureDeadMat = new THREE.MeshLambertMaterial({ color: 0x22282e });
      const fixtureSteadyTubeMat = new THREE.MeshBasicMaterial({ color: 0xd9f3ff });
      const flickerTubeMat = new THREE.MeshBasicMaterial({ color: 0x99cfe0 });

      const fixtureCoords = [
        [-3.2, 3.38,  4.2],
        [ 2.5, 3.38,  4.2],
        [-3.2, 3.38, -0.8],
        [ 2.5, 3.38, -0.8],
        [-3.2, 3.38, -5.6],
        [ 2.5, 3.38, -5.6],
      ];

      const housingGeo = new THREE.BoxGeometry(0.32, 0.08, 1.65);
      const tubeGeo = new THREE.BoxGeometry(0.18, 0.04, 1.55);

      const ceilingFixtures = fixtureCoords.map(([x, y, z]) => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.add(new THREE.Mesh(housingGeo, fixtureHousingMat));
        const tube = new THREE.Mesh(tubeGeo, fixtureDeadMat);
        tube.position.y = -0.05;
        g.add(tube);
        scene.add(g);
        return { x, y, z, tube };
      });

      const steadyCeilingLight = new THREE.PointLight(0xdaf2ff, 0.50, 10.5, 1.65);
      scene.add(steadyCeilingLight);
      const flickerLight = new THREE.PointLight(0xc2ebff, 0.42, 9.5, 1.75);
      scene.add(flickerLight);

      function randomizeCeilingLights() {
        const indices = [0, 1, 2, 3, 4, 5];
        for (let i = indices.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = indices[i]; indices[i] = indices[j]; indices[j] = tmp;
        }
        const steadyIdx = indices[0];
        const flickerIdx = indices[1];
        const bonusDimIdx = indices[2]; // Visual dim glowing tube (no extra point light)

        ceilingFixtures.forEach((f, idx) => {
          if (idx === steadyIdx) {
            f.tube.material = fixtureSteadyTubeMat;
            steadyCeilingLight.position.set(f.x, f.y - 0.35, f.z);
          } else if (idx === flickerIdx) {
            f.tube.material = flickerTubeMat;
            flickerLight.position.set(f.x, f.y - 0.35, f.z);
          } else if (idx === bonusDimIdx) {
            f.tube.material = fixtureSteadyTubeMat;
          } else {
            f.tube.material = fixtureDeadMat;
          }
        });
      }
      randomizeCeilingLights();

      // =========================================================================
      // 5. STORE GEOMETRY & COLLIDERS (Phong / Lambert for Crisp High FPS)
      // =========================================================================
      const colliders = [];
      function addCollider(cx, cz, w, d, label = "") {
        colliders.push({
          minX: cx - w / 2, maxX: cx + w / 2,
          minZ: cz - d / 2, maxZ: cz + d / 2,
          cx, cz, w, d, label
        });
      }

      const floorTex = makeFloorTextures();
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(STORE_W, STORE_D),
        new THREE.MeshPhongMaterial({
          map: floorTex.map,
          bumpMap: floorTex.bump,
          bumpScale: 0.015,
          specular: new THREE.Color(0x3a3e44),
          shininess: 22,
        })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      scene.add(floor);

      const ceiling = new THREE.Mesh(
        new THREE.PlaneGeometry(STORE_W, STORE_D),
        new THREE.MeshLambertMaterial({ map: makeCeilingTexture() })
      );
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.y = STORE_H;
      ceiling.receiveShadow = true;
      scene.add(ceiling);

      const wallMat = new THREE.MeshLambertMaterial({ map: makeWallTexture() });
      const trimMat = new THREE.MeshPhongMaterial({ color: 0x1e242c, shininess: 30 });

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(STORE_W, STORE_H, 0.2), wallMat);
      backWall.position.set(0, STORE_H / 2, -STORE_D / 2);
      backWall.receiveShadow = true;
      scene.add(backWall);

      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, STORE_H, STORE_D), wallMat);
      rightWall.position.set(STORE_W / 2, STORE_H / 2, 0);
      rightWall.receiveShadow = true;
      scene.add(rightWall);

      const frontWall = new THREE.Mesh(new THREE.BoxGeometry(STORE_W, STORE_H, 0.2), wallMat);
      frontWall.position.set(0, STORE_H / 2, STORE_D / 2);
      frontWall.receiveShadow = true;
      scene.add(frontWall);

      // Left Storefront Glass Wall + Full 360° Dynamic Sky Dome + Realistic 3D Bangkok Street & Shophouses
      const streetBackdrop = createDynamicStorefrontBackdrop();
      const skyDome = new THREE.Mesh(
        new THREE.SphereGeometry(56, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
        new THREE.MeshBasicMaterial({ map: streetBackdrop.tex, side: THREE.BackSide, fog: false, depthWrite: false })
      );
      skyDome.position.set(-10, -2.5, 0);
      scene.add(skyDome);

      function makeShophouseFacadeTex(seed, baseHex, trimHex) {
        const c = document.createElement("canvas");
        c.width = 256; c.height = 512;
        const ctx = c.getContext("2d");
        const r = seededRand(seed);

        // Grimy, weathered stucco/concrete base
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, 256, 512);

        // Mottled dampness, mold & peeling paint patches revealing raw dark concrete
        for (let i = 0; i < 65; i++) {
          const px = r() * 256;
          const py = r() * 440;
          const pw = 12 + r() * 44;
          const ph = 10 + r() * 38;
          ctx.fillStyle = r() < 0.55
            ? `rgba(22, 24, 22, ${(0.12 + r() * 0.18).toFixed(2)})`
            : `rgba(46, 42, 36, ${(0.16 + r() * 0.22).toFixed(2)})`;
          ctx.fillRect(px, py, pw, ph);
        }

        // Heavy tropical monsoon black-mold / rainwater streaks dripping down the wall
        for (let i = 0; i < 72; i++) {
          const sx = r() * 256;
          const sy = r() * 390;
          const sh = 45 + r() * 145;
          const g = ctx.createLinearGradient(0, sy, 0, sy + sh);
          g.addColorStop(0, `rgba(12, 14, 15, ${(0.32 + r() * 0.22).toFixed(2)})`);
          g.addColorStop(1, "rgba(12, 14, 15, 0)");
          ctx.fillStyle = g;
          ctx.fillRect(sx, sy, 3 + r() * 13, sh);
        }

        // Fine structural plaster cracks
        ctx.strokeStyle = "rgba(14, 16, 18, 0.45)";
        ctx.lineWidth = 1.3;
        for (let i = 0; i < 12; i++) {
          let cx = r() * 256, cy = r() * 380;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          for (let s = 0; s < 5; s++) {
            cx += (r() - 0.5) * 24;
            cy += 10 + r() * 18;
            ctx.lineTo(cx, cy);
          }
          ctx.stroke();
        }

        // Side pilasters & weathered horizontal floor slab cornices (4 floors)
        ctx.fillStyle = trimHex;
        ctx.fillRect(0, 0, 18, 512);
        ctx.fillRect(238, 0, 18, 512);
        [10, 128, 252, 376].forEach((fy) => {
          ctx.fillStyle = trimHex;
          ctx.fillRect(0, fy, 256, 14);
          // Deep damp shadow & algae/grime bleeding under every floor ledge
          const lg = ctx.createLinearGradient(0, fy + 14, 0, fy + 44);
          lg.addColorStop(0, "rgba(10, 12, 12, 0.58)");
          lg.addColorStop(1, "rgba(10, 12, 12, 0)");
          ctx.fillStyle = lg;
          ctx.fillRect(0, fy + 14, 256, 30);
        });

        // Upper floor windows (grimy dark glass + rusted grilles + occasional broken/boarded glass)
        [38, 160, 282].forEach((wy) => {
          [34, 142].forEach((wx) => {
            // Water stain dripping from both corners of window sill
            [wx + 2, wx + 66].forEach((dx) => {
              const wg = ctx.createLinearGradient(0, wy + 74, 0, wy + 114);
              wg.addColorStop(0, "rgba(12, 14, 14, 0.48)");
              wg.addColorStop(1, "rgba(12, 14, 14, 0)");
              ctx.fillStyle = wg;
              ctx.fillRect(dx, wy + 74, 12, 40);
            });

            ctx.fillStyle = "#11161c";
            ctx.fillRect(wx, wy, 80, 74);
            ctx.strokeStyle = "#3c4248";
            ctx.lineWidth = 4;
            ctx.strokeRect(wx, wy, 80, 74);
            // Mullions & rusted Thai steel security grille
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(wx + 40, wy); ctx.lineTo(wx + 40, wy + 74);
            ctx.moveTo(wx, wy + 37); ctx.lineTo(wx + 80, wy + 37);
            ctx.stroke();

            // Cracked pane or boarded wooden planks on some windows
            if (r() < 0.30) {
              ctx.fillStyle = "#4a3828";
              ctx.fillRect(wx + 4, wy + 18, 72, 11);
              ctx.fillRect(wx + 4, wy + 44, 72, 11);
              ctx.strokeStyle = "#261b12";
              ctx.lineWidth = 1.5;
              ctx.strokeRect(wx + 4, wy + 18, 72, 11);
              ctx.strokeRect(wx + 4, wy + 44, 72, 11);
            } else if (r() < 0.45) {
              ctx.strokeStyle = "rgba(180, 195, 210, 0.22)";
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(wx + 12, wy + 10); ctx.lineTo(wx + 52, wy + 58);
              ctx.moveTo(wx + 32, wy + 34); ctx.lineTo(wx + 70, wy + 22);
              ctx.stroke();
            }
          });
        });

        // Ground floor heavily rusted & weathered metal roll-up shutter (ประตูม้วนเหล็กขึ้นสนิม)
        ctx.fillStyle = "#2a2e33";
        ctx.fillRect(26, 396, 204, 116);
        for (let sy = 402; sy < 512; sy += 7) {
          ctx.fillStyle = sy % 14 === 0 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.34)";
          ctx.fillRect(28, sy, 200, 2);
        }
        // Heavy rust patches & street-splash grime along bottom of shutter
        for (let i = 0; i < 18; i++) {
          ctx.fillStyle = `rgba(92, 44, 24, ${(0.22 + r() * 0.28).toFixed(2)})`;
          ctx.fillRect(26 + r() * 170, 440 + r() * 68, 16 + r() * 42, 8 + r() * 20);
        }
        const splash = ctx.createLinearGradient(0, 472, 0, 512);
        splash.addColorStop(0, "rgba(16, 14, 12, 0)");
        splash.addColorStop(1, "rgba(16, 14, 12, 0.65)");
        ctx.fillStyle = splash;
        ctx.fillRect(26, 472, 204, 40);

        const tex = new THREE.CanvasTexture(c);
        return tex;
      }

      function makeRoadAsphaltTex() {
        const c = document.createElement("canvas");
        c.width = 256; c.height = 256;
        const ctx = c.getContext("2d");
        const r = seededRand(412);
        ctx.fillStyle = "#2b2f36";
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 650; i++) {
          const v = 30 + Math.floor(r() * 34);
          ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
          ctx.fillRect(r() * 256, r() * 256, 2 + r() * 3, 2 + r() * 3);
        }
        // Dashed yellow center lane line (runs along Z)
        ctx.fillStyle = "rgba(218, 174, 62, 0.72)";
        ctx.fillRect(123, 18, 10, 88);
        ctx.fillRect(123, 148, 10, 88);
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, 5);
        return tex;
      }

      function makeStreetLampGlowTex() {
        const c = document.createElement("canvas");
        c.width = 64; c.height = 64;
        const ctx = c.getContext("2d");
        const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
        g.addColorStop(0, "rgba(255, 224, 150, 0.95)");
        g.addColorStop(0.35, "rgba(255, 168, 76, 0.42)");
        g.addColorStop(1, "rgba(255, 130, 48, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
      }

      function buildExteriorBangkokStreet() {
        const extGroup = new THREE.Group();
        const extBoxGeo = new THREE.BoxGeometry(1, 1, 1);
        const extCylGeo = new THREE.CylinderGeometry(1, 1, 1, 8);

        // Materials that react cleanly to Time of Day
        const extAmbientMats = [];
        function makeExtMat(opts) {
          const m = new THREE.MeshLambertMaterial({ ...opts, fog: true });
          m.userData.baseColor = new THREE.Color(opts.color !== undefined ? opts.color : 0xffffff);
          extAmbientMats.push(m);
          return m;
        }

        // 1) Sidewalks, Red-White Thai Curb, and Asphalt Soi Street
        const sidewalkMat = makeExtMat({ color: 0x7d8288 });
        const nearSidewalk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 44), sidewalkMat);
        nearSidewalk.position.set(-8.4, 0.08, 0);
        extGroup.add(nearSidewalk);

        const farSidewalk = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 44), sidewalkMat);
        farSidewalk.position.set(-17.4, 0.08, 0);
        extGroup.add(farSidewalk);

        // Red-and-white curb stripes (ขอบฟุตบาทขาว-แดง)
        const curbRedMat = makeExtMat({ color: 0xa82e2e });
        const curbWhtMat = makeExtMat({ color: 0xc8cdd2 });
        for (let z = -19; z <= 19; z += 1.6) {
          const isRed = Math.round((z + 19) / 1.6) % 2 === 0;
          const cBlock = new THREE.Mesh(extBoxGeo, isRed ? curbRedMat : curbWhtMat);
          cBlock.scale.set(0.14, 0.17, 1.56);
          cBlock.position.set(-9.76, 0.085, z);
          extGroup.add(cBlock);
        }

        const roadMat = makeExtMat({ map: makeRoadAsphaltTex(), color: 0xd0d4da });
        const road = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 46), roadMat);
        road.rotation.x = -Math.PI / 2;
        road.position.set(-13.2, 0.01, 0);
        extGroup.add(road);

        // 2) 6 Distinct Weathered & Dilapidated 3D Thai Shophouses (ตึกแถวเก่าโทรม 3–4 ชั้น)
        const shophouseConfigs = [
          { z: -15.0, w: 5.8, h: 11.4, base: "#5b564e", trim: "#3e3b35", awning: 0x26343c, sign: 0x26466d, tank: true },
          { z:  -9.0, w: 5.8, h: 10.2, base: "#515652", trim: "#393d3a", awning: 0x4b2a24, sign: 0x7c4e24, tank: false },
          { z:  -3.0, w: 5.8, h: 12.6, base: "#62574a", trim: "#433b32", awning: 0x273b32, sign: 0x24533a, tank: true },
          { z:   3.0, w: 5.8, h: 10.8, base: "#50545b", trim: "#383b41", awning: 0x3d2a33, sign: 0x6e2b2b, tank: false },
          { z:   9.0, w: 5.8, h: 11.8, base: "#5a5249", trim: "#3f3932", awning: 0x243340, sign: 0x275368, tank: true },
          { z:  15.0, w: 5.8, h:  9.8, base: "#4d514e", trim: "#353836", awning: 0x463626, sign: 0x6b5825, tank: false },
        ];

        const concreteMat = makeExtMat({ color: 0x4e5257 });
        const darkMetalMat = makeExtMat({ color: 0x23272d });
        const acBodyMat = makeExtMat({ color: 0x767c82 });
        const tankMat = makeExtMat({ color: 0x354d63 });

        const litWinMat = new THREE.MeshBasicMaterial({ color: 0xd9a862, transparent: true, opacity: 0.62 });
        const neonSignMats = [];
        const bldgRand = seededRand(818);

        shophouseConfigs.forEach((cfg, idx) => {
          const bGroup = new THREE.Group();
          const frontX = -18.5;
          const depth = 5.4;
          bGroup.position.set(frontX - depth / 2, 0, cfg.z);

          const facadeTex = makeShophouseFacadeTex(300 + idx * 17, cfg.base, cfg.trim);
          const facadeMat = makeExtMat({ map: facadeTex, color: 0xbcbab5 });
          const sideMat = makeExtMat({ color: cfg.trim });

          // Main shophouse block (facade faces +X toward the store)
          const body = new THREE.Mesh(
            new THREE.BoxGeometry(depth, cfg.h, cfg.w),
            [facadeMat, sideMat, concreteMat, sideMat, sideMat, sideMat]
          );
          body.position.y = cfg.h / 2;
          bGroup.add(body);

          // Rooftop parapet lip
          const parapet = new THREE.Mesh(extBoxGeo, concreteMat);
          parapet.scale.set(0.35, 0.55, cfg.w + 0.08);
          parapet.position.set(depth / 2 - 0.12, cfg.h + 0.25, 0);
          bGroup.add(parapet);

          // Ground floor sloped corrugated awning (กันสาดหน้าตึก)
          const awningMat = makeExtMat({ color: cfg.awning });
          const awning = new THREE.Mesh(extBoxGeo, awningMat);
          awning.scale.set(1.55, 0.09, cfg.w - 0.25);
          awning.position.set(depth / 2 + 0.68, 3.05, 0);
          awning.rotation.z = -0.24;
          bGroup.add(awning);

          // 3D Balconies with metal railings + outdoor AC condenser units on upper floors
          const floors = cfg.h > 11.2 ? [3.6, 6.6, 9.5] : [3.6, 6.6];
          floors.forEach((fy, fIdx) => {
            // Balcony floor slab
            const slab = new THREE.Mesh(extBoxGeo, concreteMat);
            slab.scale.set(0.95, 0.16, cfg.w - 0.5);
            slab.position.set(depth / 2 + 0.42, fy, 0);
            bGroup.add(slab);

            // Balcony top rail & vertical posts
            const rail = new THREE.Mesh(extBoxGeo, darkMetalMat);
            rail.scale.set(0.06, 0.06, cfg.w - 0.55);
            rail.position.set(depth / 2 + 0.86, fy + 0.82, 0);
            bGroup.add(rail);

            const midRail = new THREE.Mesh(extBoxGeo, darkMetalMat);
            midRail.scale.set(0.04, 0.04, cfg.w - 0.55);
            midRail.position.set(depth / 2 + 0.86, fy + 0.45, 0);
            bGroup.add(midRail);

            [-2.2, 0, 2.2].forEach((pz) => {
              const post = new THREE.Mesh(extBoxGeo, darkMetalMat);
              post.scale.set(0.05, 0.82, 0.05);
              post.position.set(depth / 2 + 0.86, fy + 0.42, pz);
              bGroup.add(post);
            });

            // Outdoor AC condenser unit (คอยล์ร้อนแอร์)
            if (bldgRand() < 0.78) {
              const acZ = (fIdx % 2 === 0 ? 1.85 : -1.85);
              const ac = new THREE.Mesh(extBoxGeo, acBodyMat);
              ac.scale.set(0.36, 0.52, 0.72);
              ac.position.set(depth / 2 + 0.22, fy + 0.55, acZ);
              bGroup.add(ac);
              const fan = new THREE.Mesh(extCylGeo, darkMetalMat);
              fan.rotation.z = Math.PI / 2;
              fan.scale.set(0.18, 0.04, 0.18);
              fan.position.set(depth / 2 + 0.41, fy + 0.55, acZ - 0.12);
              bGroup.add(fan);
            }

            // Warm lit window panes on selected floors (react to night/dusk)
            [-1.35, 1.35].forEach((wz) => {
              if (bldgRand() < 0.36) {
                const lw = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.45), litWinMat);
                lw.rotation.y = Math.PI / 2;
                lw.position.set(depth / 2 + 0.03, fy + 1.45, wz);
                bGroup.add(lw);
              }
            });
          });

          // Vertical projecting Thai shop signboard (ป้ายไฟร้านค้ายื่นออกถนน)
          if (idx % 2 === 0 || idx === 3) {
            const signMat = new THREE.MeshLambertMaterial({
              color: cfg.sign,
              emissive: new THREE.Color(cfg.sign),
              emissiveIntensity: 0.35,
            });
            neonSignMats.push(signMat);
            const sign = new THREE.Mesh(extBoxGeo, signMat);
            sign.scale.set(1.05, 2.35, 0.18);
            sign.position.set(depth / 2 + 0.75, 5.2 + (idx % 2) * 1.1, cfg.w * 0.44);
            bGroup.add(sign);
          }

          // Rooftop water tank (แท้งก์น้ำดาดฟ้า)
          if (cfg.tank) {
            const tank = new THREE.Mesh(extCylGeo, tankMat);
            tank.scale.set(0.68, 1.55, 0.68);
            tank.position.set(depth / 2 - 1.1, cfg.h + 0.85, -1.2);
            bGroup.add(tank);
          }

          extGroup.add(bGroup);
        });

        // 3) Concrete Utility Poles (เสาไฟฟ้า), Streetlamps & Sagging Power Lines
        const poleMat = makeExtMat({ color: 0x767c84 });
        const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffd280 });
        const lampGlowMat = new THREE.SpriteMaterial({
          map: makeStreetLampGlowTex(),
          color: 0xffb860,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });

        const poleZs = [-9.5, -0.5, 8.5];
        poleZs.forEach((pz) => {
          const poleX = -16.7;
          const pole = new THREE.Mesh(extBoxGeo, poleMat);
          pole.scale.set(0.24, 8.2, 0.24);
          pole.position.set(poleX, 4.1, pz);
          extGroup.add(pole);

          // Crossarm for Bangkok utility wires
          const cross = new THREE.Mesh(extBoxGeo, darkMetalMat);
          cross.scale.set(0.12, 0.12, 1.35);
          cross.position.set(poleX, 6.4, pz);
          extGroup.add(cross);

          // Streetlight arm extending toward the road
          const arm = new THREE.Mesh(extBoxGeo, darkMetalMat);
          arm.scale.set(1.75, 0.08, 0.08);
          arm.position.set(poleX + 0.85, 7.15, pz);
          arm.rotation.z = 0.12;
          extGroup.add(arm);

          const lampHousing = new THREE.Mesh(extBoxGeo, darkMetalMat);
          lampHousing.scale.set(0.45, 0.14, 0.24);
          lampHousing.position.set(poleX + 1.65, 7.26, pz);
          extGroup.add(lampHousing);

          const bulb = new THREE.Mesh(extBoxGeo, lampBulbMat);
          bulb.scale.set(0.32, 0.06, 0.18);
          bulb.position.set(poleX + 1.65, 7.17, pz);
          extGroup.add(bulb);

          const glowSprite = new THREE.Sprite(lampGlowMat);
          glowSprite.position.set(poleX + 1.65, 7.1, pz);
          glowSprite.scale.set(4.2, 4.2, 1);
          extGroup.add(glowSprite);
        });

        // Sagging Bangkok overhead power cables between poles
        const wireMat = new THREE.LineBasicMaterial({ color: 0x101318, transparent: true, opacity: 0.85 });
        [5.6, 5.9, 6.25, 6.5].forEach((wy, wi) => {
          const pts = [];
          for (let i = 0; i <= 24; i++) {
            const t = i / 24;
            const z = -15 + t * 30;
            const span = ((z + 9.5) % 9 + 9) % 9 / 9;
            const sag = Math.sin(span * Math.PI) * (0.42 + wi * 0.08);
            pts.push(new THREE.Vector3(-16.55 + (wi % 2) * 0.22, wy - sag, z));
          }
          const wireGeo = new THREE.BufferGeometry().setFromPoints(pts);
          extGroup.add(new THREE.Line(wireGeo, wireMat));
        });

        // 4) Realistic Parked 3D Thai Scooter / Motorbike near the storefront curb
        const bike = new THREE.Group();
        const bikePaintMat = makeExtMat({ color: 0x742327 }); // Dusty weathered dark red
        const bikeTrimMat = makeExtMat({ color: 0x22262c });
        const bikeChromeMat = makeExtMat({ color: 0x8f98a2 });
        const bikeSeatMat = makeExtMat({ color: 0x1c1a19 });
        const tireMat = makeExtMat({ color: 0x17191d });
        const bikeLightMat = makeExtMat({ color: 0xb8c4cc });
        const bikeTailMat = makeExtMat({ color: 0x8a1c1c });

        // Front & Rear wheels with rubber tires + alloy rims + hubs
        const wheelGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.095, 12);
        const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.102, 10);
        const hubGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.115, 8);
        [-0.58, 0.56].forEach((wz) => {
          const tire = new THREE.Mesh(wheelGeo, tireMat);
          tire.rotation.z = Math.PI / 2;
          tire.position.set(0, 0.27, wz);
          bike.add(tire);
          const rim = new THREE.Mesh(rimGeo, bikeChromeMat);
          rim.rotation.z = Math.PI / 2;
          rim.position.set(0, 0.27, wz);
          bike.add(rim);
          const hub = new THREE.Mesh(hubGeo, darkMetalMat);
          hub.rotation.z = Math.PI / 2;
          hub.position.set(0, 0.27, wz);
          bike.add(hub);
        });

        // Front fork tubes & front fender mudguard
        [-0.075, 0.075].forEach((fx) => {
          const fork = new THREE.Mesh(extCylGeo, bikeChromeMat);
          fork.scale.set(0.022, 0.66, 0.022);
          fork.position.set(fx, 0.56, -0.50);
          fork.rotation.x = 0.28;
          bike.add(fork);
        });
        const frontFender = new THREE.Mesh(extBoxGeo, bikePaintMat);
        frontFender.scale.set(0.16, 0.07, 0.36);
        frontFender.position.set(0, 0.50, -0.58);
        frontFender.rotation.x = -0.25;
        bike.add(frontFender);

        // Step-through underbone frame, engine block & footboard
        const floorboard = new THREE.Mesh(extBoxGeo, bikeTrimMat);
        floorboard.scale.set(0.36, 0.06, 0.52);
        floorboard.position.set(0, 0.33, -0.14);
        bike.add(floorboard);
        const engineBlock = new THREE.Mesh(extBoxGeo, darkMetalMat);
        engineBlock.scale.set(0.26, 0.24, 0.36);
        engineBlock.position.set(0, 0.36, 0.14);
        bike.add(engineBlock);

        // Front legshield fairing (บังลมหน้า) + steering cowl + circular headlight
        const legShield = new THREE.Mesh(extBoxGeo, bikePaintMat);
        legShield.scale.set(0.42, 0.58, 0.14);
        legShield.position.set(0, 0.66, -0.42);
        legShield.rotation.x = 0.22;
        bike.add(legShield);
        const frontCowl = new THREE.Mesh(extBoxGeo, bikePaintMat);
        frontCowl.scale.set(0.28, 0.20, 0.22);
        frontCowl.position.set(0, 0.98, -0.44);
        bike.add(frontCowl);
        const headlight = new THREE.Mesh(extCylGeo, bikeLightMat);
        headlight.rotation.x = Math.PI / 2;
        headlight.scale.set(0.085, 0.06, 0.085);
        headlight.position.set(0, 0.97, -0.54);
        bike.add(headlight);

        // Handlebars, rubber grips & twin side mirrors
        const handlebar = new THREE.Mesh(extCylGeo, darkMetalMat);
        handlebar.rotation.z = Math.PI / 2;
        handlebar.scale.set(0.018, 0.68, 0.018);
        handlebar.position.set(0, 1.03, -0.39);
        bike.add(handlebar);
        [-0.28, 0.28].forEach((mx) => {
          const stem = new THREE.Mesh(extCylGeo, darkMetalMat);
          stem.scale.set(0.008, 0.18, 0.008);
          stem.position.set(mx, 1.12, -0.39);
          stem.rotation.z = mx > 0 ? -0.25 : 0.25;
          bike.add(stem);
          const mirror = new THREE.Mesh(extBoxGeo, bikeTrimMat);
          mirror.scale.set(0.11, 0.065, 0.025);
          mirror.position.set(mx * 1.15, 1.21, -0.39);
          bike.add(mirror);
        });

        // Sculpted rear body side panels, stepped dual-seat saddle & rear grab rail
        const rearBody = new THREE.Mesh(extBoxGeo, bikePaintMat);
        rearBody.scale.set(0.36, 0.28, 0.82);
        rearBody.position.set(0, 0.62, 0.28);
        rearBody.rotation.x = -0.10;
        bike.add(rearBody);
        const seat = new THREE.Mesh(extBoxGeo, bikeSeatMat);
        seat.scale.set(0.31, 0.13, 0.72);
        seat.position.set(0, 0.79, 0.22);
        seat.rotation.x = -0.06;
        bike.add(seat);
        const grabRail = new THREE.Mesh(extBoxGeo, bikeChromeMat);
        grabRail.scale.set(0.30, 0.035, 0.14);
        grabRail.position.set(0, 0.83, 0.64);
        bike.add(grabRail);

        // Exhaust muffler pipe, rear shocks, taillight, license plate & kickstand
        const exhaust = new THREE.Mesh(extCylGeo, bikeChromeMat);
        exhaust.rotation.x = Math.PI / 2 - 0.14;
        exhaust.scale.set(0.048, 0.66, 0.048);
        exhaust.position.set(0.19, 0.34, 0.42);
        bike.add(exhaust);
        const taillight = new THREE.Mesh(extBoxGeo, bikeTailMat);
        taillight.scale.set(0.16, 0.09, 0.05);
        taillight.position.set(0, 0.70, 0.70);
        bike.add(taillight);
        const plate = new THREE.Mesh(extBoxGeo, bikeLightMat);
        plate.scale.set(0.14, 0.11, 0.015);
        plate.position.set(0, 0.56, 0.72);
        plate.rotation.x = -0.25;
        bike.add(plate);
        const kickstand = new THREE.Mesh(extCylGeo, darkMetalMat);
        kickstand.scale.set(0.012, 0.34, 0.012);
        kickstand.position.set(-0.16, 0.16, 0.05);
        kickstand.rotation.z = 0.36;
        bike.add(kickstand);

        bike.position.set(-8.85, 0.16, 1.65);
        bike.rotation.set(0, 0.28, 0.09); // Slight lean onto kickstand!
        extGroup.add(bike);

        // 5) Realistic Abandoned 3D Sedan parked across the street
        const car = new THREE.Group();
        const carPaintMat = makeExtMat({ color: 0x434a52 }); // Dusty slate-silver paint
        const carBumperMat = makeExtMat({ color: 0x202429 });
        const carGlassMat = makeExtMat({ color: 0x16202a });
        const carRimMat = makeExtMat({ color: 0x879099 });
        const carHeadMat = makeExtMat({ color: 0xaab4be });
        const carTailMat = makeExtMat({ color: 0x7c1d1d });

        // Main lower body chassis (mid-section)
        const carMid = new THREE.Mesh(extBoxGeo, carPaintMat);
        carMid.scale.set(1.74, 0.58, 2.25);
        carMid.position.set(0, 0.62, -0.05);
        car.add(carMid);

        // Slightly sloped front hood & rear trunk deck
        const carHood = new THREE.Mesh(extBoxGeo, carPaintMat);
        carHood.scale.set(1.68, 0.48, 1.18);
        carHood.position.set(0, 0.56, 1.48);
        carHood.rotation.x = 0.07;
        car.add(carHood);
        const carTrunk = new THREE.Mesh(extBoxGeo, carPaintMat);
        carTrunk.scale.set(1.66, 0.50, 0.92);
        carTrunk.position.set(0, 0.60, -1.52);
        carTrunk.rotation.x = -0.05;
        car.add(carTrunk);

        // Front & Rear bumpers + front radiator grille + headlights + taillights + license plates
        const frontBumper = new THREE.Mesh(extBoxGeo, carBumperMat);
        frontBumper.scale.set(1.76, 0.26, 0.22);
        frontBumper.position.set(0, 0.36, 2.04);
        car.add(frontBumper);
        const rearBumper = new THREE.Mesh(extBoxGeo, carBumperMat);
        rearBumper.scale.set(1.74, 0.26, 0.20);
        rearBumper.position.set(0, 0.38, -1.96);
        car.add(rearBumper);
        const grille = new THREE.Mesh(extBoxGeo, carBumperMat);
        grille.scale.set(0.76, 0.17, 0.06);
        grille.position.set(0, 0.58, 2.06);
        car.add(grille);
        [-0.60, 0.60].forEach((lx) => {
          const hl = new THREE.Mesh(extBoxGeo, carHeadMat);
          hl.scale.set(0.32, 0.14, 0.08);
          hl.position.set(lx, 0.59, 2.04);
          car.add(hl);
          const tl = new THREE.Mesh(extBoxGeo, carTailMat);
          tl.scale.set(0.34, 0.14, 0.06);
          tl.position.set(lx, 0.66, -1.97);
          car.add(tl);
        });

        // Sculpted roof & tapered cabin greenhouse (with angled windshield & rear window)
        const carRoof = new THREE.Mesh(extBoxGeo, carPaintMat);
        carRoof.scale.set(1.42, 0.08, 1.54);
        carRoof.position.set(0, 1.36, -0.22);
        car.add(carRoof);
        const carCabinCore = new THREE.Mesh(extBoxGeo, carGlassMat);
        carCabinCore.scale.set(1.48, 0.44, 1.56);
        carCabinCore.position.set(0, 1.12, -0.22);
        car.add(carCabinCore);
        // Angled front windshield & rear window glass
        const frontGlass = new THREE.Mesh(extBoxGeo, carGlassMat);
        frontGlass.scale.set(1.42, 0.56, 0.06);
        frontGlass.position.set(0, 1.10, 0.72);
        frontGlass.rotation.x = -0.66;
        car.add(frontGlass);
        const rearGlass = new THREE.Mesh(extBoxGeo, carGlassMat);
        rearGlass.scale.set(1.40, 0.56, 0.06);
        rearGlass.position.set(0, 1.11, -1.16);
        rearGlass.rotation.x = 0.64;
        car.add(rearGlass);
        // B-pillars & side mirrors
        [-0.75, 0.75].forEach((px) => {
          const bPillar = new THREE.Mesh(extBoxGeo, carBumperMat);
          bPillar.scale.set(0.05, 0.46, 0.12);
          bPillar.position.set(px, 1.12, -0.18);
          car.add(bPillar);
          const mirror = new THREE.Mesh(extBoxGeo, carPaintMat);
          mirror.scale.set(0.16, 0.09, 0.11);
          mirror.position.set(px > 0 ? 0.92 : -0.92, 0.94, 0.58);
          car.add(mirror);
        });

        // 4 Wheels with rubber tires + alloy rims
        const carTireGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.21, 12);
        const carRimGeo = new THREE.CylinderGeometry(0.20, 0.20, 0.225, 10);
        [[-0.84, 1.32], [0.84, 1.32], [-0.84, -1.26], [0.84, -1.26]].forEach(([wx, wz]) => {
          const tire = new THREE.Mesh(carTireGeo, tireMat);
          tire.rotation.z = Math.PI / 2;
          tire.position.set(wx, 0.32, wz);
          car.add(tire);
          const rim = new THREE.Mesh(carRimGeo, carRimMat);
          rim.rotation.z = Math.PI / 2;
          rim.position.set(wx, 0.32, wz);
          car.add(rim);
        });

        car.position.set(-15.0, 0.02, -4.4);
        car.rotation.y = 0.08;
        extGroup.add(car);

        scene.add(extGroup);

        // Update exterior lighting & emissives dynamically with Time of Day (muted gloomy overcast tone)
        const tmpSkyTint = new THREE.Color();
        const extNightTint = new THREE.Color(0x141c2a);
        const extDuskTint = new THREE.Color(0x46302a);
        const extDayTint = new THREE.Color(0x68727b);

        function update(dayAmt, twilight, nightAmt) {
          tmpSkyTint.copy(extNightTint).lerp(extDuskTint, twilight).lerp(extDayTint, dayAmt);
          const ambStrength = 0.22 + twilight * 0.22 + dayAmt * 0.56;
          for (let i = 0; i < extAmbientMats.length; i++) {
            const m = extAmbientMats[i];
            m.emissive.copy(m.userData.baseColor).multiply(tmpSkyTint);
            m.emissiveIntensity = ambStrength;
          }
          const nightFactor = Math.max(0, Math.min(1, nightAmt * 0.95 + twilight * 0.8));
          litWinMat.opacity = Math.max(0.05, nightFactor * 0.72);
          lampGlowMat.opacity = nightFactor * 0.85;
          lampBulbMat.color.setHex(nightFactor > 0.15 ? 0xffd280 : 0x5c646e);
          neonSignMats.forEach((sm) => {
            sm.emissiveIntensity = 0.08 + nightFactor * 0.58;
          });
        }

        return { group: extGroup, update };
      }

      const exteriorStreet = buildExteriorBangkokStreet();

      const leftGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(STORE_D, STORE_H - 0.55),
        new THREE.MeshBasicMaterial({ color: 0x7a9bb8, transparent: true, opacity: 0.12 })
      );
      leftGlass.rotation.y = Math.PI / 2;
      leftGlass.position.set(-STORE_W / 2 + 0.05, STORE_H / 2 + 0.12, 0);
      scene.add(leftGlass);

      const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.55, STORE_D), wallMat);
      lowerWall.position.set(-STORE_W / 2, 0.275, 0);
      scene.add(lowerWall);
      const upperHeader = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.35, STORE_D), trimMat);
      upperHeader.position.set(-STORE_W / 2, STORE_H - 0.175, 0);
      scene.add(upperHeader);

      const mullionGeo = new THREE.BoxGeometry(0.14, STORE_H, 0.12);
      for (let z = -STORE_D / 2; z <= STORE_D / 2; z += 2.25) {
        const mullion = new THREE.Mesh(mullionGeo, trimMat);
        mullion.position.set(-STORE_W / 2 + 0.04, STORE_H / 2, z);
        scene.add(mullion);
      }
      const transom = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, STORE_D), trimMat);
      transom.position.set(-STORE_W / 2 + 0.04, 2.35, 0);
      scene.add(transom);

      // Interactive Front Exit Door (highlights with proximity glow + BackSide outline just like loot items!)
      const exitDoorObj = (() => {
        const group = new THREE.Group();
        group.position.set(-STORE_W / 2 + 0.10, 0, 4.5);
        const visualGroup = new THREE.Group();
        const outlineGroup = new THREE.Group();
        outlineGroup.visible = false;
        group.add(visualGroup, outlineGroup);

        const glowMats = [];
        const outlineMat = new THREE.MeshBasicMaterial({
          color: 0x5ef2a8,
          side: THREE.BackSide,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });

        const handleMat = new THREE.MeshPhongMaterial({
          color: 0xcbd5e1,
          shininess: 60,
          emissive: new THREE.Color(0x3ddc84),
          emissiveIntensity: 0,
        });
        const doorFrameMat = new THREE.MeshPhongMaterial({
          color: 0x475569,
          shininess: 35,
          emissive: new THREE.Color(0x3ddc84),
          emissiveIntensity: 0,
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

        // Double glass door handles
        const handleGeo = new THREE.BoxGeometry(0.08, 0.44, 0.045);
        addDoorPart(handleGeo, handleMat, 0.02, 1.18, -0.14, 1.18);
        addDoorPart(handleGeo, handleMat, 0.02, 1.18,  0.14, 1.18);

        // Door stile & rail trim around the double entrance doors
        const sideStileGeo = new THREE.BoxGeometry(0.07, 2.28, 0.065);
        addDoorPart(sideStileGeo, doorFrameMat, -0.02, 1.18, -0.96, 1.04);
        addDoorPart(sideStileGeo, doorFrameMat, -0.02, 1.18,  0.96, 1.04);
        const topRailGeo = new THREE.BoxGeometry(0.07, 0.075, 1.98);
        addDoorPart(topRailGeo, doorFrameMat, -0.02, 2.30, 0, 1.04);
        const midRailGeo = new THREE.BoxGeometry(0.06, 0.05, 1.92);
        addDoorPart(midRailGeo, doorFrameMat, -0.02, 0.12, 0, 1.04);

        scene.add(group);
        return {
          group,
          outlineGroup,
          outlineMat,
          glowMats,
          centerPos: new THREE.Vector3(-STORE_W / 2 + 0.12, 1.18, 4.5),
        };
      })();

      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, STORE_H, 0.55), wallMat);
      pillar.position.set(-6.5, STORE_H / 2, 1.8);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      scene.add(pillar);
      addFurnitureShadow(-6.5, 1.8, 0.55, 0.55, 0, 0.62, true);

      // =========================================================================
      // 6. CHECKOUT COUNTER (Detailed Laminated Panel, Formica Top & POS Textures)
      // =========================================================================
      function makeCounterBodyTexture() {
        const c = document.createElement("canvas");
        c.width = 256; c.height = 256;
        const ctx = c.getContext("2d");
        const r = seededRand(611);
        // Dark brushed charcoal-slate laminated paneling
        ctx.fillStyle = "#3c434d";
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 480; i++) {
          const v = 46 + Math.floor(r() * 28);
          ctx.fillStyle = `rgba(${v},${v + 4},${v + 9},0.28)`;
          ctx.fillRect(r() * 256, r() * 256, 12 + r() * 34, 1.5);
        }
        // Subtle Thai convenience-store accent stripes near top edge
        ctx.fillStyle = "#166534"; ctx.fillRect(0, 14, 256, 7);
        ctx.fillStyle = "#c2410c"; ctx.fillRect(0, 22, 256, 5);
        ctx.fillStyle = "#991b1b"; ctx.fillRect(0, 28, 256, 4);
        // Vertical laminate cabinet panel seams & stainless divider strips
        [64, 128, 192].forEach((sx) => {
          ctx.fillStyle = "rgba(10, 14, 20, 0.55)";
          ctx.fillRect(sx - 1, 34, 3, 186);
          ctx.fillStyle = "rgba(210, 222, 235, 0.14)";
          ctx.fillRect(sx + 2, 34, 1.5, 186);
        });
        // Subtle grime & dust gradient near base
        const grime = ctx.createLinearGradient(0, 150, 0, 256);
        grime.addColorStop(0, "rgba(15, 18, 22, 0)");
        grime.addColorStop(1, "rgba(10, 12, 16, 0.52)");
        ctx.fillStyle = grime;
        ctx.fillRect(0, 150, 256, 106);
        // Brushed stainless kickplate with shoe scuffs
        ctx.fillStyle = "#525b66";
        ctx.fillRect(0, 222, 256, 34);
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.fillRect(0, 222, 256, 2);
        for (let i = 0; i < 24; i++) {
          ctx.fillStyle = "rgba(18, 20, 24, 0.42)";
          ctx.fillRect(r() * 240, 228 + r() * 22, 8 + r() * 18, 2 + r() * 3);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.repeat.set(1.5, 1);
        return tex;
      }

      function makeCounterTopTexture() {
        const c = document.createElement("canvas");
        c.width = 256; c.height = 256;
        const ctx = c.getContext("2d");
        const r = seededRand(612);
        // Speckled Formica / stone-laminate countertop
        ctx.fillStyle = "#7e8690";
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 1600; i++) {
          const v = 90 + Math.floor(r() * 78);
          ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.34)`;
          ctx.fillRect(r() * 256, r() * 256, 2, 2);
        }
        // Subtle counter edge bevel & surface wear scratches
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, 248, 248);
        ctx.strokeStyle = "rgba(30, 36, 44, 0.22)";
        ctx.lineWidth = 1;
        for (let i = 0; i < 22; i++) {
          const sx = r() * 256, sy = r() * 256;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + (r() - 0.5) * 44, sy + (r() - 0.5) * 24);
          ctx.stroke();
        }
        // Faint coffee ring stain & dark barcode scanner pad
        ctx.strokeStyle = "rgba(76, 46, 26, 0.24)";
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(178, 128, 18, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = "#262d36";
        ctx.fillRect(88, 102, 42, 42);
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 2;
        ctx.strokeRect(88, 102, 42, 42);
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1.4, 1);
        return tex;
      }

      function makePosScreenTexture() {
        const c = document.createElement("canvas");
        c.width = 128; c.height = 96;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#0b221c";
        ctx.fillRect(0, 0, 128, 96);
        ctx.fillStyle = "#14532d";
        ctx.fillRect(6, 6, 116, 16);
        ctx.fillStyle = "#4ade80";
        ctx.font = "bold 9px monospace";
        ctx.fillText("POS-01 OFFLINE", 12, 17);
        ctx.fillStyle = "rgba(74, 222, 128, 0.35)";
        for (let y = 30; y < 80; y += 11) {
          ctx.fillRect(10, y, 64, 5);
          ctx.fillRect(86, y, 28, 5);
        }
        return new THREE.CanvasTexture(c);
      }

      function makeShelfMetalTexture() {
        const c = document.createElement("canvas");
        c.width = 256; c.height = 256;
        const ctx = c.getContext("2d");
        const r = seededRand(613);
        // Powder-coated brushed grey steel with dust & edge wear
        ctx.fillStyle = "#7a848e";
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 420; i++) {
          const v = 96 + Math.floor(r() * 48);
          ctx.fillStyle = `rgba(${v},${v + 3},${v + 6},0.25)`;
          ctx.fillRect(r() * 256, r() * 256, 16 + r() * 40, 1.5);
        }
        // Panel seam lines & subtle rust/dust patches along edges
        ctx.strokeStyle = "rgba(28, 34, 42, 0.38)";
        ctx.lineWidth = 3;
        ctx.strokeRect(3, 3, 250, 250);
        for (let i = 0; i < 16; i++) {
          ctx.fillStyle = "rgba(88, 64, 46, 0.22)";
          ctx.fillRect(r() * 240, r() * 240, 10 + r() * 22, 6 + r() * 14);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(2, 1);
        return tex;
      }

      function makeCoolerCabinetTexture() {
        const c = document.createElement("canvas");
        c.width = 256; c.height = 256;
        const ctx = c.getContext("2d");
        const r = seededRand(614);
        // Brushed dark gunmetal refrigeration steel
        ctx.fillStyle = "#222933";
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 360; i++) {
          const v = 24 + Math.floor(r() * 28);
          ctx.fillStyle = `rgba(${v},${v + 4},${v + 8},0.35)`;
          ctx.fillRect(r() * 256, r() * 256, 20 + r() * 40, 1.5);
        }
        // Horizontal compressor louver ventilation grille at bottom
        ctx.fillStyle = "#11161d";
        ctx.fillRect(16, 188, 224, 54);
        for (let gy = 194; gy < 238; gy += 6) {
          ctx.fillStyle = "#36404d";
          ctx.fillRect(22, gy, 212, 2);
        }
        // Subtle safety/voltage sticker on side panel
        ctx.fillStyle = "#eab308";
        ctx.fillRect(200, 152, 26, 18);
        ctx.fillStyle = "#111827";
        ctx.fillRect(204, 156, 18, 3);
        ctx.fillRect(204, 162, 12, 3);
        return new THREE.CanvasTexture(c);
      }

      function makeBasketMeshTexture() {
        const c = document.createElement("canvas");
        c.width = 128; c.height = 128;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#9b2424";
        ctx.fillRect(0, 0, 128, 128);
        // Molded ventilated plastic basket grid slots
        ctx.fillStyle = "#4a0e0e";
        for (let y = 10; y < 118; y += 14) {
          for (let x = 8; x < 120; x += 14) {
            ctx.fillRect(x, y, 8, 9);
          }
        }
        ctx.strokeStyle = "rgba(255, 210, 210, 0.16)";
        ctx.lineWidth = 2;
        ctx.strokeRect(2, 2, 124, 124);
        return new THREE.CanvasTexture(c);
      }

      const counterMat = new THREE.MeshPhongMaterial({ map: makeCounterBodyTexture(), shininess: 18 });
      const counterTopMat = new THREE.MeshPhongMaterial({ map: makeCounterTopTexture(), shininess: 34 });

      function buildCounterBlock(x, z, w, d) {
        const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.92, d), counterMat);
        base.position.set(x, 0.46, z);
        base.castShadow = true;
        base.receiveShadow = true;
        scene.add(base);
        const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.07, d + 0.08), counterTopMat);
        top.position.set(x, 0.955, z);
        top.castShadow = true;
        top.receiveShadow = true;
        scene.add(top);
        addFurnitureShadow(x, z, w + 0.14, d + 0.14, 0, 0.60, true);
        addCollider(x, z, w + 0.08, d + 0.08, "counter");
      }

      buildCounterBlock(-5.1, 6.2, 2.2, 1.15);
      buildCounterBlock(-4.2, 7.6, 0.95, 1.9);

      const posMat = new THREE.MeshPhongMaterial({ color: 0x1e252e, shininess: 30 });
      const posBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.36), posMat);
      posBase.position.set(-5.3, 1.06, 6.1);
      posBase.castShadow = true;
      posBase.receiveShadow = true;
      scene.add(posBase);
      const posScreen = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.05), posMat);
      posScreen.position.set(-5.3, 1.28, 6.02);
      posScreen.rotation.x = -0.18;
      posScreen.castShadow = true;
      scene.add(posScreen);
      const posGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(0.30, 0.22),
        new THREE.MeshBasicMaterial({ map: makePosScreenTexture() })
      );
      posGlow.position.set(-5.3, 1.28, 6.05);
      posGlow.rotation.x = -0.18;
      scene.add(posGlow);

      // =========================================================================
      // 7. GONDOLA SHELVES
      // =========================================================================
      const shelfTex = [
        makeShelfProductsTexture(0),
        makeShelfProductsTexture(1),
        makeShelfProductsTexture(2),
      ];
      const shelfFrameMat = new THREE.MeshPhongMaterial({ map: makeShelfMetalTexture(), shininess: 26 });

      function buildGondola(x, z, lengthZ, height = 1.85, variant = 0) {
        const widthX = 1.12;
        const prodMat = new THREE.MeshPhongMaterial({
          map: shelfTex[variant % 3],
          specular: new THREE.Color(0x282c32),
          shininess: 18,
        });

        const g = new THREE.Group();
        g.position.set(x, 0, z);

        const body = new THREE.Mesh(
          new THREE.BoxGeometry(widthX, height, lengthZ),
          [prodMat, prodMat, shelfFrameMat, shelfFrameMat, prodMat, prodMat]
        );
        body.position.y = height / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        g.add(body);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(widthX + 0.06, 0.06, lengthZ + 0.06), shelfFrameMat);
        cap.position.y = height + 0.03;
        cap.castShadow = true;
        cap.receiveShadow = true;
        g.add(cap);

        scene.add(g);
        addFurnitureShadow(x, z, widthX + 0.25, lengthZ + 0.25, 0, 0.64, true);
        addCollider(x, z, widthX + 0.08, lengthZ + 0.08, "shelf");
      }

      buildGondola(-2.4, -0.8, 7.2, 1.82, 0);
      buildGondola( 1.2, -0.8, 7.2, 1.82, 1);
      buildGondola( 4.3,  2.2, 4.4, 1.78, 2);

      // =========================================================================
      // 8. BEVERAGE COOLERS (Dimmer atmospheric emissive glow + Louvered Cabinet Texture)
      // =========================================================================
      const coolerBodyMat = new THREE.MeshPhongMaterial({ map: makeCoolerCabinetTexture(), shininess: 24 });
      const coolerHeaderMat = new THREE.MeshBasicMaterial({ color: 0x5ab2db });
      const coolerDoorTextures = [0, 1, 2, 3].map((i) => makeCoolerDoorTexture(i));

      function buildCoolerBank(x, z, count, rotY = 0) {
        const doorW = 1.05;
        const h = 2.38;
        const d = 0.85;
        const totalW = count * doorW;

        const group = new THREE.Group();
        group.position.set(x, 0, z);
        group.rotation.y = rotY;

        const cabinet = new THREE.Mesh(new THREE.BoxGeometry(totalW + 0.14, h, d), coolerBodyMat);
        cabinet.position.y = h / 2;
        cabinet.castShadow = true;
        cabinet.receiveShadow = true;
        group.add(cabinet);

        const doorGeo = new THREE.PlaneGeometry(doorW - 0.06, h - 0.28);
        for (let i = 0; i < count; i++) {
          const tex = coolerDoorTextures[(i + Math.abs(Math.round(x))) % coolerDoorTextures.length];
          const doorMat = new THREE.MeshPhongMaterial({
            map: tex,
            emissive: new THREE.Color(0x3a94bd),
            emissiveMap: tex,
            emissiveIntensity: 0.36,
            shininess: 50,
          });
          const door = new THREE.Mesh(doorGeo, doorMat);
          door.position.set(-totalW / 2 + doorW * (i + 0.5), h / 2 + 0.02, d / 2 + 0.01);
          group.add(door);
        }

        const header = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.16, 0.04), coolerHeaderMat);
        header.position.set(0, h - 0.08, d / 2 + 0.01);
        group.add(header);

        scene.add(group);
        if (Math.abs(Math.sin(rotY)) > 0.5) {
          addFurnitureShadow(x, z, d + 0.2, totalW + 0.2, 0, 0.52, false);
          addCollider(x, z, d + 0.1, totalW + 0.15, "cooler");
        } else {
          addFurnitureShadow(x, z, totalW + 0.2, d + 0.2, 0, 0.52, false);
          addCollider(x, z, totalW + 0.15, d + 0.1, "cooler");
        }
      }

      buildCoolerBank(-1.6, -8.45, 4, 0);
      buildCoolerBank( 3.2, -8.45, 3, 0);
      buildCoolerBank( 6.45, -4.2, 4, -Math.PI / 2);

      // =========================================================================
      // 9. ABANDONED DEBRIS (Shared Geometries & Realistic Cardboard Texture)
      // =========================================================================
      const cardboardMat = new THREE.MeshLambertMaterial({ map: makeCardboardTexture() });
      const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
      const debrisBoxes = [
        [-0.7, 2.7, 0.55, 0.42, 0.48, 0.3],
        [-3.9, 3.6, 0.50, 0.38, 0.44, -0.4],
        [ 2.7, -4.6, 0.62, 0.46, 0.52, 0.2],
        [ 2.9, -4.1, 0.42, 0.32, 0.38, 0.7],
        [-5.6, -4.8, 0.58, 0.44, 0.50, -0.2],
        [-5.2, -5.3, 0.44, 0.34, 0.40, 0.5],
      ];
      debrisBoxes.forEach(([x, z, w, h, d, ry]) => {
        const m = new THREE.Mesh(unitBoxGeo, cardboardMat);
        m.scale.set(w, h, d);
        m.position.set(x, h / 2, z);
        m.rotation.y = ry;
        m.castShadow = true;
        m.receiveShadow = true;
        scene.add(m);
        addFurnitureShadow(x, z, w, d, ry, 0.50, true);
      });

      // Overturned convenience store shopping basket (with ventilated molded plastic texture!)
      const basketGroup = new THREE.Group();
      const basketPlasticMat = new THREE.MeshLambertMaterial({ map: makeBasketMeshTexture() });
      const basketHandleMat = new THREE.MeshPhongMaterial({ color: 0x94a3b8, shininess: 45 });
      const bw = 0.52, bh = 0.30, bd = 0.38, bt = 0.025;
      const bBottom = new THREE.Mesh(new THREE.BoxGeometry(bw, bt, bd), basketPlasticMat);
      bBottom.position.y = -bh / 2;
      const bWallL = new THREE.Mesh(new THREE.BoxGeometry(bt, bh, bd), basketPlasticMat);
      bWallL.position.x = -bw / 2;
      const bWallR = bWallL.clone();
      bWallR.position.x = bw / 2;
      const bWallF = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bt), basketPlasticMat);
      bWallF.position.z = bd / 2;
      const bWallB = bWallF.clone();
      bWallB.position.z = -bd / 2;
      const bHandle = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.72, 0.02, 0.02), basketHandleMat);
      bHandle.position.set(0, bh / 2 + 0.02, bd / 2 + 0.02);
      basketGroup.add(bBottom, bWallL, bWallR, bWallF, bWallB, bHandle);
      basketGroup.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      basketGroup.position.set(-0.42, 0.21, 0.95);
      basketGroup.rotation.set(0.15, 0.65, 1.38);
      scene.add(basketGroup);
      addFurnitureShadow(-0.42, 0.95, 0.42, 0.42, 0.65, 0.46, true);

      // Shared geometries & materials for scattered floor debris (zero redundant buffers)
      const canGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.13, 7);
      const bagGeo = new THREE.BoxGeometry(0.17, 0.035, 0.22);
      const debrisMats = [0xb91c1c, 0xca8a04, 0x1d4ed8, 0x15803d, 0xc2410c].map(
        (col) => new THREE.MeshLambertMaterial({ color: col })
      );
      const debrisRand = seededRand(505);
      for (let i = 0; i < 28; i++) {
        const sx = (debrisRand() - 0.5) * (STORE_W - 2.2);
        const sz = (debrisRand() - 0.5) * (STORE_D - 2.4);
        const isCan = i % 3 === 0;
        const mesh = new THREE.Mesh(isCan ? canGeo : bagGeo, debrisMats[i % debrisMats.length]);
        mesh.position.set(sx, isCan ? 0.04 : 0.02, sz);
        mesh.rotation.y = debrisRand() * Math.PI * 2;
        if (isCan) mesh.rotation.z = Math.PI / 2;
        scene.add(mesh);
      }

      // =========================================================================

      // 10. LOOTABLE SUPPLIES (10 Grounded Type-Specific 3D Models + Glow & Outline)
      // =========================================================================
      const lootSpecs = [
        { id: "water",    name: "น้ำดื่มแพ็ค (Bottled Water)",     nameTh: "น้ำดื่มแพ็ค",       nameEn: "Bottled Water",  loc: "หน้าตู้แช่ด้านหลัง",   locTh: "หน้าตู้แช่ด้านหลัง",   locEn: "Back Cooler Floor",  pos: [-1.5,  0.00, -7.75], rotY:  0.18, color: 0x38bdf8, shape: "bottle", support: "none" },
        { id: "noodles",  name: "บะหมี่ถ้วย (Cup Noodles)",         nameTh: "บะหมี่ถ้วย",        nameEn: "Cup Noodles",    loc: "ชั้นขนมด้านขวา",      locTh: "ชั้นขนมด้านขวา",      locEn: "Right Snack Shelf",  pos: [ 3.65, 0.92,  2.40], rotY: -0.45, color: 0xf97316, shape: "cup",    support: "trayX+" },
        { id: "medkit",   name: "ชุดปฐมพยาบาล (Medkit)",            nameTh: "ชุดปฐมพยาบาล",      nameEn: "First-Aid Kit",  loc: "หลังเคาน์เตอร์คิดเงิน", locTh: "หลังเคาน์เตอร์คิดเงิน", locEn: "Checkout Counter",   pos: [-4.95, 0.99,  6.40], rotY:  0.22, color: 0xef4444, shape: "box",    support: "none" },
        { id: "battery",  name: "ถ่านไฟฉาย AA (Batteries)",         nameTh: "ถ่านไฟฉาย AA",      nameEn: "AA Batteries",   loc: "หน้าเคาน์เตอร์",       locTh: "หน้าเคาน์เตอร์",       locEn: "Front Counter",      pos: [-3.95, 0.99,  7.45], rotY: -0.35, color: 0xfacc15, shape: "pack",   support: "none" },
        { id: "canned",   name: "ปลากระป๋อง (Canned Food)",         nameTh: "ปลากระป๋อง",        nameEn: "Canned Food",    loc: "ทางเดินกลางซ้าย",      locTh: "ทางเดินกลางซ้าย",      locEn: "Left-Center Aisle",  pos: [-1.72, 0.92, -0.60], rotY:  0.60, color: 0xfb7185, shape: "can",    support: "trayX-" },
        { id: "energy",   name: "เครื่องดื่มชูกำลัง (Energy Drink)", nameTh: "เครื่องดื่มชูกำลัง", nameEn: "Energy Drink",   loc: "ลังหน้าตู้แช่ขวา",     locTh: "ลังหน้าตู้แช่ขวา",     locEn: "Right Cooler Crate", pos: [ 5.82, 0.42, -3.60], rotY: -0.25, color: 0x22c55e, shape: "bottle", support: "crate" },
        { id: "snacks",   name: "ขนมอบกรอบ (Snack Pack)",           nameTh: "ขนมอบกรอบ",         nameEn: "Snack Pack",     loc: "หัวชั้นขนม",           locTh: "หัวชั้นขนม",           locEn: "Gondola Endcap",     pos: [-2.40, 0.92,  2.95], rotY:  0.12, color: 0xf59e0b, shape: "pack",   support: "trayZ-" },
        { id: "bandages", name: "ผ้าพันแผล (Bandages)",             nameTh: "ผ้าพันแผล",         nameEn: "Bandages",       loc: "ชั้นของใช้ตรงกลาง",    locTh: "ชั้นของใช้ตรงกลาง",    locEn: "Center Shelf",       pos: [ 0.52, 0.92, -2.20], rotY: -0.52, color: 0xe2e8f0, shape: "box",    support: "trayX+" },
        { id: "radio",    name: "วิทยุสื่อสาร (Walkie-Talkie)",     nameTh: "วิทยุสื่อสาร",      nameEn: "Walkie-Talkie",  loc: "ลังมุมซ้ายหลัง",       locTh: "ลังมุมซ้ายหลัง",       locEn: "Back-Left Crate",    pos: [-5.55, 0.44, -4.80], rotY:  0.48, color: 0x3ddc84, shape: "pack",   support: "none" },
        { id: "ammo",     name: "กล่องเสบียงฉุกเฉิน (Supply Case)",  nameTh: "กล่องเสบียงฉุกเฉิน", nameEn: "Supply Case",    loc: "มุมตู้แช่ขวาหลัง",     locTh: "มุมตู้แช่ขวาหลัง",     locEn: "Back-Right Corner",  pos: [ 4.20, 0.00, -7.60], rotY: -0.32, color: 0xa78bfa, shape: "box",    support: "none" },
      ];

      const trayShelfMat = new THREE.MeshPhongMaterial({ color: 0x6f7882, shininess: 22 });
      const trayLipGeo = new THREE.BoxGeometry(0.38, 0.035, 0.34);
      const trayBackGeo = new THREE.BoxGeometry(0.38, 0.07, 0.02);

      function addLootSupport(spec) {
        if (spec.support === "none") return;
        const [x, y, z] = spec.pos;
        if (spec.support === "crate") {
          const crate = new THREE.Mesh(unitBoxGeo, cardboardMat);
          crate.scale.set(0.50, y, 0.46);
          crate.position.set(x, y / 2, z);
          crate.rotation.y = 0.14;
          scene.add(crate);
        } else {
          // Small protruding metal display tray attached to the gondola shelf
          const tray = new THREE.Group();
          tray.position.set(x, y - 0.018, z);
          const base = new THREE.Mesh(trayLipGeo, trayShelfMat);
          tray.add(base);
          const lip = new THREE.Mesh(trayBackGeo, trayShelfMat);
          lip.position.set(0, 0.03, 0.16);
          tray.add(lip);
          if (spec.support === "trayX+") tray.rotation.y = -Math.PI / 2;
          else if (spec.support === "trayX-") tray.rotation.y = Math.PI / 2;
          scene.add(tray);
        }
      }

  lootSpecs.forEach(addLootSupport);

  const lootSlots = lootSpecs.map((s) => ({
    pos: s.pos.slice(),
    rotY: s.rotY,
    loc: s.loc,
    locTh: s.locTh,
    locEn: s.locEn,
  }));

      const ZOMBIE_AVG_COUNT = 3;
      const ZOMBIE_SPAWN_POINTS = [
        { x:  3.8, z: -6.2, axis: "x", range: 1.4, variant: 0, label: "Back-Right Cooler" },
        { x:  0.6, z: -6.4, axis: "x", range: 1.5, variant: 1, label: "Back-Center Cooler" },
        { x: -1.8, z: -6.5, axis: "x", range: 1.4, variant: 2, label: "Back-Left Cooler" },
        { x:  4.2, z: -1.2, axis: "z", range: 1.6, variant: 0, label: "Right Aisle Mid" },
        { x:  3.6, z:  3.8, axis: "z", range: 1.4, variant: 1, label: "Front-Right Aisle" },
        { x: -4.7, z: -3.2, axis: "z", range: 1.6, variant: 2, label: "Back-Left Aisle" },
      ];

  // Ensure every spawn point has y = 0.0 for unified multi-floor engine
  const normalizedSpawns = ZOMBIE_SPAWN_POINTS.map((sp) => ({ ...sp, y: 0.0 }));

      // Fast 2D ray-vs-AABB line-of-sight check (so flashlight doesn't lure through solid shelves)
      function hasLineOfSight(x0, z0, x1, z1) {
        const dx = x1 - x0;
        const dz = z1 - z0;
        for (let i = 0; i < colliders.length; i++) {
          const b = colliders[i];
          if (b.label === "counter") continue; // Can shine over low checkout counter
          let tmin = 0;
          let tmax = 1;
          if (Math.abs(dx) < 1e-6) {
            if (x0 < b.minX || x0 > b.maxX) continue;
          } else {
            let t1 = (b.minX - x0) / dx;
            let t2 = (b.maxX - x0) / dx;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
            if (tmin > tmax) continue;
          }
          if (Math.abs(dz) < 1e-6) {
            if (z0 < b.minZ || z0 > b.maxZ) continue;
          } else {
            let t1 = (b.minZ - z0) / dz;
            let t2 = (b.maxZ - z0) / dz;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
            if (tmin > tmax) continue;
          }
          if (tmin <= tmax && tmax >= 0 && tmin <= 1) return false;
        }
        return true;
      }

      function isSpotClear(x, z, pad = 0.5) {
        const halfW = STORE_W / 2 - pad - 0.18;
        const halfD = STORE_D / 2 - pad - 0.18;
        if (x < -halfW || x > halfW || z < -halfD || z > halfD) return false;
        for (let i = 0; i < colliders.length; i++) {
          const b = colliders[i];
          if (x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad) {
            return false;
          }
        }
        return true;
      }

      function resolveEntityCollisions(pos, radius) {
        const halfW = STORE_W / 2 - radius - 0.18;
        const halfD = STORE_D / 2 - radius - 0.18;
        pos.x = THREE.MathUtils.clamp(pos.x, -halfW, halfW);
        pos.z = THREE.MathUtils.clamp(pos.z, -halfD, halfD);

        for (let i = 0; i < colliders.length; i++) {
          const b = colliders[i];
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

      function checkMeleeWallHit(fwd) {
        const halfW = STORE_W / 2 - 0.16;
        const halfD = STORE_D / 2 - 0.16;
        for (let step = 0.4; step <= 1.85; step += 0.18) {
          const sx = camera.position.x + fwd.x * step;
          const sy = camera.position.y + fwd.y * step;
          const sz = camera.position.z + fwd.z * step;
          if (sy < 0.05 || sy > STORE_H - 0.1) return { x: sx, y: sy, z: sz };
          if (sx <= -halfW || sx >= halfW || sz <= -halfD || sz >= halfD) return { x: sx, y: sy, z: sz };
          if (sy < 2.2) {
            for (let i = 0; i < colliders.length; i++) {
              const b = colliders[i];
              if (sx >= b.minX && sx <= b.maxX && sz >= b.minZ && sz <= b.maxZ) {
                return { x: sx, y: sy, z: sz };
              }
            }
          }
        }
        return null;
      }

  function getExtraLootSlots() {
    const extra = [];
    const existing = lootSlots.slice();
    for (let k = 0, tries = 0; k < 5 && tries < 200; tries++) {
      const x = -5.6 + Math.random() * 11.4;
      const z = -7.6 + Math.random() * 14.2;
      if (!isSpotClear(x, z, 0.5)) continue;
      if (Math.hypot(x - PLAYER_SPAWN.x, z - PLAYER_SPAWN.z) < 3.0) continue;
      if (existing.some((sl) => Math.hypot(sl.pos[0] - x, sl.pos[2] - z) < 1.2)) continue;
      const slot = {
        pos: [x, 0, z],
        rotY: Math.random() * Math.PI * 2,
        loc: "พื้นในร้าน",
        locTh: "พื้นในร้าน",
        locEn: "Store Floor",
      };
      existing.push(slot);
      extra.push(slot);
      k++;
    }
    return extra;
  }

  const tmpColorA = new THREE.Color();
  const tmpColorB = new THREE.Color();
  const colNightWin = new THREE.Color(0x5575ad);
  const colTwilightWin = new THREE.Color(0xe68449);
  const colDayWin = new THREE.Color(0xfff4de);
  const colNightHemi = new THREE.Color(0x3a4d6e);
  const colDayHemi = new THREE.Color(0x9fb8d8);
  const colNightFog = new THREE.Color(0x060a12);
  const colDayFog = new THREE.Color(0x1f2836);
  let lastBackdropHour = -999;

  function applyTimeOfDay({ dayAmt, twilight, nightAmt, hour, syncAtmosphericFog }) {
    tmpColorA.copy(colNightWin).lerp(colTwilightWin, twilight);
    tmpColorB.copy(tmpColorA).lerp(colDayWin, dayAmt);
    windowLight.color.copy(tmpColorB);
    windowLight.intensity = 0.48 + twilight * 0.48 + dayAmt * 1.25;

    hemiLight.color.copy(colNightHemi).lerp(colDayHemi, dayAmt);
    hemiLight.intensity = 0.20 + twilight * 0.08 + dayAmt * 0.34;

    scene.fog.color.copy(colNightFog).lerp(colDayFog, dayAmt * 0.85);
    syncAtmosphericFog();
    scene.background.copy(scene.fog.color);

    exteriorStreet.update(dayAmt, twilight, nightAmt);

    const dirShiftX = 0.06 + twilight * 0.16 + dayAmt * 0.24;
    const dirScaleX = 1.0 + twilight * 0.14 + dayAmt * 0.22;
    const dirOpMult = 0.72 + twilight * 0.16 + dayAmt * 0.34;
    for (let i = 0; i < furnitureDirShadows.length; i++) {
      const fs = furnitureDirShadows[i];
      fs.mesh.position.x = fs.baseX + dirShiftX;
      fs.mesh.scale.x = fs.baseW * dirScaleX;
      fs.mat.opacity = Math.min(0.78, fs.baseStrength * dirOpMult);
    }

    if (Math.abs(hour - lastBackdropHour) >= 0.08) {
      lastBackdropHour = hour;
      streetBackdrop.redraw(hour);
    }
  }

  function updateScene(dt, elapsed) {
    if (flickerLight) {
      const n = Math.sin(elapsed * 21.3) * Math.sin(elapsed * 6.7);
      const dip = n > 0.68 ? 0.10 : 0.42;
      flickerLight.intensity = dip;
      flickerTubeMat.color.setHex(dip < 0.2 ? 0x384954 : 0xcceeff);
    }
  }

  function drawMinimapScene(rCtx, scale) {
    rCtx.fillStyle = "rgba(180, 200, 220, 0.14)";
    rCtx.strokeStyle = "rgba(220, 235, 250, 0.48)";
    rCtx.lineWidth = 1.5;
    rCtx.fillRect((-STORE_W / 2) * scale, (-STORE_D / 2) * scale, STORE_W * scale, STORE_D * scale);
    rCtx.strokeRect((-STORE_W / 2) * scale, (-STORE_D / 2) * scale, STORE_W * scale, STORE_D * scale);

    rCtx.fillStyle = "rgba(200, 215, 230, 0.34)";
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      rCtx.fillRect(b.minX * scale, b.minZ * scale, (b.maxX - b.minX) * scale, (b.maxZ - b.minZ) * scale);
    }

    // Exit door indicator on left storefront wall
    rCtx.fillStyle = "#3ddc84";
    rCtx.fillRect((-STORE_W / 2 - 0.1) * scale, (4.5 - 1.1) * scale, 3, 2.2 * scale);
  }

  return {
    id: "store",
    sceneLabelTh: "ฉากร้านสะดวกซื้อ",
    sceneLabelEn: "Convenience Store Scene",
    exitHintTh: "เก็บของแล้วออกทางประตูหน้าร้าน",
    width: STORE_W,
    depth: STORE_D,
    height: STORE_H,
    floor1H: STORE_H,
    floor2Y: null,
    hasSecondFloor: false,
    radarScale: 6.2,
    playerSpawn: PLAYER_SPAWN,
    colliders,
    roomDoors: [],
    lightSwitches: [],
    doorOpenUniforms: [],
    doorUniformIndex: {},
    exitDoorObj,
    lootSlots,
    getExtraLootSlots,
    zombieSpawnPoints: normalizedSpawns,
    zombieAvgCount: ZOMBIE_AVG_COUNT,
    getFloorNum: () => 1,
    getGroundY: () => 0.0,
    isInStairWell: () => false,
    isOnStair: () => false,
    getStairRampY: () => 0.0,
    resolveEntityCollisions: (pos, radius) => {
      resolveEntityCollisions(pos, radius);
      return 0.0;
    },
    hasLineOfSight: (x0, z0, x1, z1) => hasLineOfSight(x0, z0, x1, z1),
    isWallBlocking2D: () => false,
    isSpotClear: (x, z, pad = 0.5) => isSpotClear(x, z, pad),
    checkMeleeWallHit,
    getMultiFloorSteerTarget: (zx, zy, zz, tx, ty, tz) => ({ x: tx, z: tz }),
    setLightCircuitState: () => {},
    randomizeCeilingLights,
    getActiveLights: () => [windowLight, coolerLight, steadyCeilingLight, flickerLight],
    getPrimaryWindowLight: () => windowLight,
    applyTimeOfDay,
    update: updateScene,
    drawMinimapScene,
    i18nOverrides: {
      th: {
        btnStart: "เริ่มสำรวจร้าน",
        hudObjDesc: "เก็บเสบียงฉุกเฉินในร้านสะดวกซื้อร้าง",
        missionName: "ปฏิบัติการ: เสบียงคืนเงียบสงัด",
        missionLocation: "📍 ร้านสะดวกซื้อร้าง — ซอยสาทร 11, กรุงเทพฯ",
        journalDiary: "“ไฟดับทั้งซอยมาเกือบสองอาทิตย์แล้ว น้ำสะอาดกับยาในที่หลบภัยแทบไม่เหลือ... คืนนี้ฉันต้องแอบเข้ามารื้อค้นร้านสะดวกซื้อร้าง ข้างในเงียบผิดปกติ แต่ตามซอกชั้นวางมีเงาพวกติดเชื้อยืนนิ่งอยู่ พวกมันหูไวและไวต่อแสงไฟฉายมาก ถ้าจำเป็นต้องผ่านให้ปาของล่อเสียงไปทางอื่น หรือฟาดให้พวกมันล้มลงคลานแล้วรีบโกยเสบียงออกมาให้เร็วที่สุด”",
        journalObjText: "เก็บเสบียงฉุกเฉินในร้านให้ได้มากที่สุดแล้วหลบหนีออกทางประตูหน้าร้าน",
        guideMove: "🕹️ <strong>เดิน &amp; ย่อง:</strong> WASD (หรือ Joystick) + กด <strong>Shift ค้าง</strong> เพื่อย่องเบา",
        doorInteractName: "🚪 ประตูหน้าร้าน (ทางออก)",
        exitModalBadge: "🚪 ประตูหน้าร้าน",
        exitModalTitle: "ยืนยันการออกจากร้าน?",
        btnConfirmExit: "🚪 หลบหนีออกจากร้าน",
        debugLightsTitle: "💡 ทดสอบระบบแสงในร้าน",
        btnDebugLights: "สุ่มไฟเพดานที่ยังติดอยู่ใหม่ 🎲",
      },
      en: {
        btnStart: "Start Raid",
        hudObjDesc: "Scavenge emergency supplies inside the abandoned store",
        missionName: "Operation: Silent Restock",
        missionLocation: "📍 Abandoned Convenience Store — Soi Sathorn 11, Bangkok",
        journalDiary: "“Power's been out across the block for nearly two weeks, and our shelter is almost out of clean water and meds... Tonight I have to slip into the abandoned convenience store. It's eerily quiet inside, but infected silhouettes are standing motionless between the aisles. They react fast to sound and flashlight beams—toss decoys to draw them away, or knock them into a crawl and get out alive.”",
        journalObjText: "Scavenge as many emergency supplies as you can and escape through the front door.",
        guideMove: "🕹️ <strong>Move &amp; Sneak:</strong> WASD (or Joystick) + hold <strong>Shift</strong> to crouch quietly",
        doorInteractName: "🚪 Store Exit Door",
        exitModalBadge: "🚪 EXIT DOOR",
        exitModalTitle: "Leave the Store?",
        btnConfirmExit: "🚪 Escape Store",
        debugLightsTitle: "💡 Store Lights Debug",
        btnDebugLights: "Randomize Working Ceiling Lights 🎲",
      },
    },
  };
}
