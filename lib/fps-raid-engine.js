import {
  RaidSessionStore,
  generateRaidLootForCategory,
  HANDS_ITEM_DEF,
  BATON_ITEM_DEF,
  VITALS_RATE_PER_SEC,
  getItemUseEffect,
  applyConsumableEffect,
  getInventorySortRank,
  createDebugInventoryItem,
} from "./index.js";
import { mountFpsRaidDOM } from "./fps-raid-dom.js";

/**
 * Unified FPS Raid Engine shared across all indoor raid scenes
 * (House, Convenience Store, and any future location scenes).
 *
 * @param {(ctx: object) => object} createSceneFn Scene builder factory
 */
const glbCache = new Map();

function markGlbCached(gltf) {
  if (!gltf || !gltf.scene || typeof gltf.scene.traverse !== "function") return;
  const texKeys = [
    "map",
    "normalMap",
    "bumpMap",
    "roughnessMap",
    "metalnessMap",
    "emissiveMap",
    "alphaMap",
    "aoMap",
    "envMap",
  ];
  gltf.scene.traverse((obj) => {
    if (obj.geometry) {
      obj.geometry.userData = obj.geometry.userData || {};
      obj.geometry.userData.__cachedGlb = true;
    }
    const mats = Array.isArray(obj.material)
      ? obj.material
      : obj.material
        ? [obj.material]
        : [];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m) continue;
      for (let k = 0; k < texKeys.length; k++) {
        const tex = m[texKeys[k]];
        if (tex) {
          tex.userData = tex.userData || {};
          tex.userData.__cachedGlb = true;
        }
      }
    }
  });
}

function loadGlbCached(url) {
  if (glbCache.has(url)) return glbCache.get(url);
  const THREE = globalThis.THREE;
  const promise = new Promise((resolve, reject) => {
    if (!THREE || !THREE.GLTFLoader) {
      reject(new Error("THREE.GLTFLoader is not available"));
      return;
    }
    new THREE.GLTFLoader().load(
      url,
      (gltf) => {
        markGlbCached(gltf);
        resolve(gltf);
      },
      undefined,
      (err) => {
        glbCache.delete(url);
        reject(err);
      }
    );
  });
  glbCache.set(url, promise);
  return promise;
}

export function launchFpsRaid(createSceneFn, options = {}) {
  const THREE = globalThis.THREE;
  if (!THREE) {
    throw new Error("launchFpsRaid requires Three.js (global THREE).");
  }

  const mountRoot = options.root || document.body;
  const assetBase = options.assetBaseUrl
    ? String(options.assetBaseUrl).replace(/\/?$/, "/")
    : "";
  const sessionStore = options.sessionStore || RaidSessionStore;
  const generateLoot = options.generateLoot || generateRaidLootForCategory;
  const preferencesStore = options.preferencesStore || {
    get(key) {
      try { return localStorage.getItem(key); } catch (_) { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch (_) {}
    },
    remove(key) {
      try { localStorage.removeItem(key); } catch (_) {}
    },
  };
  let disposed = false;
  let rafId = null;
  let pausedFrameDirty = true;
  let introFrameCount = 0;
  function markPausedFrameDirty() {
    pausedFrameDirty = true;
  }
  const cleanups = [];
  function addManagedListener(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  }

  // Mount shared HUD, Modals & Overlays DOM
  mountFpsRaidDOM(mountRoot);

      // 0. INTERNATIONALIZATION (TH / EN)
      // =========================================================================
      const I18N = {
        th: {
          hudObjTitle: "🎯 ภารกิจหลัก",
          hudObjDesc: "เก็บเสบียงฉุกเฉินในบ้านพักอาศัย 2 ชั้น",
          hudMenuBtn: "⚙️ MENU (ESC)",
          hudCrouch: "ย่องเบา",
          hudHolding: "✋ ถืออยู่:",
          hudMelee: "ตี",
          hudShove: "ผลัก",
          hudThrowAction: "ปา",
          hudThrow: "สลับของ",
          hudThrowReady: "สลับของ",
          hudBag: "กระเป๋า",
          hudFlash: "ไฟฉาย",
          pickupEmpty: "ไม่พบของใกล้ๆ",
          pickupIdle: "กดเก็บ ({key})",
          pickupReady: "แตะ / กด {key} เพื่อเก็บ",
          gyroSubOn: "(Gyro + ลากจอปรับศูนย์ได้)",
          gyroSubOff: "(ลากจอ / เปิด Gyro)",
          journalStamp: "📓 บันทึกผู้รอดชีวิต — วันที่ 19",
          missionName: "ปฏิบัติการ: บ้านร้างหมู่บ้านจัดสรร",
          missionLocation: "📍 บ้านเดี่ยว 2 ชั้น — หมู่บ้านสุขสบาย วิลล์ ซอย 4",
          missionDate: "19 ธ.ค. 2026",
          journalDiary: "“อาหารและยาที่หลบภัยใกล้หมดแล้ว คืนนี้ฉันแอบปีนรั้วเข้ามาสำรวจบ้านเดี่ยว 2 ชั้นในโครงการบ้านจัดสรรที่เจ้าของอพยพออกไปตั้งแต่สัปดาห์แรก ชั้นล่างมีโถงรับแขก โต๊ะอาหาร ห้องครัว และห้องส้วม ส่วนบันไดไม้ด้านขวาขึ้นไปชั้น 2 ที่มีห้องนอนใหญ่ ห้องนอนเล็ก และห้องน้ำพร้อมฝักบัว ได้ยินเสียงฝีเท้าลากอยู่ทั้งสองชั้น ต้องย่องเบาและระวังช่วงทางขึ้นลงบันไดให้ดี”",
          journalObjHead: "🎯 เป้าหมายภารกิจ",
          journalObjText: "สำรวจทั้งชั้น 1 และชั้น 2 เก็บเสบียงฉุกเฉินให้ได้มากที่สุดแล้วหลบหนีออกทางประตูหน้าบ้าน",
          debugLogLabel: "🛠️ แสดง Debug Log บนหน้าจอ (FPS / พิกัด / AI)",
          gfxPresetLabel: "🎨 กราฟิก (Preset)",
          groundShadowsLabel: "🌑 เงาจำลองบนพื้นตามทิศแสง (A+B — ลื่น 60 FPS)",
          flashShadowsLabel: "🔦 เงาจริงจากไฟฉาย (SpotLight ShadowMap)",
          volFogLabel: "🌫️ หมอกฟุ้ง & ลำแสงไฟฉายตามระยะ (Volumetric Fog)",
          reflectionsLabel: "✨ เงาสะท้อนพื้น/กระจก/เคาน์เตอร์ (Reflections)",
          bagTitle: "กระเป๋า & อุปกรณ์ (INVENTORY)",
          closeBtn: "ปิด ✕",
          pauseTitle: "⏸️ หยุดเกม — ตั้งค่า & DEBUG",
          resumeTop: "เล่นต่อ ✕",
          langLabel: "🌐 ภาษา / Language",
          tabControls: "⌨️ ตั้งค่าปุ่ม (Controls)",
          tabGraphics: "🎨 กราฟิก",
          tabDebug: "🛠️ Debug",
          disableZombiesLabel: "🚫 ปิดการเกิดซอมบี้ (No Zombies)",
          toastZombiesOff: "ปิดการเกิดซอมบี้แล้ว (0 ตัว)",
          toastZombiesOn: "เปิดการเกิดซอมบี้แล้ว",
          resetBinds: "รีเซ็ตปุ่มเริ่มต้น ↺",
          fixedTitle: "🔒 การควบคุมมาตรฐาน (ปรับปุ่มไม่ได้)",
          fixedMouse: "🖱️ <strong>เลื่อนเมาส์ (ไม่ต้องคลิกค้าง):</strong> หันหน้ากล้อง 360° (คลิกหน้าจอเกมเพื่อล็อกเมาส์)",
          fixedEsc: "⎋ <strong>ปุ่ม ESC:</strong> หยุดเกม / เปิด-ปิดเมนูตั้งค่าและ Debug",
          fixedMobile: "📱 <strong>หน้าจอสัมผัส / มือถือ:</strong> Joystick ซ้ายล่างเพื่อเดิน, ลากที่ว่างหรือเปิด Gyro (ยึดมุมปัจจุบันเป็นศูนย์และลากปรับศูนย์ได้), แตะที่ไอเทมในระยะเอื้อมเพื่อเก็บ และปุ่มโค้ง 1/4 วงกลมมุมขวาล่าง",
          joyModeLabel: "🕹️ โหมดคันโยก",
          joyModeStrafe: "↔️ สไลด์",
          joyModeClock: "🚗 ขับรถ (8 ทิศ)",
          joyModeHintStrafe: "ดันซ้าย/ขวา = เดินสไลด์ข้าง · หันกล้องด้วยการลากจอหรือ Gyro",
          joyModeHintClock: "N/S หน้า-ถอยตรง · W/E สไลด์ซ้ายขวา · NW สไลด์ขวา+หันซ้าย · NE สไลด์ซ้าย+หันขวา · SW อยู่กับที่หันซ้าย · SE อยู่กับที่หันขวา (ใช้ร่วมกับลากจอ/Gyro ได้)",
          toastJoyStrafe: "🕹️ โหมดคันโยก: สไลด์ซ้าย/ขวา",
          toastJoyClock: "🚗 โหมดคันโยก: ขับรถ 8 ทิศ (NEWS)",
          themeModeLabel: "🌓 โหมดสีแผนที่",
          themeTime: "🕒 เวลาจริง",
          themeSystem: "📱 ระบบ",
          themeLight: "☀️ สว่าง",
          themeDark: "🌙 มืด",
          toastThemeChanged: "🌓 บันทึกโหมดสีแผนที่แล้ว (มีผลเมื่อกลับหน้าแผนที่)",
          dbgHpLabel: "❤️ ปรับค่า HP",
          dbgHungerLabel: "🍖 ปรับค่าความอิ่ม (Hunger)",
          dbgAddItemTitle: "🎒 เพิ่มไอเทมเข้ากระเป๋า (Debug)",
          dbgAddMed: "+ 🩹 ยา",
          dbgAddFood: "+ 🥫 อาหาร",
          dbgAddThrow: "+ 🥫 ของปา",
          dbgResetAllTitle: "💣 ล้างข้อมูลทั้งหมด (เซฟ + กระเป๋า + สถิติ + ตั้งค่า)",
          dbgResetAllBtn: "💣 Reset ข้อมูลทุกอย่าง",
          timeOfDayLabel: "🕒 เวลาของวัน (Time of Day)",
          btnTimeNow: "🕐 เวลาปัจจุบัน",
          presetDawn: "🌅 06:15 เช้ามืด",
          presetNoon: "☀️ 12:30 เที่ยง",
          presetDusk: "🌆 18:48 พลบค่ำ",
          presetNight: "🌙 23:00 กลางคืน",
          debugLightsTitle: "💡 ทดสอบระบบแสงในบ้าน",
          btnDebugLights: "สุ่มไฟในบ้านที่ยังติดอยู่ใหม่ 🎲",
          resumeBtn: "▶ เล่นต่อ (Resume)",
          restartBtn: "↻ เริ่มใหม่",
          resetAllSettingsBtn: "⚙️ รีเซ็ตตั้งค่า",
          guideLook: "🖱️ <strong>หันหน้า (PC):</strong> เลื่อนเมาส์ได้เลย (ไม่ต้องคลิกค้าง) — กด <strong>ESC</strong> หยุดเกม / ตั้งค่าปุ่ม &amp; Debug",
          guideMove: "🕹️ <strong>เดินขึ้นลงบันได &amp; ย่อง:</strong> WASD (หรือ Joystick) + กด <strong>Shift ค้าง</strong> เพื่อย่องเบา",
          guideMelee: "🏏 <strong>ตีซอมบี้ (คลิกซ้าย) / ปาของ (Q) / กระเป๋า (B) / ไฟฉาย (F) / เก็บของ (E)</strong>",
          btnStart: "เริ่มสำรวจบ้าน",
          btnInstallPwa: "📲 ติดตั้งแอป (PWA)",
          btnStartGyro: "เริ่มด้วย Gyroscope 📱",
          gameoverTitle: "คุณถูกผู้ติดเชื้อรุมทำร้าย",
          btnRestartOver: "เริ่มสำรวจใหม่อีกครั้ง ↻",
          listeningKey: "กดปุ่มหรือคลิก...",
          toastTimeNow: "ตั้งเวลาเป็นเวลาปัจจุบันแล้ว ({time})",
          toastLangChanged: "เปลี่ยนภาษาเป็นภาษาไทยแล้ว",
          toastDebugOn: "เปิดแสดง Debug Log แล้ว",
          toastDebugOff: "ปิดแสดง Debug Log แล้ว",
          tabAudio: "🔊 เสียง",
          audioMusicLabel: "🎵 เพลงประกอบ (Music / BGM)",
          audioEffectLabel: "💥 เสียงเอฟเฟกต์ (Effect / SFX)",
          audioAmbientLabel: "🌧️ เสียงสภาพแวดล้อม (Ambient)",
          audioSoonTag: "พร้อมรองรับ",
          hudObjEscape: "หลบหนี",
          doorInteractName: "🚪 ประตูหน้าบ้าน (ทางออก)",
          doorInteractSub: "แตะ / กด {key} เพื่อหลบหนี",
          exitModalBadge: "🚪 ประตูหน้าบ้าน",
          exitModalTitle: "ยืนยันการออกจากบ้าน?",
          btnConfirmExit: "🚪 หลบหนีออกจากบ้าน",
          btnCancelExit: "อยู่สำรวจต่อ",
          btnBackToMap: "🗺️ กลับแผนที่",
          btnReturnMap: "🗺️ กลับหน้าแผนที่",
          bannerGrabbed: "⚠️ ถูกผู้ติดเชื้อคว้าตัว — รีบผลักออกและรักษาระยะ!",
          bannerDowned: "🏏 ฟาดผู้ติดเชื้อล้มลงคลานแล้ว — เกิดเสียงดัง!",
          bannerDistracted: "🎯 เสียงล่อสำเร็จ — ผู้ติดเชื้อหันไปทางอื่นแล้ว!",
          bannerLightLure: "⚡ แสงไฟฉายล่อผู้ติดเชื้อ — รีบปิดไฟ!",
          bannerPursuit: "🚨 ผู้ติดเชื้อกำลังไล่ล่า — ซ่อนตัวหรือย่องเบา!",
          bannerFootsteps: "🔊 ได้ยินเสียงฝีเท้า — ผู้ติดเชื้อกำลังเดินมาตรวจ",
        },
        en: {
          hudObjTitle: "🎯 OBJECTIVE",
          hudObjDesc: "Scavenge emergency supplies in the 2-story suburban house",
          hudObjEscape: "Escape",
          doorInteractName: "🚪 Front Exit Door",
          doorInteractSub: "Tap / Press {key} to escape",
          exitModalBadge: "🚪 FRONT DOOR",
          exitModalTitle: "Leave the House?",
          btnConfirmExit: "🚪 Escape Now",
          btnCancelExit: "Stay & Scavenge",
          hudMenuBtn: "⚙️ MENU (ESC)",
          hudCrouch: "CROUCH",
          hudHolding: "✋ HELD:",
          hudMelee: "HIT",
          hudShove: "SHOVE",
          hudThrowAction: "THROW",
          hudThrow: "SWAP",
          hudThrowReady: "SWAP",
          hudBag: "BAG",
          hudFlash: "LIGHT",
          pickupEmpty: "No item nearby",
          pickupIdle: "Pick up ({key})",
          pickupReady: "Tap / Press {key} to pick up",
          gyroSubOn: "(Gyro + Drag to recenter)",
          gyroSubOff: "(Drag / Enable Gyro)",
          journalStamp: "📓 SURVIVOR LOG — DAY 19",
          missionName: "Operation: Silent Subdivision",
          missionLocation: "📍 2-Story Detached House — Suksabai Ville Soi 4",
          missionDate: "Dec 19, 2026",
          journalDiary: "“Our shelter is nearly out of food and medicine. Tonight I slipped over the fence into an abandoned 2-story house inside Suksabai Ville housing estate. Downstairs has the living hall, dining table, kitchen, and restroom; the stairs lead up to the master bedroom, small bedroom, and shower bathroom. I can hear footsteps shuffling on both floors—stay quiet and watch the stairwell.”",
          journalObjHead: "🎯 MISSION OBJECTIVE",
          journalObjText: "Search both 1F & 2F to scavenge as many supplies as you can and escape through the front door.",
          debugLogLabel: "🛠️ Show Debug Log on HUD (FPS / Pos / AI)",
          gfxPresetLabel: "🎨 Graphics Preset",
          groundShadowsLabel: "🌑 Ground Shadows (Fast A+B — 60 FPS)",
          flashShadowsLabel: "🔦 Flashlight Real Shadows (ShadowMap)",
          volFogLabel: "🌫️ Volumetric Fog & Flashlight Beam",
          reflectionsLabel: "✨ Surface Reflections (Floor / Glass / Counter)",
          bagTitle: "INVENTORY & EQUIPMENT",
          closeBtn: "Close ✕",
          pauseTitle: "⏸️ PAUSED — SETTINGS & DEBUG",
          resumeTop: "Resume ✕",
          langLabel: "🌐 Language / ภาษา",
          tabControls: "⌨️ Controls",
          tabAudio: "🔊 Audio",
          tabGraphics: "🎨 Graphics",
          tabDebug: "🛠️ Debug",
          disableZombiesLabel: "🚫 Disable Zombie Spawning",
          toastZombiesOff: "Zombie spawning disabled (0 active)",
          toastZombiesOn: "Zombie spawning enabled",
          audioMusicLabel: "🎵 Music / BGM",
          audioEffectLabel: "💥 Sound Effects (SFX)",
          audioAmbientLabel: "🌧️ Ambient Environment",
          audioSoonTag: "Ready",
          resetBinds: "Reset Defaults ↺",
          fixedTitle: "🔒 Standard Controls (Non-Rebindable)",
          fixedMouse: "🖱️ <strong>Move Mouse (no hold needed):</strong> Free 360° camera look (click canvas for Pointer Lock)",
          fixedEsc: "⎋ <strong>ESC Key:</strong> Pause game &amp; toggle Settings / Debug menu",
          fixedMobile: "📱 <strong>Touch / Mobile:</strong> Bottom-left Joystick to move, drag or enable Gyro (uses current view as center; drag shifts center), tap an item within reach to pick it up, and bottom-right 1/4-circle radial buttons",
          joyModeLabel: "🕹️ Joystick Mode",
          joyModeStrafe: "↔️ Strafe",
          joyModeClock: "🚗 Drive (8-Dir)",
          joyModeHintStrafe: "Push left/right = strafe sideways · look by dragging the screen or Gyro",
          joyModeHintClock: "N/S forward/back · W/E strafe · NW slide R+turn L · NE slide L+turn R · SW turn L in place · SE turn R in place (works with drag-look/Gyro)",
          toastJoyStrafe: "🕹️ Joystick mode: Strafe left/right",
          toastJoyClock: "🚗 Joystick mode: 8-Dir Drive (NEWS)",
          themeModeLabel: "🌓 Map Theme",
          themeTime: "🕒 Real Time",
          themeSystem: "📱 System",
          themeLight: "☀️ Light",
          themeDark: "🌙 Dark",
          toastThemeChanged: "🌓 Map theme saved (applies on the Map page)",
          dbgHpLabel: "❤️ Adjust HP",
          dbgHungerLabel: "🍖 Adjust Hunger",
          dbgAddItemTitle: "🎒 Add Item to Bag (Debug)",
          dbgAddMed: "+ 🩹 Medkit",
          dbgAddFood: "+ 🥫 Food",
          dbgAddThrow: "+ 🥫 Throwable",
          dbgResetAllTitle: "💣 Wipe All Data (Save + Bag + Stats + Settings)",
          dbgResetAllBtn: "💣 Reset All Data",
          timeOfDayLabel: "🕒 Time of Day",
          btnTimeNow: "🕐 Current Time",
          presetDawn: "🌅 06:15 Dawn",
          presetNoon: "☀️ 12:30 Noon",
          presetDusk: "🌆 18:48 Dusk",
          presetNight: "🌙 23:00 Night",
          debugLightsTitle: "💡 House Lighting Debug",
          btnDebugLights: "Randomize Working Lights 🎲",
          resumeBtn: "▶ Resume",
          restartBtn: "↻ Restart",
          resetAllSettingsBtn: "⚙️ Reset Settings",
          guideLook: "🖱️ <strong>Look (PC):</strong> Move mouse freely (no click-hold) — press <strong>ESC</strong> for Pause / Settings &amp; Debug",
          guideMove: "🕹️ <strong>Move, Stairs &amp; Sneak:</strong> WASD (or Joystick) + hold <strong>Shift</strong> to crouch quietly",
          guideMelee: "🏏 <strong>Melee (Left Click) / Throw (Q) / Bag (B) / Light (F) / Pick Up (E)</strong>",
          btnStart: "Start House Raid",
          btnInstallPwa: "📲 Install App (PWA)",
          btnStartGyro: "Start with Gyroscope 📱",
          gameoverTitle: "Overwhelmed by the Infected",
          btnRestartOver: "Try Again ↻",
          listeningKey: "Press key or click...",
          toastTimeNow: "Time set to current local time ({time})",
          toastLangChanged: "Language switched to English",
          toastDebugOn: "Debug Log enabled",
          toastDebugOff: "Debug Log hidden",
          btnBackToMap: "🗺️ Back to Map",
          btnReturnMap: "🗺️ Return to Map",
          bannerGrabbed: "BITTEN / GRABBED — KEEP DISTANCE!",
          bannerDowned: "🏏 INFECTED DOWNED (CRAWLING) — LOUD NOISE MADE!",
          bannerDistracted: "🎯 DISTRACTION NOISE — INFECTED LURED AWAY!",
          bannerLightLure: "⚡ FLASHLIGHT LURED INFECTED — TURN OFF LIGHT!",
          bannerPursuit: "HOSTILE PURSUIT — HIDE OR CROUCH QUIETLY",
          bannerFootsteps: "🔊 FOOTSTEPS HEARD — INFECTED INVESTIGATING",
        },
      };

      let currentLang = "th";
      try {
        const savedLang = preferencesStore.get("geo_zombie_lang_v1");
        if (savedLang === "en" || savedLang === "th") currentLang = savedLang;
      } catch (_) {}

      function t(key, vars) {
        const dict = I18N[currentLang] || I18N.th;
        let str = dict[key] !== undefined ? dict[key] : (I18N.th[key] || key);
        if (vars) {
          Object.keys(vars).forEach((k) => {
            str = str.replace(new RegExp(`\{${k}\}`, "g"), vars[k]);
          });
        }
        return str;
      }

      function getLootName(it) {
        if (!it) return "";
        return currentLang === "en" ? (it.nameEn || it.name) : (it.nameTh || it.name);
      }

      function getLootLoc(it) {
        if (!it) return "";
        return currentLang === "en" ? (it.locEn || it.loc) : (it.locTh || it.loc);
      }

      // 1. REALISTIC PROCEDURAL TEXTURES (Canvas2D + Bump Maps, Cached Once)
      // =========================================================================
      function seededRand(seed) {
        let s = seed % 2147483647;
        if (s <= 0) s += 2147483646;
        return () => {
          s = (s * 16807) % 2147483647;
          return (s - 1) / 2147483646;
        };
      }

      function makeFloorTextures() {
        const rand = seededRand(101);
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");

        const b = document.createElement("canvas");
        b.width = 512; b.height = 512;
        const bctx = b.getContext("2d");
        bctx.fillStyle = "#b0b0b0";
        bctx.fillRect(0, 0, 512, 512);

        const step = 128;
        for (let ty = 0; ty < 4; ty++) {
          for (let tx = 0; tx < 4; tx++) {
            const x = tx * step;
            const y = ty * step;
            const base = 114 + Math.floor((rand() - 0.5) * 18);
            const g = ctx.createLinearGradient(x, y, x + step, y + step);
            g.addColorStop(0, `rgb(${base + 12}, ${base + 5}, ${base - 6})`);
            g.addColorStop(1, `rgb(${base - 4}, ${base - 9}, ${base - 18})`);
            ctx.fillStyle = g;
            ctx.fillRect(x + 2, y + 2, step - 4, step - 4);

            // Subtle terrazzo / ceramic speckles & dust
            for (let s = 0; s < 65; s++) {
              const sx = x + 4 + rand() * (step - 8);
              const sy = y + 4 + rand() * (step - 8);
              const shade = rand() > 0.5 ? "rgba(255,244,225,0.06)" : "rgba(28,22,16,0.14)";
              ctx.fillStyle = shade;
              ctx.fillRect(sx, sy, 2 + rand() * 3, 2 + rand() * 3);
            }

            // Cracked tile detail on a couple of tiles
            if ((tx === 1 && ty === 2) || (tx === 3 && ty === 0)) {
              ctx.strokeStyle = "rgba(28, 24, 20, 0.72)";
              ctx.lineWidth = 1.6;
              bctx.strokeStyle = "#202020";
              bctx.lineWidth = 2;
              const pts = [
                [x + 12, y + 18], [x + 48, y + 54], [x + 74, y + 66], [x + 114, y + 108]
              ];
              ctx.beginPath(); bctx.beginPath();
              pts.forEach(([px, py], i) => {
                if (i === 0) { ctx.moveTo(px, py); bctx.moveTo(px, py); }
                else { ctx.lineTo(px, py); bctx.lineTo(px, py); }
              });
              ctx.stroke(); bctx.stroke();
            }
          }
        }

        // Deep dirty grout lines (color + bump)
        ctx.strokeStyle = "#2d2a26";
        ctx.lineWidth = 4;
        bctx.strokeStyle = "#303030";
        bctx.lineWidth = 5;
        for (let i = 0; i <= 512; i += step) {
          ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
          bctx.beginPath(); bctx.moveTo(i, 0); bctx.lineTo(i, 512); bctx.stroke();
          bctx.beginPath(); bctx.moveTo(0, i); bctx.lineTo(512, i); bctx.stroke();
        }

        // Dirt patches, boot scuffs, & dark dried stain
        for (let i = 0; i < 240; i++) {
          const x = rand() * 512;
          const y = rand() * 512;
          const r = 3 + rand() * 18;
          ctx.fillStyle = `rgba(34, 28, 22, ${0.03 + rand() * 0.1})`;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        // Subtle dried dark-reddish stain patch
        const sg = ctx.createRadialGradient(340, 390, 4, 340, 390, 38);
        sg.addColorStop(0, "rgba(72, 22, 18, 0.38)");
        sg.addColorStop(1, "rgba(72, 22, 18, 0)");
        ctx.fillStyle = sg;
        ctx.beginPath(); ctx.arc(340, 390, 38, 0, Math.PI * 2); ctx.fill();

        const map = new THREE.CanvasTexture(c);
        const bump = new THREE.CanvasTexture(b);
        [map, bump].forEach((t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(7, 9);
        });
        return { map, bump };
      }

      function makeWallTexture() {
        const rand = seededRand(202);
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");

        // Aged grimy concrete-plaster wall
        const g = ctx.createLinearGradient(0, 0, 0, 512);
        g.addColorStop(0, "#464c52");
        g.addColorStop(0.55, "#676b6d");
        g.addColorStop(0.88, "#525558");
        g.addColorStop(1, "#2a2e33");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 512);

        // Faded convenience store wall accent stripe near top (iconic Thai minimart vibe!)
        ctx.fillStyle = "rgba(180, 52, 42, 0.42)";
        ctx.fillRect(0, 52, 512, 18);
        ctx.fillStyle = "rgba(42, 130, 82, 0.38)";
        ctx.fillRect(0, 72, 512, 14);
        ctx.fillStyle = "rgba(218, 128, 42, 0.34)";
        ctx.fillRect(0, 88, 512, 10);

        // Water leaks / vertical grime streaks
        for (let i = 0; i < 42; i++) {
          const sx = rand() * 512;
          const sw = 4 + rand() * 14;
          const sh = 60 + rand() * 260;
          const lg = ctx.createLinearGradient(0, 0, 0, sh);
          lg.addColorStop(0, `rgba(22, 20, 18, ${0.12 + rand() * 0.16})`);
          lg.addColorStop(1, "rgba(22, 20, 18, 0)");
          ctx.fillStyle = lg;
          ctx.fillRect(sx, 0, sw, sh);
        }

        // Plaster grain
        for (let i = 0; i < 1200; i++) {
          ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.08)";
          ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
        }

        // Baseboard rubber trim
        ctx.fillStyle = "#1f2328";
        ctx.fillRect(0, 480, 512, 32);

        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(3, 1);
        return tex;
      }

      function makeCeilingTexture() {
        const rand = seededRand(303);
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#4c5257";
        ctx.fillRect(0, 0, 512, 512);

        const step = 128;
        for (let y = 0; y < 512; y += step) {
          for (let x = 0; x < 512; x += step) {
            const missing = (x === 256 && y === 128);
            if (missing) {
              ctx.fillStyle = "#090b0f";
              ctx.fillRect(x + 3, y + 3, step - 6, step - 6);
              // Faint exposed conduit pipe inside dark gap
              ctx.fillStyle = "#22272e";
              ctx.fillRect(x + 3, y + 48, step - 6, 12);
            } else {
              ctx.fillStyle = "#5a6065";
              ctx.fillRect(x + 3, y + 3, step - 6, step - 6);
              // Water-damage ring on some panels
              if (rand() < 0.35) {
                const wx = x + 30 + rand() * 68;
                const wy = y + 30 + rand() * 68;
                const rg = ctx.createRadialGradient(wx, wy, 4, wx, wy, 36);
                rg.addColorStop(0, "rgba(58, 44, 30, 0.34)");
                rg.addColorStop(1, "rgba(58, 44, 30, 0)");
                ctx.fillStyle = rg;
                ctx.beginPath(); ctx.arc(wx, wy, 36, 0, Math.PI * 2); ctx.fill();
              }
              // Acoustic pinholes
              for (let s = 0; s < 55; s++) {
                ctx.fillStyle = "rgba(15, 18, 22, 0.28)";
                ctx.fillRect(x + 6 + rand() * (step - 12), y + 6 + rand() * (step - 12), 2, 2);
              }
            }
          }
        }
        // T-bar grid
        ctx.strokeStyle = "#31373d";
        ctx.lineWidth = 5;
        for (let i = 0; i <= 512; i += step) {
          ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(6, 8);
        return tex;
      }

      function makeShelfProductsTexture(variant = 0) {
        const rand = seededRand(400 + variant * 53);
        const c = document.createElement("canvas");
        c.width = 512; c.height = 512;
        const ctx = c.getContext("2d");

        // Deep shadowed pegboard backplate
        ctx.fillStyle = "#101318";
        ctx.fillRect(0, 0, 512, 512);

        // Desaturated realistic Thai convenience store snack/noodle palettes
        const palettes = [
          ["#9e2a2b", "#c86d28", "#c99a2e", "#2d6a4f", "#274c77", "#6c3a5c"],
          ["#a8322d", "#b85d19", "#9e7b22", "#34623f", "#26547c", "#7f2b2b"],
          ["#943126", "#b9770e", "#2874a6", "#1e6f5c", "#7d3c50", "#8e4a23"],
        ];
        const pal = palettes[variant % palettes.length];
        const rows = 4;
        const rowH = 512 / rows;

        for (let r = 0; r < rows; r++) {
          const yTop = r * rowH;

          // Deep baked ambient occlusion shadow under upper shelf lip
          const sh = ctx.createLinearGradient(0, yTop, 0, yTop + rowH - 16);
          sh.addColorStop(0, "rgba(0,0,0,0.88)");
          sh.addColorStop(0.28, "rgba(12,14,18,0.38)");
          sh.addColorStop(0.82, "rgba(0,0,0,0.12)");
          sh.addColorStop(1, "rgba(0,0,0,0.52)");
          ctx.fillStyle = sh;
          ctx.fillRect(0, yTop, 512, rowH - 16);

          // Products (crinkled chip bags, cup noodles, cans, bottled drinks)
          let x = 10;
          while (x < 490) {
            if (rand() < 0.22) {
              x += 26 + rand() * 32; // Ransacked empty gap
              continue;
            }
            const col = pal[Math.floor(rand() * pal.length)];
            const kind = (r + variant) % 3;
            const w = kind === 0 ? 32 + rand() * 14 : 22 + rand() * 14;
            const h = kind === 1 ? 48 + rand() * 16 : 64 + rand() * 28;
            const py = yTop + rowH - 16 - h;

            // Cast drop-shadow behind & beneath item
            ctx.fillStyle = "rgba(0, 0, 0, 0.58)";
            ctx.fillRect(x + 4, py + 3, w, h);

            // Base color + realistic cylindrical/crinkled foil shading
            ctx.fillStyle = col;
            ctx.fillRect(x, py, w, h);

            const pg = ctx.createLinearGradient(x, py, x + w, py);
            pg.addColorStop(0, "rgba(0,0,0,0.42)");
            pg.addColorStop(0.26, "rgba(255,244,220,0.22)");
            pg.addColorStop(0.55, "rgba(0,0,0,0.05)");
            pg.addColorStop(1, "rgba(0,0,0,0.52)");
            ctx.fillStyle = pg;
            ctx.fillRect(x, py, w, h);

            // Vertical AO darkening near top & bottom of package
            const vg = ctx.createLinearGradient(x, py, x, py + h);
            vg.addColorStop(0, "rgba(0,0,0,0.34)");
            vg.addColorStop(0.2, "rgba(255,255,255,0.06)");
            vg.addColorStop(0.85, "rgba(0,0,0,0)");
            vg.addColorStop(1, "rgba(0,0,0,0.46)");
            ctx.fillStyle = vg;
            ctx.fillRect(x, py, w, h);

            // Foil crimp or cup lid
            ctx.fillStyle = kind === 0 ? "rgba(215,212,202,0.55)" : "rgba(235,230,220,0.78)";
            ctx.fillRect(x, py, w, 4);

            // Muted realistic brand label band
            ctx.fillStyle = "rgba(238, 232, 218, 0.80)";
            ctx.fillRect(x + 3, py + h * 0.28, w - 6, h * 0.28);
            ctx.fillStyle = col;
            ctx.fillRect(x + 5, py + h * 0.34, w - 10, 5);
            ctx.fillStyle = "rgba(20,24,30,0.75)";
            ctx.fillRect(x + 5, py + h * 0.46, (w - 10) * 0.68, 3);

            x += w + 3 + rand() * 5;
          }

          // Grimy metal shelf lip + worn yellow price rail
          ctx.fillStyle = "#7a8086";
          ctx.fillRect(0, yTop + rowH - 16, 512, 16);
          ctx.fillStyle = "#2f353b";
          ctx.fillRect(0, yTop + rowH - 16, 512, 2);
          ctx.fillStyle = "#a87e22";
          ctx.fillRect(0, yTop + rowH - 11, 512, 7);

          for (let px = 14; px < 485; px += 62) {
            ctx.fillStyle = "#dfd7b5";
            ctx.fillRect(px, yTop + rowH - 11, 30, 7);
            ctx.fillStyle = "#8c2323";
            ctx.fillRect(px + 3, yTop + rowH - 9, 13, 3);
          }
        }

        // Weathered steel uprights + corner grime
        ctx.fillStyle = "#4b525a";
        ctx.fillRect(0, 0, 9, 512);
        ctx.fillRect(503, 0, 9, 512);

        const tex = new THREE.CanvasTexture(c);
        tex.anisotropy = 4;
        return tex;
      }

      function makeCoolerDoorTexture(seed = 0) {
        const rand = seededRand(600 + seed * 37);
        const c = document.createElement("canvas");
        c.width = 256; c.height = 512;
        const ctx = c.getContext("2d");

        // Dimmer moody illuminated fridge interior
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0, "#b8e6fb");
        grad.addColorStop(0.5, "#6eaec9");
        grad.addColorStop(1, "#325870");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 512);

        const drinkColors = ["#b91c1c", "#15803d", "#1d4ed8", "#d97706", "#0284c7", "#7e22ce", "#0f766e"];
        const shelves = 6;
        for (let s = 0; s < shelves; s++) {
          const y = 30 + s * 76;
          // Wire rack + shadow
          ctx.fillStyle = "#1e293b";
          ctx.fillRect(10, y + 54, 236, 7);
          ctx.fillStyle = "rgba(0,0,0,0.32)";
          ctx.fillRect(10, y + 61, 236, 5);

          for (let bx = 18; bx < 224; bx += 25) {
            if (rand() < 0.2) continue;
            const col = drinkColors[(s + Math.floor(bx / 50) + seed) % drinkColors.length];
            const bh = 38 + Math.floor(rand() * 11);
            const by = y + 54 - bh;

            // Bottle body with cylindrical highlight
            ctx.fillStyle = col;
            ctx.fillRect(bx, by, 18, bh);
            ctx.fillStyle = "rgba(255,255,255,0.28)";
            ctx.fillRect(bx + 3, by, 4, bh);
            ctx.fillStyle = "rgba(0,0,0,0.3)";
            ctx.fillRect(bx + 14, by, 4, bh);

            // Neck & cap
            ctx.fillStyle = "#e2e8f0";
            ctx.fillRect(bx + 5, by - 6, 8, 6);
            // Label
            ctx.fillStyle = "rgba(255,255,255,0.82)";
            ctx.fillRect(bx + 1, by + bh * 0.35, 16, 12);
          }
        }

        // Condensation & dirt smudges on glass
        for (let i = 0; i < 65; i++) {
          ctx.fillStyle = `rgba(220, 240, 255, ${0.03 + rand() * 0.06})`;
          ctx.beginPath();
          ctx.arc(rand() * 256, rand() * 512, 8 + rand() * 24, 0, Math.PI * 2);
          ctx.fill();
        }

        // Aluminum frame + glass streak + handle
        ctx.strokeStyle = "#18202a";
        ctx.lineWidth = 16;
        ctx.strokeRect(8, 8, 240, 496);
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 2;
        ctx.strokeRect(16, 16, 224, 480);

        ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
        ctx.beginPath();
        ctx.moveTo(28, 18); ctx.lineTo(86, 18); ctx.lineTo(38, 494); ctx.lineTo(18, 494);
        ctx.closePath(); ctx.fill();

        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(220, 200, 10, 108);

        return new THREE.CanvasTexture(c);
      }

      function makeCardboardTexture() {
        const rand = seededRand(707);
        const c = document.createElement("canvas");
        c.width = 256; c.height = 256;
        const ctx = c.getContext("2d");

        ctx.fillStyle = "#8a6642";
        ctx.fillRect(0, 0, 256, 256);

        // Corrugated cardboard fibers
        for (let y = 0; y < 256; y += 3) {
          ctx.fillStyle = y % 6 === 0 ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.03)";
          ctx.fillRect(0, y, 256, 2);
        }
        // Packing tape seam across center
        ctx.fillStyle = "rgba(196, 164, 118, 0.62)";
        ctx.fillRect(0, 114, 256, 28);
        ctx.strokeStyle = "rgba(55, 38, 20, 0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.stroke();

        // Stencil shipping marks & dirt corners
        ctx.fillStyle = "rgba(24, 20, 16, 0.45)";
        ctx.fillRect(22, 26, 66, 10);
        ctx.fillRect(22, 42, 42, 6);
        for (let i = 0; i < 90; i++) {
          ctx.fillStyle = `rgba(30, 20, 12, ${rand() * 0.12})`;
          ctx.fillRect(rand() * 256, rand() * 256, 6 + rand() * 14, 6 + rand() * 14);
        }
        return new THREE.CanvasTexture(c);
      }

      function makeZombieTextures() {
        function makeShirtTex(baseHex, seed) {
          const rand = seededRand(seed);
          const sc = document.createElement("canvas");
          sc.width = 256; sc.height = 256;
          const ctx = sc.getContext("2d");

          ctx.fillStyle = baseHex;
          ctx.fillRect(0, 0, 256, 256);

          // Wrinkled T-shirt fabric folds & vertical drape AO
          const vAO = ctx.createLinearGradient(0, 0, 0, 256);
          vAO.addColorStop(0, "rgba(0,0,0,0.34)");
          vAO.addColorStop(0.22, "rgba(255,240,215,0.06)");
          vAO.addColorStop(0.75, "rgba(0,0,0,0.12)");
          vAO.addColorStop(1, "rgba(0,0,0,0.48)");
          ctx.fillStyle = vAO;
          ctx.fillRect(0, 0, 256, 256);

          for (let x = 0; x < 256; x += 14) {
            const fg = ctx.createLinearGradient(x, 0, x + 14, 0);
            fg.addColorStop(0, "rgba(0,0,0,0.14)");
            fg.addColorStop(0.5, "rgba(255,245,225,0.06)");
            fg.addColorStop(1, "rgba(0,0,0,0.12)");
            ctx.fillStyle = fg;
            ctx.fillRect(x, 0, 14, 256);
          }
          // Heavy street grime, sweat stains & dirt
          for (let i = 0; i < 220; i++) {
            const gx = rand() * 256;
            const gy = rand() * 256;
            const gr = 4 + rand() * 24;
            const g = ctx.createRadialGradient(gx, gy, 1, gx, gy, gr);
            g.addColorStop(0, `rgba(28, 22, 16, ${0.07 + rand() * 0.16})`);
            g.addColorStop(1, "rgba(28, 22, 16, 0)");
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2); ctx.fill();
          }
          // Dark dried reddish-brown blood splatters on chest & lower hem
          for (let i = 0; i < 22; i++) {
            const bx = 50 + rand() * 155;
            const by = 24 + rand() * 170;
            const bw = 4 + rand() * 14;
            const bh = 10 + rand() * 38;
            const bg = ctx.createLinearGradient(bx, by, bx, by + bh);
            bg.addColorStop(0, `rgba(76, 16, 14, ${0.42 + rand() * 0.3})`);
            bg.addColorStop(1, "rgba(44, 10, 10, 0)");
            ctx.fillStyle = bg;
            ctx.fillRect(bx, by, bw, bh);
          }
          // Crew-neck collar rim
          ctx.fillStyle = "rgba(28, 22, 16, 0.65)";
          ctx.beginPath();
          ctx.ellipse(128, 8, 42, 16, 0, 0, Math.PI);
          ctx.fill();
          return new THREE.CanvasTexture(sc);
        }

        // Frayed dark charcoal cargo shorts texture
        const randSh = seededRand(855);
        const shc = document.createElement("canvas");
        shc.width = 128; shc.height = 128;
        const shctx = shc.getContext("2d");
        shctx.fillStyle = "#36383a";
        shctx.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 120; i++) {
          shctx.fillStyle = randSh() > 0.5 ? "rgba(0,0,0,0.18)" : "rgba(180,170,155,0.06)";
          shctx.fillRect(randSh() * 128, randSh() * 128, 4 + randSh() * 12, 3 + randSh() * 10);
        }
        // Pocket seams & frayed dark cuff
        shctx.strokeStyle = "rgba(15,16,18,0.55)";
        shctx.lineWidth = 2;
        shctx.strokeRect(14, 34, 34, 42);
        shctx.strokeRect(80, 34, 34, 42);
        shctx.fillStyle = "rgba(12,12,12,0.5)";
        shctx.fillRect(0, 118, 128, 10);

        // Natural pale-tan bruised/dirty infected skin (matches Action Sheet!)
        const randSkin = seededRand(842);
        const skc = document.createElement("canvas");
        skc.width = 128; skc.height = 128;
        const skctx = skc.getContext("2d");
        skctx.fillStyle = "#968273";
        skctx.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 140; i++) {
          const sx = randSkin() * 128;
          const sy = randSkin() * 128;
          const sr = 3 + randSkin() * 14;
          skctx.fillStyle = randSkin() > 0.35
            ? `rgba(48, 38, 32, ${0.08 + randSkin() * 0.14})`
            : `rgba(98, 26, 24, ${0.08 + randSkin() * 0.14})`;
          skctx.beginPath(); skctx.arc(sx, sy, sr, 0, Math.PI * 2); skctx.fill();
        }

        // Realistic snarling infected face texture (matches Action Sheet!)
        const randFace = seededRand(888);
        const fc = document.createElement("canvas");
        fc.width = 256; fc.height = 256;
        const fctx = fc.getContext("2d");

        const skinGrad = fctx.createRadialGradient(128, 118, 18, 128, 128, 134);
        skinGrad.addColorStop(0, "#a48e7d");
        skinGrad.addColorStop(0.62, "#7e6b5e");
        skinGrad.addColorStop(1, "#453a34");
        fctx.fillStyle = skinGrad;
        fctx.fillRect(0, 0, 256, 256);

        // Dirt, veins & bruising
        for (let i = 0; i < 150; i++) {
          fctx.fillStyle = randFace() > 0.35
            ? `rgba(34, 26, 22, ${0.06 + randFace() * 0.14})`
            : `rgba(92, 22, 22, ${0.06 + randFace() * 0.12})`;
          fctx.beginPath();
          fctx.arc(randFace() * 256, randFace() * 256, 4 + randFace() * 15, 0, Math.PI * 2);
          fctx.fill();
        }

        // Furrowed angry brow & deep sunken dark eye sockets
        fctx.fillStyle = "rgba(24, 18, 16, 0.55)";
        fctx.fillRect(58, 84, 140, 14);
        [[86, 108], [170, 108]].forEach(([ex, ey]) => {
          const eg = fctx.createRadialGradient(ex, ey, 4, ex, ey, 28);
          eg.addColorStop(0, "rgba(8, 8, 8, 0.96)");
          eg.addColorStop(0.55, "rgba(32, 22, 20, 0.75)");
          eg.addColorStop(1, "rgba(32, 22, 20, 0)");
          fctx.fillStyle = eg;
          fctx.beginPath(); fctx.arc(ex, ey, 28, 0, Math.PI * 2); fctx.fill();
          // Pale dead iris
          fctx.fillStyle = "rgba(218, 212, 195, 0.82)";
          fctx.beginPath(); fctx.arc(ex, ey, 4.8, 0, Math.PI * 2); fctx.fill();
          fctx.fillStyle = "#181412";
          fctx.beginPath(); fctx.arc(ex, ey, 2.0, 0, Math.PI * 2); fctx.fill();
        });

        // Nose & gaunt hollow cheeks
        fctx.fillStyle = "rgba(26, 20, 18, 0.6)";
        fctx.beginPath();
        fctx.moveTo(128, 124); fctx.lineTo(118, 146); fctx.lineTo(138, 146);
        fctx.closePath(); fctx.fill();

        [[64, 150], [192, 150]].forEach(([cx, cy]) => {
          const cg = fctx.createRadialGradient(cx, cy, 4, cx, cy, 26);
          cg.addColorStop(0, "rgba(26, 20, 18, 0.55)");
          cg.addColorStop(1, "rgba(26, 20, 18, 0)");
          fctx.fillStyle = cg;
          fctx.beginPath(); fctx.arc(cx, cy, 26, 0, Math.PI * 2); fctx.fill();
        });

        // Wide roaring bloody mouth with teeth
        fctx.fillStyle = "#1a0606";
        fctx.beginPath();
        fctx.ellipse(128, 184, 36, 24, 0, 0, Math.PI * 2);
        fctx.fill();

        fctx.fillStyle = "#d8d0be";
        for (let tx = 98; tx <= 152; tx += 9) {
          fctx.fillRect(tx, 164, 6, 8 + (tx % 3));
          fctx.fillRect(tx + 1, 194, 5, 7);
        }

        // Blood smeared around mouth & dripping down chin
        const mg = fctx.createRadialGradient(128, 196, 12, 128, 208, 50);
        mg.addColorStop(0, "rgba(96, 14, 14, 0.78)");
        mg.addColorStop(1, "rgba(96, 14, 14, 0)");
        fctx.fillStyle = mg;
        fctx.beginPath(); fctx.arc(128, 208, 50, 0, Math.PI * 2); fctx.fill();

        return {
          shirts: [
            makeShirtTex("#7f6c53", 808), // Dirty khaki-tan T-shirt (exact Action Sheet look!)
            makeShirtTex("#6e5f4b", 819), // Weathered brown-tan T-shirt
            makeShirtTex("#776d5d", 831), // Grimy faded taupe T-shirt
          ],
          shorts: new THREE.CanvasTexture(shc),
          skin: new THREE.CanvasTexture(skc),
          face: new THREE.CanvasTexture(fc),
        };
      }

      function createDynamicStorefrontBackdrop() {
        const c = document.createElement("canvas");
        c.width = 512; c.height = 256; // Fast live redraw when dragging time slider
        const ctx = c.getContext("2d");
        const tex = new THREE.CanvasTexture(c);

        const rand = seededRand(909);
        // Distant Bangkok high-rise skyline silhouettes (behind the 3D shophouses)
        const towers = [];
        let tx = 4;
        while (tx < 508) {
          const w = 18 + Math.floor(rand() * 28);
          const h = 42 + Math.floor(rand() * 88);
          const hasSpire = rand() < 0.35;
          const wins = [];
          for (let wy = 212 - h + 8; wy < 205; wy += 9) {
            for (let wx = tx + 3; wx < tx + w - 4; wx += 6) {
              if (rand() < 0.20) wins.push([wx, wy]);
            }
          }
          towers.push({ x: tx, y: 212 - h, w, h, hasSpire, wins });
          tx += w + 3 + Math.floor(rand() * 10);
        }
        const stars = [];
        for (let i = 0; i < 42; i++) {
          stars.push([rand() * 512, rand() * 115, 0.7 + rand() * 1.1]);
        }

        function lerpArr(a, b, t) {
          return [
            a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t,
            a[2] + (b[2] - a[2]) * t,
          ];
        }
        function rgbStr(c) {
          return `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
        }
        function lerpRGB(a, b, t) {
          return rgbStr(lerpArr(a, b, t));
        }

        function redraw(hour) {
          const sunAngle = ((hour - 6) / 12) * Math.PI;
          const dayAmt = Math.max(0, Math.sin(sunAngle));
          const dawnPeak = Math.exp(-Math.pow((hour - 6.0) / 1.15, 2));
          const duskPeak = Math.exp(-Math.pow((hour - 18.4) / 1.15, 2));
          const twilight = Math.min(1, dawnPeak + duskPeak);
          const nightAmt = 1 - Math.min(1, dayAmt * 1.45 + twilight * 0.45);

          // Sky top -> mid -> horizon gradient: Dawn = cool blue-grey (ฟ้าเทา), Dusk = warm sunset orange (สีส้ม)
          const topBase = lerpArr(lerpArr([7, 11, 24], [30, 42, 62], dawnPeak), [26, 36, 72], duskPeak);
          const midBase = lerpArr(lerpArr([14, 20, 38], [78, 98, 122], dawnPeak), [108, 58, 66], duskPeak);
          const horBase = lerpArr(lerpArr([24, 30, 50], [152, 174, 196], dawnPeak), [232, 126, 64], duskPeak);
          const topCol = rgbStr(lerpArr(topBase, [62, 132, 212], dayAmt));
          const midCol = rgbStr(lerpArr(midBase, [132, 190, 238], dayAmt));
          const horCol = rgbStr(lerpArr(horBase, [218, 234, 248], dayAmt));

          const sky = ctx.createLinearGradient(0, 0, 0, 218);
          sky.addColorStop(0, topCol);
          sky.addColorStop(0.55, midCol);
          sky.addColorStop(1, horCol);
          ctx.fillStyle = sky;
          ctx.fillRect(0, 0, 512, 256);

          // Subtle stars at night
          if (nightAmt > 0.25) {
            ctx.fillStyle = `rgba(225, 238, 255, ${(nightAmt * 0.65).toFixed(2)})`;
            stars.forEach(([sx, sy, sr]) => ctx.fillRect(sx, sy, sr, sr));
          }

          // Soft hazy clouds
          const cloudCol = lerpRGB([28, 34, 52], [240, 246, 252], dayAmt);
          ctx.fillStyle = cloudCol;
          ctx.globalAlpha = 0.14 + dayAmt * 0.20 + twilight * 0.14;
          [[60, 52, 95, 16], [190, 36, 130, 18], [355, 62, 110, 15], [440, 40, 85, 14]].forEach(([cx, cy, cw, ch]) => {
            ctx.beginPath();
            ctx.ellipse(cx, cy, cw * 0.5, ch * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
          });
          ctx.globalAlpha = 1;

          // Distant Bangkok skyscraper silhouettes
          const towerCol = lerpRGB([12, 16, 28], [110, 126, 148], dayAmt);
          ctx.fillStyle = towerCol;
          towers.forEach((t) => {
            ctx.fillRect(t.x, t.y, t.w, t.h + 44);
            if (t.hasSpire) {
              ctx.fillRect(t.x + t.w * 0.5 - 1, t.y - 16, 2, 16);
              if (nightAmt > 0.2 || twilight > 0.2) {
                ctx.fillStyle = "rgba(255, 72, 62, 0.85)";
                ctx.fillRect(t.x + t.w * 0.5 - 1.5, t.y - 18, 3, 3);
                ctx.fillStyle = towerCol;
              }
            }
          });

          // Tiny distant tower window lights at dusk/night
          const winAlpha = Math.max(0, Math.min(0.65, nightAmt * 0.55 + twilight * 0.42));
          if (winAlpha > 0.05) {
            ctx.fillStyle = `rgba(255, 206, 132, ${winAlpha.toFixed(2)})`;
            towers.forEach((t) => {
              t.wins.forEach(([wx, wy]) => ctx.fillRect(wx, wy, 3, 4));
            });
          }

          // Horizon haze band
          const haze = ctx.createLinearGradient(0, 165, 0, 235);
          haze.addColorStop(0, "rgba(0,0,0,0)");
          haze.addColorStop(1, lerpRGB([18, 22, 34], [176, 194, 212], dayAmt));
          ctx.fillStyle = haze;
          ctx.fillRect(0, 165, 512, 91);

          tex.needsUpdate = true;
        }

        redraw(18.8);
        return { tex, redraw };
      }

      // =========================================================================
      // 2. AUDIO ENGINE: BGM + SFX + FUTURE AMBIENT (3-Channel Volume & Mute)
      // =========================================================================
      const DEFAULT_AUDIO_SETTINGS = {
        music:   { volume: 0.55, muted: false },
        effect:  { volume: 0.85, muted: false },
        ambient: { volume: 0.70, muted: false },
      };
      let audioSettings = {
        music:   { ...DEFAULT_AUDIO_SETTINGS.music },
        effect:  { ...DEFAULT_AUDIO_SETTINGS.effect },
        ambient: { ...DEFAULT_AUDIO_SETTINGS.ambient },
      };
      try {
        const savedAudio = JSON.parse(preferencesStore.get("geo_zombie_audio_v1") || "null");
        if (savedAudio && typeof savedAudio === "object") {
          ["music", "effect", "ambient"].forEach((ch) => {
            if (savedAudio[ch] && typeof savedAudio[ch] === "object") {
              if (typeof savedAudio[ch].volume === "number") {
                audioSettings[ch].volume = Math.max(0, Math.min(1, savedAudio[ch].volume));
              }
              if (typeof savedAudio[ch].muted === "boolean") {
                audioSettings[ch].muted = savedAudio[ch].muted;
              }
            }
          });
        }
      } catch (_) {}

      function saveAudioSettings() {
        preferencesStore.set("geo_zombie_audio_v1", JSON.stringify(audioSettings));
      }

      function getAudioChannelGain(ch) {
        const cfg = audioSettings[ch];
        if (!cfg || cfg.muted) return 0;
        return Math.max(0, Math.min(1, cfg.volume));
      }

      let audioCtx = null;
      let bgmAudio = null;
      let bgmStarted = false;

      function initBgmAudio() {
        if (!bgmAudio) {
          bgmAudio = new Audio(assetBase + "audio/behind_the_shelf.mp3");
          bgmAudio.loop = true;
          bgmAudio.preload = "auto";
          bgmAudio.volume = getAudioChannelGain("music");
          bgmAudio.muted = audioSettings.music.muted;
        }
      }

      function applyAudioSettingsUI() {
        initBgmAudio();
        const musicGain = getAudioChannelGain("music");
        bgmAudio.volume = musicGain;
        bgmAudio.muted = audioSettings.music.muted || musicGain <= 0.001;
        if (bgmStarted && !bgmAudio.muted && bgmAudio.paused) {
          bgmAudio.play().catch(() => {});
        }

        ["music", "effect", "ambient"].forEach((ch) => {
          const slider = document.getElementById(`audio-${ch}-slider`);
          const pctEl = document.getElementById(`audio-${ch}-pct`);
          const muteBtn = document.getElementById(`btn-mute-${ch}`);
          const pct = Math.round(audioSettings[ch].volume * 100);
          if (slider) slider.value = String(pct);
          if (pctEl) pctEl.textContent = audioSettings[ch].muted ? "MUTE" : `${pct}%`;
          if (muteBtn) {
            muteBtn.classList.toggle("muted", audioSettings[ch].muted);
            muteBtn.textContent = audioSettings[ch].muted ? "🔇 MUTE" : "🔊 ON";
          }
        });
        saveAudioSettings();
      }

      function ensureAudio() {
        if (!audioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) audioCtx = new AC();
        }
        if (audioCtx && audioCtx.state === "suspended") {
          audioCtx.resume().catch(() => {});
        }
        initBgmAudio();
        bgmStarted = true;
        bgmAudio.volume = getAudioChannelGain("music");
        bgmAudio.muted = audioSettings.music.muted || bgmAudio.volume <= 0.001;
        if (!bgmAudio.muted && bgmAudio.paused) {
          bgmAudio.play().catch(() => {});
        }
      }

      // Wire Audio Settings sliders & mute buttons
      ["music", "effect", "ambient"].forEach((ch) => {
        const slider = document.getElementById(`audio-${ch}-slider`);
        const muteBtn = document.getElementById(`btn-mute-${ch}`);
        if (slider) {
          ["pointerdown", "pointermove", "touchstart", "touchmove"].forEach((ev) => {
            slider.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
          });
          slider.addEventListener("input", () => {
            const v = Math.max(0, Math.min(1, Number(slider.value) / 100));
            audioSettings[ch].volume = v;
            if (v > 0 && audioSettings[ch].muted) audioSettings[ch].muted = false;
            ensureAudio();
            applyAudioSettingsUI();
          });
        }
        if (muteBtn) {
          muteBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            audioSettings[ch].muted = !audioSettings[ch].muted;
            ensureAudio();
            applyAudioSettingsUI();
          });
        }
      });
      applyAudioSettingsUI();

      function playTone(type, f0, f1, dur, vol, channel = "effect") {
        if (!audioCtx) return;
        const chGain = getAudioChannelGain(channel);
        const scaledVol = vol * chGain;
        if (scaledVol <= 0.0005) return;
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
        gain.gain.setValueAtTime(scaledVol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.01);
      }

      function playPickupSound() { playTone("triangle", 520, 920, 0.16, 0.14); }
      function playFootstep(crouch) { playTone("sine", crouch ? 72 : 102, 36, 0.065, crouch ? 0.028 : 0.06); }
      function playFlashlightClick() { playTone("square", 1450, 900, 0.025, 0.055); }
      function playDoorToggleSound(opening) {
        if (opening) {
          playTone("triangle", 190, 290, 0.14, 0.10);
          setTimeout(() => playTone("sine", 320, 180, 0.12, 0.07), 70);
        } else {
          playTone("triangle", 260, 120, 0.12, 0.11);
          setTimeout(() => playTone("square", 130, 58, 0.09, 0.12), 95);
        }
      }
      function playShoveHitSound() {
        playTone("sawtooth", 140, 42, 0.22, 0.18);
        playTone("square", 95, 32, 0.16, 0.14);
      }
      function playThrowSound() {
        playTone("sine", 340, 160, 0.12, 0.08);
      }
      function playClatterSound() {
        playTone("triangle", 820, 310, 0.11, 0.16);
        setTimeout(() => playTone("square", 640, 220, 0.09, 0.11), 85);
      }
      function playMeleeSwingSound() {
        playTone("sawtooth", 210, 70, 0.16, 0.14);
      }
      function playMeleeHitSound() {
        playTone("sawtooth", 170, 34, 0.28, 0.24);
        playTone("square", 110, 28, 0.22, 0.20);
      }

      // =========================================================================
      // 3. THREE.JS SCENE SETUP (Optimized for High Mobile Framerate)
      // =========================================================================
      const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
      const GFX_PRESETS = {
        lite:   { maxDpr: 1.0,  groundShadows: false, flashShadows: false, volumetricFog: false, reflections: false, shadowMapSize: 512 },
        medium: { maxDpr: 1.25, groundShadows: true,  flashShadows: false, volumetricFog: true,  reflections: true,  shadowMapSize: 512 },
        max:    { maxDpr: 1.75, groundShadows: true,  flashShadows: true,  volumetricFog: true,  reflections: true,  shadowMapSize: 1024 },
      };
      const defaultGfxPreset = isMobile ? "lite" : "max";
      let gfxSettings = { preset: defaultGfxPreset, ...GFX_PRESETS[defaultGfxPreset] };
      try {
        const savedGfx = JSON.parse(preferencesStore.get("geo_zombie_graphics_v1") || "null");
        if (savedGfx && typeof savedGfx === "object") {
          const base = GFX_PRESETS[savedGfx.preset] || GFX_PRESETS[defaultGfxPreset];
          gfxSettings = {
            preset: savedGfx.preset || defaultGfxPreset,
            maxDpr: typeof savedGfx.maxDpr === "number" ? savedGfx.maxDpr : base.maxDpr,
            groundShadows: typeof savedGfx.groundShadows === "boolean" ? savedGfx.groundShadows : base.groundShadows,
            flashShadows: typeof savedGfx.flashShadows === "boolean" ? savedGfx.flashShadows : base.flashShadows,
            volumetricFog: typeof savedGfx.volumetricFog === "boolean" ? savedGfx.volumetricFog : base.volumetricFog,
            reflections: typeof savedGfx.reflections === "boolean" ? savedGfx.reflections : base.reflections,
            shadowMapSize: typeof savedGfx.shadowMapSize === "number" ? savedGfx.shadowMapSize : base.shadowMapSize,
          };
        }
      } catch (_) {}

      if (isMobile && gfxSettings.shadowMapSize > 512) gfxSettings.shadowMapSize = 512;

      const canvas = document.getElementById("game-canvas");
      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !isMobile,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, gfxSettings.maxDpr));
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.16;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
      renderer.shadowMap.autoUpdate = false; // Zero GPU cost when flashlight or shadow toggle is OFF!

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x070a10);
      scene.fog = new THREE.FogExp2(0x090d14, 0.058);

      const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 92);
      scene.add(camera);

      // First-person Right-Hand Equipment Viewmodel (Baton / Bare Hand / Held Throwable Item)
      const batPivot = new THREE.Group();
      batPivot.position.set(0.34, -0.27, -0.44);
      batPivot.rotation.set(0.28, -0.22, 0.18);

      const fpSkinMat = new THREE.MeshPhongMaterial({ color: 0xd6a582, shininess: 18 });
      const fpSleeveMat = new THREE.MeshLambertMaterial({ color: 0x263140 });
      const fpCuffMat = new THREE.MeshLambertMaterial({ color: 0x1a222d });

      function buildForearmBase() {
        const g = new THREE.Group();
        const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.28, 8), fpSleeveMat);
        sleeve.position.set(0.02, -0.17, 0.09);
        sleeve.rotation.x = 0.55;
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.032, 8), fpCuffMat);
        cuff.position.set(0.012, -0.06, 0.03);
        cuff.rotation.x = 0.55;
        const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.038, 0.06, 8), fpSkinMat);
        wrist.position.set(0.006, -0.025, 0.01);
        wrist.rotation.x = 0.35;
        g.add(sleeve, cuff, wrist);
        return g;
      }

      // 1) Baton + Gripping Hand
      const batVisualGroup = new THREE.Group();
      {
        const fbArm = buildForearmBase();
        fbArm.userData.isFallbackHand = true;
        const fist = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.078, 0.068), fpSkinMat);
        fist.position.set(0.0, 0.025, 0.0);
        fist.userData.isFallbackHand = true;
        const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.048, 0.026), fpSkinMat);
        thumb.position.set(-0.032, 0.045, -0.018);
        thumb.rotation.z = -0.35;
        thumb.userData.isFallbackHand = true;
        batVisualGroup.add(fbArm, fist, thumb);

        const gripMat = new THREE.MeshPhongMaterial({ color: 0x1e293b, shininess: 18 });
        const collarMat = new THREE.MeshPhongMaterial({ color: 0x94a3b8, shininess: 65 });
        const woodMat = new THREE.MeshPhongMaterial({ color: 0x7c4a24, shininess: 32 });
        const bandMat = new THREE.MeshPhongMaterial({ color: 0xd97706, shininess: 40 });

        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.021, 0.14, 8), gripMat);
        grip.position.y = 0.02;
        const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.021, 0.022, 8), collarMat);
        pommel.position.y = -0.055;
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.021, 0.025, 8), collarMat);
        collar.position.y = 0.095;
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.021, 0.34, 8), woodMat);
        shaft.position.y = 0.275;
        const tipBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0258, 0.0258, 0.036, 8), bandMat);
        tipBand.position.y = 0.405;
        const tipCap = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), woodMat);
        tipCap.position.y = 0.445;
        batVisualGroup.add(pommel, grip, collar, shaft, tipBand, tipCap);
      }

      // 2) Bare Hand (clenched punching fist — curled fingers, knuckle ridge, thumb tucked across!)
      const bareHandGroup = new THREE.Group();
      {
        bareHandGroup.add(buildForearmBase());
        // Main clenched fist / palm block angled slightly inward like a ready punch
        const fistCore = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.082, 0.070), fpSkinMat);
        fistCore.position.set(0.0, 0.044, -0.014);
        fistCore.rotation.set(-0.22, 0.14, 0.08);
        bareHandGroup.add(fistCore);

        // 4 curled fingers tucked tightly into a clenched fist with prominent knuckles
        const fingerXs = [-0.030, -0.010, 0.010, 0.030];
        for (let fi = 0; fi < 4; fi++) {
          const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 7, 6), fpSkinMat);
          knuckle.position.set(fingerXs[fi], 0.082, -0.042);
          bareHandGroup.add(knuckle);

          const curledFinger = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.056, 0.026), fpSkinMat);
          curledFinger.position.set(fingerXs[fi], 0.056, -0.052);
          curledFinger.rotation.x = 0.24;
          bareHandGroup.add(curledFinger);
        }

        // Thumb folded tightly across the front of the curled fingers
        const thumbBase = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.034, 0.030), fpSkinMat);
        thumbBase.position.set(-0.046, 0.038, -0.032);
        thumbBase.rotation.set(-0.18, 0.35, -0.45);
        const thumbTip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.024, 0.024), fpSkinMat);
        thumbTip.position.set(-0.022, 0.046, -0.062);
        thumbTip.rotation.set(0.12, 0.15, 0.18);
        bareHandGroup.add(thumbBase, thumbTip);
      }
      bareHandGroup.visible = false;

      // 3) Hand holding a Throwable Item (can / bottle / cup / box / pack)
      const heldThrowGroup = new THREE.Group();
      const heldThrowMat = new THREE.MeshPhongMaterial({ color: 0xcbd5e1, shininess: 35 });
      const heldThrowMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10), heldThrowMat);
      heldThrowMesh.position.set(-0.01, 0.095, -0.025);
      {
        const fbArm2 = buildForearmBase();
        fbArm2.userData.isFallbackHand = true;
        const gripPalm = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.068, 0.068), fpSkinMat);
        gripPalm.position.set(0, 0.035, 0);
        gripPalm.userData.isFallbackHand = true;
        heldThrowGroup.add(fbArm2, gripPalm, heldThrowMesh);
      }
      heldThrowGroup.visible = false;

      batPivot.add(batVisualGroup, bareHandGroup, heldThrowGroup);
      camera.add(batPivot);

      // Powerful Tactical Flashlight (SpotLight with optional Real-Time ShadowMap)
      const flashlight = new THREE.SpotLight(0xfff5e4, 3.5, 18.5, Math.PI / 5.4, 0.45, 1.25);
      flashlight.visible = false;
      flashlight.castShadow = false;
      flashlight.shadow.mapSize.set(gfxSettings.shadowMapSize, gfxSettings.shadowMapSize);
      flashlight.shadow.camera.near = 0.25;
      flashlight.shadow.camera.far = 16.5;
      flashlight.shadow.bias = -0.0012;
      flashlight.shadow.radius = 2.0;
      const flashlightTarget = new THREE.Object3D();
      scene.add(flashlight);
      scene.add(flashlightTarget);
      flashlight.target = flashlightTarget;

      function makeVolumetricBeamTexture() {
        const c = document.createElement("canvas");
        c.width = 128; c.height = 256;
        const ctx = c.getContext("2d");
        const r = seededRand(774);
        const grad = ctx.createLinearGradient(0, 0, 0, 256);
        grad.addColorStop(0.00, "rgba(255, 246, 224, 0.0)");
        grad.addColorStop(0.06, "rgba(255, 246, 224, 0.85)");
        grad.addColorStop(0.28, "rgba(255, 240, 212, 0.48)");
        grad.addColorStop(0.62, "rgba(220, 232, 248, 0.16)");
        grad.addColorStop(1.00, "rgba(200, 220, 245, 0.0)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 128, 256);
        for (let i = 0; i < 60; i++) {
          const dx = r() * 128, dy = 18 + r() * 200;
          const dr = 3 + r() * 10;
          const a = (1 - dy / 256) * 0.12;
          ctx.fillStyle = `rgba(255, 250, 238, ${a.toFixed(3)})`;
          ctx.beginPath(); ctx.arc(dx, dy, dr, 0, Math.PI * 2); ctx.fill();
        }
        return new THREE.CanvasTexture(c);
      }
      const volBeamTex = makeVolumetricBeamTexture();

      const volInnerGeo = new THREE.ConeGeometry(0.42, 1.0, 16, 1, true);
      volInnerGeo.translate(0, -0.5, 0);
      volInnerGeo.rotateX(-Math.PI / 2);
      const volOuterGeo = new THREE.ConeGeometry(0.72, 1.0, 16, 1, true);
      volOuterGeo.translate(0, -0.5, 0);
      volOuterGeo.rotateX(-Math.PI / 2);

      const volInnerMat = new THREE.MeshBasicMaterial({
        map: volBeamTex, color: 0xfff2d6, transparent: true, opacity: 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      });
      const volOuterMat = new THREE.MeshBasicMaterial({
        map: volBeamTex, color: 0xcce0f5, transparent: true, opacity: 0.11,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      });

      const flashlightBeamGroup = new THREE.Group();
      flashlightBeamGroup.add(new THREE.Mesh(volInnerGeo, volInnerMat));
      flashlightBeamGroup.add(new THREE.Mesh(volOuterGeo, volOuterMat));
      flashlightBeamGroup.visible = false;
      scene.add(flashlightBeamGroup);

      // Method A+B Lightweight Ground Shadows (Floor-aware!)
      function makeSoftShadowTexture() {
        const c = document.createElement("canvas");
        c.width = 128; c.height = 128;
        const ctx = c.getContext("2d");
        const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
        g.addColorStop(0.0, "rgba(4, 6, 10, 0.88)");
        g.addColorStop(0.42, "rgba(4, 6, 10, 0.56)");
        g.addColorStop(0.75, "rgba(4, 6, 10, 0.20)");
        g.addColorStop(1.0, "rgba(4, 6, 10, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
        return new THREE.CanvasTexture(c);
      }
      const softShadowTex = makeSoftShadowTexture();
      const shadowPlaneGeo = new THREE.PlaneGeometry(1, 1);
      shadowPlaneGeo.rotateX(-Math.PI / 2);

      const furnitureShadowGroup = new THREE.Group();
      furnitureShadowGroup.visible = gfxSettings.groundShadows;
      scene.add(furnitureShadowGroup);
      const furnitureDirShadows = [];

  const reflectiveMats = [];
  const glassMats = [];

  // Build the location-specific 3D scene via injected scene builder
  const world = createSceneFn({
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
    textures: {
      seededRand,
      makeFloorTextures,
      makeWallTexture,
      makeCeilingTexture,
      makeShelfProductsTexture,
      makeCoolerDoorTexture,
      makeCardboardTexture,
      createDynamicStorefrontBackdrop,
    },
  });

  // Merge scene-specific i18n overrides
  if (world.i18nOverrides) {
    if (world.i18nOverrides.th) Object.assign(I18N.th, world.i18nOverrides.th);
    if (world.i18nOverrides.en) Object.assign(I18N.en, world.i18nOverrides.en);
  }

  const activeRaid = options.activeRaid || sessionStore.getActiveRaid(world.id || "store");
  function returnToMap() {
    if (typeof options.onExit === "function") {
      options.onExit(activeRaid.returnUrl || "/map");
      return;
    }
    window.location.href = activeRaid.returnUrl || "./raid-map.html";
  }

  // Bind scene geometry & helpers to local aliases for zero-overhead runtime access
  const HOUSE_W = world.width;
  const HOUSE_D = world.depth;
  const STORE_W = world.width;
  const STORE_D = world.depth;
  const STORE_H = world.height;
  const FLOOR1_H = world.floor1H;
  const FLOOR2_Y = world.hasSecondFloor ? world.floor2Y : 999;
  const PLAYER_SPAWN = world.playerSpawn;
  const colliders = world.colliders;
  const roomDoors = world.roomDoors || [];
  const lightSwitches = world.lightSwitches || [];
  const doorOpenUniforms = world.doorOpenUniforms || [];
  const doorUniformIndex = world.doorUniformIndex || {};
  const exitDoorObj = world.exitDoorObj;
  const lootSlots = world.lootSlots || [];
  const ZOMBIE_SPAWN_POINTS = world.zombieSpawnPoints || [];
  const ZOMBIE_AVG_COUNT = world.zombieAvgCount ?? 3;
  const getFloorNum = world.getFloorNum;
  const getGroundY = world.getGroundY;
  const isInStairWell = world.isInStairWell;
  const isOnStair = world.isOnStair;
  const getStairRampY = world.getStairRampY;
  const resolveEntityCollisions = world.resolveEntityCollisions;
  const hasLineOfSight = world.hasLineOfSight;
  const isWallBlocking2D = world.isWallBlocking2D || (() => false);
  const isSpotClear = world.isSpotClear;
  const checkMeleeWallHit = world.checkMeleeWallHit;
  const getMultiFloorSteerTarget = world.getMultiFloorSteerTarget;
  const setLightCircuitState = world.setLightCircuitState;
  const randomizeCeilingLights = world.randomizeCeilingLights;

  /**
   * Unified 3D direction-independent obstruction check for interactive triggers
   * (loot items on floors/shelves, wall switches, doors, and future triggers).
   * Returns true iff the 3D segment from camera eye to (tx, ty, tz) is not
   * blocked by any solid wall, closed room door, trigger-blocking collider,
   * or inter-floor slab. Does not rely on any trigger "front" normal.
   */
  function hasTriggerLineOfSight(tx, ty, tz, opts = null) {
    const x0 = camera.position.x;
    const y0 = camera.position.y;
    const z0 = camera.position.z;
    const dx = tx - x0;
    const dy = ty - y0;
    const dz = tz - z0;

    // 1) Multi-floor slab check (blocks reaching through 1F/2F and 2F/3F ceilings/floors outside stairwells)
    if (world.hasSecondFloor && FLOOR2_Y < 900) {
      if ((y0 < FLOOR1_H && ty > FLOOR2_Y) || (ty < FLOOR1_H && y0 > FLOOR2_Y)) {
        const slabMidY = (FLOOR1_H + FLOOR2_Y) * 0.5;
        const tSlab = (slabMidY - y0) / (dy || 1e-6);
        if (tSlab > 1e-3 && tSlab < 1 - 1e-3) {
          const sx = x0 + dx * tSlab;
          const sz = z0 + dz * tSlab;
          if (world.hitsFloorSlab ? world.hitsFloorSlab(sx, slabMidY, sz) : !isInStairWell(sx, sz)) return false;
        }
      }
      if (world.hasThirdFloor && world.floor2H != null && world.floor3Y != null) {
        if ((y0 < world.floor2H && ty > world.floor3Y) || (ty < world.floor2H && y0 > world.floor3Y)) {
          const slabMidY2 = (world.floor2H + world.floor3Y) * 0.5;
          const tSlab2 = (slabMidY2 - y0) / (dy || 1e-6);
          if (tSlab2 > 1e-3 && tSlab2 < 1 - 1e-3) {
            const sx2 = x0 + dx * tSlab2;
            const sz2 = z0 + dz * tSlab2;
            if (world.hitsFloorSlab ? world.hitsFloorSlab(sx2, slabMidY2, sz2) : !isInStairWell(sx2, sz2)) return false;
          }
        }
      }
    }

    // 2) 3D ray-vs-AABB against structural occluders (walls, closed doors, explicit trigger blockers)
    const ignoreCollider = opts && opts.ignoreCollider ? opts.ignoreCollider : null;
    const EPS_END = 1e-3;
    const EPS_PAD = 1e-4;
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (b.disabled || b === ignoreCollider) continue;
      if (b.label !== "wall" && b.label !== "room_door" && !b.blocksTrigger) continue;

      let tmin = 0;
      let tmax = 1;

      if (Math.abs(dx) < 1e-6) {
        if (x0 <= b.minX + EPS_PAD || x0 >= b.maxX - EPS_PAD) continue;
      } else {
        let t1 = (b.minX - x0) / dx;
        let t2 = (b.maxX - x0) / dx;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }

      if (b.minY !== undefined && b.maxY !== undefined) {
        if (Math.abs(dy) < 1e-6) {
          if (y0 <= b.minY + EPS_PAD || y0 >= b.maxY - EPS_PAD) continue;
        } else {
          let t1 = (b.minY - y0) / dy;
          let t2 = (b.maxY - y0) / dy;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          if (t1 > tmin) tmin = t1;
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) continue;
        }
      }

      if (Math.abs(dz) < 1e-6) {
        if (z0 <= b.minZ + EPS_PAD || z0 >= b.maxZ - EPS_PAD) continue;
      } else {
        let t1 = (b.minZ - z0) / dz;
        let t2 = (b.maxZ - z0) / dz;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }

      if (tmin <= tmax && tmax > EPS_END && tmin < 1 - EPS_END) {
        return false;
      }
    }
    return true;
  }

      let gameWon = false;
      // Spawn inside 1F front entrance foyer looking into the living hall & stairs
      
      const player = {
        pos: new THREE.Vector3(PLAYER_SPAWN.x, PLAYER_SPAWN.y, PLAYER_SPAWN.z),
        groundY: 0.0,
        radius: 0.36,
        yaw: PLAYER_SPAWN.yaw,
        pitch: PLAYER_SPAWN.pitch,
        crouching: false,
        hp: 100,
        stamina: 100,
        exhausted: false,
        noise: 0.08,
        runNoiseCooldown: 0,
        softNoiseCooldown: 0,
        bobPhase: 0,
        lastStepPhase: 0,
        flashlightOn: false,
        dead: false,
        hitShake: 0,
        hitFlashTimer: 0,
        shoveBannerTimer: 0,
        meleeCooldown: 0,
        batSwingTimer: 0,
        batSwingDuration: 0.44,
        batAnimType: "melee",
        batHitImpact: 0,
        meleeBannerTimer: 0,
        distractionBannerTimer: 0,
        inventory: [],
        equippedItem: null,
        prevEquippedItem: null,
      };

      const lootGeos = {
        bottle: new THREE.CylinderGeometry(0.055, 0.06, 0.24, 10),
        cup:    new THREE.CylinderGeometry(0.08, 0.058, 0.16, 10),
        can:    new THREE.CylinderGeometry(0.068, 0.068, 0.13, 10),
        pack:   new THREE.BoxGeometry(0.20, 0.22, 0.08),
        box:    new THREE.BoxGeometry(0.26, 0.16, 0.20),
      };

      function addLootSupport() {}

      function buildLootModel(spec) {
        const group = new THREE.Group();
        group.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
        group.rotation.y = spec.rotY || 0;

        const visualGroup = new THREE.Group();
        const outlineGroup = new THREE.Group();
        outlineGroup.visible = false;
        group.add(visualGroup);
        group.add(outlineGroup);

        const glowMats = [];
        const outlineMat = new THREE.MeshBasicMaterial({
          color: 0x5ef2a8,
          side: THREE.BackSide,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });

        function makePartMat(hex, opts = {}) {
          const col = new THREE.Color(hex);
          const m = new THREE.MeshPhongMaterial({
            color: col,
            emissive: col.clone().lerp(new THREE.Color(0xffffff), 0.18),
            emissiveIntensity: 0,
            shininess: opts.shininess !== undefined ? opts.shininess : 28,
            transparent: !!opts.transparent,
            opacity: opts.opacity !== undefined ? opts.opacity : 1,
          });
          glowMats.push(m);
          return m;
        }

        function addPart(geo, mat, px, py, pz, rx = 0, ry = 0, rz = 0, outlineScale = 1.13) {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(px, py, pz);
          m.rotation.set(rx, ry, rz);
          m.castShadow = true;
          m.receiveShadow = true;
          visualGroup.add(m);

          const om = new THREE.Mesh(geo, outlineMat);
          om.position.set(px, py, pz);
          om.rotation.set(rx, ry, rz);
          om.scale.setScalar(outlineScale);
          outlineGroup.add(om);
          return m;
        }

        let centerY = 0.14;

        switch (spec.typeId || spec.id) {
          case "water": {
            // 2x2 Bottled Water Pack resting on floor
            const bMat = makePartMat(0x67d3f8, { shininess: 75 });
            const lblMat = makePartMat(0x0284c7, { shininess: 35 });
            const capMat = makePartMat(0xe0f2fe, { shininess: 40 });
            const wrapMat = makePartMat(0xbae6fd, { transparent: true, opacity: 0.28, shininess: 90 });
            const bodyGeo = new THREE.CylinderGeometry(0.052, 0.054, 0.24, 10);
            const neckGeo = new THREE.CylinderGeometry(0.022, 0.048, 0.055, 9);
            const capGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.026, 9);
            const lblGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.075, 10);
            [[-0.06, -0.06], [0.06, -0.06], [-0.06, 0.06], [0.06, 0.06]].forEach(([bx, bz]) => {
              addPart(bodyGeo, bMat, bx, 0.12, bz, 0, 0, 0, 1.12);
              addPart(lblGeo, lblMat, bx, 0.13, bz, 0, 0, 0, 1.11);
              addPart(neckGeo, bMat, bx, 0.265, bz, 0, 0, 0, 1.14);
              addPart(capGeo, capMat, bx, 0.30, bz, 0, 0, 0, 1.18);
            });
            addPart(new THREE.BoxGeometry(0.24, 0.22, 0.24), wrapMat, 0, 0.115, 0, 0, 0, 0, 1.07);
            centerY = 0.16;
            break;
          }
          case "noodles": {
            // Iconic Cup Noodles with red-orange flavor band & foil lid
            const cupMat = makePartMat(0xf8fafc, { shininess: 18 });
            const bandMat = makePartMat(0xea580c, { shininess: 22 });
            const stripeMat = makePartMat(0xdc2626, { shininess: 24 });
            const lidMat = makePartMat(0xfef08a, { shininess: 48 });
            addPart(new THREE.CylinderGeometry(0.088, 0.062, 0.175, 12), cupMat, 0, 0.088, 0, 0, 0, 0, 1.12);
            addPart(new THREE.CylinderGeometry(0.082, 0.072, 0.068, 12), bandMat, 0, 0.105, 0, 0, 0, 0, 1.11);
            addPart(new THREE.CylinderGeometry(0.091, 0.088, 0.018, 12), stripeMat, 0, 0.168, 0, 0, 0, 0, 1.12);
            addPart(new THREE.CylinderGeometry(0.093, 0.093, 0.012, 12), lidMat, 0, 0.181, 0, 0, 0, 0, 1.13);
            centerY = 0.10;
            break;
          }
          case "medkit": {
            // Hard-shell white First-Aid Kit with red cross (+) & handle
            const caseMat = makePartMat(0xf1f5f9, { shininess: 32 });
            const crossMat = makePartMat(0xdc2626, { shininess: 25 });
            const latchMat = makePartMat(0x64748b, { shininess: 55 });
            addPart(new THREE.BoxGeometry(0.32, 0.13, 0.24), caseMat, 0, 0.065, 0, 0, 0, 0, 1.10);
            // Red cross on top
            addPart(new THREE.BoxGeometry(0.11, 0.012, 0.036), crossMat, 0, 0.134, 0, 0, 0, 0, 1.12);
            addPart(new THREE.BoxGeometry(0.036, 0.012, 0.11), crossMat, 0, 0.134, 0, 0, 0, 0, 1.12);
            // Red cross on front face
            addPart(new THREE.BoxGeometry(0.075, 0.025, 0.012), crossMat, 0, 0.068, 0.123, 0, 0, 0, 1.12);
            addPart(new THREE.BoxGeometry(0.025, 0.075, 0.012), crossMat, 0, 0.068, 0.123, 0, 0, 0, 1.12);
            // Front carry handle & latches
            addPart(new THREE.BoxGeometry(0.12, 0.024, 0.038), latchMat, 0, 0.068, -0.135, 0, 0, 0, 1.15);
            addPart(new THREE.BoxGeometry(0.036, 0.04, 0.02), latchMat, -0.10, 0.07, 0.122, 0, 0, 0, 1.15);
            addPart(new THREE.BoxGeometry(0.036, 0.04, 0.02), latchMat,  0.10, 0.07, 0.122, 0, 0, 0, 1.15);
            centerY = 0.08;
            break;
          }
          case "battery": {
            // AA Batteries 4-pack resting on blister backing card
            const cardMat = makePartMat(0xeab308, { shininess: 22 });
            const cellBodyMat = makePartMat(0x1e293b, { shininess: 55 });
            const copperMat = makePartMat(0xd97706, { shininess: 70 });
            const tipMat = makePartMat(0xe2e8f0, { shininess: 80 });
            addPart(new THREE.BoxGeometry(0.22, 0.014, 0.17), cardMat, 0, 0.008, 0, 0, 0, 0, 1.11);
            const cellGeo = new THREE.CylinderGeometry(0.019, 0.019, 0.095, 9);
            const topGeo = new THREE.CylinderGeometry(0.0195, 0.0195, 0.026, 9);
            const nubGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.010, 7);
            [-0.066, -0.022, 0.022, 0.066].forEach((bx) => {
              addPart(cellGeo, cellBodyMat, bx, 0.034, 0.008, Math.PI / 2, 0, 0, 1.16);
              addPart(topGeo, copperMat, bx, 0.034, -0.032, Math.PI / 2, 0, 0, 1.16);
              addPart(nubGeo, tipMat, bx, 0.034, -0.048, Math.PI / 2, 0, 0, 1.20);
            });
            centerY = 0.04;
            break;
          }
          case "canned": {
            // Stack of 2 Thai Canned Fish tins (ปลากระป๋อง) with metallic pull-tab lid
            const tinMat = makePartMat(0xcbd5e1, { shininess: 85 });
            const lblMat = makePartMat(0xe11d48, { shininess: 28 });
            const accentMat = makePartMat(0xfef08a, { shininess: 30 });
            const canBaseGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.095, 12);
            const canLblGeo = new THREE.CylinderGeometry(0.074, 0.074, 0.070, 12);
            const canStripeGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.022, 12);
            // Bottom can
            addPart(canBaseGeo, tinMat, 0, 0.048, 0, 0, 0, 0, 1.12);
            addPart(canLblGeo, lblMat, 0, 0.048, 0, 0, 0, 0, 1.11);
            addPart(canStripeGeo, accentMat, 0, 0.048, 0, 0, 0, 0, 1.11);
            // Second slightly offset can on top
            addPart(canBaseGeo, tinMat, 0.02, 0.143, -0.015, 0, 0.4, 0, 1.12);
            addPart(canLblGeo, lblMat, 0.02, 0.143, -0.015, 0, 0.4, 0, 1.11);
            addPart(new THREE.BoxGeometry(0.032, 0.008, 0.016), tinMat, 0.03, 0.193, -0.015, 0, 0.4, 0, 1.2);
            centerY = 0.10;
            break;
          }
          case "energy": {
            // Pair of iconic Thai amber-brown Energy Drink bottles with gold/green caps
            const glassMat = makePartMat(0x78350f, { shininess: 85 });
            const lblMat = makePartMat(0x22c55e, { shininess: 35 });
            const stripeMat = makePartMat(0xfacc15, { shininess: 45 });
            const capMat = makePartMat(0xf59e0b, { shininess: 70 });
            const bGeo = new THREE.CylinderGeometry(0.040, 0.042, 0.135, 10);
            const nGeo = new THREE.CylinderGeometry(0.018, 0.038, 0.055, 9);
            const cGeo = new THREE.CylinderGeometry(0.021, 0.021, 0.024, 9);
            const lGeo = new THREE.CylinderGeometry(0.043, 0.043, 0.072, 10);
            [[-0.048, 0.01], [0.048, -0.018]].forEach(([bx, bz]) => {
              addPart(bGeo, glassMat, bx, 0.068, bz, 0, 0, 0, 1.14);
              addPart(lGeo, lblMat, bx, 0.068, bz, 0, 0, 0, 1.13);
              addPart(new THREE.CylinderGeometry(0.044, 0.044, 0.018, 10), stripeMat, bx, 0.082, bz, 0, 0, 0, 1.13);
              addPart(nGeo, glassMat, bx, 0.162, bz, 0, 0, 0, 1.16);
              addPart(cGeo, capMat, bx, 0.200, bz, 0, 0, 0, 1.20);
            });
            centerY = 0.11;
            break;
          }
          case "snacks": {
            // Puffy crinkled foil Snack Bag standing slightly tilted
            const bagMat = makePartMat(0xf59e0b, { shininess: 48 });
            const bandMat = makePartMat(0xdc2626, { shininess: 35 });
            const sealMat = makePartMat(0xe2e8f0, { shininess: 75 });
            const puffGeo = new THREE.BoxGeometry(0.19, 0.22, 0.075);
            addPart(puffGeo, bagMat, 0, 0.125, 0, -0.14, 0, 0, 1.12);
            addPart(new THREE.BoxGeometry(0.194, 0.075, 0.078), bandMat, 0, 0.128, 0, -0.14, 0, 0, 1.11);
            // Crimped top & bottom foil seals
            addPart(new THREE.BoxGeometry(0.20, 0.024, 0.016), sealMat, 0, 0.242, -0.016, -0.14, 0, 0, 1.16);
            addPart(new THREE.BoxGeometry(0.20, 0.022, 0.016), sealMat, 0, 0.014,  0.016, -0.14, 0, 0, 1.16);
            centerY = 0.12;
            break;
          }
          case "bandages": {
            // Rolled white gauze bandages + small blue medical bandage box
            const gauzeMat = makePartMat(0xf8fafc, { shininess: 14 });
            const coreMat = makePartMat(0x94a3b8, { shininess: 18 });
            const boxMat = makePartMat(0x0ea5e9, { shininess: 26 });
            const crossMat = makePartMat(0xffffff, { shininess: 20 });
            // Box
            addPart(new THREE.BoxGeometry(0.17, 0.075, 0.11), boxMat, -0.04, 0.038, -0.02, 0, 0.18, 0, 1.12);
            addPart(new THREE.BoxGeometry(0.05, 0.01, 0.016), crossMat, -0.04, 0.078, -0.02, 0, 0.18, 0, 1.15);
            addPart(new THREE.BoxGeometry(0.016, 0.01, 0.05), crossMat, -0.04, 0.078, -0.02, 0, 0.18, 0, 1.15);
            // Standing gauze roll
            addPart(new THREE.CylinderGeometry(0.045, 0.045, 0.095, 12), gauzeMat, 0.095, 0.048, 0.03, 0, 0, 0, 1.13);
            addPart(new THREE.CylinderGeometry(0.016, 0.016, 0.098, 8), coreMat, 0.095, 0.048, 0.03, 0, 0, 0, 1.15);
            // Lying gauze roll on top
            addPart(new THREE.CylinderGeometry(0.038, 0.038, 0.09, 12), gauzeMat, -0.02, 0.112, -0.01, 0, 0.4, Math.PI / 2, 1.14);
            centerY = 0.07;
            break;
          }
          case "radio": {
            // Rugged handheld Walkie-Talkie resting upright/slightly angled with whip antenna
            const bodyMat = makePartMat(0x1f2937, { shininess: 36 });
            const trimMat = makePartMat(0x374151, { shininess: 28 });
            const lcdMat = makePartMat(0x4ade80, { shininess: 65 });
            const btnMat = makePartMat(0xfacc15, { shininess: 40 });
            // Main radio chassis
            addPart(new THREE.BoxGeometry(0.095, 0.21, 0.058), bodyMat, 0, 0.105, 0, -0.08, 0, 0, 1.13);
            // Backlit LCD screen
            addPart(new THREE.BoxGeometry(0.068, 0.046, 0.012), lcdMat, 0, 0.155, 0.028, -0.08, 0, 0, 1.14);
            // Speaker grille & yellow PTT button
            addPart(new THREE.BoxGeometry(0.068, 0.058, 0.010), trimMat, 0, 0.082, 0.032, -0.08, 0, 0, 1.14);
            addPart(new THREE.BoxGeometry(0.016, 0.045, 0.026), btnMat, -0.052, 0.135, 0, -0.08, 0, 0, 1.20);
            // Volume knob & tall whip antenna
            addPart(new THREE.CylinderGeometry(0.013, 0.015, 0.028, 8), trimMat, 0.024, 0.222, -0.01, -0.08, 0, 0, 1.22);
            addPart(new THREE.CylinderGeometry(0.005, 0.009, 0.22, 7), bodyMat, -0.026, 0.315, -0.018, -0.08, 0, 0, 1.35);
            centerY = 0.14;
            break;
          }
          case "ammo":
          default: {
            // Rugged Emergency / Tactical Supply Case resting on floor
            const caseMat = makePartMat(0x4c1d95, { shininess: 30 });
            const lidMat = makePartMat(0x6d28d9, { shininess: 35 });
            const metalMat = makePartMat(0xfacc15, { shininess: 60 });
            const darkMat = makePartMat(0x1e1b4b, { shininess: 22 });
            addPart(new THREE.BoxGeometry(0.46, 0.24, 0.30), caseMat, 0, 0.12, 0, 0, 0, 0, 1.09);
            addPart(new THREE.BoxGeometry(0.48, 0.065, 0.32), lidMat, 0, 0.255, 0, 0, 0, 0, 1.09);
            // Ribbed corner bumpers & yellow latches
            [-0.17, 0.17].forEach((lx) => {
              addPart(new THREE.BoxGeometry(0.055, 0.26, 0.315), darkMat, lx, 0.13, 0, 0, 0, 0, 1.09);
              addPart(new THREE.BoxGeometry(0.036, 0.075, 0.024), metalMat, lx * 0.72, 0.22, 0.162, 0, 0, 0, 1.16);
            });
            // Top carry handle
            addPart(new THREE.BoxGeometry(0.16, 0.026, 0.032), darkMat, 0, 0.305, 0, 0, 0, 0, 1.16);
            centerY = 0.15;
            break;
          }
        }

        scene.add(group);
        return { group, visualGroup, outlineGroup, outlineMat, glowMats, centerY };
      }


  let lootItems = [];
  function spawnCategoryLoot() {
    for (const old of lootItems) {
      if (old.group) scene.remove(old.group);
    }
    lootItems = [];

    const extraSlots = world.getExtraLootSlots ? world.getExtraLootSlots() : [];
    const slots = lootSlots.concat(extraSlots);
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = slots[i]; slots[i] = slots[j]; slots[j] = tmp;
    }

    const generated = generateLoot(activeRaid.category, slots.length);
    generated.forEach((spec, i) => {
      const sl = slots[i];
      const placed = {
        ...spec,
        pos: sl.pos.slice(),
        rotY: sl.rotY,
        loc: sl.loc,
        locTh: sl.locTh,
        locEn: sl.locEn,
      };
      const built = buildLootModel(placed);
      lootItems.push({
        ...placed,
        group: built.group,
        mesh: built.visualGroup,
        outlineGroup: built.outlineGroup,
        outlineMat: built.outlineMat,
        glowMats: built.glowMats,
        centerY: built.centerY,
        collected: false,
        broken: false,
      });
    });

    const cntEl = document.getElementById("intro-loot-count");
    if (cntEl) cntEl.textContent = `${lootItems.length} ITEMS`;
  }
  function randomizeLootSpots() {
    spawnCategoryLoot();
  }
  spawnCategoryLoot();

      // 11. ZOMBIES: COMMON INFECTED RIG (6-STATE ACTION SHEET MODEL)
      // =========================================================================
      const zTex = makeZombieTextures();
      const zSkinMat = new THREE.MeshPhongMaterial({ map: zTex.skin, shininess: 10 });
      const zFaceMat = new THREE.MeshPhongMaterial({ map: zTex.face, shininess: 10 });
      const zHairMat = new THREE.MeshLambertMaterial({ color: 0x241c16 });
      const zShirtMats = zTex.shirts.map((t) => new THREE.MeshLambertMaterial({ map: t }));
      const zShortsMat = new THREE.MeshLambertMaterial({ map: zTex.shorts });
      const zSandalMat = new THREE.MeshLambertMaterial({ color: 0x3a2d24 });
      const zWristbandMat = new THREE.MeshLambertMaterial({ color: 0xd8d4c8 });
      const zBloodHandMat = new THREE.MeshPhongMaterial({ color: 0x6b2c24, shininess: 16 });

      // Shared sculpted geometries (reused across all zombies -> 60 FPS on mobile!)
      const zChestGeo     = new THREE.CylinderGeometry(0.195, 0.16, 0.45, 9);
      const zPelvisGeo    = new THREE.CylinderGeometry(0.155, 0.145, 0.17, 8);
      const zShoulderGeo  = new THREE.SphereGeometry(0.076, 8, 6);
      const zNeckGeo      = new THREE.CylinderGeometry(0.048, 0.058, 0.13, 7);
      const zCraniumGeo   = new THREE.SphereGeometry(0.122, 10, 8);
      const zJawGeo       = new THREE.BoxGeometry(0.126, 0.088, 0.118);
      const zFacePatchGeo = new THREE.SphereGeometry(0.126, 10, 8, -Math.PI * 0.38, Math.PI * 0.76, Math.PI * 0.16, Math.PI * 0.68);
      const zHairCapGeo   = new THREE.SphereGeometry(0.129, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
      const zSleeveGeo    = new THREE.CylinderGeometry(0.064, 0.058, 0.17, 7);
      const zUpperArmGeo  = new THREE.CylinderGeometry(0.044, 0.038, 0.27, 7);
      const zForearmGeo   = new THREE.CylinderGeometry(0.037, 0.029, 0.26, 7);
      const zWristBandGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.028, 7);
      const zPalmGeo      = new THREE.BoxGeometry(0.058, 0.076, 0.028);
      const zClawGeo      = new THREE.BoxGeometry(0.072, 0.052, 0.022);
      const zShortsLegGeo = new THREE.CylinderGeometry(0.088, 0.076, 0.31, 7);
      const zThighSkinGeo = new THREE.CylinderGeometry(0.064, 0.054, 0.14, 7);
      const zShinGeo      = new THREE.CylinderGeometry(0.052, 0.038, 0.40, 7);
      const zFootGeo      = new THREE.BoxGeometry(0.088, 0.048, 0.20);
      const zSandalGeo    = new THREE.BoxGeometry(0.098, 0.018, 0.22);

      function createZombie(x, z, patrolAxis = "x", range = 1.8, variant = 0) {
        const root = new THREE.Group();
        root.position.set(x, 0, z);
        const scaleH = 0.96 + (variant % 3) * 0.035;
        root.scale.set(1, scaleH, 1);

        const shirtMat = zShirtMats[variant % zShirtMats.length];

        // --- HIPS ROOT (allows dropping low for Lunge & Fallen/Re-animating!) ---
        const hips = new THREE.Group();
        hips.position.set(0, 0.80, 0);
        root.add(hips);

        const pelvis = new THREE.Mesh(zPelvisGeo, zShortsMat);
        pelvis.scale.set(1.0, 1.0, 0.72);
        hips.add(pelvis);

        // --- ARTICULATED 2-SEGMENT LEGS (Hip -> Frayed Shorts Thigh -> Knee -> Bare Shin + Sandal) ---
        function makeLeg(sideX) {
          const hipPivot = new THREE.Group();
          hipPivot.position.set(sideX, -0.02, 0);

          // Frayed charcoal shorts leg ending just above knee
          const shortsLeg = new THREE.Mesh(zShortsLegGeo, zShortsMat);
          shortsLeg.position.set(0, -0.15, 0);
          hipPivot.add(shortsLeg);

          const lowerThigh = new THREE.Mesh(zThighSkinGeo, zSkinMat);
          lowerThigh.position.set(0, -0.34, 0);
          hipPivot.add(lowerThigh);

          // Knee pivot for crouching, sprinting, staggering, and kneeling!
          const kneePivot = new THREE.Group();
          kneePivot.position.set(0, -0.40, 0);

          const shin = new THREE.Mesh(zShinGeo, zSkinMat);
          shin.position.set(0, -0.19, 0);
          kneePivot.add(shin);

          const foot = new THREE.Mesh(zFootGeo, zSkinMat);
          foot.position.set(0, -0.37, 0.04);
          kneePivot.add(foot);

          const sandal = new THREE.Mesh(zSandalGeo, zSandalMat);
          sandal.position.set(0, -0.395, 0.04);
          kneePivot.add(sandal);

          hipPivot.add(kneePivot);
          return { hipPivot, kneePivot };
        }

        const legLObj = makeLeg(-0.105);
        const legRObj = makeLeg( 0.105);
        hips.add(legLObj.hipPivot, legRObj.hipPivot);

        // --- UPPER BODY PIVOT (at Waist above Hips) ---
        const upperBody = new THREE.Group();
        upperBody.position.set(0, 0.06, 0);

        const chest = new THREE.Mesh(zChestGeo, shirtMat);
        chest.scale.set(1.02, 1.0, 0.64);
        chest.position.set(0, 0.24, 0.03);
        chest.rotation.x = 0.14;
        upperBody.add(chest);

        const shL = new THREE.Mesh(zShoulderGeo, shirtMat);
        shL.position.set(-0.21, 0.43, 0.06);
        const shR = new THREE.Mesh(zShoulderGeo, shirtMat);
        shR.position.set( 0.21, 0.41, 0.06);
        upperBody.add(shL, shR);

        const neck = new THREE.Mesh(zNeckGeo, zSkinMat);
        neck.position.set(0, 0.51, 0.08);
        neck.rotation.x = 0.28;
        upperBody.add(neck);

        // --- SCULPTED HEAD (Lean realistic head + messy dark-brown hair + roaring face) ---
        const head = new THREE.Group();
        head.position.set(0, 0.62, 0.12);

        const cranium = new THREE.Mesh(zCraniumGeo, zSkinMat);
        cranium.scale.set(0.84, 1.06, 0.92);
        head.add(cranium);

        const facePatch = new THREE.Mesh(zFacePatchGeo, zFaceMat);
        facePatch.scale.set(0.86, 1.06, 0.95);
        facePatch.rotation.y = Math.PI / 2;
        head.add(facePatch);

        const hair = new THREE.Mesh(zHairCapGeo, zHairMat);
        hair.scale.set(0.90, 1.06, 0.98);
        hair.position.set(0, 0.022, -0.024);
        hair.rotation.x = -0.34;
        head.add(hair);

        upperBody.add(head);

        // --- ARTICULATED 2-SEGMENT ARMS (Shoulder -> Sleeve/UpperArm -> Elbow -> Forearm + Bloody Hand) ---
        function makeArm(sideX, sideY, isLeft) {
          const shoulderPivot = new THREE.Group();
          shoulderPivot.position.set(sideX, sideY, 0.06);

          const sleeve = new THREE.Mesh(zSleeveGeo, shirtMat);
          sleeve.position.set(0, -0.065, 0);
          shoulderPivot.add(sleeve);

          const upperArm = new THREE.Mesh(zUpperArmGeo, zSkinMat);
          upperArm.position.set(0, -0.17, 0);
          shoulderPivot.add(upperArm);

          const elbowPivot = new THREE.Group();
          elbowPivot.position.set(0, -0.29, 0);

          const forearm = new THREE.Mesh(zForearmGeo, zSkinMat);
          forearm.position.set(0, -0.12, 0);
          elbowPivot.add(forearm);

          // Iconic white hospital wristband on left wrist (from Action Sheet!)
          if (isLeft) {
            const band = new THREE.Mesh(zWristBandGeo, zWristbandMat);
            band.position.set(0, -0.225, 0);
            elbowPivot.add(band);
          }

          // Bloody splayed hand + clawed fingers
          const palm = new THREE.Mesh(zPalmGeo, zBloodHandMat);
          palm.position.set(0, -0.27, 0.01);
          const claws = new THREE.Mesh(zClawGeo, zBloodHandMat);
          claws.position.set(0, -0.32, 0.025);
          claws.rotation.x = -0.42;
          elbowPivot.add(palm, claws);

          shoulderPivot.add(elbowPivot);
          return { shoulderPivot, elbowPivot };
        }

        const armLObj = makeArm(-0.22, 0.43, true);
        const armRObj = makeArm( 0.22, 0.41, false);
        upperBody.add(armLObj.shoulderPivot, armRObj.shoulderPivot);

        hips.add(upperBody);
        root.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        scene.add(root);

        // Method A: Dynamic Projected Ground Shadow (rotates & stretches away from strongest light!)
        const shadowMat = new THREE.MeshBasicMaterial({
          map: softShadowTex,
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
        });
        const shadowMesh = new THREE.Mesh(shadowPlaneGeo, shadowMat);
        shadowMesh.position.set(x, 0.015, z);
        shadowMesh.scale.set(0.85, 1, 0.85);
        shadowMesh.visible = gfxSettings.groundShadows;
        scene.add(shadowMesh);

        return {
          group: root,
          shadowMesh,
          shadowMat,
          hips,
          upperBody,
          legL: legLObj.hipPivot,
          legR: legRObj.hipPivot,
          kneeL: legLObj.kneePivot,
          kneeR: legRObj.kneePivot,
          armLPivot: armLObj.shoulderPivot,
          armRPivot: armRObj.shoulderPivot,
          elbowL: armLObj.elbowPivot,
          elbowR: armRObj.elbowPivot,
          head,
          homeX: x, homeZ: z,
          patrolAxis, range,
          patrolDir: 1,
          state: "idle",         // "idle" | "investigate" | "chase" | "lunge" | "knockback" | "recover"
          lureTarget: new THREE.Vector3(x, 0, z),
          lureTimer: 0,
          loudTarget: new THREE.Vector3(x, 0, z),
          loudTimer: 0,
          lastSeenPos: new THREE.Vector3(x, 0, z),
          lastSeenTimer: 0,
          soundCooldown: Math.random() * 0.6,
          loseSightTimer: 0,
          knockVelX: 0,
          knockVelZ: 0,
          knockTimer: 0,         // HIT REACTION / STAGGER timer
          recoverTimer: 0,       // FALLEN / RE-ANIMATING timer
          crawlTimer: 0,         // DOWNED CRAWLING timer (after melee hit!)
          grabCooldown: 0,
          phase: Math.random() * Math.PI * 2,
          luredByLight: false,
          luredByNoise: false,
          wandering: false,
          wanderTimer: 2.0 + Math.random() * 4.5,
          wanderTarget: new THREE.Vector3(x, 0, z),
        };
      }


      const zombiePool = ZOMBIE_SPAWN_POINTS.map((sp) => {
        const z = createZombie(sp.x, sp.z, sp.axis, sp.range, sp.variant);
        z.groundY = sp.y;
        z.group.position.y = sp.y;
        z.spawnPoint = sp;
        scene.remove(z.group);
        if (z.shadowMesh) scene.remove(z.shadowMesh);
        return z;
      });
      const zombies = []; // Active-only array for all runtime loops!

      let disableZombieSpawn = false;
      try {
        disableZombieSpawn = preferencesStore.get("geo_zombie_disable_zombies_v1") === "true";
      } catch (_) {}

      function randomizeZombieSpawns() {
        const N = ZOMBIE_SPAWN_POINTS.length;
        const p = Math.min(1, ZOMBIE_AVG_COUNT / Math.max(1, N));
        zombies.length = 0;
        if (disableZombieSpawn) {
          for (let i = 0; i < zombiePool.length; i++) {
            const z = zombiePool[i];
            if (z.group.parent) scene.remove(z.group);
            if (z.shadowMesh && z.shadowMesh.parent) scene.remove(z.shadowMesh);
          }
          return;
        }
        for (let i = 0; i < zombiePool.length; i++) {
          const z = zombiePool[i];
          const sp = ZOMBIE_SPAWN_POINTS[i];
          if (Math.random() < p) {
            if (!z.group.parent) scene.add(z.group);
            if (z.shadowMesh && !z.shadowMesh.parent) scene.add(z.shadowMesh);
            z.group.visible = true;
            z.groundY = sp.y;
            z.homeX = sp.x;
            z.homeZ = sp.z;
            z.group.position.set(sp.x, sp.y, sp.z);
            z.group.rotation.y = Math.random() * Math.PI * 2;
            if (z.shadowMesh) {
              z.shadowMesh.position.set(sp.x, sp.y + 0.015, sp.z);
              z.shadowMesh.visible = gfxSettings.groundShadows;
            }
            z.lureTarget.set(sp.x, sp.y, sp.z);
            z.loudTarget.set(sp.x, sp.y, sp.z);
            z.lastSeenPos.set(sp.x, sp.y, sp.z);
            z.wanderTarget.set(sp.x, sp.y, sp.z);
            z.wandering = false;
            z.wanderTimer = 1.8 + Math.random() * 4.2;
            zombies.push(z);
          } else {
            if (z.group.parent) scene.remove(z.group);
            if (z.shadowMesh && z.shadowMesh.parent) scene.remove(z.shadowMesh);
          }
        }
      }
      randomizeZombieSpawns();
      randomizeLootSpots();

      // RIGGED GLB ZOMBIE: the existing procedural skeleton (z.hips / upperBody / arms / legs)
      // still drives all AI poses; its joint rotations are retargeted onto the GLB bones each frame.
      // =====================================================================
      const RIG_JOINTS = [
        // [bone, source joint key, weight]
        ["bone_0", "hips", 1],
        ["bone_1", "upperBody", 0.3], ["bone_2", "upperBody", 0.4], ["bone_3", "upperBody", 0.3],
        ["bone_4", "head", 1],
        ["bone_7", "armRPivot", 1], ["bone_8", "elbowR", 1],
        ["bone_26", "armLPivot", 1], ["bone_27", "elbowL", 1],
        ["bone_44", "legR", 1], ["bone_45", "kneeR", 1],
        ["bone_48", "legL", 1], ["bone_49", "kneeL", 1],
      ];
      const RIG_ARMS = [
        { chain: ["bone_7", "bone_8"], side: 1 },
        { chain: ["bone_26", "bone_27"], side: -1 },
      ];
      const RIG_SCALE = 1.8;
      const RIG_FEET_Y = 0.4948 * RIG_SCALE;
      let zombieRigTemplate = null;
      const _rigE = new THREE.Euler();
      const _rigQ = new THREE.Quaternion();

      function buildZombieRig(template, sharedMat) {
        const model = THREE.SkeletonUtils.clone(template);
        model.updateMatrixWorld(true);
        const bones = {};
        model.traverse((o) => {
          if (o.isBone) bones[o.name] = o;
          if (o.isSkinnedMesh) {
            o.material = sharedMat;
            o.castShadow = true;
            o.receiveShadow = true;
            o.frustumCulled = false;
          }
        });
        const restW = {}, restPos = {};
        const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
        Object.keys(bones).forEach((n) => {
          bones[n].matrixWorld.decompose(p, q, s);
          restW[n] = q.clone();
          restPos[n] = p.clone();
        });
        // Posed-rest world orientation: A-pose arms are lowered to hang by the sides (matches procedural rest pose)
        const posedW = {};
        Object.keys(restW).forEach((n) => { posedW[n] = restW[n].clone(); });
        RIG_ARMS.forEach((arm) => {
          const sh = arm.chain[0], el = arm.chain[1];
          if (!bones[sh] || !bones[el]) return;
          const dir = restPos[el].clone().sub(restPos[sh]).normalize();
          const target = new THREE.Vector3(arm.side * 0.14, -1, 0).normalize();
          const rBase = new THREE.Quaternion().setFromUnitVectors(dir, target);
          Object.keys(bones).forEach((n) => {
            let o = bones[n];
            while (o && o.isBone) {
              if (o.name === sh) { posedW[n] = rBase.clone().multiply(restW[n]); break; }
              o = o.parent;
            }
          });
        });
        // Static local rotations for the posed rest pose
        Object.keys(bones).forEach((n) => {
          const b = bones[n];
          const par = b.parent && b.parent.isBone ? b.parent.name : null;
          const pw = par ? posedW[par] : new THREE.Quaternion();
          b.quaternion.copy(pw.clone().invert()).multiply(posedW[n]);
        });
        const joints = [];
        RIG_JOINTS.forEach(([bn, src, w]) => {
          const b = bones[bn];
          if (!b) return;
          const par = b.parent && b.parent.isBone ? b.parent.name : null;
          joints.push({
            bone: b, src, w,
            A: par ? posedW[par].clone().invert() : new THREE.Quaternion(),
            B: posedW[bn].clone(),
          });
        });
        const wrapper = new THREE.Group();
        wrapper.add(model);
        wrapper.scale.setScalar(RIG_SCALE);
        wrapper.position.y = RIG_FEET_Y;
        return { wrapper, joints };
      }

      function attachZombieRig(z) {
        if (!zombieRigTemplate || z.rig) return;
        const rig = buildZombieRig(zombieRigTemplate.scene, zombieRigTemplate.mat);
        z.group.traverse((o) => { if (o.isMesh) o.visible = false; });
        z.group.add(rig.wrapper);
        z.rig = rig;
      }

      function syncZombieRig(z) {
        const rig = z.rig;
        if (!rig) return;
        for (let i = 0; i < rig.joints.length; i++) {
          const j = rig.joints[i];
          const r = z[j.src].rotation;
          _rigE.set(r.x * j.w, r.y * j.w, r.z * j.w, "XYZ");
          _rigQ.setFromEuler(_rigE);
          j.bone.quaternion.copy(j.A).multiply(_rigQ).multiply(j.B);
        }
        rig.wrapper.position.y = RIG_FEET_Y + (z.hips.position.y - 0.78);
      }

      function attachExtractedPlayerHand(templateScene, srcMat) {
        try {
          // models/player-arm.glb already contains only the arm+sleeve+hand geometry (see tools/export-player-arm.py)
          let baseSkinned = null;
          templateScene.traverse((o) => { if (o.isSkinnedMesh && !baseSkinned) baseSkinned = o; });
          if (!baseSkinned || !baseSkinned.skeleton) throw new Error("player-arm.glb has no skinned mesh");
          const handGeo = baseSkinned.geometry;
          const armMat = new THREE.MeshPhongMaterial({
            color: 0xe6d4c4,
            specular: 0x161412,
            shininess: 10,
            skinning: true,
          });
          if (srcMat && srcMat.map) {
            armMat.map = srcMat.map;
            armMat.map.encoding = THREE.LinearEncoding;
            armMat.map.needsUpdate = true;
          }
          if (srcMat && srcMat.normalMap) armMat.normalMap = srcMat.normalMap;

          function buildArmPose(mode) {
            const clone = THREE.SkeletonUtils.clone(templateScene);
            clone.updateMatrixWorld(true);
            let skinned = null;
            const bones = {};
            clone.traverse((o) => {
              if (o.isSkinnedMesh && !skinned) skinned = o;
              if (o.isBone) bones[o.name] = o;
            });
            if (!skinned || !bones.bone_27 || !bones.bone_28) return null;

            skinned.geometry = handGeo;
            skinned.material = armMat;
            skinned.frustumCulled = false;
            skinned.castShadow = false;
            skinned.receiveShadow = false;

            const fingerBase = ["bone_32", "bone_35", "bone_38", "bone_41"];
            const fingerMid  = ["bone_33", "bone_36", "bone_39", "bone_42"];
            const fingerTip  = ["bone_34", "bone_37", "bone_40", "bone_43"];

            if (mode === "fist") {
              // Tight clenched punching fist with thumb clearly folded on top/side
              fingerBase.forEach((n) => { if (bones[n]) bones[n].rotation.z -= 1.48; });
              fingerMid.forEach((n)  => { if (bones[n]) bones[n].rotation.z -= 1.55; });
              fingerTip.forEach((n)  => { if (bones[n]) bones[n].rotation.z -= 1.15; });
              if (bones.bone_29) { bones.bone_29.rotation.z -= 0.72; bones.bone_29.rotation.x += 0.50; }
              if (bones.bone_30) bones.bone_30.rotation.z -= 0.85;
              if (bones.bone_31) bones.bone_31.rotation.z -= 0.65;
            } else if (mode === "baton") {
              // Firm grip wrapped around tactical baton handle
              fingerBase.forEach((n) => { if (bones[n]) bones[n].rotation.z -= 1.22; });
              fingerMid.forEach((n)  => { if (bones[n]) bones[n].rotation.z -= 1.32; });
              fingerTip.forEach((n)  => { if (bones[n]) bones[n].rotation.z -= 0.95; });
              if (bones.bone_29) { bones.bone_29.rotation.z -= 0.62; bones.bone_29.rotation.x += 0.35; }
              if (bones.bone_30) bones.bone_30.rotation.z -= 0.70;
            } else {
              // Looser cradling grip holding a throwable can/bottle/box
              fingerBase.forEach((n) => { if (bones[n]) bones[n].rotation.z -= 0.82; });
              fingerMid.forEach((n)  => { if (bones[n]) bones[n].rotation.z -= 0.92; });
              fingerTip.forEach((n)  => { if (bones[n]) bones[n].rotation.z -= 0.65; });
              if (bones.bone_29) { bones.bone_29.rotation.z -= 0.45; bones.bone_29.rotation.x += 0.28; }
              if (bones.bone_30) bones.bone_30.rotation.z -= 0.50;
            }

            clone.updateMatrixWorld(true);
            const pElbow = new THREE.Vector3().setFromMatrixPosition(bones.bone_27.matrixWorld);
            const pWrist = new THREE.Vector3().setFromMatrixPosition(bones.bone_28.matrixWorld);
            const forearmDir = pWrist.clone().sub(pElbow).normalize();

            let targetDir, rollAngle, scale, pos;
            if (mode === "fist") {
              // Rolled clockwise so the thumb and side of the fist are clearly visible!
              targetDir = new THREE.Vector3(-0.20, 0.34, -0.92).normalize();
              rollAngle = 0.22;
              scale = 0.92;
              pos = new THREE.Vector3(0.02, 0.04, -0.02);
            } else if (mode === "baton") {
              targetDir = new THREE.Vector3(-0.16, 0.28, -0.95).normalize();
              rollAngle = 0.14;
              scale = 0.90;
              pos = new THREE.Vector3(0.015, 0.01, 0.015);
            } else {
              targetDir = new THREE.Vector3(-0.18, 0.32, -0.93).normalize();
              rollAngle = 0.18;
              scale = 0.90;
              pos = new THREE.Vector3(0.015, 0.02, 0.01);
            }

            const alignQ = new THREE.Quaternion().setFromUnitVectors(forearmDir, targetDir);
            const rollQ = new THREE.Quaternion().setFromAxisAngle(targetDir, rollAngle);
            alignQ.premultiply(rollQ);

            const handWrapper = new THREE.Group();
            const pivotShift = new THREE.Group();
            pivotShift.add(clone);
            clone.position.copy(pWrist).negate();
            handWrapper.add(pivotShift);
            handWrapper.quaternion.copy(alignQ);
            handWrapper.scale.setScalar(scale);
            handWrapper.position.copy(pos);
            return handWrapper;
          }

          // 1) Bare Hands (fist rotated clockwise to show thumb)
          const fistArm = buildArmPose("fist");
          if (fistArm) {
            bareHandGroup.children.forEach((ch) => { ch.visible = false; });
            bareHandGroup.add(fistArm);
          }
          // 2) Baton-in-Hand
          const batonArm = buildArmPose("baton");
          if (batonArm) {
            batVisualGroup.children.forEach((ch) => { if (ch.userData && ch.userData.isFallbackHand) ch.visible = false; });
            batVisualGroup.add(batonArm);
          }
          // 3) Throwable-in-Hand
          const throwArm = buildArmPose("throw");
          if (throwArm) {
            heldThrowGroup.children.forEach((ch) => { if (ch.userData && ch.userData.isFallbackHand) ch.visible = false; });
            heldThrowGroup.add(throwArm);
          }
        } catch (err) {
          console.error("Failed to build player arm from models/player-arm.glb", err);
        }
      }

      if (THREE.GLTFLoader && THREE.SkeletonUtils) {
        loadGlbCached(assetBase + "models/player-arm.glb")
          .then((gltf) => {
            if (disposed) return;
            let srcMat = null;
            gltf.scene.traverse((o) => { if (o.isMesh && !srcMat) srcMat = o.material; });
            attachExtractedPlayerHand(gltf.scene, srcMat);
            applyGraphicsSettings && applyGraphicsSettings(true);
            markPausedFrameDirty();
          })
          .catch((err) => console.error("models/player-arm.glb failed to load", err));
        loadGlbCached(assetBase + "models/zombie-rigged.glb")
          .then((gltf) => {
            if (disposed) return;
            let srcMat = null;
            gltf.scene.traverse((o) => { if (o.isMesh && !srcMat) srcMat = o.material; });
            const mat = new THREE.MeshPhongMaterial({
              color: 0xc4bcb2,
              specular: 0x101010,
              shininess: 5,
              skinning: true,
            });
            if (srcMat && srcMat.map) {
              mat.map = srcMat.map;
              mat.map.encoding = THREE.LinearEncoding;
              mat.map.needsUpdate = true;
            }
            if (srcMat && srcMat.normalMap) mat.normalMap = srcMat.normalMap;
            zombieRigTemplate = { scene: gltf.scene, mat };
            zombiePool.forEach(attachZombieRig);
            applyGraphicsSettings && applyGraphicsSettings(true);
            markPausedFrameDirty();
          })
          .catch((err) => console.warn("Zombie GLB failed to load, using procedural fallback", err));
      }

      // Floor-aware 3D collision resolver for both player and zombies (with smooth stairs!)

      // 12. CONTROLS: MULTI-TOUCH JOYSTICK + DRAG LOOK + GYROSCOPE + KEYBOARD
      // =========================================================================
      const joyZone = document.getElementById("joystick-zone");
      const joyKnob = document.getElementById("joystick-knob");
      const joyState = { active: false, pointerId: null, vx: 0, vy: 0 };

      function updateJoystickFromClient(clientX, clientY) {
        const rect = joyZone.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxR = rect.width * 0.36;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
        joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        joyState.vx = dx / maxR;
        joyState.vy = -dy / maxR;
      }

      function resetJoystick() {
        joyState.active = false;
        joyState.pointerId = null;
        joyState.vx = 0;
        joyState.vy = 0;
        joyKnob.style.transform = "translate(-50%, -50%)";
      }

      joyZone.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        ensureAudio();
        joyZone.setPointerCapture(e.pointerId);
        joyState.active = true;
        joyState.pointerId = e.pointerId;
        updateJoystickFromClient(e.clientX, e.clientY);
      });
      joyZone.addEventListener("pointermove", (e) => {
        if (!joyState.active || e.pointerId !== joyState.pointerId) return;
        e.stopPropagation();
        updateJoystickFromClient(e.clientX, e.clientY);
      });
      joyZone.addEventListener("pointerup", (e) => { if (e.pointerId === joyState.pointerId) resetJoystick(); });
      joyZone.addEventListener("pointercancel", (e) => { if (e.pointerId === joyState.pointerId) resetJoystick(); });

      // -------------------------------------------------------------------------
      // JOYSTICK MODE: "strafe" (classic X = slide) | "clock" (8-direction NEWS)
      // 8-direction keyframes from N (0°) → S (180°) along the right half (mirrored for left):
      //   N      : forward straight
      //   NE/NW  : counter-slide opposite side + turn toward pushed side
      //   E/W    : pure slide right/left
      //   SE/SW  : turn in place right/left
      //   S      : backward straight
      // Angles between adjacent 45° directions interpolate proportionally.
      // -------------------------------------------------------------------------
      const JOY_NEWS_KEYS = [
        { f:  1.0, s:  0.0, t: 0.0 }, // 0: N     (straight forward)
        { f:  0.0, s: -0.8, t: 1.0 }, // 1: NE/NW (counter-slide + turn)
        { f:  0.0, s:  1.0, t: 0.0 }, // 2: E/W   (pure slide)
        { f:  0.0, s:  0.0, t: 1.0 }, // 3: SE/SW (turn in place)
        { f: -1.0, s:  0.0, t: 0.0 }, // 4: S     (straight backward)
      ];
      const JOY_8DIR_SNAP = 0.16;            // fraction of each 45° sector that snaps to the exact NEWS direction
      const JOY_TURN_SPEED = 2.4;            // rad/s turn scale
      const JOY_DEADZONE = 0.08;
      const joyOut = { x: 0, y: 0, turn: 0 };
      let joyMode = "clock";
      try {
        const savedMode = preferencesStore.get("geo_zombie_joymode_v1");
        if (savedMode === "clock" || savedMode === "strafe") joyMode = savedMode;
      } catch (_) {}

      function computeJoystickOutput() {
        joyOut.x = 0; joyOut.y = 0; joyOut.turn = 0;
        const vx = joyState.vx, vy = joyState.vy;
        const r = Math.min(1, Math.hypot(vx, vy));
        if (r < JOY_DEADZONE) return joyOut;
        if (joyMode !== "clock") {
          joyOut.x = vx; joyOut.y = vy;
          return joyOut;
        }
        // Angle from North (12 o'clock), clockwise positive (East = +π/2), in 45° sectors 0..4
        const ang = Math.atan2(vx, vy);
        const side = ang >= 0 ? 1 : -1;
        const sector = Math.min(4, Math.abs(ang) / (Math.PI / 4));
        const idx = Math.min(3, Math.floor(sector));
        let frac = sector - idx;
        frac = THREE.MathUtils.clamp((frac - JOY_8DIR_SNAP) / (1 - 2 * JOY_8DIR_SNAP), 0, 1);
        const a = JOY_NEWS_KEYS[idx], b = JOY_NEWS_KEYS[idx + 1];
        const f = a.f + (b.f - a.f) * frac;
        const s = a.s + (b.s - a.s) * frac;
        const tr = a.t + (b.t - a.t) * frac;
        joyOut.y = f * r;
        joyOut.x = s * side * r;
        joyOut.turn = tr * side * r;
        return joyOut;
      }

      const joyModeHintEl = document.getElementById("joy-mode-hint");
      function updateJoyModeUI() {
        document.querySelectorAll(".joy-mode-btn").forEach((btn) => {
          btn.classList.toggle("active", btn.getAttribute("data-joymode") === joyMode);
        });
        joyZone.classList.toggle("joy-clock", joyMode === "clock");
        if (joyModeHintEl) joyModeHintEl.textContent = t(joyMode === "clock" ? "joyModeHintClock" : "joyModeHintStrafe");
      }
      function setJoyMode(mode, silent = false) {
        joyMode = mode === "clock" ? "clock" : "strafe";
        preferencesStore.set("geo_zombie_joymode_v1", joyMode);
        updateJoyModeUI();
        if (!silent) showToast(t(joyMode === "clock" ? "toastJoyClock" : "toastJoyStrafe"));
      }
      document.querySelectorAll(".joy-mode-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          setJoyMode(btn.getAttribute("data-joymode"));
        });
      });

      // =========================================================================
      // CUSTOMIZABLE KEYBINDS & PAUSE STATE
      // =========================================================================
      const DEFAULT_BINDS = {
        melee:      "Mouse0",    // Left Click
        throw:      "KeyQ",      // Q
        pickup:     "KeyE",      // E
        flashlight: "KeyF",      // F
        crouch:     "ShiftLeft", // Shift (Hold!)
        bag:        "KeyB",      // B
        forward:    "KeyW",
        backward:   "KeyS",
        left:       "KeyA",
        right:      "KeyD",
      };
      const BIND_LABELS = [
        { key: "melee",      th: "🏏 ตี / ผลัก / ปา (Primary Action)",  en: "🏏 Strike / Shove / Throw" },
        { key: "throw",      th: "🔄 สลับของที่ถือ (Quick Swap)",        en: "🔄 Quick Swap Item" },
        { key: "pickup",     th: "✋ เก็บของ / สำรวจ (Interact)",        en: "✋ Pick Up / Interact" },
        { key: "flashlight", th: "🔦 เปิด/ปิดไฟฉาย (Flashlight)",       en: "🔦 Toggle Flashlight" },
        { key: "crouch",     th: "🤫 ย่องเบา — กดค้าง (Hold Crouch)",   en: "🤫 Crouch (Hold)" },
        { key: "bag",        th: "🎒 เปิด/ปิดกระเป๋า (Bag)",            en: "🎒 Open / Close Bag" },
        { key: "forward",    th: "⬆️ เดินหน้า (Forward)",               en: "⬆️ Move Forward" },
        { key: "backward",   th: "⬇️ ถอยหลัง (Backward)",              en: "⬇️ Move Backward" },
        { key: "left",       th: "⬅️ เดินซ้าย (Left)",                  en: "⬅️ Move Left" },
        { key: "right",      th: "➡️ เดินขวา (Right)",                  en: "➡️ Move Right" },
      ];

      let keybinds = { ...DEFAULT_BINDS };
      try {
        const saved = JSON.parse(preferencesStore.get("geo_zombie_keybinds_v1") || "null");
        if (saved && typeof saved === "object") keybinds = { ...DEFAULT_BINDS, ...saved };
      } catch (_) {}

      function formatBindCode(code) {
        if (!code) return "-";
        if (code === "Mouse0") return "Left Click";
        if (code === "Mouse1") return "Middle Click";
        if (code === "Mouse2") return "Right Click";
        if (code === "ShiftLeft" || code === "ShiftRight") return "Shift";
        if (code === "Space") return "Space";
        if (code.startsWith("Key")) return code.slice(3);
        if (code.startsWith("Digit")) return code.slice(5);
        return code;
      }

      function matchesBind(code, action) {
        const b = keybinds[action];
        if (code === b) return true;
        // Treat ShiftLeft and ShiftRight interchangeably if either is bound
        if ((b === "ShiftLeft" || b === "ShiftRight") && (code === "ShiftLeft" || code === "ShiftRight")) return true;
        return false;
      }

      let gamePaused = false;
      let listeningAction = null;
      let crouchKeyHeld = false;
      let mobileCrouchToggle = false;
      let pointerWasLocked = false;

      const exitConfirmModal = document.getElementById("exit-confirm-modal");
      const exitConfirmDescEl = document.getElementById("exit-confirm-desc");
      let missionElapsed = 0;

      function formatMissionTime(sec) {
        const s = Math.max(0, Math.floor(sec));
        const m = Math.floor(s / 60);
        const r = s % 60;
        return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
      }

      function isGameplayActive() {
        return !player.dead && !gamePaused && introOverlay.classList.contains("hidden") && !bagModal.classList.contains("open") && (!exitConfirmModal || !exitConfirmModal.classList.contains("open"));
      }

      // Free Mouse Look (Pointer Lock + Hover Fallback — NO click-hold needed!) + Touch Pan
      const dragLook = { active: false, pointerId: null, lastX: 0, lastY: 0 };
      let hoverLastX = null;
      let hoverLastY = null;
      const LOOK_SENSITIVITY = 0.0042;
      const MOUSE_LOOK_SENS = 0.0026;
      const MAX_PITCH = THREE.MathUtils.degToRad(78);

      function applyLookDelta(dx, dy, sens) {
        // Updates current view directly; when Gyro is ON (relative delta mode),
        // dragging on screen seamlessly shifts both yaw & pitch center!
        player.yaw -= dx * sens;
        player.pitch = THREE.MathUtils.clamp(player.pitch - dy * sens, -MAX_PITCH, MAX_PITCH);
      }

      // Pointer Lock free mouse-look (works 360° continuously on desktop)
      addManagedListener(document, "mousemove", (e) => {
        if (!isGameplayActive()) {
          hoverLastX = null;
          hoverLastY = null;
          return;
        }
        if (document.pointerLockElement === canvas) {
          applyLookDelta(e.movementX || 0, e.movementY || 0, MOUSE_LOOK_SENS);
        } else if (!isMobile && e.target === canvas) {
          // Hover fallback if pointer lock isn't active: moving mouse turns camera without clicking!
          if (hoverLastX !== null && hoverLastY !== null) {
            const dx = e.clientX - hoverLastX;
            const dy = e.clientY - hoverLastY;
            if (Math.abs(dx) < 160 && Math.abs(dy) < 160) {
              applyLookDelta(dx, dy, MOUSE_LOOK_SENS * 1.15);
              if (canvas.requestPointerLock) {
                try {
                  const res = canvas.requestPointerLock();
                  if (res && typeof res.catch === "function") res.catch(() => {});
                } catch (_) {}
              }
            }
          }
          hoverLastX = e.clientX;
          hoverLastY = e.clientY;
        }
      });

      addManagedListener(document, "pointerlockchange", () => {
        const locked = document.pointerLockElement === canvas;
        if (locked) {
          pointerWasLocked = true;
        } else if (pointerWasLocked) {
          pointerWasLocked = false;
          // Exiting Pointer Lock via ESC automatically pauses & opens Settings Menu!
          if (!player.dead && introOverlay.classList.contains("hidden") && !bagModal.classList.contains("open") && !gamePaused) {
            openPauseMenu();
          }
        }
      });

      // Touch drag look (mobile) & Mouse action bindings (desktop Left Click = Melee!)
      canvas.addEventListener("pointerdown", (e) => {
        ensureAudio();
        if (e.pointerType === "mouse") {
          if (listeningAction) return;
          if (!isGameplayActive()) return;
          const mouseCode = `Mouse${e.button}`;
          // Lock pointer on desktop canvas click for seamless 360° free mouse-look
          if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
            try { canvas.requestPointerLock(); } catch (_) {}
          }
          triggerBoundAction(mouseCode);
          return;
        }
        // Touch screen: drag empty screen to rotate camera
        tapTrack.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 });
        if (dragLook.active) return;
        dragLook.active = true;
        dragLook.pointerId = e.pointerId;
        dragLook.lastX = e.clientX;
        dragLook.lastY = e.clientY;
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      });

      canvas.addEventListener("pointermove", (e) => {
        if (e.pointerType === "mouse") return;
        const tap = tapTrack.get(e.pointerId);
        if (tap) tap.moved = Math.max(tap.moved, Math.hypot(e.clientX - tap.x, e.clientY - tap.y));
        if (!dragLook.active || e.pointerId !== dragLook.pointerId) return;
        const dx = e.clientX - dragLook.lastX;
        const dy = e.clientY - dragLook.lastY;
        dragLook.lastX = e.clientX;
        dragLook.lastY = e.clientY;
        applyLookDelta(dx, dy, LOOK_SENSITIVITY);
      });

      function endDragLook(e) {
        if (dragLook.active && e.pointerId === dragLook.pointerId) {
          dragLook.active = false;
          dragLook.pointerId = null;
        }
      }

      // -------------------------------------------------------------------------
      // TAP-TO-PICKUP: tap directly on an on-screen loot item that is within reach
      // -------------------------------------------------------------------------
      const tapTrack = new Map();
      const TAP_MAX_MOVE_PX = 12;
      const TAP_MAX_MS = 380;
      const LOOT_TAP_REACH = 2.1;          // same reach as aimed pickup (camera → item centre)
      const tapRaycaster = new THREE.Raycaster();
      const tapNdc = new THREE.Vector2();
      const tapProj = new THREE.Vector3();

      function findTappedLoot(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        tapNdc.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        );
        const reachable = [];
        const floorCeilH = world.hasSecondFloor ? FLOOR1_H : STORE_H;
        const minReachY = player.groundY - 0.35;
        const maxReachY = player.groundY + floorCeilH - 0.20;
        for (let i = 0; i < lootItems.length; i++) {
          const it = lootItems[i];
          if (it.collected || it.broken || !it.group.visible) continue;
          const tx = it.group.position.x;
          const ty = it.group.position.y + it.centerY;
          const tz = it.group.position.z;
          if (ty < minReachY || ty > maxReachY) continue;
          const hDist = Math.hypot(tx - player.pos.x, tz - player.pos.z);
          if (hDist <= LOOT_TAP_REACH && hasTriggerLineOfSight(tx, ty, tz)) {
            reachable.push(it);
          }
        }
        if (!reachable.length) return null;

        // 1) Precise hit test against the item meshes (outline shell gives a little extra margin)
        tapRaycaster.setFromCamera(tapNdc, camera);
        tapRaycaster.far = LOOT_TAP_REACH + 1.0;
        let best = null;
        let bestDist = Infinity;
        for (let i = 0; i < reachable.length; i++) {
          const hits = tapRaycaster.intersectObject(reachable[i].group, true);
          if (hits.length && hits[0].distance < bestDist) {
            bestDist = hits[0].distance;
            best = reachable[i];
          }
        }
        if (best) return best;

        // 2) Forgiving fallback for small items: nearest projected centre within a finger radius
        const fingerPx = Math.max(34, Math.min(rect.width, rect.height) * 0.075);
        let bestPx = fingerPx;
        for (let i = 0; i < reachable.length; i++) {
          const it = reachable[i];
          tapProj.set(it.group.position.x, it.group.position.y + it.centerY, it.group.position.z).project(camera);
          if (tapProj.z < -1 || tapProj.z > 1) continue; // behind camera / clipped
          const sx = (tapProj.x + 1) * 0.5 * rect.width + rect.left;
          const sy = (1 - tapProj.y) * 0.5 * rect.height + rect.top;
          const d = Math.hypot(sx - clientX, sy - clientY);
          if (d < bestPx) { bestPx = d; best = it; }
        }
        return best;
      }

      function handleTapEnd(e) {
        const tap = tapTrack.get(e.pointerId);
        tapTrack.delete(e.pointerId);
        if (!tap || e.type !== "pointerup") return;
        if (tap.moved > TAP_MAX_MOVE_PX || performance.now() - tap.t > TAP_MAX_MS) return;
        if (!isGameplayActive()) return;
        const item = findTappedLoot(e.clientX, e.clientY);
        if (item) collectLoot(item);
      }

      canvas.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") handleTapEnd(e); });
      canvas.addEventListener("pointercancel", (e) => { tapTrack.delete(e.pointerId); });
      canvas.addEventListener("pointerup", endDragLook);
      canvas.addEventListener("pointercancel", endDragLook);
      canvas.addEventListener("contextmenu", (e) => e.preventDefault());

      const heldCodes = {};
      function triggerBoundAction(code) {
        if (matchesBind(code, "melee")) performMelee();
        else if (matchesBind(code, "throw")) handleThrowAction();
        else if (matchesBind(code, "pickup")) attemptPickup();
        else if (matchesBind(code, "flashlight")) toggleFlashlight();
        else if (matchesBind(code, "bag")) toggleBagModal();
      }

      addManagedListener(window, "mousedown", (e) => {
        if (listeningAction) {
          e.preventDefault();
          e.stopPropagation();
          assignKeybind(listeningAction, `Mouse${e.button}`);
          return;
        }
        // When Pointer Lock is active, mouse clicks on document also trigger bound mouse actions!
        if (document.pointerLockElement === canvas && isGameplayActive()) {
          triggerBoundAction(`Mouse${e.button}`);
        }
      }, true);

      addManagedListener(window, "keydown", (e) => {
        // Keybind rebinding capture
        if (listeningAction) {
          e.preventDefault();
          e.stopPropagation();
          if (e.code === "Escape") {
            listeningAction = null;
            renderKeybindList();
            showToast("ยกเลิกการตั้งปุ่ม");
          } else {
            assignKeybind(listeningAction, e.code);
          }
          return;
        }

        // ESC: toggle Pause / Settings Menu (or close Bag)
        if (e.code === "Escape") {
          if (bagModal.classList.contains("open")) {
            bagModal.classList.remove("open");
            return;
          }
          if (!introOverlay.classList.contains("hidden") || player.dead) return;
          if (gamePaused) closePauseMenu();
          else openPauseMenu();
          return;
        }

        heldCodes[e.code] = true;
        if (matchesBind(e.code, "crouch")) {
          crouchKeyHeld = true;
        }

        if (e.repeat) return;
        if (bagModal.classList.contains("open") && matchesBind(e.code, "bag")) {
          bagModal.classList.remove("open");
          return;
        }
        if (!isGameplayActive()) return;
        triggerBoundAction(e.code);
      });

      addManagedListener(window, "keyup", (e) => {
        heldCodes[e.code] = false;
        if (matchesBind(e.code, "crouch")) {
          crouchKeyHeld = false;
        }
      });

      addManagedListener(window, "blur", () => {
        crouchKeyHeld = false;
        for (const k in heldCodes) heldCodes[k] = false;
      });

      // =========================================================================
      // 13. GYROSCOPE LOOK CONTROLLER (RELATIVE CENTER + TOUCH DRAG RECENTER)
      // =========================================================================
      const gyro = {
        enabled: false,
        hasData: false,
        needsCalibrate: false,
        calibrateUntil: 0,
        calibrateSamples: 0,
        lastOrient: null,
        targetQuat: new THREE.Quaternion(),
        currentQuat: new THREE.Quaternion(),
        prevQuat: new THREE.Quaternion(),
        _euler: new THREE.Euler(),
        _prevEuler: new THREE.Euler(),
        _currEuler: new THREE.Euler(),
        _q1: new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)),
        _q0: new THREE.Quaternion(),
        _deltaQuat: new THREE.Quaternion(),
        _zee: new THREE.Vector3(0, 0, 1),
      };

      function beginGyroCalibrate(settleMs = 200) {
        gyro.needsCalibrate = true;
        gyro.calibrateUntil = performance.now() + settleMs;
        gyro.calibrateSamples = 0;
      }

      function getScreenOrientationRad() {
        const angle = (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === "number")
          ? window.screen.orientation.angle
          : (typeof window.orientation === "number" ? window.orientation : 0);
        return THREE.MathUtils.degToRad(angle);
      }

      function onDeviceOrientation(e) {
        if (!gyro.enabled) return;
        if (e.alpha === null && e.beta === null && e.gamma === null) return;
        // Ignore Android Chrome's notorious dummy (0,0,0) cold-start event before sensor wakes up
        if (!gyro.hasData && e.alpha === 0 && e.beta === 0 && e.gamma === 0) return;

        const alpha = THREE.MathUtils.degToRad(e.alpha || 0);
        const beta  = THREE.MathUtils.degToRad(e.beta || 0);
        const gamma = THREE.MathUtils.degToRad(e.gamma || 0);
        const orient = getScreenOrientationRad();

        // If screen orientation flipped (portrait <-> landscape), recenter without snapping view
        if (gyro.lastOrient !== null && Math.abs(orient - gyro.lastOrient) > 0.1) {
          beginGyroCalibrate(220);
        }
        gyro.lastOrient = orient;

        gyro._euler.set(beta, alpha, -gamma, "YXZ");
        gyro.targetQuat.setFromEuler(gyro._euler);
        gyro.targetQuat.multiply(gyro._q1);
        gyro.targetQuat.multiply(gyro._q0.setFromAxisAngle(gyro._zee, -orient));
        gyro.hasData = true;

        if (gyro.needsCalibrate) {
          // Continuously anchor current physical phone pose during the short settle window
          // (absorbs Android Chrome cold-start jump & thumb-tap recoil so camera stays 100% still!)
          gyro.currentQuat.copy(gyro.targetQuat);
          gyro.prevQuat.copy(gyro.targetQuat);
          gyro.calibrateSamples++;
          if (gyro.calibrateSamples >= 3 && performance.now() >= gyro.calibrateUntil) {
            gyro.needsCalibrate = false;
          }
        }
      }

      function applyGyroDelta(dt) {
        if (!gyro.enabled || !gyro.hasData || gyro.needsCalibrate) return;

        gyro.prevQuat.copy(gyro.currentQuat);
        gyro.currentQuat.slerp(gyro.targetQuat, Math.min(1, dt * 12));

        // Local-frame incremental rotation: qLocalDelta = prevQuat^-1 * currentQuat
        gyro._deltaQuat.copy(gyro.prevQuat).conjugate().multiply(gyro.currentQuat);
        if (gyro._deltaQuat.w < 0) {
          gyro._deltaQuat.set(
            -gyro._deltaQuat.x,
            -gyro._deltaQuat.y,
            -gyro._deltaQuat.z,
            -gyro._deltaQuat.w
          );
        }
        const halfAngle = Math.acos(THREE.MathUtils.clamp(gyro._deltaQuat.w, -1, 1));
        const angle = halfAngle * 2;
        if (angle < 1e-6) return;

        const sinHalf = Math.sin(halfAngle);
        const scale = sinHalf > 1e-6 ? angle / sinHalf : 2;
        const localOmegaX = gyro._deltaQuat.x * scale; // Pitch delta around screen horizontal axis
        const localOmegaY = gyro._deltaQuat.y * scale; // Local yaw delta around screen vertical axis

        // World-Y yaw delta from YXZ Euler (natural when turning in a chair while holding phone tilted)
        gyro._prevEuler.setFromQuaternion(gyro.prevQuat, "YXZ");
        gyro._currEuler.setFromQuaternion(gyro.currentQuat, "YXZ");
        let eulerYawDelta = gyro._currEuler.y - gyro._prevEuler.y;
        while (eulerYawDelta > Math.PI) eulerYawDelta -= Math.PI * 2;
        while (eulerYawDelta < -Math.PI) eulerYawDelta += Math.PI * 2;

        // Smoothly blend to localOmegaY near ±90° phone tilt to prevent Euler gimbal-lock jump
        const pitchAbs = Math.max(Math.abs(gyro._currEuler.x), Math.abs(gyro._prevEuler.x));
        const gimbalBlend = THREE.MathUtils.clamp((pitchAbs - 1.15) / 0.30, 0, 1);
        const dYaw = THREE.MathUtils.lerp(eulerYawDelta, localOmegaY, gimbalBlend);
        const dPitch = localOmegaX;

        // Guard against sudden OS sensor glitches
        if (Math.abs(dYaw) < 0.7 && Math.abs(dPitch) < 0.7) {
          player.yaw += dYaw;
          player.pitch = THREE.MathUtils.clamp(player.pitch + dPitch, -MAX_PITCH, MAX_PITCH);
        }
      }

      const gyroToggleEl = document.getElementById("gyro-toggle");
      const gyroTitleEl = document.getElementById("gyro-title");

      function updateGyroUI() {
        gyroToggleEl.classList.toggle("gyro-on", gyro.enabled);
        gyroToggleEl.setAttribute("aria-checked", String(gyro.enabled));
        gyroTitleEl.textContent = gyro.enabled ? "GYRO ON" : "GYRO OFF";
      }

      async function setGyroEnabled(wantEnable) {
        if (!wantEnable) {
          gyro.enabled = false;
          window.removeEventListener("deviceorientation", onDeviceOrientation, true);
          updateGyroUI();
          showToast("เปลี่ยนเป็นโหมด Touch Pan (ลากหน้าจอเพื่อหันหน้า)");
          return;
        }
        if (typeof window.DeviceOrientationEvent === "undefined") {
          showToast("อุปกรณ์นี้ไม่รองรับ Gyroscope — ใช้การลากหน้าจอแทน");
          return;
        }
        try {
          if (typeof window.DeviceOrientationEvent.requestPermission === "function") {
            const res = await window.DeviceOrientationEvent.requestPermission();
            if (res !== "granted") {
              showToast("ไม่ได้รับอนุญาตใช้ Gyroscope — ใช้การลากหน้าจอแทน");
              return;
            }
          }
        } catch (_) {
          showToast("ไม่สามารถขอสิทธิ์ Gyroscope ได้");
          return;
        }
        gyro.enabled = true;
        gyro.hasData = false;
        beginGyroCalibrate(200);
        gyro.lastOrient = getScreenOrientationRad();
        addManagedListener(window, "deviceorientation", onDeviceOrientation, true);
        updateGyroUI();
        showToast("เปิดโหมด Gyroscope แล้ว — ยึดมุมมองปัจจุบันเป็นศูนย์ (ลากจอปรับศูนย์ได้)");
        setTimeout(() => {
          if (gyro.enabled && !gyro.hasData) {
            showToast("ไม่พบสัญญาณ Gyroscope (สามารถลากหน้าจอหันได้เช่นกัน)");
          }
        }, 1600);
      }

      addManagedListener(window, "orientationchange", () => {
        if (gyro.enabled) beginGyroCalibrate(240);
      });

      ["pointerdown", "touchstart"].forEach((ev) => {
        gyroToggleEl.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
      });
      gyroToggleEl.addEventListener("click", (e) => {
        e.stopPropagation();
        ensureAudio();
        setGyroEnabled(!gyro.enabled);
      });

      // =========================================================================
      // 14. HUD ACTIONS, LOOT INTERACTION & RESTART
      // =========================================================================
      const lootCounterEl = document.getElementById("loot-counter");
      const fpsCounterEl = document.getElementById("fps-counter");
      const statusBannerEl = document.getElementById("status-banner");
      const crosshairEl = document.getElementById("crosshair");
      const btnPickup = document.getElementById("btn-pickup");
      const pickupItemNameEl = document.getElementById("pickup-item-name");
      const pickupSubEl = document.getElementById("pickup-sub");
      const btnFlashlight = document.getElementById("btn-flashlight");
      const btnCrouch = document.getElementById("btn-crouch");
      const btnBag = document.getElementById("btn-bag");
      const btnThrow = document.getElementById("btn-throw");
      const btnMelee = document.getElementById("btn-melee");
      const meleeIconEl = document.getElementById("melee-icon");
      const meleeLabelEl = document.getElementById("melee-label");
      const btnPauseHud = document.getElementById("btn-pause-hud");
      const throwLabelEl = document.getElementById("throw-label");
      const equippedPillEl = document.getElementById("equipped-pill");
      const equippedNameEl = document.getElementById("equipped-name");
      const bagModal = document.getElementById("bag-modal");
      const pauseModal = document.getElementById("pause-modal");
      const keybindListEl = document.getElementById("keybind-list");
      const lootListEl = document.getElementById("loot-list");
      const objBarFillEl = document.getElementById("obj-bar-fill");
      const pauseLootProgressEl = document.getElementById("pause-loot-progress");
      const pauseObjBarFillEl = document.getElementById("pause-obj-bar-fill");
      const debugHudEl = document.getElementById("debug-hud");
      const debugPosEl = document.getElementById("debug-pos");
      const debugAiEl = document.getElementById("debug-ai");
      const eventLogEl = document.getElementById("event-log");
      const toggleDebugLogEl = document.getElementById("toggle-debug-log");
      const hpValEl = document.getElementById("hp-val");
      const hungerValEl = document.getElementById("hunger-val");
      const staminaValEl = document.getElementById("stamina-val");
      const hpBarFillEl = document.getElementById("hp-bar-fill");
      const hungerBarFillEl = document.getElementById("hunger-bar-fill");
      const staminaBarFillEl = document.getElementById("stamina-bar-fill");
      const noiseBarsEls = Array.from(document.querySelectorAll("#noise-bars span"));
      const vignetteEl = document.getElementById("vignette");
      const toastEl = document.getElementById("toast");
      const introOverlay = document.getElementById("intro-overlay");
      const gameoverOverlay = document.getElementById("gameover-overlay");
      const gameoverSummaryEl = document.getElementById("gameover-summary");

      // Debug Log Setting — Default: OFF (false)
      let debugLogEnabled = false;
      try {
        debugLogEnabled = preferencesStore.get("geo_zombie_debug_log_v1") === "true";
      } catch (_) {}

      function applyDebugLogState(silent = false) {
        debugHudEl.classList.toggle("visible", debugLogEnabled);
        if (toggleDebugLogEl) {
          toggleDebugLogEl.classList.toggle("on", debugLogEnabled);
          toggleDebugLogEl.setAttribute("aria-checked", String(debugLogEnabled));
        }
        preferencesStore.set("geo_zombie_debug_log_v1", String(debugLogEnabled));
        if (!silent) {
          showToast(t(debugLogEnabled ? "toastDebugOn" : "toastDebugOff"), debugLogEnabled ? "debug" : "info");
        }
      }
      if (toggleDebugLogEl) {
        toggleDebugLogEl.addEventListener("click", (e) => {
          e.stopPropagation();
          debugLogEnabled = !debugLogEnabled;
          applyDebugLogState(false);
        });
      }
      applyDebugLogState(true);

      const toggleDisableZombiesEl = document.getElementById("toggle-disable-zombies");
      function applyDisableZombiesState(silent = false) {
        if (toggleDisableZombiesEl) {
          toggleDisableZombiesEl.classList.toggle("on", disableZombieSpawn);
          toggleDisableZombiesEl.setAttribute("aria-checked", String(disableZombieSpawn));
        }
        preferencesStore.set("geo_zombie_disable_zombies_v1", String(disableZombieSpawn));
        if (!silent) {
          randomizeZombieSpawns();
          showToast(t(disableZombieSpawn ? "toastZombiesOff" : "toastZombiesOn"), disableZombieSpawn ? "debug" : "info");
        }
      }
      if (toggleDisableZombiesEl) {
        toggleDisableZombiesEl.addEventListener("click", (e) => {
          e.stopPropagation();
          disableZombieSpawn = !disableZombieSpawn;
          applyDisableZombiesState(false);
        });
      }
      applyDisableZombiesState(true);

      // Map & Screen Theme Mode (shared with Map page via geo_zombie_theme_mode_v1)
      const VALID_THEME_MODES = ["time", "system", "light", "dark"];
      let raidThemeMode = "time";
      try {
        const savedTheme = preferencesStore.get("geo_zombie_theme_mode_v1");
        if (savedTheme && VALID_THEME_MODES.includes(savedTheme)) raidThemeMode = savedTheme;
      } catch (_) {}
      function applyRaidThemeMode(mode, silent = false) {
        raidThemeMode = VALID_THEME_MODES.includes(mode) ? mode : "time";
        preferencesStore.set("geo_zombie_theme_mode_v1", raidThemeMode);
        document.querySelectorAll(".theme-mode-btn").forEach((btn) => {
          btn.classList.toggle("active", btn.getAttribute("data-theme-mode") === raidThemeMode);
        });
        if (!silent) showToast(t("toastThemeChanged"), "info");
      }
      document.querySelectorAll(".theme-mode-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          applyRaidThemeMode(btn.getAttribute("data-theme-mode"), false);
        });
      });
      applyRaidThemeMode(raidThemeMode, true);

      // Graphics Presets (Mobile default: Lite, PC default: Max) + Shadow, Fog & Reflection Toggles persisted in localStorage
      const toggleGroundShadowsEl = document.getElementById("toggle-ground-shadows");
      const toggleFlashShadowsEl = document.getElementById("toggle-flash-shadows");
      const toggleVolumetricFogEl = document.getElementById("toggle-volumetric-fog");
      const toggleReflectionsEl = document.getElementById("toggle-reflections");
      const gfxPresetBtns = Array.from(document.querySelectorAll(".gfx-preset-btn"));
      let lastFlashCastState = false;
      let currentDayAmt = 0.0;

      function saveGraphicsSettings() {
        preferencesStore.set("geo_zombie_graphics_v1", JSON.stringify(gfxSettings));
      }

      function syncAtmosphericFog() {
        const baseDensity = 0.056 - currentDayAmt * 0.024;
        scene.fog.density = gfxSettings.volumetricFog ? (baseDensity * 1.22) : baseDensity;
      }

      function applyGraphicsSettings(silent = false) {
        // 1) Pixel Ratio
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, gfxSettings.maxDpr));
        renderer.setSize(window.innerWidth, window.innerHeight);

        // 2) Method A+B Ground Shadows
        furnitureShadowGroup.visible = gfxSettings.groundShadows;
        for (let i = 0; i < zombies.length; i++) {
          if (zombies[i].shadowMesh) zombies[i].shadowMesh.visible = gfxSettings.groundShadows;
        }

        // 3) Flashlight SpotLight ShadowMap (resize map if preset changed)
        if (flashlight.shadow.mapSize.width !== gfxSettings.shadowMapSize) {
          flashlight.shadow.mapSize.set(gfxSettings.shadowMapSize, gfxSettings.shadowMapSize);
          if (flashlight.shadow.map) {
            flashlight.shadow.map.dispose();
            flashlight.shadow.map = null;
          }
        }
        flashlight.castShadow = gfxSettings.flashShadows && player.flashlightOn;
        renderer.shadowMap.needsUpdate = true;
        markPausedFrameDirty();

        // 4) Volumetric Fog & Flashlight Beam
        flashlightBeamGroup.visible = gfxSettings.volumetricFog && player.flashlightOn;
        syncAtmosphericFog();

        // 4b) Surface Reflections (glossy specular sheen on floors, countertops & glass)
        const refl = gfxSettings.reflections;
        for (let i = 0; i < reflectiveMats.length; i++) {
          const rm = reflectiveMats[i];
          rm.mat.shininess = refl ? rm.shiny : 2;
          rm.mat.specular.setHex(refl ? rm.specHex : 0x050505);
          rm.mat.needsUpdate = true;
        }
        for (let i = 0; i < glassMats.length; i++) {
          const gm = glassMats[i];
          gm.opacity = refl ? 0.20 : 0.09;
          gm.color.setHex(refl ? 0x9ec5e6 : 0x6b8299);
          gm.needsUpdate = true;
        }

        // 5) Sync Settings UI switches & preset pills
        if (toggleGroundShadowsEl) {
          toggleGroundShadowsEl.classList.toggle("on", gfxSettings.groundShadows);
          toggleGroundShadowsEl.setAttribute("aria-checked", String(gfxSettings.groundShadows));
        }
        if (toggleFlashShadowsEl) {
          toggleFlashShadowsEl.classList.toggle("on", gfxSettings.flashShadows);
          toggleFlashShadowsEl.setAttribute("aria-checked", String(gfxSettings.flashShadows));
        }
        if (toggleVolumetricFogEl) {
          toggleVolumetricFogEl.classList.toggle("on", gfxSettings.volumetricFog);
          toggleVolumetricFogEl.setAttribute("aria-checked", String(gfxSettings.volumetricFog));
        }
        if (toggleReflectionsEl) {
          toggleReflectionsEl.classList.toggle("on", gfxSettings.reflections);
          toggleReflectionsEl.setAttribute("aria-checked", String(gfxSettings.reflections));
        }
        gfxPresetBtns.forEach((btn) => {
          btn.classList.toggle("active", btn.getAttribute("data-preset") === gfxSettings.preset);
        });

        saveGraphicsSettings();
        if (!silent) {
          const pName = gfxSettings.preset ? gfxSettings.preset.toUpperCase() : "CUSTOM";
          showToast(
            currentLang === "en"
              ? `Graphics updated (${pName})`
              : `อัปเดตตั้งค่ากราฟิกแล้ว (${pName})`,
            "info"
          );
        }
      }

      gfxPresetBtns.forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const pKey = btn.getAttribute("data-preset");
          if (!GFX_PRESETS[pKey]) return;
          gfxSettings = { preset: pKey, ...GFX_PRESETS[pKey] };
          applyGraphicsSettings(false);
        });
      });

      if (toggleGroundShadowsEl) {
        toggleGroundShadowsEl.addEventListener("click", (e) => {
          e.stopPropagation();
          gfxSettings.groundShadows = !gfxSettings.groundShadows;
          gfxSettings.preset = "custom";
          applyGraphicsSettings(false);
        });
      }
      if (toggleFlashShadowsEl) {
        toggleFlashShadowsEl.addEventListener("click", (e) => {
          e.stopPropagation();
          gfxSettings.flashShadows = !gfxSettings.flashShadows;
          gfxSettings.preset = "custom";
          applyGraphicsSettings(false);
        });
      }
      if (toggleVolumetricFogEl) {
        toggleVolumetricFogEl.addEventListener("click", (e) => {
          e.stopPropagation();
          gfxSettings.volumetricFog = !gfxSettings.volumetricFog;
          gfxSettings.preset = "custom";
          applyGraphicsSettings(false);
        });
      }
      if (toggleReflectionsEl) {
        toggleReflectionsEl.addEventListener("click", (e) => {
          e.stopPropagation();
          gfxSettings.reflections = !gfxSettings.reflections;
          gfxSettings.preset = "custom";
          applyGraphicsSettings(false);
        });
      }
      applyGraphicsSettings(true);

      // Top-Left Sliding Event Log (stays visible long enough to read, then slides up & fades out)
      function inferEventKind(msg) {
        const s = String(msg || "");
        if (s.includes("🩸") || s.includes("โดนจับ") || s.includes("HP") || s.includes("กัด")) return "danger";
        if (s.includes("เก็บแล้ว") || s.includes("🎉") || s.includes("ครบ")) return "loot";
        if (s.includes("ปา") || s.includes("ตี") || s.includes("ไฟฉาย") || s.includes("เสียง")) return "warn";
        return "info";
      }

      function addEventLog(msg, kind) {
        const k = kind || inferEventKind(msg);
        if (k === "debug" && !debugLogEnabled) return;
        const item = document.createElement("div");
        item.className = `event-item ${k}`;
        item.textContent = msg;
        eventLogEl.appendChild(item);

        // Keep at most 5 active items in the feed
        while (eventLogEl.children.length > 5) {
          eventLogEl.removeChild(eventLogEl.firstChild);
        }

        // Readable duration (~4.8s), then slide upward & fade out smoothly
        const holdMs = k === "danger" ? 5600 : 4800;
        setTimeout(() => {
          item.classList.add("leaving");
          setTimeout(() => {
            if (item.parentNode) item.parentNode.removeChild(item);
          }, 480);
        }, holdMs);
      }

      function showToast(msg, kind) {
        addEventLog(msg, kind);
      }

      // =========================================================================
      // PAUSE / SETTINGS / KEYBIND REMAPPER / DEBUG MENU
      // =========================================================================
      function renderKeybindList() {
        keybindListEl.innerHTML = BIND_LABELS.map((item) => {
          const isListen = listeningAction === item.key;
          const label = currentLang === "en" ? item.en : item.th;
          return `
            <div class="bind-row">
              <span>${label}</span>
              <button class="bind-btn ${isListen ? "listening" : ""}" data-bind-action="${item.key}" type="button">
                ${isListen ? t("listeningKey") : formatBindCode(keybinds[item.key])}
              </button>
            </div>
          `;
        }).join("");

        keybindListEl.querySelectorAll("[data-bind-action]").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            listeningAction = btn.getAttribute("data-bind-action");
            renderKeybindList();
          });
        });
      }

      function assignKeybind(action, code) {
        keybinds[action] = code;
        listeningAction = null;
        preferencesStore.set("geo_zombie_keybinds_v1", JSON.stringify(keybinds));
        renderKeybindList();
        updateKeybindHints();
        showToast(currentLang === "en" ? `Bound key: ${formatBindCode(code)}` : `ตั้งค่าปุ่มสำเร็จ: ${formatBindCode(code)}`);
      }

      const crouchLabelEl = document.getElementById("crouch-label");
      const bagLabelEl = document.getElementById("bag-label");
      const flashLabelEl = document.getElementById("flash-label");

      function formatHudKey(code) {
        if (!code) return "-";
        if (code === "Mouse0") return "LMB";
        if (code === "Mouse1") return "MMB";
        if (code === "Mouse2") return "RMB";
        return formatBindCode(code);
      }

      function updateKeybindHints() {
        if (crouchLabelEl) crouchLabelEl.textContent = `${t("hudCrouch")} (${formatHudKey(keybinds.crouch)})`;
        if (bagLabelEl) bagLabelEl.textContent = `${t("hudBag")} (${formatHudKey(keybinds.bag)})`;
        if (flashLabelEl) flashLabelEl.textContent = `${t("hudFlash")} (${formatHudKey(keybinds.flashlight)})`;
        if (typeof updateEquippedUI === "function") updateEquippedUI();
        if (!focusedLoot && !focusedDoor) {
          pickupItemNameEl.textContent = t("pickupEmpty");
          pickupSubEl.textContent = t("pickupIdle", { key: formatHudKey(keybinds.pickup) });
        }
      }

      function openPauseMenu() {
        gamePaused = true;
        markPausedFrameDirty();
        crouchKeyHeld = false;
        listeningAction = null;
        for (const k in heldCodes) heldCodes[k] = false;
        resetJoystick();
        if (document.pointerLockElement === canvas && document.exitPointerLock) {
          try { document.exitPointerLock(); } catch (_) {}
        }
        renderKeybindList();
        if (typeof syncDebugVitalsUI === "function") syncDebugVitalsUI();
        pauseModal.classList.add("open");
      }

      // Debug Tab Controls: HP/Hunger sliders, Add Med/Food/Throwable, Reset All Data
      const dbgHpSliderEl = document.getElementById("debug-hp-slider");
      const dbgHpValEl = document.getElementById("debug-hp-val");
      const dbgHungerSliderEl = document.getElementById("debug-hunger-slider");
      const dbgHungerValEl = document.getElementById("debug-hunger-val");

      function syncDebugVitalsUI() {
        const hpInt = Math.max(1, Math.min(100, Math.round(player.hp)));
        const hgInt = Math.max(0, Math.min(100, Math.round(player.hunger)));
        if (dbgHpSliderEl) dbgHpSliderEl.value = String(hpInt);
        if (dbgHpValEl) dbgHpValEl.textContent = `${hpInt}%`;
        if (dbgHungerSliderEl) dbgHungerSliderEl.value = String(hgInt);
        if (dbgHungerValEl) dbgHungerValEl.textContent = `${hgInt}%`;
      }

      if (dbgHpSliderEl) {
        dbgHpSliderEl.addEventListener("input", (e) => {
          e.stopPropagation();
          const val = Math.max(1, Math.min(100, Number(dbgHpSliderEl.value) || 1));
          player.hp = val;
          player.dead = false;
          if (dbgHpValEl) dbgHpValEl.textContent = `${Math.round(val)}%`;
          sessionStore.saveVitals(player.hp, player.hunger);
          if (bagModal.classList.contains("open")) renderBagList();
        });
      }
      if (dbgHungerSliderEl) {
        dbgHungerSliderEl.addEventListener("input", (e) => {
          e.stopPropagation();
          const val = Math.max(0, Math.min(100, Number(dbgHungerSliderEl.value) || 0));
          player.hunger = val;
          if (dbgHungerValEl) dbgHungerValEl.textContent = `${Math.round(val)}%`;
          sessionStore.saveVitals(player.hp, player.hunger);
          if (bagModal.classList.contains("open")) renderBagList();
        });
      }

      function addDebugBagItem(category) {
        const item = createDebugInventoryItem(category);
        player.inventory.push(item);
        updateLootCounter();
        if (bagModal.classList.contains("open")) renderBagList();
        showToast(
          currentLang === "en"
            ? `Added: ${item.icon} ${item.nameEn}`
            : `เพิ่มเข้ากระเป๋าแล้ว: ${item.icon} ${item.nameTh}`,
          "loot"
        );
      }
      const btnDbgAddMed = document.getElementById("btn-dbg-add-med");
      const btnDbgAddFood = document.getElementById("btn-dbg-add-food");
      const btnDbgAddThrow = document.getElementById("btn-dbg-add-throw");
      if (btnDbgAddMed) btnDbgAddMed.addEventListener("click", (e) => { e.stopPropagation(); addDebugBagItem("med"); });
      if (btnDbgAddFood) btnDbgAddFood.addEventListener("click", (e) => { e.stopPropagation(); addDebugBagItem("food"); });
      if (btnDbgAddThrow) btnDbgAddThrow.addEventListener("click", (e) => { e.stopPropagation(); addDebugBagItem("throwable"); });

      const btnDbgResetAllData = document.getElementById("btn-dbg-reset-all-data");
      if (btnDbgResetAllData) {
        btnDbgResetAllData.addEventListener("click", (e) => {
          e.stopPropagation();
          const msg = currentLang === "en"
            ? "Reset ALL data (save, backpack, vitals, stats, and all settings)?"
            : "ต้องการรีเซ็ตข้อมูลทุกอย่าง (เซฟ กระเป๋า พลังชีวิต สถิติ และการตั้งค่าทั้งหมด) ใช่หรือไม่?";
          if (!confirm(msg)) return;
          if (typeof sessionStore.resetState === "function") {
            sessionStore.resetState();
          } else {
            RaidSessionStore.resetState();
          }
          if (btnResetAllSettingsEl) btnResetAllSettingsEl.click();
          initInventory();
          player.hp = 100;
          player.hunger = 100;
          player.stamina = 100;
          player.dead = false;
          syncDebugVitalsUI();
          updateLootCounter();
          if (bagModal.classList.contains("open")) renderBagList();
          showToast(
            currentLang === "en" ? "💣 All data & settings reset!" : "💣 รีเซ็ตข้อมูลทุกอย่างเรียบร้อยแล้ว!",
            "warn"
          );
        });
      }

      function closePauseMenu() {
        listeningAction = null;
        gamePaused = false;
        hoverLastX = null;
        hoverLastY = null;
        if (gyro.enabled) beginGyroCalibrate(160);
        pauseModal.classList.remove("open");
      }

      let bagOpenedAtMs = 0;
      let bagBackdropArmed = false;
      function toggleBagModal() {
        if (bagModal.classList.contains("open")) {
          bagModal.classList.remove("open");
        } else {
          bagOpenedAtMs = performance.now();
          bagBackdropArmed = false;
          if (document.pointerLockElement === canvas && document.exitPointerLock) {
            pointerWasLocked = false; // don't open pause menu when opening bag
            try { document.exitPointerLock(); } catch (_) {}
          }
          renderBagList();
          bagModal.classList.add("open");
        }
      }

      btnPauseHud.addEventListener("click", (e) => { e.stopPropagation(); openPauseMenu(); });
      document.getElementById("btn-resume-top").addEventListener("click", () => closePauseMenu(true));
      document.getElementById("btn-resume-game").addEventListener("click", () => closePauseMenu(true));
      document.getElementById("btn-pause-restart").addEventListener("click", () => {
        closePauseMenu(true);
        resetGame();
      });
      document.getElementById("btn-reset-binds").addEventListener("click", () => {
        keybinds = { ...DEFAULT_BINDS };
        listeningAction = null;
        preferencesStore.remove("geo_zombie_keybinds_v1");
        renderKeybindList();
        updateKeybindHints();
        showToast("รีเซ็ตปุ่มควบคุมเป็นค่าเริ่มต้นแล้ว");
      });

      const btnResetAllSettingsEl = document.getElementById("btn-reset-all-settings");
      if (btnResetAllSettingsEl) {
        btnResetAllSettingsEl.addEventListener("click", (e) => {
          e.stopPropagation();
          preferencesStore.remove("geo_zombie_keybinds_v1");
          preferencesStore.remove("geo_zombie_joymode_v1");
          preferencesStore.remove("geo_zombie_theme_mode_v1");
          preferencesStore.remove("geo_zombie_graphics_v1");
          preferencesStore.remove("geo_zombie_audio_v1");
          preferencesStore.remove("geo_zombie_debug_log_v1");
          preferencesStore.remove("geo_zombie_lang_v1");

          // 1) Keybinds & Joystick Mode
          keybinds = { ...DEFAULT_BINDS };
          listeningAction = null;
          renderKeybindList();
          updateKeybindHints();
          setJoyMode("clock", true);
          applyRaidThemeMode("time", true);

          // 2) Graphics preset (Mobile -> Lite, PC -> Max)
          gfxSettings = { preset: defaultGfxPreset, ...GFX_PRESETS[defaultGfxPreset] };
          applyGraphicsSettings(true);

          // 3) Audio mixer
          audioSettings = {
            music:   { ...DEFAULT_AUDIO_SETTINGS.music },
            effect:  { ...DEFAULT_AUDIO_SETTINGS.effect },
            ambient: { ...DEFAULT_AUDIO_SETTINGS.ambient },
          };
          applyAudioSettingsUI();

          // 4) Debug Log & Disable Zombies (default OFF)
          debugLogEnabled = false;
          applyDebugLogState(true);
          preferencesStore.remove("geo_zombie_disable_zombies_v1");
          disableZombieSpawn = false;
          applyDisableZombiesState(true);
          randomizeZombieSpawns();

          // 5) Time of Day -> current local time
          const now = new Date();
          const nowMins = now.getHours() * 60 + now.getMinutes();
          if (timeSliderEl) timeSliderEl.value = String(nowMins);
          applyTimeOfDay(nowMins);

          // 6) Language -> default TH
          applyLanguage("th", true);
          showToast("⚙️ รีเซ็ตการตั้งค่าทั้งหมดเป็นค่าเริ่มต้นแล้ว", "info");
        });
      }

      // Pause modal tabs (Controls / Debug)
      pauseModal.querySelectorAll(".menu-tab").forEach((tab) => {
        tab.addEventListener("click", () => {
          const target = tab.getAttribute("data-tab");
          pauseModal.querySelectorAll(".menu-tab").forEach((t) => t.classList.toggle("active", t === tab));
          pauseModal.querySelectorAll(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
        });
      });
      document.getElementById("btn-debug-lights").addEventListener("click", () => {
        randomizeCeilingLights();
        markPausedFrameDirty();
        showToast("สุ่มหลอดไฟเพดานใหม่แล้ว");
      });
      pauseModal.querySelectorAll("[data-time]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const mins = Number(btn.getAttribute("data-time"));
          timeSliderEl.value = String(mins);
          applyTimeOfDay(mins);
        });
      });

      // =========================================================================
      // THROWABLE DECOYS (SHATTER ON IMPACT), SOUND RIPPLES & HIT-ONLY MELEE
      // =========================================================================
      const activeProjectiles = []; // { mesh, vx, vy, vz, spinX, spinZ, item }
      const shatterShards = [];     // { mesh, vx, vy, vz, age, maxAge }
      const soundRipples = [];      // { ring, x, z, age, maxAge, maxRadius, colorHex }
      const rippleGeo = new THREE.RingGeometry(0.18, 0.28, 24);
      const decoyProjGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.14, 8);
      const shardGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);

      function setChecklistState(lootDone, escaped) {
        ["chk-loot-hud", "chk-loot-pause"].forEach((id) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.classList.toggle("done", lootDone);
          const box = el.querySelector(".chk-box");
          if (box) box.textContent = lootDone ? "☑" : "☐";
        });
        ["chk-escape-hud", "chk-escape-pause"].forEach((id) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.classList.toggle("done", escaped);
          el.classList.toggle("ready-highlight", lootDone && !escaped);
          const box = el.querySelector(".chk-box");
          if (box) box.textContent = escaped ? "☑" : "☐";
        });
      }

      function updateLootCounter() {
        const collectedCount = lootItems.filter((i) => i.collected && !i.broken).length;
        const totalInScene = lootItems.length;
        const bagSupplies = (player.inventory || []).filter((it) => it.kind === "throwable" && it.isSupply).length;
        const label = currentLang === "en"
          ? `${collectedCount}/${totalInScene} (Bag ${bagSupplies})`
          : `${collectedCount}/${totalInScene} (กระเป๋า ${bagSupplies})`;
        lootCounterEl.textContent = label;
        if (pauseLootProgressEl) pauseLootProgressEl.textContent = label;
        setChecklistState(collectedCount > 0, gameWon);
        return { collectedCount, totalInScene, bagSupplies };
      }

      // =========================================================================
      // UNIFIED INVENTORY & EQUIPMENT SYSTEM (Persisted via lib/raid-session.js)
      // =========================================================================
      const HANDS_ITEM = { ...HANDS_ITEM_DEF };
      const BATON_ITEM = { ...BATON_ITEM_DEF };

      function getItemDisplayName(item) {
        if (!item) return currentLang === "en" ? HANDS_ITEM.nameEn : HANDS_ITEM.nameTh;
        return currentLang === "en" ? (item.nameEn || item.name || item.id) : (item.nameTh || item.name || item.id);
      }

      function isItemAvailable(item) {
        if (!item) return false;
        if (item === HANDS_ITEM || item.uid === "hands") return true;
        return player.inventory.includes(item);
      }

      const preRaidSnapshot = sessionStore.loadState();

      function persistInventory() {
        sessionStore.saveInventory(
          player.inventory,
          player.equippedItem ? player.equippedItem.uid : "hands",
          player.prevEquippedItem ? player.prevEquippedItem.uid : "hands"
        );
      }

      function restorePreRaidInventory() {
        sessionStore.saveInventory(
          preRaidSnapshot.inventory,
          preRaidSnapshot.equippedUid,
          preRaidSnapshot.prevEquippedUid
        );
      }

      function saveCurrentVitals() {
        sessionStore.saveVitals(player.hp, player.hunger);
      }

      function initInventory() {
        const saved = preRaidSnapshot;
        const freshVitals = sessionStore.loadState().vitals;
        player.hp = Math.max(1, Math.min(100, freshVitals?.hp ?? 100));
        player.hunger = Math.max(0, Math.min(100, freshVitals?.hunger ?? 100));
        player.inventory = saved.inventory.map((it) => (it.uid === "baton" ? BATON_ITEM : { ...it }));
        if (!player.inventory.includes(BATON_ITEM)) {
          player.inventory.unshift(BATON_ITEM);
        }
        const findByUid = (uid) => {
          if (!uid || uid === "hands") return HANDS_ITEM;
          return player.inventory.find((x) => x.uid === uid) || null;
        };
        player.equippedItem = findByUid(saved.equippedUid) || BATON_ITEM;
        player.prevEquippedItem = findByUid(saved.prevEquippedUid) || HANDS_ITEM;
        updateHeldViewmodel();
        updateEquippedUI();
        updateLootCounter();
      }

      function updateHeldViewmodel() {
        const eq = player.equippedItem || HANDS_ITEM;
        batVisualGroup.visible = eq.kind === "melee";
        bareHandGroup.visible = eq.kind === "hands";
        heldThrowGroup.visible = eq.kind === "throwable";
        if (eq.kind === "throwable") {
          const shapeGeo = lootGeos[eq.shape] || decoyProjGeo;
          heldThrowMesh.geometry = shapeGeo;
          heldThrowMat.color.setHex(eq.color || 0xcbd5e1);
          const sc = eq.shape === "box" ? 0.52 : (eq.shape === "pack" ? 0.62 : 0.72);
          heldThrowMesh.scale.setScalar(sc);
        }
      }

      function spawnShatterEffect(x, y, z, colorHex) {
        for (let i = 0; i < 6; i++) {
          const m = new THREE.Mesh(shardGeo, new THREE.MeshLambertMaterial({ color: colorHex || 0xcbd5e1 }));
          m.position.set(x, Math.max(0.08, y), z);
          scene.add(m);
          const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
          const spd = 1.4 + Math.random() * 1.8;
          shatterShards.push({
            mesh: m,
            vx: Math.cos(ang) * spd,
            vy: 1.5 + Math.random() * 1.8,
            vz: Math.sin(ang) * spd,
            age: 0,
            maxAge: 0.48,
          });
        }
      }

      function spawnMeleeImpactEffect(x, y, z, isZombie) {
        const palette = isZombie
          ? [0x991b1b, 0xdc2626, 0xef4444, 0xfca5a5]
          : [0xfbbf24, 0xf59e0b, 0xe2e8f0, 0x94a3b8];
        const count = isZombie ? 14 : 12;
        for (let i = 0; i < count; i++) {
          const col = palette[i % palette.length];
          const m = new THREE.Mesh(shardGeo, new THREE.MeshBasicMaterial({ color: col }));
          m.position.set(x, Math.max(0.08, y), z);
          m.scale.setScalar(0.55 + Math.random() * 0.65);
          scene.add(m);
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.6 + Math.random() * 2.8;
          shatterShards.push({
            mesh: m,
            vx: Math.cos(ang) * spd,
            vy: 1.0 + Math.random() * 2.4,
            vz: Math.sin(ang) * spd,
            age: 0,
            maxAge: 0.36 + Math.random() * 0.22,
          });
        }
        // Quick 3D impact flash ring at hit point facing the camera
        const flashMat = new THREE.MeshBasicMaterial({
          color: isZombie ? 0xf87171 : 0xfde047,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(rippleGeo, flashMat);
        ring.position.set(x, Math.max(0.12, y), z);
        ring.lookAt(camera.position);
        ring.scale.set(0.35, 0.35, 0.35);
        scene.add(ring);
        soundRipples.push({ ring, x, z, age: 0, maxAge: 0.28, maxRadius: 1.5, colorHex: isZombie ? 0xf87171 : 0xfde047, isImpactFlash: true });
      }

      function updateEquippedUI() {
        const eq = player.equippedItem || HANDS_ITEM;
        const swapKey = formatHudKey(keybinds.throw);
        const actKey = formatHudKey(keybinds.melee);

        if (equippedNameEl) equippedNameEl.textContent = getItemDisplayName(eq);
        if (equippedPillEl) equippedPillEl.classList.remove("visible");
        throwLabelEl.textContent = `${t("hudThrow")} (${swapKey})`;
        btnThrow.classList.toggle("equipped", isItemAvailable(player.prevEquippedItem) && player.prevEquippedItem !== eq);

        if (eq.kind === "melee") {
          if (meleeIconEl) meleeIconEl.textContent = "🏏";
          if (meleeLabelEl) meleeLabelEl.textContent = `${t("hudMelee")} (${actKey})`;
        } else if (eq.kind === "hands") {
          if (meleeIconEl) meleeIconEl.textContent = "👊";
          if (meleeLabelEl) meleeLabelEl.textContent = `${t("hudShove")} (${actKey})`;
        } else {
          if (meleeIconEl) meleeIconEl.textContent = eq.icon || "🎯";
          if (meleeLabelEl) meleeLabelEl.textContent = `${t("hudThrowAction")} ${getItemDisplayName(eq)} (${actKey})`;
        }
        if (crosshairEl) crosshairEl.classList.toggle("throw-aim", eq.kind === "throwable");
      }

      function equipItem(item, silent = false) {
        const next = isItemAvailable(item) ? item : HANDS_ITEM;
        if (player.equippedItem && player.equippedItem !== next && isItemAvailable(player.equippedItem)) {
          player.prevEquippedItem = player.equippedItem;
        }
        player.equippedItem = next;
        updateHeldViewmodel();
        updateEquippedUI();
        bagModal.classList.remove("open");
        if (!silent) {
          const actionHint = next.kind === "throwable"
            ? (currentLang === "en" ? `Press ${formatBindCode(keybinds.melee)} to throw` : `กด ${formatBindCode(keybinds.melee)} เพื่อปา`)
            : (next.kind === "melee"
                ? (currentLang === "en" ? `Press ${formatBindCode(keybinds.melee)} to strike` : `กด ${formatBindCode(keybinds.melee)} เพื่อตี`)
                : (currentLang === "en" ? `Press ${formatBindCode(keybinds.melee)} to shove` : `กด ${formatBindCode(keybinds.melee)} เพื่อผลัก`));
          showToast(`${next.icon || "✋"} ${getItemDisplayName(next)} — ${actionHint}`);
        }
      }

      function quickSwapEquipment() {
        if (!isGameplayActive()) return;
        ensureAudio();
        const cur = player.equippedItem || HANDS_ITEM;
        let target = player.prevEquippedItem;
        if (!isItemAvailable(target) || target === cur) {
          target = (cur === HANDS_ITEM && isItemAvailable(BATON_ITEM)) ? BATON_ITEM : HANDS_ITEM;
        }
        if (target === cur) {
          showToast(currentLang === "en" ? "No other item to swap" : "ไม่มีอุปกรณ์อื่นให้สลับ");
          return;
        }
        player.prevEquippedItem = cur;
        player.equippedItem = target;
        updateHeldViewmodel();
        updateEquippedUI();
        playFlashlightClick();
        showToast(
          currentLang === "en"
            ? `🔄 Swapped to ${getItemDisplayName(target)}`
            : `🔄 สลับถือ: ${getItemDisplayName(target)}`
        );
      }

      // 2-Tier Sound System: "soft" (small meter bump only) vs "loud" (big meter bump + attracts zombies)
      const activeSounds = []; // { x, z, loud, strength, radius, age, maxAge }

      function emitSoundSource(nx, nz, type, opts = {}) {
        const isLoud = type === "loud";
        const ny = opts.y !== undefined ? opts.y : player.groundY;
        const strength = opts.strength !== undefined ? opts.strength : (isLoud ? 0.92 : 0.22);
        const radius = opts.radius !== undefined ? opts.radius : (isLoud ? 10.5 : 5.5);
        const maxAge = opts.maxAge !== undefined ? opts.maxAge : (isLoud ? 0.95 : 0.50);

        if (activeSounds.length >= 28) activeSounds.shift();
        activeSounds.push({ x: nx, y: ny, z: nz, loud: isLoud, strength, radius, age: 0, maxAge });

        if (!isLoud) return 0;

        const lureDuration = opts.lureDuration !== undefined ? opts.lureDuration : 5.5;
        const ignoreZombie = opts.ignoreZombie || null;
        let luredCount = 0;
        for (let i = 0; i < zombies.length; i++) {
          const z = zombies[i];
          if (z === ignoreZombie) continue;
          if (z.state === "knockback" || z.state === "recover") continue;
          // 3D distance with slight floor attenuation
          const dy = (ny - z.groundY) * 1.4;
          const d = Math.hypot(nx - z.group.position.x, dy, nz - z.group.position.z);
          if (d <= radius) {
            if (z.state === "crawl") {
              z.lureTarget.set(nx, ny, nz);
              z.lureTimer = 4.0;
            } else {
              z.loudTarget.set(nx, ny, nz);
              z.loudTimer = lureDuration;
              luredCount++;
            }
          }
        }
        return luredCount;
      }

      function emitNoiseEvent(nx, nz, radius, kind, ny = player.groundY) {
        return emitSoundSource(nx, nz, "loud", {
          y: ny,
          strength: 1.0,
          radius: radius || 10.5,
          maxAge: 1.15,
          lureDuration: kind === "distraction" ? 6.0 : 5.0,
        });
      }

      // Quick-Swap button (Q / #btn-throw): swaps between current & previously held item
      function handleThrowAction() {
        quickSwapEquipment();
      }

      // Throw the currently equipped non-melee item, then auto-equip previous item (or Bare Hands)
      function throwEquippedItem() {
        const item = player.equippedItem;
        if (!item || item.kind !== "throwable") return;

        player.meleeCooldown = 0.55;
        player.batAnimType = "throw";
        player.batSwingTimer = 0.36;
        player.batHitImpact = 0;
        btnMelee.classList.add("melee-cool");

        // Remove thrown item from inventory
        const idx = player.inventory.indexOf(item);
        if (idx !== -1) player.inventory.splice(idx, 1);

        if (item.isSupply && item.lootRef) {
          item.lootRef.collected = false;
          item.lootRef.broken = true;
          item.lootRef.group.visible = false;
          updateLootCounter();
        }

        const geo = lootGeos[item.shape] || decoyProjGeo;
        const mat = new THREE.MeshLambertMaterial({ color: item.color || 0xcbd5e1 });
        const mesh = new THREE.Mesh(geo, mat);

        // Aim through the raised throw crosshair (CSS top: 26% => NDC y = +0.48) to lob cleanly over shelves without pitching up
        const THROW_CROSSHAIR_NDC_Y = 0.48;
        const dir = new THREE.Vector3(0, THROW_CROSSHAIR_NDC_Y, 0.5)
          .unproject(camera)
          .sub(camera.position)
          .normalize();
        mesh.position.copy(camera.position).addScaledVector(dir, 0.45);
        mesh.position.y -= 0.08;
        scene.add(mesh);

        const speed = 9.8;
        activeProjectiles.push({
          mesh,
          vx: dir.x * speed,
          vy: dir.y * speed + 3.2,
          vz: dir.z * speed,
          spinX: 8 + Math.random() * 6,
          spinZ: 6 + Math.random() * 5,
          item: { ...item, name: getItemDisplayName(item), type: item.isSupply ? "loot" : "decoy" },
        });

        playThrowSound();

        // Auto-equip previously held item if still available, otherwise Bare Hands!
        const nextEquip = (isItemAvailable(player.prevEquippedItem) && player.prevEquippedItem !== item)
          ? player.prevEquippedItem
          : HANDS_ITEM;
        player.equippedItem = nextEquip;
        player.prevEquippedItem = HANDS_ITEM;
        updateHeldViewmodel();
        updateEquippedUI();
        updateLootCounter();
      }


      function performMelee() {
        if (!isGameplayActive()) return;
        if (player.meleeCooldown > 0) return;
        ensureAudio();

        const eq = player.equippedItem || HANDS_ITEM;
        if (eq.kind === "throwable") {
          throwEquippedItem();
          return;
        }

        const isHands = eq.kind === "hands";
        player.meleeCooldown = isHands ? 0.62 : 0.78;
        player.batAnimType = isHands ? "shove" : "melee";
        player.batSwingTimer = isHands ? 0.36 : player.batSwingDuration;
        player.batHitImpact = 0;
        player.stamina = Math.max(0, player.stamina - (isHands ? 8 : 14));
        btnMelee.classList.add("melee-cool");

        // Pitch-independent horizontal facing vector + floor-to-near-ceiling vertical band
        const rawFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const fwdHorizLen = Math.hypot(rawFwd.x, rawFwd.z);
        const fwdX = fwdHorizLen > 1e-4 ? rawFwd.x / fwdHorizLen : -Math.sin(player.yaw);
        const fwdZ = fwdHorizLen > 1e-4 ? rawFwd.z / fwdHorizLen : -Math.cos(player.yaw);
        const meleeFloorH = world.hasSecondFloor ? FLOOR1_H : STORE_H;
        const meleeMinY = player.groundY - 0.35;
        const meleeMaxY = player.groundY + meleeFloorH - 0.20;

        let hitZombie = null;
        let bestDist = isHands ? 2.15 : 2.45;
        for (let i = 0; i < zombies.length; i++) {
          const z = zombies[i];
          const zTargetY = z.groundY + (z.state === "crawl" ? 0.35 : 1.15);
          if (zTargetY < meleeMinY || zTargetY > meleeMaxY) continue;
          const dx = z.group.position.x - player.pos.x;
          const dz = z.group.position.z - player.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < bestDist && hasLineOfSight(player.pos.x, player.pos.z, z.group.position.x, z.group.position.z, camera.position.y, zTargetY)) {
            const dot = d < 0.45 ? 1 : (dx * fwdX + dz * fwdZ) / d;
            if (dot > 0.48) {
              bestDist = d;
              hitZombie = z;
            }
          }
        }

        function moveZombieSafely(z, totalDx, totalDz) {
          const totalDist = Math.hypot(totalDx, totalDz);
          if (totalDist < 1e-4) return false;
          const dirX = totalDx / totalDist;
          const dirZ = totalDz / totalDist;
          const steps = Math.max(1, Math.ceil(totalDist / 0.10));
          const stepX = totalDx / steps;
          const stepZ = totalDz / steps;
          const stepLen = totalDist / steps;
          let blocked = false;
          for (let s = 0; s < steps; s++) {
            const px = z.group.position.x;
            const pz = z.group.position.z;
            z.group.position.x += stepX;
            z.group.position.z += stepZ;
            z.groundY = resolveEntityCollisions(z.group.position, 0.34, z.groundY);
            z.group.position.y = z.groundY;
            const movedAlong = (z.group.position.x - px) * dirX + (z.group.position.z - pz) * dirZ;
            if (movedAlong < stepLen * 0.25) {
              blocked = true;
              break;
            }
          }
          return blocked;
        }

        if (isHands) {
          if (hitZombie) {
            player.batHitImpact = 0.65;
            player.hitShake = 0.28;
            playShoveHitSound();
            const awayX = hitZombie.group.position.x - player.pos.x;
            const awayZ = hitZombie.group.position.z - player.pos.z;
            const len = Math.hypot(awayX, awayZ) || 1;
            hitZombie.knockVelX = (awayX / len) * 7.0;
            hitZombie.knockVelZ = (awayZ / len) * 7.0;
            if (hitZombie.state !== "crawl") {
              hitZombie.state = "shoved";
              hitZombie.knockTimer = 0.62;
            } else {
              moveZombieSafely(hitZombie, (awayX / len) * 1.15, (awayZ / len) * 1.15);
            }
            hitZombie.grabCooldown = Math.max(hitZombie.grabCooldown, 1.35);
            emitSoundSource(hitZombie.group.position.x, hitZombie.group.position.z, "soft", {
              y: hitZombie.groundY, strength: 0.42, radius: 6.5, maxAge: 0.55,
            });
            showToast(currentLang === "en" ? "👊 Shoved infected back!" : "👊 ผลักผู้ติดเชื้อถอยออกไปแล้ว!");
          } else {
            const wallHit = checkMeleeWallHit(fwd);
            if (wallHit) {
              player.batHitImpact = 0.6;
              player.noise = 0.92;
              player.hitShake = 0.28;
              playMeleeHitSound();
              spawnMeleeImpactEffect(wallHit.x, wallHit.y, wallHit.z, false);
              const attracted = emitNoiseEvent(wallHit.x, wallHit.z, 8.8, "melee", player.groundY);
              showToast(
                attracted > 0
                  ? (currentLang === "en" ? `👊 Punched wall — loud noise lured ${attracted} infected!` : `👊 ต่อยกำแพง/เฟอร์นิเจอร์ เกิดเสียงดัง! ล่อผู้ติดเชื้อ ${attracted} ตัว`)
                  : (currentLang === "en" ? "👊 Punched wall — loud noise made!" : "👊 ต่อยกำแพง/เฟอร์นิเจอร์ เกิดเสียงดัง!")
              );
            } else {
              player.hitShake = 0.08;
              playMeleeSwingSound();
            }
          }
          return;
        }

        if (hitZombie) {
          player.batHitImpact = 1.0;
          player.noise = 1.0;
          player.hitShake = 0.52;
          playMeleeHitSound();
          const attracted = emitNoiseEvent(hitZombie.group.position.x, hitZombie.group.position.z, 9.0, "melee", hitZombie.groundY);

          const awayX = hitZombie.group.position.x - player.pos.x;
          const awayZ = hitZombie.group.position.z - player.pos.z;
          const len = Math.hypot(awayX, awayZ) || 1;
          const impactX = hitZombie.group.position.x - (awayX / len) * 0.22;
          const impactY = hitZombie.groundY + (hitZombie.state === "crawl" ? 0.34 : 1.15);
          const impactZ = hitZombie.group.position.z - (awayZ / len) * 0.22;
          spawnMeleeImpactEffect(impactX, impactY, impactZ, true);

          hitZombie.group.position.x += (awayX / len) * 0.55;
          hitZombie.group.position.z += (awayZ / len) * 0.55;
          hitZombie.groundY = resolveEntityCollisions(hitZombie.group.position, 0.34, hitZombie.groundY);
          hitZombie.group.position.y = hitZombie.groundY;

          hitZombie.state = "crawl";
          hitZombie.crawlTimer = 8.0;
          hitZombie.grabCooldown = 1.35;
          hitZombie.lureTarget.set(player.pos.x, player.groundY, player.pos.z);
          player.meleeBannerTimer = 2.2;
          showToast(
            attracted > 0
              ? `🏏 ตีซอมบี้ทรุดลงคลานแล้ว! (เสียงดังล่อตัวอื่น ${attracted} ตัว!)`
              : "🏏 ตีซอมบี้ทรุดลงคลานช้าลง — ระวังอย่าเดินใกล้เดี๋ยวโดนกัดขา!"
          );
          return;
        }

        const wallHit = checkMeleeWallHit(fwd);
        if (wallHit) {
          player.batHitImpact = 0.75;
          player.noise = 0.95;
          player.hitShake = 0.32;
          playMeleeHitSound();
          spawnMeleeImpactEffect(wallHit.x, wallHit.y, wallHit.z, false);
          const attracted = emitNoiseEvent(wallHit.x, wallHit.z, 8.8, "melee", player.groundY);
          showToast(
            attracted > 0
              ? `🏏 ตีโดนกำแพง/เฟอร์นิเจอร์ เกิดเสียงดัง! ล่อผู้ติดเชื้อ ${attracted} ตัว`
              : "🏏 ตีโดนกำแพง/เฟอร์นิเจอร์ เกิดเสียงดัง!"
          );
          return;
        }

        player.hitShake = 0.14;
        playMeleeSwingSound();
      }

      function useInventoryItem(item) {
        if (!item) return;
        const res = applyConsumableEffect({ hp: player.hp, hunger: player.hunger }, item);
        if (!res.applied) {
          if (res.reason === "hp_full") {
            showToast(currentLang === "en" ? "❤️ Health is already full (100%)" : "❤️ พลังชีวิตเต็ม 100% แล้ว");
          } else if (res.reason === "hunger_full") {
            showToast(currentLang === "en" ? "🍖 Hunger is already full (100%)" : "🍖 ความอิ่มเต็ม 100% แล้ว");
          }
          return;
        }
        ensureAudio();
        playPickupSound();
        player.hp = res.hp;
        player.hunger = res.hunger;
        if (res.staminaRestore > 0) {
          player.stamina = Math.min(100, player.stamina + res.staminaRestore);
          player.exhausted = false;
        }
        const idx = player.inventory.indexOf(item);
        if (idx !== -1) player.inventory.splice(idx, 1);
        if (player.equippedItem === item) {
          player.equippedItem = isItemAvailable(BATON_ITEM) ? BATON_ITEM : HANDS_ITEM;
          updateHeldViewmodel();
          updateEquippedUI();
        }
        if (player.prevEquippedItem === item) {
          player.prevEquippedItem = HANDS_ITEM;
        }
        saveCurrentVitals();
        updateLootCounter();

        const parts = [];
        if (res.hpDelta > 0) parts.push(`❤️ +${res.hpDelta}% HP`);
        if (res.hungerDelta > 0) parts.push(currentLang === "en" ? `🍖 +${res.hungerDelta}% Hunger` : `🍖 +${res.hungerDelta}% อิ่ม`);
        if (res.staminaRestore > 0) parts.push(currentLang === "en" ? `⚡ +${res.staminaRestore}% Stamina` : `⚡ +${res.staminaRestore}% แรง`);
        showToast(`${item.icon || "✨"} ${getItemDisplayName(item)} (${parts.join(" · ")})`);
        renderBagList();
      }

      let pendingDropUid = null;
      let pendingDropReady = false;
      let pendingDropArmTimer = null;
      let pendingDropCancelTimer = null;

      function clearPendingDrop() {
        pendingDropUid = null;
        pendingDropReady = false;
        if (pendingDropArmTimer) { clearTimeout(pendingDropArmTimer); pendingDropArmTimer = null; }
        if (pendingDropCancelTimer) { clearTimeout(pendingDropCancelTimer); pendingDropCancelTimer = null; }
      }

      function dropInventoryItem(item) {
        if (!item || item.kind !== "throwable") return;
        const idx = player.inventory.indexOf(item);
        if (idx === -1) return;
        player.inventory.splice(idx, 1);
        if (player.equippedItem === item) {
          const fallback = (isItemAvailable(player.prevEquippedItem) && player.prevEquippedItem !== item)
            ? player.prevEquippedItem
            : HANDS_ITEM;
          player.equippedItem = fallback;
          player.prevEquippedItem = HANDS_ITEM;
          updateHeldViewmodel();
          updateEquippedUI();
        }
        clearPendingDrop();
        updateLootCounter();
        renderBagList();
        showToast(
          currentLang === "en"
            ? `🗑️ Dropped: ${getItemDisplayName(item)}`
            : `🗑️ ทิ้งแล้ว: ${getItemDisplayName(item)}`
        );
      }

      function renderBagList() {
        const cur = player.equippedItem || HANDS_ITEM;
        const isHandsEq = cur === HANDS_ITEM;
        const th = currentLang !== "en";
        const hpNum = Math.round(player.hp);
        const hgNum = Math.round(player.hunger);

        let html = `
          <div style="display:flex;gap:8px;margin-bottom:10px;font-size:12px;font-weight:700;">
            <div style="flex:1;background:rgba(15,23,42,0.8);border:1px solid rgba(71,85,105,0.45);border-radius:8px;padding:6px 10px;color:${hpNum <= 25 ? "#f87171" : "#4ade80"};">
              ❤️ HP: ${hpNum}%
            </div>
            <div style="flex:1;background:rgba(15,23,42,0.8);border:1px solid rgba(71,85,105,0.45);border-radius:8px;padding:6px 10px;color:${hgNum <= 20 ? "#fb923c" : "#fde047"};">
              🍖 ${th ? "อิ่ม" : "Hunger"}: ${hgNum}%
            </div>
          </div>
        `;

        // Unified flat auto-sorted list (no separate category headers):
        // a. Bare Hands -> b. Weapons -> c. Medicine -> d. Food -> e. Throwable-only items
        const allItems = [HANDS_ITEM, ...player.inventory].slice().sort((a, b) => {
          const ra = getInventorySortRank(a);
          const rb = getInventorySortRank(b);
          if (ra !== rb) return ra - rb;
          return getItemDisplayName(a).localeCompare(getItemDisplayName(b));
        });

        html += allItems.map((it) => {
          if (it.kind === "hands") {
            return `
              <div class="loot-row ${isHandsEq ? "found" : ""}">
                <div>
                  <div><strong>✋ ${th ? "มือเปล่า (Bare Hands)" : "Bare Hands"}</strong></div>
                  <div class="loc">${th ? "ผลักซอมบี้ออกไป (ไม่ล้ม)" : "Shove infected back (no knockdown)"}</div>
                </div>
                <button class="equip-btn ${isHandsEq ? "is-equipped" : ""}" data-equip-uid="hands">${isHandsEq ? (th ? "ถืออยู่ ✓" : "Equipped ✓") : (th ? "เลือกใช้" : "Equip")}</button>
              </div>
            `;
          }
          if (it.kind === "melee") {
            const isEq = cur === it;
            return `
              <div class="loot-row ${isEq ? "found" : ""}">
                <div>
                  <div><strong>${it.icon || "🏏"} ${getItemDisplayName(it)}</strong></div>
                  <div class="loc">${th ? "ตีซอมบี้ให้ทรุดลงคลาน (เกิดเสียงดัง)" : "Strike infected down into a crawl (loud)"}</div>
                </div>
                <button class="equip-btn ${isEq ? "is-equipped" : ""}" data-equip-uid="${it.uid}">${isEq ? (th ? "ถืออยู่ ✓" : "Equipped ✓") : (th ? "สวมใส่" : "Equip")}</button>
              </div>
            `;
          }
          const isEq = cur === it;
          const eff = getItemUseEffect(it);
          const sub = eff.usable
            ? (th ? `${eff.effectLabelTh} — กดใช้ทันที หรือถือไว้ปาล่อเสียง` : `${eff.effectLabelEn} — Use now or hold to throw`)
            : (th ? "ไอเทมสำหรับปาล่อเสียง (แตกหายเมื่อปา)" : "Throwable item — equip & throw to lure infected");
          const useBtnHtml = eff.usable
            ? `<button class="equip-btn" style="border-color:${eff.healRestore > 0 ? "rgba(239,68,68,0.6)" : "rgba(34,197,94,0.6)"};background:${eff.healRestore > 0 ? "rgba(239,68,68,0.22)" : "rgba(16,185,129,0.22)"};color:${eff.healRestore > 0 ? "#fca5a5" : "#86efac"};" data-use-uid="${it.uid}">${th ? eff.actionLabelTh : eff.actionLabelEn}</button>`
            : "";
          const isDropPending = pendingDropUid === it.uid;
          const dropClass = isDropPending ? (pendingDropReady ? "confirming" : "arming") : "";
          const dropLabel = isDropPending
            ? (pendingDropReady ? (th ? "ยืนยัน?" : "Confirm?") : (th ? "รอ..." : "Wait..."))
            : (th ? "🗑️ ทิ้ง" : "🗑️ Drop");
          return `
            <div class="loot-row ${isEq ? "found" : ""}">
              <div>
                <div><strong>${it.icon || "📦"} ${getItemDisplayName(it)}</strong></div>
                <div class="loc">${sub}</div>
              </div>
              <div style="display:flex;gap:6px;flex-shrink:0;align-items:center;">
                ${useBtnHtml}
                <button class="equip-btn ${isEq ? "is-equipped" : ""}" data-equip-uid="${it.uid}">${isEq ? (th ? "ถืออยู่ ✓" : "Equipped ✓") : (th ? "ถือไว้ 🎯" : "Hold 🎯")}</button>
                <button class="drop-btn ${dropClass}" data-drop-uid="${it.uid}" ${isDropPending && !pendingDropReady ? "disabled" : ""}>${dropLabel}</button>
              </div>
            </div>
          `;
        }).join("");

        lootListEl.innerHTML = html;

        lootListEl.querySelectorAll("[data-use-uid]").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            clearPendingDrop();
            const uid = btn.getAttribute("data-use-uid");
            const found = player.inventory.find((x) => x.uid === uid);
            if (found) useInventoryItem(found);
          });
        });

        lootListEl.querySelectorAll("[data-equip-uid]").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            clearPendingDrop();
            const uid = btn.getAttribute("data-equip-uid");
            if (uid === "hands") {
              equipItem(HANDS_ITEM);
            } else {
              const found = player.inventory.find((x) => x.uid === uid);
              if (found) equipItem(found);
            }
          });
        });

        lootListEl.querySelectorAll("[data-drop-uid]").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const uid = btn.getAttribute("data-drop-uid");
            if (pendingDropUid === uid) {
              if (!pendingDropReady) return;
              const found = player.inventory.find((x) => x.uid === uid);
              if (found) dropInventoryItem(found);
              return;
            }
            clearPendingDrop();
            pendingDropUid = uid;
            pendingDropReady = false;
            renderBagList();
            pendingDropArmTimer = setTimeout(() => {
              if (pendingDropUid !== uid) return;
              pendingDropReady = true;
              if (bagModal.classList.contains("open")) renderBagList();
            }, 500);
            pendingDropCancelTimer = setTimeout(() => {
              if (pendingDropUid !== uid) return;
              clearPendingDrop();
              if (bagModal.classList.contains("open")) renderBagList();
            }, 4000);
          });
        });
      }

      function toggleFlashlight() {
        ensureAudio();
        player.flashlightOn = !player.flashlightOn;
        flashlight.visible = player.flashlightOn;
        btnFlashlight.classList.toggle("active", player.flashlightOn);
        if (!player.flashlightOn) btnFlashlight.classList.remove("lure-warn");
        playFlashlightClick();
        showToast(player.flashlightOn ? "เปิดไฟฉาย (ระวังแสงล่อผู้ติดเชื้อ!)" : "ปิดไฟฉาย — ซ่อนตัวในความมืด");
      }

      function toggleMobileCrouch() {
        ensureAudio();
        mobileCrouchToggle = !mobileCrouchToggle;
        showToast(mobileCrouchToggle ? "โหมดย่องเบา — ลดเสียงฝีเท้า" : "ยืนปกติ");
      }

      function bindInstantHudButton(el, handler) {
        if (!el) return;
        el.style.touchAction = "none";
        let lastPtrMs = 0;
        el.addEventListener("pointerdown", (e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          lastPtrMs = performance.now();
          ensureAudio();
          handler();
        });
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          if (performance.now() - lastPtrMs < 450) return;
          ensureAudio();
          handler();
        });
      }

      bindInstantHudButton(btnFlashlight, toggleFlashlight);
      bindInstantHudButton(btnCrouch, toggleMobileCrouch);
      bindInstantHudButton(btnThrow, handleThrowAction);
      bindInstantHudButton(btnMelee, performMelee);
      bindInstantHudButton(btnBag, toggleBagModal);
      document.getElementById("btn-close-bag").addEventListener("click", () => bagModal.classList.remove("open"));
      // Only a fresh press on the backdrop may close the bag; the click that completes the
      // opening tap (however long the finger is held) must never dismiss it.
      bagModal.addEventListener("pointerdown", (e) => {
        bagBackdropArmed = performance.now() - bagOpenedAtMs > 250 && e.target === bagModal;
      });
      bagModal.addEventListener("click", (e) => {
        if (!bagBackdropArmed) return;
        bagBackdropArmed = false;
        if (e.target === bagModal) bagModal.classList.remove("open");
      });

      let focusedLoot = null;
      let focusedDoor = false;
      let focusedRoomDoor = null;
      let focusedLightSwitch = null;

      function toggleLightSwitch(sw) {
        if (!sw || !sw.circuit) return;
        const nextOn = !sw.circuit.isOn;
        setLightCircuitState(sw.circuitId, nextOn);
        playFlashlightClick();
        const label = currentLang === "en" ? sw.circuit.nameEn : sw.circuit.nameTh;
        showToast(
          nextOn
            ? (currentLang === "en" ? `Turned ON ${label}` : `เปิด ${label}`)
            : (currentLang === "en" ? `Turned OFF ${label}` : `ปิด ${label}`)
        );
      }

      function toggleRoomDoor(door) {
        if (!door) return;
        door.isOpen = !door.isOpen;
        door.collider.disabled = door.isOpen;

        // If closing the door while player is standing right in the doorway, gently nudge out of the door plane
        if (!door.isOpen) {
          const c = door.collider;
          const pad = player.radius + 0.06;
          if (player.pos.x > c.minX - pad && player.pos.x < c.maxX + pad &&
              player.pos.z > c.minZ - pad && player.pos.z < c.maxZ + pad) {
            if (door.axis === "x") {
              player.pos.z = player.pos.z >= c.cz ? (c.maxZ + pad) : (c.minZ - pad);
            } else {
              player.pos.x = player.pos.x >= c.cx ? (c.maxX + pad) : (c.minX - pad);
            }
            player.groundY = resolveEntityCollisions(player.pos, player.radius, player.groundY);
          }
        }

        playDoorToggleSound(door.isOpen);
        emitSoundSource(door.closedCenter.x, door.closedCenter.z, "soft", {
          y: door.floorY, strength: 0.35, radius: 5.2, maxAge: 0.55,
        });
        const label = currentLang === "en" ? door.nameEn : door.nameTh;
        showToast(
          door.isOpen
            ? (currentLang === "en" ? `Opened ${label}` : `เปิด ${label}`)
            : (currentLang === "en" ? `Closed ${label} (blocks sight)` : `ปิด ${label} (บังสายตาซอมบี้)`)
        );
      }

      function openExitConfirmModal() {
        if (!isGameplayActive() || gameWon) return;
        const collectedCount = lootItems.filter((i) => i.collected && !i.broken).length;
        if (exitConfirmDescEl) {
          exitConfirmDescEl.textContent = currentLang === "en"
            ? `Supplies collected: ${collectedCount} items · Time: ${formatMissionTime(missionElapsed)}. Escape from the house now?`
            : `เก็บเสบียงได้แล้ว ${collectedCount} ชิ้น · เวลาที่ใช้ ${formatMissionTime(missionElapsed)} — ต้องการหลบหนีออกจากบ้านตอนนี้หรือไม่?`;
        }
        gamePaused = true;
        resetJoystick();
        if (document.pointerLockElement === canvas && document.exitPointerLock) {
          pointerWasLocked = false;
          try { document.exitPointerLock(); } catch (_) {}
        }
        if (exitConfirmModal) exitConfirmModal.classList.add("open");
      }

      function closeExitConfirmModal() {
        if (exitConfirmModal) exitConfirmModal.classList.remove("open");
        gamePaused = false;
        hoverLastX = null;
        hoverLastY = null;
        if (gyro.enabled) beginGyroCalibrate(160);
      }

      let deathRedirectTimer = null;
      function handlePlayerDeath() {
        player.dead = true;
        resetJoystick();
        if (document.pointerLockElement && document.exitPointerLock) {
          pointerWasLocked = false;
          try { document.exitPointerLock(); } catch (_) {}
        }
        restorePreRaidInventory();
        sessionStore.saveVitals(1, player.hunger);

        const btnRestartEl = document.getElementById("btn-restart");
        if (btnRestartEl) btnRestartEl.style.display = "none";

        let secs = 3;
        const updateMsg = () => {
          gameoverSummaryEl.textContent = currentLang === "en"
            ? `Critical injury! Returning to map in ${secs}s... (HP will recover slowly up to 25% or use Medkit on map)`
            : `บาดเจ็บสาหัส! กำลังบังคับกลับหน้าแผนที่ใน ${secs} วินาที... (HP จะค่อยๆ ฟื้นฟูหรือใช้กล่องพยาบาลในกระเป๋าได้)`;
        };
        updateMsg();
        gameoverOverlay.classList.remove("hidden");

        clearInterval(deathRedirectTimer);
        deathRedirectTimer = setInterval(() => {
          secs--;
          if (secs <= 0) {
            clearInterval(deathRedirectTimer);
            returnToMap();
          } else {
            updateMsg();
          }
        }, 1000);
      }

      function completeMissionEscape() {
        if (exitConfirmModal) exitConfirmModal.classList.remove("open");
        gameWon = true;
        gamePaused = true;
        const got = lootItems.filter((i) => i.collected && !i.broken).length;
        const totalBag = (player.inventory || []).filter((it) => it.kind === "throwable" && it.isSupply).length;
        saveCurrentVitals();
        persistInventory();
        sessionStore.recordRaidComplete(activeRaid, got);
        setChecklistState(got > 0, true);

        const btnRestartEl = document.getElementById("btn-restart");
        if (btnRestartEl) btnRestartEl.style.display = "";

        const timeStr = formatMissionTime(missionElapsed);
        const badge = gameoverOverlay.querySelector(".intro-badge");
        const h1 = gameoverOverlay.querySelector("h1");
        if (badge) {
          badge.textContent = "MISSION COMPLETE";
          badge.classList.remove("dead");
        }
        if (h1) {
          h1.textContent = currentLang === "en"
            ? `Escaped from ${activeRaid.name}!`
            : `หลบหนีออกจาก ${activeRaid.name} สำเร็จ!`;
        }
        gameoverSummaryEl.textContent = currentLang === "en"
          ? `Found here: ${got}/${lootItems.length} · Bag total: ${totalBag} supplies · Time: ${timeStr} · HP: ${Math.round(player.hp)}%`
          : `เก็บจากที่นี่ ${got}/${lootItems.length} ชิ้น · เสบียงในกระเป๋ารวม ${totalBag} ชิ้น · เวลา ${timeStr} · HP ${Math.round(player.hp)}%`;
        gameoverOverlay.classList.remove("hidden");
        if (document.pointerLockElement === canvas && document.exitPointerLock) {
          pointerWasLocked = false;
          try { document.exitPointerLock(); } catch (_) {}
        }
      }

      const btnConfirmExitEl = document.getElementById("btn-confirm-exit");
      const btnCancelExitEl = document.getElementById("btn-cancel-exit");
      if (btnConfirmExitEl) btnConfirmExitEl.addEventListener("click", (e) => { e.stopPropagation(); ensureAudio(); playPickupSound(); completeMissionEscape(); });
      if (btnCancelExitEl) btnCancelExitEl.addEventListener("click", (e) => { e.stopPropagation(); closeExitConfirmModal(); });
      if (exitConfirmModal) exitConfirmModal.addEventListener("click", (e) => { if (e.target === exitConfirmModal) closeExitConfirmModal(); });

      // Collects a specific loot item (used by the Pickup button/key and tap-on-item).
      function collectLoot(item) {
        if (!item || item.collected || item.broken) return false;
        ensureAudio();
        item.collected = true;
        item.group.visible = false;
        player.inventory.push({
          uid: `loot_${item.typeId || item.id}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
          id: item.typeId || item.id,
          typeId: item.typeId || item.id,
          kind: "throwable",
          nameTh: item.nameTh || item.name,
          nameEn: item.nameEn || item.name,
          icon: item.icon || "📦",
          color: item.color,
          shape: item.shape,
          isSupply: true,
          sourcePlace: activeRaid.name,
          sourceCategory: activeRaid.category,
          collectedAt: Date.now(),
          lootRef: item,
        });
        playPickupSound();
        showToast(
          currentLang === "en"
            ? `Picked up: ${getLootName(item)}`
            : `เก็บแล้ว: ${getLootName(item)}`
        );
        updateLootCounter();

        if (focusedLoot === item) focusedLoot = null;
        crosshairEl.classList.remove("loot-target");
        btnPickup.classList.remove("ready");
        pickupItemNameEl.textContent = t("pickupEmpty");
        pickupSubEl.textContent = t("pickupIdle", { key: formatBindCode(keybinds.pickup) });
        return true;
      }

      function attemptPickup() {
        if (!isGameplayActive()) return;
        if (focusedLoot && !focusedLoot.collected && !focusedLoot.broken) {
          collectLoot(focusedLoot);
          return;
        }
        if (focusedLightSwitch) {
          ensureAudio();
          toggleLightSwitch(focusedLightSwitch);
          return;
        }
        if (focusedRoomDoor) {
          ensureAudio();
          toggleRoomDoor(focusedRoomDoor);
          return;
        }
        if (focusedDoor) {
          ensureAudio();
          openExitConfirmModal();
        }
      }

      bindInstantHudButton(btnPickup, attemptPickup);

      // Ghost-click guard: HUD buttons open popups on pointerdown, so the click that completes the
      // same tap would land on the freshly-opened popup (backdrop or a button under the finger).
      // Ignore pointer-generated clicks until a fresh press happens after the popup opened.
      function guardModalGhostClicks(modal) {
        if (!modal) return;
        let armed = false;
        modal.addEventListener("pointerdown", () => { armed = true; }, true);
        modal.addEventListener("click", (e) => {
          if (e.detail === 0) return; // keyboard activation
          if (!armed) { e.stopImmediatePropagation(); e.preventDefault(); }
        }, true);
        new MutationObserver(() => { if (!modal.classList.contains("open")) armed = false; })
          .observe(modal, { attributes: true, attributeFilter: ["class"] });
      }
      guardModalGhostClicks(bagModal);
      guardModalGhostClicks(exitConfirmModal);
      guardModalGhostClicks(pauseModal);

      // Time-of-Day Slider Controller (affects window light, ambient, fog, and outside sky!)
      const timeDisplayEl = document.getElementById("time-display");
      const timeSliderEl = document.getElementById("time-slider");
      const timeSliderLabelEl = document.getElementById("time-slider-label");
      const timeSliderWrapEl = document.getElementById("time-slider-wrap");

      const tmpColorA = new THREE.Color();
      const tmpColorB = new THREE.Color();
      const colNightWin = new THREE.Color(0x5575ad);
      const colDawnWin = new THREE.Color(0x8ea9c4);
      const colDuskWin = new THREE.Color(0xe68449);
      const colDayWin = new THREE.Color(0xfff4de);
      const colNightHemi = new THREE.Color(0x3a4d6e);
      const colDayHemi = new THREE.Color(0x9fb8d8);
      const colNightFog = new THREE.Color(0x060a12);
      const colDayFog = new THREE.Color(0x1f2836);

  function getTimePhaseLabel(hour) {
    if (hour >= 5 && hour < 7.5) return "DAWN";
    if (hour >= 7.5 && hour < 11.5) return "MORNING";
    if (hour >= 11.5 && hour < 14.5) return "NOON";
    if (hour >= 14.5 && hour < 17.2) return "AFTERNOON";
    if (hour >= 17.2 && hour < 19.6) return "DUSK";
    return "NIGHT";
  }

  function applyTimeOfDay(totalMinutes) {
    const mins = Math.max(0, Math.min(1439, Math.round(totalMinutes)));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const hour = mins / 60;
    const hhmm = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    const phase = getTimePhaseLabel(hour);

    timeDisplayEl.textContent = `${phase} / ${hhmm}`;
    timeSliderLabelEl.textContent = `🕒 ${hhmm}`;
    const clockSuffix = currentLang === "en" ? "" : " น.";
    document.querySelectorAll(".journal-clock-val").forEach((el) => {
      el.textContent = `${hhmm}${clockSuffix}`;
    });

    const sunAngle = ((hour - 6) / 12) * Math.PI;
    const dayAmt = Math.max(0, Math.sin(sunAngle));
    const dawnPeak = Math.exp(-Math.pow((hour - 6.0) / 1.2, 2));
    const duskPeak = Math.exp(-Math.pow((hour - 18.4) / 1.2, 2));
    const twilight = Math.min(1, dawnPeak + duskPeak);
    const nightAmt = 1 - Math.min(1, dayAmt * 1.45 + twilight * 0.45);

    currentDayAmt = dayAmt;
    world.applyTimeOfDay({ dayAmt, twilight, nightAmt, dawnPeak, duskPeak, hour, syncAtmosphericFog });
    markPausedFrameDirty();
  }

      ["pointerdown", "pointermove", "touchstart", "touchmove"].forEach((ev) => {
        timeSliderWrapEl.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
      });
      timeSliderEl.addEventListener("input", (e) => {
        applyTimeOfDay(Number(e.target.value));
      });
      document.getElementById("btn-time-now").addEventListener("click", (e) => {
        e.stopPropagation();
        const now = new Date();
        const nowMins = now.getHours() * 60 + now.getMinutes();
        timeSliderEl.value = String(nowMins);
        applyTimeOfDay(nowMins);
        const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        showToast(t("toastTimeNow", { time: hhmm }));
      });
      const _initNow = new Date();
      const _initMins = _initNow.getHours() * 60 + _initNow.getMinutes();
      timeSliderEl.value = String(_initMins);
      applyTimeOfDay(_initMins);

      function applyLanguage(lang, silent = false) {
        currentLang = (lang === "en") ? "en" : "th";
        preferencesStore.set("geo_zombie_lang_v1", currentLang);

        document.querySelectorAll("[data-i18n]").forEach((el) => {
          const k = el.getAttribute("data-i18n");
          el.textContent = t(k);
        });
        document.querySelectorAll("[data-i18n-html]").forEach((el) => {
          const k = el.getAttribute("data-i18n-html");
          el.innerHTML = t(k);
        });
        document.querySelectorAll(".lang-btn[data-lang]").forEach((btn) => {
          btn.classList.toggle("active", btn.getAttribute("data-lang") === currentLang);
        });
        updateGyroUI();
        updateJoyModeUI();
        updateKeybindHints();
        updateEquippedUI();
        updateLootCounter();
        renderKeybindList();
        const titleEl = document.getElementById("intro-mission-title");
        const locEl = document.getElementById("intro-place-location");
        const hintEl = document.getElementById("intro-loot-hint");
        const cntEl = document.getElementById("intro-loot-count");
        const raidTitleText = currentLang === "en"
          ? `Raid: ${activeRaid.name}`
          : `บุกค้น: ${activeRaid.name}`;
        const raidLocText = currentLang === "en"
          ? `${activeRaid.emoji} ${activeRaid.labelEn} · ${world.sceneLabelEn}`
          : `${activeRaid.emoji} ${activeRaid.labelTh} · ${world.sceneLabelTh}`;
        if (titleEl) titleEl.textContent = raidTitleText;
        if (locEl) locEl.textContent = raidLocText;
        const pauseTitleEl = document.querySelector(".dossier-panel .journal-mission-title");
        const pauseLocEl = document.querySelector(".dossier-panel .journal-meta > div:first-child");
        if (pauseTitleEl) pauseTitleEl.textContent = raidTitleText;
        if (pauseLocEl) pauseLocEl.textContent = raidLocText;
        if (timeSliderEl && typeof applyTimeOfDay === "function") {
          applyTimeOfDay(Number(timeSliderEl.value));
        }
        if (hintEl) {
          hintEl.textContent = currentLang === "en"
            ? `Expected supplies: ${activeRaid.lootHintEn}`
            : `แนวโน้มเสบียงในพื้นที่: ${activeRaid.lootHintTh} — ${world.exitHintTh}`;
        }
        if (cntEl) cntEl.textContent = `${lootItems.length} ITEMS`;
        if (bagModal.classList.contains("open")) renderBagList();
        if (!silent) showToast(t("toastLangChanged"));
      }

      document.querySelectorAll(".lang-btn[data-lang]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          applyLanguage(btn.getAttribute("data-lang"), false);
        });
      });
      initInventory();
      applyLanguage(currentLang, true);

      function resetGame() {
        randomizeLootSpots();
        player.pos.set(PLAYER_SPAWN.x, PLAYER_SPAWN.y, PLAYER_SPAWN.z);
        player.groundY = 0.0;
        player.yaw = PLAYER_SPAWN.yaw;
        player.pitch = PLAYER_SPAWN.pitch;
        if (gyro.enabled) beginGyroCalibrate(160);
        player.stamina = 100;
        player.exhausted = false;
        player.crouching = false;
        crouchKeyHeld = false;
        mobileCrouchToggle = false;
        gamePaused = false;
        player.flashlightOn = false;
        flashlight.visible = false;
        player.dead = false;
        gameWon = false;
        missionElapsed = 0;
        focusedDoor = false;
        focusedRoomDoor = null;
        for (let i = 0; i < roomDoors.length; i++) {
          const d = roomDoors[i];
          d.isOpen = d.startOpen;
          d.openProgress = d.startOpen ? 1 : 0;
          d.pivot.rotation.y = d.startOpen ? d.openAngle : d.closedAngle;
          d.collider.disabled = d.startOpen;
          d.outlineGroup.visible = false;
          const dIdx = doorUniformIndex[d.id];
          if (dIdx !== undefined) doorOpenUniforms[dIdx] = d.openProgress;
        }
        if (exitConfirmModal) exitConfirmModal.classList.remove("open");
        {
          const b = gameoverOverlay.querySelector(".intro-badge");
          const h = gameoverOverlay.querySelector("h1");
          if (b) { b.textContent = "CRITICAL INJURY — HP 0%"; b.classList.add("dead"); }
          if (h) h.textContent = t("gameoverTitle");
        }
        player.hitShake = 0;
        player.hitFlashTimer = 0;
        player.shoveBannerTimer = 0;
        player.meleeCooldown = 0;
        player.batSwingTimer = 0;
        player.batHitImpact = 0;
        player.meleeBannerTimer = 0;
        player.distractionBannerTimer = 0;
        initInventory();
        btnCrouch.classList.remove("active");
        btnFlashlight.classList.remove("active", "lure-warn");
        btnMelee.classList.remove("melee-cool");
        vignetteEl.classList.remove("danger", "hit-flash");
        pauseModal.classList.remove("open");
        resetJoystick();
        randomizeCeilingLights();

        while (activeProjectiles.length) {
          const p = activeProjectiles.pop();
          scene.remove(p.mesh);
        }
        while (shatterShards.length) {
          const s = shatterShards.pop();
          scene.remove(s.mesh);
        }
        while (soundRipples.length) {
          const r = soundRipples.pop();
          scene.remove(r.ring);
        }
        activeSounds.length = 0;
        player.runNoiseCooldown = 0;
        player.softNoiseCooldown = 0;
        player.noise = 0.06;

        lootItems.forEach((it) => {
          it.collected = false;
          it.broken = false;
          it.group.visible = true;
          it.group.position.set(it.pos[0], it.pos[1], it.pos[2]);
        });
        updateLootCounter();

        randomizeZombieSpawns();
        zombies.forEach((z) => {
          z.hips.position.set(0, 0.80, 0);
          z.hips.rotation.set(0, 0, 0);
          z.state = "idle";
          z.lureTimer = 0;
          z.loudTimer = 0;
          z.lastSeenTimer = 0;
          z.soundCooldown = Math.random() * 0.6;
          z.loseSightTimer = 0;
          z.knockTimer = 0;
          z.recoverTimer = 0;
          z.crawlTimer = 0;
          z.knockVelX = 0;
          z.knockVelZ = 0;
          z.grabCooldown = 0;
          z.luredByLight = false;
          z.luredByNoise = false;
          z.upperBody.rotation.set(0, 0, 0);
        });

        gameoverOverlay.classList.add("hidden");
        statusBannerEl.textContent = "";
        statusBannerEl.className = "";
        showToast("เริ่มสำรวจบ้านใหม่ — ระวังผู้ติดเชื้อทั้ง 2 ชั้น!");
      }

      document.getElementById("btn-start-touch").addEventListener("click", () => {
        ensureAudio();
        introOverlay.classList.add("hidden");
        if (!isMobile && canvas.requestPointerLock) {
          try { canvas.requestPointerLock(); } catch (_) {}
        }
      });
      document.getElementById("btn-restart").addEventListener("click", () => {
        ensureAudio();
        resetGame();
      });
      const btnReturnMapEl = document.getElementById("btn-return-map");
      if (btnReturnMapEl) btnReturnMapEl.addEventListener("click", (e) => {
        e.stopPropagation();
        clearInterval(deathRedirectTimer);
        if (!gameWon) {
          restorePreRaidInventory();
          sessionStore.saveVitals(player.dead ? 1 : player.hp, player.hunger);
        }
        returnToMap();
      });
      const btnPauseMapEl = document.getElementById("btn-pause-map");
      if (btnPauseMapEl) btnPauseMapEl.addEventListener("click", (e) => {
        e.stopPropagation();
        const msg = currentLang === "en"
          ? "Use shortcut to return to map? Loot collected in this raid will be lost and any thrown items will be restored to your pre-raid backpack."
          : "ใช้ทางลัดหลบหนีกลับแผนที่? ของที่เก็บในรอบนี้จะไม่ได้รับ และไอเท็มที่ปาไปแล้วจะย้อนกลับเป็นก่อนเข้า Raid";
        if (confirm(msg)) {
          restorePreRaidInventory();
          saveCurrentVitals();
          returnToMap();
        }
      });
      const btnIntroMapEl = document.getElementById("btn-intro-map");
      if (btnIntroMapEl) btnIntroMapEl.addEventListener("click", (e) => {
        e.stopPropagation();
        restorePreRaidInventory();
        saveCurrentVitals();
        returnToMap();
      });
      addManagedListener(window, "pagehide", () => {
        if (!player.dead) saveCurrentVitals();
      });

      // PWA Service Worker Registration & Native Install Prompt (Mobile & Desktop)
      let deferredInstallPrompt = null;
      const btnInstallPwa = document.getElementById("btn-install-pwa");
      addManagedListener(window, "beforeinstallprompt", (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        if (btnInstallPwa) btnInstallPwa.style.display = "inline-flex";
      });
      addManagedListener(window, "appinstalled", () => {
        deferredInstallPrompt = null;
        if (btnInstallPwa) btnInstallPwa.style.display = "none";
      });
      if (btnInstallPwa) {
        btnInstallPwa.addEventListener("click", async () => {
          if (!deferredInstallPrompt) return;
          try {
            deferredInstallPrompt.prompt();
            await deferredInstallPrompt.userChoice;
          } catch (_) {}
          deferredInstallPrompt = null;
          btnInstallPwa.style.display = "none";
        });
      }
      if ("serviceWorker" in navigator && options.registerServiceWorker !== false) {
        addManagedListener(window, "load", () => {
          navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {});
        });
      }


  // =========================================================================
  // 15. TACTICAL MINIMAP RADAR (Scene-Agnostic)
  // =========================================================================
  const radarCanvas = document.getElementById("radar-canvas");
  const rCtx = radarCanvas.getContext("2d");

  function drawRadar() {
    const w = radarCanvas.width;
    const h = radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = world.radarScale || 7.0;
    const curFloor = getFloorNum(player.groundY);

    rCtx.clearRect(0, 0, w, h);

    rCtx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    rCtx.lineWidth = 1;
    [24, 48, 72].forEach((r) => {
      rCtx.beginPath(); rCtx.arc(cx, cy, r, 0, Math.PI * 2); rCtx.stroke();
    });

    rCtx.save();
    rCtx.translate(cx, cy);

    world.drawMinimapScene(rCtx, scale, curFloor);

    // ONLY show zombies actively chasing / lunging
    for (let i = 0; i < zombies.length; i++) {
      const z = zombies[i];
      if (z.state !== "chase" && z.state !== "lunge") continue;
      const sameFloor = getFloorNum(z.groundY) === curFloor;
      rCtx.fillStyle = sameFloor ? "#ef4444" : "rgba(239, 68, 68, 0.35)";
      rCtx.beginPath();
      rCtx.arc(z.group.position.x * scale, z.group.position.z * scale, sameFloor ? 3.8 : 2.8, 0, Math.PI * 2);
      rCtx.fill();
    }

    const px = player.pos.x * scale;
    const pz = player.pos.z * scale;
    const headingRad = -player.yaw - Math.PI / 2;

    rCtx.fillStyle = player.flashlightOn ? "rgba(255, 244, 200, 0.28)" : "rgba(255, 255, 255, 0.12)";
    rCtx.beginPath();
    rCtx.moveTo(px, pz);
    rCtx.arc(px, pz, player.flashlightOn ? 34 : 22, headingRad - 0.5, headingRad + 0.5);
    rCtx.closePath();
    rCtx.fill();

    rCtx.save();
    rCtx.translate(px, pz);
    rCtx.rotate(headingRad + Math.PI / 2);
    rCtx.fillStyle = "#ffffff";
    rCtx.beginPath();
    rCtx.moveTo(0, -6); rCtx.lineTo(4.2, 4.5); rCtx.lineTo(0, 2); rCtx.lineTo(-4.2, 4.5);
    rCtx.closePath();
    rCtx.fill();
    rCtx.restore();

    rCtx.restore();

    if (world.hasSecondFloor) {
      rCtx.fillStyle = "rgba(10, 15, 24, 0.78)";
      rCtx.fillRect(w - 32, 6, 26, 17);
      rCtx.fillStyle = curFloor === 3 ? "#f59e0b" : (curFloor === 2 ? "#facc15" : "#3ddc84");
      rCtx.font = "bold 11px system-ui, sans-serif";
      rCtx.textAlign = "center";
      rCtx.fillText(`${curFloor}F`, w - 19, 18);
    }
  }

      // 16. MAIN ANIMATION LOOP (Multi-Floor 1F/2F + Stairs + Zero-Alloc)
      // =========================================================================
      const clock = new THREE.Clock();
      const camForward = new THREE.Vector3();
      const camRight = new THREE.Vector3();
      const moveVec = new THREE.Vector3();
      const tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");
      const toVec = new THREE.Vector3();
      const flashOffset = new THREE.Vector3();

      let radarAccum = 0;
      let fpsFrames = 0;
      let fpsTime = 0;


      function animate() {
        if (disposed) return;
        rafId = requestAnimationFrame(animate);
        if (document.hidden) {
          clock.getDelta();
          return;
        }
        const dt = Math.min(clock.getDelta(), 0.05);
        const elapsed = clock.elapsedTime;
        const introHidden = introOverlay.classList.contains("hidden");

        if (gamePaused) {
          if (pausedFrameDirty) {
            renderer.render(scene, camera);
            pausedFrameDirty = false;
          }
          return;
        }

        fpsFrames++;
        fpsTime += dt;
        if (fpsTime >= 0.5) {
          fpsCounterEl.textContent = `FPS: ${Math.round(fpsFrames / fpsTime)}`;
          fpsFrames = 0;
          fpsTime = 0;
        }
        if (world.update) world.update(dt, elapsed);

        // 1) Camera Orientation
        const joyInput = isGameplayActive() ? computeJoystickOutput() : null;
        if (!player.dead) {
          // Clock-mode joystick turning stacks additively with Gyro & drag-look yaw deltas
          if (joyInput && joyInput.turn !== 0) player.yaw -= joyInput.turn * JOY_TURN_SPEED * dt;
          if (gyro.enabled && gyro.hasData) applyGyroDelta(dt);
          const shakeX = player.hitShake > 0 ? (Math.random() - 0.5) * 0.14 * player.hitShake : 0;
          const shakeY = player.hitShake > 0 ? (Math.random() - 0.5) * 0.10 * player.hitShake : 0;
          tmpEuler.set(player.pitch + shakeY, player.yaw + shakeX, 0, "YXZ");
          camera.quaternion.setFromEuler(tmpEuler);
        }
        if (player.hitShake > 0) player.hitShake = Math.max(0, player.hitShake - dt * 3.5);
        if (player.hitFlashTimer > 0) {
          player.hitFlashTimer -= dt;
          if (player.hitFlashTimer <= 0) vignetteEl.classList.remove("hit-flash");
        }
        if (player.shoveBannerTimer > 0) player.shoveBannerTimer -= dt;

        player.crouching = crouchKeyHeld || mobileCrouchToggle;
        btnCrouch.classList.toggle("active", player.crouching);

        // 2) Player Movement + Smooth Stair Elevation
        let inX = 0, inY = 0;
        if (isGameplayActive()) {
          inX = joyInput ? joyInput.x : 0;
          inY = joyInput ? joyInput.y : 0;
          if (heldCodes[keybinds.forward] || heldCodes["ArrowUp"]) inY += 1;
          if (heldCodes[keybinds.backward] || heldCodes["ArrowDown"]) inY -= 1;
          if (heldCodes[keybinds.right] || heldCodes["ArrowRight"]) inX += 1;
          if (heldCodes[keybinds.left] || heldCodes["ArrowLeft"]) inX -= 1;
        }
        const mag = Math.hypot(inX, inY);
        if (mag > 1) { inX /= mag; inY /= mag; }
        const isMoving = mag > 0.08;
        if (player.stamina <= 0.01 && !player.exhausted) {
          player.exhausted = true;
          showToast(currentLang === "en" ? "😮‍💨 Exhausted! Can't run until you recover" : "😮‍💨 หมดแรง! วิ่งไม่ได้จนกว่าจะฟื้นเกิน 25%", "warn");
        } else if (player.exhausted && player.stamina > 25) {
          player.exhausted = false;
        }
        const bareHandsSprint = !player.crouching && !player.exhausted && player.equippedItem === HANDS_ITEM;
        const baseSpeed = (player.crouching || player.exhausted) ? 1.65 : (bareHandsSprint ? 3.95 : 3.2);

        camForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
        camForward.y = 0;
        if (camForward.lengthSq() > 1e-5) camForward.normalize();
        else camForward.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
        camRight.set(-camForward.z, 0, camForward.x);

        if (isMoving) {
          moveVec.set(0, 0, 0)
            .addScaledVector(camForward, inY)
            .addScaledVector(camRight, inX)
            .multiplyScalar(baseSpeed * dt);
          player.pos.add(moveVec);
          player.groundY = resolveEntityCollisions(player.pos, player.radius, player.groundY);

          const bobRate = player.crouching ? 6.5 : (bareHandsSprint ? 11.6 : 10.2);
          player.bobPhase += dt * bobRate * Math.min(1, mag);
          const stepIndex = Math.floor(player.bobPhase / Math.PI);
          if (stepIndex !== player.lastStepPhase) {
            player.lastStepPhase = stepIndex;
            playFootstep(player.crouching);
          }
          if (player.exhausted) player.stamina = Math.min(100, player.stamina + 3.5 * dt);
          else player.stamina = Math.max(0, player.stamina - (player.crouching ? 1.5 : 4.2) * dt);
        } else {
          player.stamina = Math.min(100, player.stamina + 9 * dt);
        }

        // Player Sound Emission (3D with groundY)
        if (player.runNoiseCooldown > 0) player.runNoiseCooldown -= dt;
        if (player.softNoiseCooldown > 0) player.softNoiseCooldown -= dt;
        const playerRunning = isMoving && !player.crouching && !player.exhausted && !player.dead && introHidden;
        if (playerRunning) {
          if (player.runNoiseCooldown <= 0) {
            emitSoundSource(player.pos.x, player.pos.z, "loud", {
              y: player.groundY, strength: 0.85, radius: 9.2, maxAge: 0.65, lureDuration: 4.5,
            });
            player.runNoiseCooldown = 0.45;
          }
        } else if (!player.dead && introHidden) {
          if (player.softNoiseCooldown <= 0) {
            emitSoundSource(player.pos.x, player.pos.z, "soft", {
              y: player.groundY, strength: isMoving ? 0.22 : 0.08, radius: 4.5, maxAge: 0.55,
            });
            player.softNoiseCooldown = 0.48;
          }
        }

        const targetEyeY = player.groundY + (player.crouching ? 1.12 : 1.62);
        const bobOffset = isMoving ? Math.sin(player.bobPhase) * (player.crouching ? 0.02 : 0.042) : 0;
        player.pos.y += (targetEyeY - player.pos.y) * Math.min(1, dt * 11);
        camera.position.set(player.pos.x, player.pos.y + bobOffset, player.pos.z);

        // 3) Update Flashlight + 3D Ray-March for Volumetric Beam
        camForward.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
        const wantFlashShadow = gfxSettings.flashShadows && player.flashlightOn;
        if (player.flashlightOn) {
          camRight.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
          const swayX = isMoving ? Math.cos(player.bobPhase * 0.5) * 0.018 : 0;
          const swayY = isMoving ? Math.sin(player.bobPhase) * 0.014 : 0;
          flashOffset.copy(camera.position)
            .addScaledVector(camRight, 0.34 + swayX)
            .addScaledVector(camForward, 0.10);
          flashOffset.y -= (0.34 + swayY);
          flashlight.position.copy(flashOffset);
          flashlightTarget.position.copy(camera.position).addScaledVector(camForward, 8.5);
          flashlightTarget.updateMatrixWorld();

          let clearDist = 9.2;
          const halfW = HOUSE_W / 2 - 0.12;
          const halfD = HOUSE_D / 2 - 0.12;
          for (let d = 0.6; d <= 9.2; d += 0.45) {
            const sx = flashOffset.x + camForward.x * d;
            const sy = flashOffset.y + camForward.y * d;
            const sz = flashOffset.z + camForward.z * d;
            if (Math.abs(sx) >= halfW || Math.abs(sz) >= halfD || sy <= 0.05 || sy >= STORE_H - 0.08) {
              clearDist = d; break;
            }
            if (world.hitsFloorSlab ? world.hitsFloorSlab(sx, sy, sz) : (sy >= FLOOR1_H - 0.06 && sy <= FLOOR2_Y + 0.06 && !isInStairWell(sx, sz))) {
              clearDist = d; break;
            }
            let hitC = false;
            for (let ci = 0; ci < colliders.length; ci++) {
              const c = colliders[ci];
              if (c.disabled) continue;
              if (sx >= c.minX && sx <= c.maxX && sz >= c.minZ && sz <= c.maxZ && sy >= c.minY && sy <= c.maxY) {
                clearDist = d; hitC = true; break;
              }
            }
            if (hitC) break;
          }

          const distNorm = THREE.MathUtils.clamp((clearDist - 1.0) / 7.5, 0, 1);
          flashlight.intensity = 2.75 + distNorm * 1.35;

          if (gfxSettings.volumetricFog) {
            flashlightBeamGroup.visible = true;
            flashlightBeamGroup.position.copy(flashOffset);
            flashlightBeamGroup.lookAt(flashlightTarget.position);
            const beamLen = Math.max(1.1, clearDist * 0.96);
            const spread = 0.55 + (beamLen / 9.2) * 1.45;
            flashlightBeamGroup.scale.set(spread, spread, beamLen);
            const darkBoost = 1.0 - currentDayAmt * 0.62;
            const distHaze = 0.55 + distNorm * 0.45;
            volInnerMat.opacity = 0.21 * darkBoost * distHaze;
            volOuterMat.opacity = 0.11 * darkBoost * distHaze;
          } else {
            flashlightBeamGroup.visible = false;
          }
        } else {
          flashlightBeamGroup.visible = false;
        }
        if (wantFlashShadow) {
          flashlight.castShadow = true;
          renderer.shadowMap.needsUpdate = true;
          lastFlashCastState = true;
        } else if (lastFlashCastState) {
          flashlight.castShadow = false;
          renderer.shadowMap.needsUpdate = true;
          lastFlashCastState = false;
        }

        // Method A: Dynamic Projected Ground Shadows for Zombies (Floor-Aware!)
        if (gfxSettings.groundShadows) {
          const cLights = world.getActiveLights();
          for (let zi = 0; zi < zombies.length; zi++) {
            const z = zombies[zi];
            if (!z.shadowMesh) continue;
            const zx = z.group.position.x;
            const zy = z.groundY;
            const zz = z.group.position.z;

            const _pwl = world.getPrimaryWindowLight(); let bestLx = _pwl.position.x, bestLy = _pwl.position.y, bestLz = _pwl.position.z;
            let bestScore = 0.01;
            let litByFlash = false;

            for (let li = 0; li < cLights.length; li++) {
              const lt = cLights[li];
              if (lt.intensity <= 0.01) continue;
              if (Math.abs(lt.position.y - (zy + 2.0)) > 2.6) continue;
              const d2 = (zx - lt.position.x) ** 2 + (zz - lt.position.z) ** 2 + 2.2;
              const sc = lt.intensity / d2;
              if (sc > bestScore) {
                bestScore = sc;
                bestLx = lt.position.x; bestLy = lt.position.y; bestLz = lt.position.z;
              }
            }

            if (player.flashlightOn && Math.abs(player.groundY - zy) < 2.2) {
              const fdx = zx - flashlight.position.x;
              const fdz = zz - flashlight.position.z;
              const fDist = Math.hypot(fdx, fdz);
              if (fDist > 0.25 && fDist < 14.5) {
                const fDot = (fdx * camForward.x + fdz * camForward.z) / fDist;
                if (fDot > 0.70) {
                  const fScore = (flashlight.intensity * (fDot - 0.55) * 3.2) / (fDist * fDist * 0.45 + 1.0);
                  if (fScore > bestScore) {
                    bestScore = fScore;
                    bestLx = flashlight.position.x; bestLy = Math.max(zy + 1.1, flashlight.position.y); bestLz = flashlight.position.z;
                    litByFlash = true;
                  }
                }
              }
            }

            const dx = zx - bestLx, dz = zz - bestLz;
            const horiz = Math.hypot(dx, dz);
            const nx = horiz > 0.01 ? dx / horiz : 0;
            const nz = horiz > 0.01 ? dz / horiz : 1;
            const crawlMult = (z.state === "crawl" || z.state === "recover") ? 0.48 : 1.0;
            const stretch = THREE.MathUtils.clamp((horiz / Math.max(0.95, bestLy - zy)) * 0.82, 0.0, 2.0) * crawlMult;

            z.shadowMesh.position.set(zx + nx * stretch * 0.46, zy + 0.015, zz + nz * stretch * 0.46);
            z.shadowMesh.rotation.y = Math.atan2(dx, dz);
            z.shadowMesh.scale.set(0.76, 1, 0.78 + stretch * 1.15);

            const baseOp = THREE.MathUtils.clamp(0.28 + bestScore * 2.2, 0.28, 0.72);
            z.shadowMat.opacity = (litByFlash && wantFlashShadow) ? baseOp * 0.45 : baseOp;
          }
        }

        // 5) Grounded Loot Proximity Dark-Glow & Nearest Reachable Item (Horizontal XZ, Floor-to-Ceiling)
        const lootFloorH = world.hasSecondFloor ? FLOOR1_H : STORE_H;
        const lootMinY = player.groundY - 0.35;
        const lootMaxY = player.groundY + lootFloorH - 0.20;
        const camHorizLen = Math.hypot(camForward.x, camForward.z);
        const camFwdX = camHorizLen > 1e-4 ? camForward.x / camHorizLen : -Math.sin(player.yaw);
        const camFwdZ = camHorizLen > 1e-4 ? camForward.z / camHorizLen : -Math.cos(player.yaw);

        let bestLoot = null;
        let bestLootDist = Infinity;
        for (let i = 0; i < lootItems.length; i++) {
          const it = lootItems[i];
          if (it.collected || it.broken) continue;

          const tx = it.group.position.x;
          const ty = it.group.position.y + it.centerY;
          const tz = it.group.position.z;
          const dx = tx - player.pos.x;
          const dz = tz - player.pos.z;
          const hDist = Math.hypot(dx, dz);
          it._dist = hDist;
          const inVertBand = ty >= lootMinY && ty <= lootMaxY;
          const canReach = inVertBand && hDist < 4.6 && hasTriggerLineOfSight(tx, ty, tz);
          it._visible = canReach;

          if (canReach && hDist < 2.05) {
            const hDot = hDist < 0.45 ? 1 : (dx * camFwdX + dz * camFwdZ) / hDist;
            if (hDot > 0.78 && hDist < bestLootDist) {
              bestLootDist = hDist;
              bestLoot = it;
            }
          }
        }
        focusedLoot = player.dead ? null : bestLoot;

        for (let i = 0; i < lootItems.length; i++) {
          const it = lootItems[i];
          if (it.collected || it.broken) continue;
          const dist = it._dist;
          const isAimed = it === focusedLoot;
          if ((it._visible && dist < 4.6) || isAimed) {
            const prox = THREE.MathUtils.clamp((4.6 - dist) / 2.6, 0, 1);
            const pulse = isAimed ? (0.08 * Math.sin(elapsed * 6.5)) : 0;
            const glowInt = Math.min(1.05, prox * 0.62 + (isAimed ? 0.36 + pulse : 0));
            for (let m = 0; m < it.glowMats.length; m++) it.glowMats[m].emissiveIntensity = glowInt;
            it.outlineGroup.visible = true;
            it.outlineMat.color.setHex(isAimed ? 0xfef08a : 0x5ef2a8);
            it.outlineMat.opacity = Math.min(0.95, prox * 0.66 + (isAimed ? 0.30 + pulse : 0));
          } else if (it.outlineGroup.visible) {
            for (let m = 0; m < it.glowMats.length; m++) it.glowMats[m].emissiveIntensity = 0;
            it.outlineGroup.visible = false;
            it.outlineMat.opacity = 0;
          }
        }

        if (isGameplayActive()) missionElapsed += dt;

        // Interactive Wall Light Switches: proximity glow & aim focus (priority over room doors when aimed directly!)
        // Uses unified 3D trigger LOS (blocked by walls, closed doors, and inter-floor slabs).
        let bestSwitch = null;
        let bestSwitchScore = Infinity;
        for (let i = 0; i < lightSwitches.length; i++) {
          const sw = lightSwitches[i];
          toVec.set(
            sw.worldPos.x - camera.position.x,
            sw.worldPos.y - camera.position.y,
            sw.worldPos.z - camera.position.z
          );
          const dist = toVec.length();
          sw._dist = dist;
          const canReach = dist < 3.4 && hasTriggerLineOfSight(sw.worldPos.x, sw.worldPos.y, sw.worldPos.z);
          sw._visible = canReach;
          if (!player.dead && !focusedLoot && canReach && dist < 2.25) {
            const dot = toVec.multiplyScalar(1 / Math.max(0.001, dist)).dot(camForward);
            if (dot > 0.94) {
              const sc = dist - dot * 1.4;
              if (sc < bestSwitchScore) {
                bestSwitchScore = sc;
                bestSwitch = sw;
              }
            }
          }
        }
        focusedLightSwitch = bestSwitch;

        for (let i = 0; i < lightSwitches.length; i++) {
          const sw = lightSwitches[i];
          const isAimed = sw === focusedLightSwitch;
          if ((sw._visible && sw._dist < 3.2) || isAimed) {
            const prox = THREE.MathUtils.clamp((3.2 - sw._dist) / 2.0, 0, 1);
            const pulse = isAimed ? (0.08 * Math.sin(elapsed * 6.5)) : 0;
            const glowInt = Math.min(0.95, prox * 0.40 + (isAimed ? 0.42 + pulse : 0));
            for (let m = 0; m < sw.glowMats.length; m++) sw.glowMats[m].emissiveIntensity = glowInt;
            sw.outlineGroup.visible = true;
            sw.outlineMat.color.setHex(isAimed ? 0xfef08a : 0x5ef2a8);
            sw.outlineMat.opacity = Math.min(0.92, prox * 0.50 + (isAimed ? 0.36 + pulse : 0));
          } else if (sw.outlineGroup.visible || sw.glowMats[0].emissiveIntensity > 0) {
            for (let m = 0; m < sw.glowMats.length; m++) sw.glowMats[m].emissiveIntensity = 0;
            sw.outlineGroup.visible = false;
            sw.outlineMat.opacity = 0;
          }
        }

        // Interactive Interior Room Doors: smooth swing animation, proximity glow & aim focus
        let bestRoomDoor = null;
        let bestRoomDoorScore = Infinity;
        for (let i = 0; i < roomDoors.length; i++) {
          const d = roomDoors[i];
          const targetProg = d.isOpen ? 1 : 0;
          d.openProgress += (targetProg - d.openProgress) * Math.min(1, dt * 8.5);
          if (Math.abs(targetProg - d.openProgress) < 0.002) d.openProgress = targetProg;
          const dIdx = doorUniformIndex[d.id];
          if (dIdx !== undefined) doorOpenUniforms[dIdx] = d.openProgress;
          const curAng = THREE.MathUtils.lerp(d.closedAngle, d.openAngle, d.openProgress);
          d.pivot.rotation.y = curAng;
          d.worldCenter.set(
            d.hingeX + Math.cos(curAng) * (d.width * 0.5),
            d.floorY + 1.10,
            d.hingeZ - Math.sin(curAng) * (d.width * 0.5)
          );

          const sameFl = Math.abs(player.groundY - d.floorY) < 1.3;
          toVec.set(
            d.worldCenter.x - camera.position.x,
            d.worldCenter.y - camera.position.y,
            d.worldCenter.z - camera.position.z
          );
          const leafDist = toVec.length();
          const leafDot = toVec.multiplyScalar(1 / Math.max(0.001, leafDist)).dot(camForward);

          // Also allow aiming at the doorway center to close an open door easily
          let checkDist = leafDist;
          let checkDot = leafDot;
          let checkPos = d.worldCenter;
          if (d.isOpen) {
            toVec.set(
              d.closedCenter.x - camera.position.x,
              d.closedCenter.y - camera.position.y,
              d.closedCenter.z - camera.position.z
            );
            const thrDist = toVec.length();
            const thrDot = toVec.multiplyScalar(1 / Math.max(0.001, thrDist)).dot(camForward);
            if (thrDist < 2.25 && thrDot > leafDot) {
              checkDist = thrDist;
              checkDot = thrDot;
              checkPos = d.closedCenter;
            }
          }
          d._dist = Math.min(leafDist, checkDist);
          const canReachDoor = sameFl && d._dist < 3.4 &&
            hasTriggerLineOfSight(checkPos.x, checkPos.y, checkPos.z, { ignoreCollider: d.collider });
          d._visible = canReachDoor;

          if (!player.dead && !focusedLoot && !focusedLightSwitch && canReachDoor && checkDist < 2.35 && checkDot > 0.78) {
            const sc = checkDist - checkDot * 1.4;
            if (sc < bestRoomDoorScore) {
              bestRoomDoorScore = sc;
              bestRoomDoor = d;
            }
          }
        }
        focusedRoomDoor = bestRoomDoor;

        for (let i = 0; i < roomDoors.length; i++) {
          const d = roomDoors[i];
          const isAimed = d === focusedRoomDoor;
          if ((d._visible && d._dist < 3.4) || isAimed) {
            const prox = THREE.MathUtils.clamp((3.4 - d._dist) / 2.2, 0, 1);
            const pulse = isAimed ? (0.08 * Math.sin(elapsed * 6.5)) : 0;
            const glowInt = Math.min(0.85, prox * 0.35 + (isAimed ? 0.35 + pulse : 0));
            for (let m = 0; m < d.glowMats.length; m++) d.glowMats[m].emissiveIntensity = glowInt;
            d.outlineGroup.visible = isAimed || d._dist < 2.6;
            d.outlineMat.color.setHex(isAimed ? 0xfef08a : 0x5ef2a8);
            d.outlineMat.opacity = Math.min(0.85, prox * 0.42 + (isAimed ? 0.34 + pulse : 0));
          } else if (d.outlineGroup.visible || d.glowMats[0].emissiveIntensity > 0) {
            for (let m = 0; m < d.glowMats.length; m++) d.glowMats[m].emissiveIntensity = 0;
            d.outlineGroup.visible = false;
            d.outlineMat.opacity = 0;
          }
        }

        // Front Exit Door proximity glow + BackSide outline
        toVec.set(
          exitDoorObj.centerPos.x - camera.position.x,
          exitDoorObj.centerPos.y - camera.position.y,
          exitDoorObj.centerPos.z - camera.position.z
        );
        const doorDist = toVec.length();
        const doorDot = toVec.multiplyScalar(1 / Math.max(0.001, doorDist)).dot(camForward);
        const exitClear = doorDist < 4.6 && hasTriggerLineOfSight(exitDoorObj.centerPos.x, exitDoorObj.centerPos.y, exitDoorObj.centerPos.z);
        focusedDoor = !player.dead && !focusedLoot && !focusedLightSwitch && !focusedRoomDoor && exitClear && player.groundY < 1.0 && doorDist < 2.25 && doorDot > 0.78;

        if ((exitClear && doorDist < 4.6 && player.groundY < 1.2) || focusedDoor) {
          const prox = THREE.MathUtils.clamp((4.6 - doorDist) / 2.6, 0, 1);
          const pulse = focusedDoor ? (0.08 * Math.sin(elapsed * 6.5)) : 0;
          const glowInt = Math.min(1.05, prox * 0.62 + (focusedDoor ? 0.36 + pulse : 0));
          for (let m = 0; m < exitDoorObj.glowMats.length; m++) exitDoorObj.glowMats[m].emissiveIntensity = glowInt;
          exitDoorObj.outlineGroup.visible = true;
          exitDoorObj.outlineMat.color.setHex(focusedDoor ? 0xfef08a : 0x5ef2a8);
          exitDoorObj.outlineMat.opacity = Math.min(0.95, prox * 0.66 + (focusedDoor ? 0.30 + pulse : 0));
        } else if (exitDoorObj.outlineGroup.visible) {
          for (let m = 0; m < exitDoorObj.glowMats.length; m++) exitDoorObj.glowMats[m].emissiveIntensity = 0;
          exitDoorObj.outlineGroup.visible = false;
          exitDoorObj.outlineMat.opacity = 0;
        }

        if (focusedLoot) {
          pickupItemNameEl.textContent = getLootName(focusedLoot);
          pickupSubEl.textContent = t("pickupReady", { key: formatBindCode(keybinds.pickup) });
          crosshairEl.classList.add("loot-target");
          btnPickup.classList.add("ready");
        } else if (focusedLightSwitch) {
          const kLabel = formatBindCode(keybinds.pickup);
          const c = focusedLightSwitch.circuit;
          pickupItemNameEl.textContent = currentLang === "en" ? c.nameEn : c.nameTh;
          pickupSubEl.textContent = c.isOn
            ? (currentLang === "en" ? `Tap / Press ${kLabel} to turn OFF` : `แตะ / กด ${kLabel} เพื่อปิดไฟ`)
            : (currentLang === "en" ? `Tap / Press ${kLabel} to turn ON` : `แตะ / กด ${kLabel} เพื่อเปิดไฟ`);
          crosshairEl.classList.add("loot-target");
          btnPickup.classList.add("ready");
        } else if (focusedRoomDoor) {
          const kLabel = formatBindCode(keybinds.pickup);
          pickupItemNameEl.textContent = currentLang === "en" ? focusedRoomDoor.nameEn : focusedRoomDoor.nameTh;
          pickupSubEl.textContent = focusedRoomDoor.isOpen
            ? (currentLang === "en" ? `Tap / Press ${kLabel} to close` : `แตะ / กด ${kLabel} เพื่อปิดประตู`)
            : (currentLang === "en" ? `Tap / Press ${kLabel} to open` : `แตะ / กด ${kLabel} เพื่อเปิดประตู`);
          crosshairEl.classList.add("loot-target");
          btnPickup.classList.add("ready");
        } else if (focusedDoor) {
          pickupItemNameEl.textContent = t("doorInteractName");
          pickupSubEl.textContent = t("doorInteractSub", { key: formatBindCode(keybinds.pickup) });
          crosshairEl.classList.add("loot-target");
          btnPickup.classList.add("ready");
        } else {
          pickupItemNameEl.textContent = t("pickupEmpty");
          pickupSubEl.textContent = t("pickupIdle", { key: formatBindCode(keybinds.pickup) });
          crosshairEl.classList.remove("loot-target");
          btnPickup.classList.remove("ready");
        }

        // 5b) Melee Cooldown, First-Person Viewmodel & 3D Thrown Projectiles
        if (player.meleeCooldown > 0) {
          player.meleeCooldown -= dt;
          if (player.meleeCooldown <= 0) btnMelee.classList.remove("melee-cool");
        }
        if (player.batSwingTimer > 0) player.batSwingTimer = Math.max(0, player.batSwingTimer - dt);
        batPivot.visible = !player.dead && introHidden;
        if (batPivot.visible) {
          const idleBreath = Math.sin(elapsed * 2.1) * 0.005;
          const walkBobX = isMoving ? Math.cos(player.bobPhase * 0.5) * 0.014 : 0;
          const walkBobY = isMoving ? Math.abs(Math.sin(player.bobPhase)) * -0.012 : 0;
          let bx = 0.34 + walkBobX, by = -0.27 + walkBobY + idleBreath, bz = -0.44;
          let rx = 0.28 + idleBreath * 1.5, ry = -0.22, rz = 0.18;

          if (player.batSwingTimer > 0) {
            const dur = player.batAnimType === "melee" ? player.batSwingDuration : 0.36;
            const p = THREE.MathUtils.clamp(1 - (player.batSwingTimer / dur), 0, 1);
            if (player.batAnimType === "shove") {
              const thrust = p < 0.36 ? Math.sin((p / 0.36) * (Math.PI / 2)) : Math.cos(((p - 0.36) / 0.64) * (Math.PI / 2));
              bx = THREE.MathUtils.lerp(0.34 + walkBobX, 0.12, thrust);
              by = THREE.MathUtils.lerp(-0.27 + walkBobY + idleBreath, -0.14, thrust);
              bz = THREE.MathUtils.lerp(-0.44, -0.72, thrust);
              rx = THREE.MathUtils.lerp(0.28, -0.32, thrust);
              ry = THREE.MathUtils.lerp(-0.22, 0.25, thrust);
              rz = THREE.MathUtils.lerp(0.18, 0.36, thrust);
            } else if (player.batAnimType === "throw") {
              const flick = Math.sin(p * Math.PI);
              bx = THREE.MathUtils.lerp(0.34 + walkBobX, 0.14, flick);
              by = THREE.MathUtils.lerp(-0.27 + walkBobY + idleBreath, -0.10, flick);
              bz = THREE.MathUtils.lerp(-0.44, -0.66, flick);
              rx = THREE.MathUtils.lerp(0.28, -0.85, flick);
              ry = THREE.MathUtils.lerp(-0.22, 0.22, flick);
              rz = THREE.MathUtils.lerp(0.18, 0.42, flick);
            } else if (p < 0.18) {
              const k = p / 0.18, s = k * k;
              bx += 0.08 * s; by += 0.09 * s; bz += 0.06 * s;
              rx += 0.42 * s; ry -= 0.35 * s; rz -= 0.48 * s;
            } else if (p < 0.44) {
              const k = (p - 0.18) / 0.26, s = 1 - Math.pow(1 - k, 2.4);
              const recoil = (player.batHitImpact > 0 && k > 0.55) ? Math.sin(((k - 0.55) / 0.45) * Math.PI) * 0.18 * player.batHitImpact : 0;
              bx = THREE.MathUtils.lerp(0.42, -0.18, s) + recoil * 0.25;
              by = THREE.MathUtils.lerp(-0.18, -0.16, s) + recoil * 0.18;
              bz = THREE.MathUtils.lerp(-0.38, -0.56, s) + recoil * 0.20;
              rx = THREE.MathUtils.lerp(0.70, -1.25, s) + recoil * 0.85;
              ry = THREE.MathUtils.lerp(-0.57, 0.72, s);
              rz = THREE.MathUtils.lerp(-0.30, 1.05, s);
            } else {
              const k = (p - 0.44) / 0.56, s = 1 - Math.pow(1 - k, 2.2);
              bx = THREE.MathUtils.lerp(-0.18, 0.34 + walkBobX, s);
              by = THREE.MathUtils.lerp(-0.16, -0.27 + walkBobY + idleBreath, s);
              bz = THREE.MathUtils.lerp(-0.56, -0.44, s);
              rx = THREE.MathUtils.lerp(-1.25, 0.28 + idleBreath * 1.5, s);
              ry = THREE.MathUtils.lerp(0.72, -0.22, s);
              rz = THREE.MathUtils.lerp(1.05, 0.18, s);
            }
          }
          batPivot.position.set(bx, by, bz);
          batPivot.rotation.set(rx, ry, rz);
        }
        if (player.meleeBannerTimer > 0) player.meleeBannerTimer -= dt;
        if (player.distractionBannerTimer > 0) player.distractionBannerTimer -= dt;

        for (let i = activeProjectiles.length - 1; i >= 0; i--) {
          const p = activeProjectiles[i];
          p.vy -= 13.5 * dt;
          const nextX = p.mesh.position.x + p.vx * dt;
          const nextY = p.mesh.position.y + p.vy * dt;
          const nextZ = p.mesh.position.z + p.vz * dt;

          const halfW = HOUSE_W / 2 - 0.20;
          const halfD = HOUSE_D / 2 - 0.20;
          let hitSurface = false;

          if (nextX <= -halfW || nextX >= halfW || nextZ <= -halfD || nextZ >= halfD || nextY <= 0.08 || nextY >= STORE_H - 0.08) {
            hitSurface = true;
          } else if (world.hitsFloorSlab ? world.hitsFloorSlab(nextX, nextY, nextZ) : (nextY >= FLOOR1_H - 0.06 && nextY <= FLOOR2_Y + 0.08 && !isInStairWell(nextX, nextZ))) {
            hitSurface = true;
          } else if (world.hasSecondFloor && isOnStair(nextX, nextZ) && nextY <= getStairRampY(nextZ, nextX, p.mesh.position.y) + 0.08) {
            hitSurface = true;
          } else {
            for (let c = 0; c < colliders.length; c++) {
              const b = colliders[c];
              if (b.disabled) continue;
              if (nextX > b.minX && nextX < b.maxX && nextZ > b.minZ && nextZ < b.maxZ && nextY >= b.minY && nextY <= b.maxY) {
                hitSurface = true; break;
              }
            }
          }

          if (hitSurface) {
            const ix = THREE.MathUtils.clamp(nextX, -halfW + 0.1, halfW - 0.1);
            const iy = Math.max(0.08, nextY);
            const iz = THREE.MathUtils.clamp(nextZ, -halfD + 0.1, halfD - 0.1);
            const impactFloorY = (world.hasThirdFloor && world.floor3Y != null && iy >= (FLOOR2_Y + world.floor3Y) * 0.5)
              ? world.floor3Y
              : (iy >= FLOOR2_Y * 0.6 ? FLOOR2_Y : 0.0);
            scene.remove(p.mesh);
            activeProjectiles.splice(i, 1);

            spawnShatterEffect(ix, iy, iz, p.item.color);
            playClatterSound();
            const lured = emitNoiseEvent(ix, iz, 10.2, "distraction", impactFloorY);
            player.distractionBannerTimer = 2.6;

            const wasSupply = p.item.type === "loot";
            showToast(
              wasSupply
                ? `💥 ${p.item.name} แตกแล้ว! (ลดจำนวนเป้าหมาย) — ล่อผู้ติดเชื้อ ${lured} ตัว`
                : (lured > 0
                    ? `💥 ของที่ปาแตกเกิดเสียงดัง! ล่อผู้ติดเชื้อ ${lured} ตัวไปที่จุดตก`
                    : "💥 ของที่ปาแตกเกิดเสียงดัง (ไม่มีผู้ติดเชื้อในระยะ)")
            );
          } else {
            p.mesh.position.set(nextX, nextY, nextZ);
            p.mesh.rotation.x += p.spinX * dt;
            p.mesh.rotation.z += p.spinZ * dt;
          }
        }

        for (let i = shatterShards.length - 1; i >= 0; i--) {
          const s = shatterShards[i];
          s.age += dt;
          if (s.age >= s.maxAge) {
            scene.remove(s.mesh);
            s.mesh.material.dispose();
            shatterShards.splice(i, 1);
          } else {
            s.vy -= 12 * dt;
            s.mesh.position.x += s.vx * dt;
            const minShardY = (world.hasThirdFloor && world.floor3Y != null && s.mesh.position.y >= world.floor3Y - 0.1)
              ? world.floor3Y + 0.03
              : (s.mesh.position.y >= FLOOR2_Y - 0.1 ? FLOOR2_Y + 0.03 : 0.03);
            s.mesh.position.y = Math.max(minShardY, s.mesh.position.y + s.vy * dt);
            s.mesh.position.z += s.vz * dt;
            const sc = 1 - s.age / s.maxAge;
            s.mesh.scale.setScalar(Math.max(0.01, sc));
          }
        }

        for (let i = soundRipples.length - 1; i >= 0; i--) {
          const r = soundRipples[i];
          r.age += dt;
          const prog = r.age / r.maxAge;
          if (prog >= 1) {
            scene.remove(r.ring);
            r.ring.material.dispose();
            soundRipples.splice(i, 1);
          } else {
            const sc = r.isImpactFlash ? (0.35 + prog * 3.2) : (1 + prog * 14);
            r.ring.scale.set(sc, sc, 1);
            if (r.isImpactFlash) r.ring.lookAt(camera.position);
            r.ring.material.opacity = (1 - prog) * (r.isImpactFlash ? 0.92 : 0.78);
          }
        }

        // 6) Multi-Floor Zombie AI & 6-State Action Sheet Animations
        let minZombieDist = Infinity;
        let anyLuredByLight = false;
        let anyLuredByNoise = false;
        let anyChasing = false;
        const gameActive = !player.dead && introHidden;
        const blend = Math.min(1, dt * 10);

        for (let i = 0; i < zombies.length; i++) {
          const z = zombies[i];
          if (z.grabCooldown > 0) z.grabCooldown -= dt;
          z.hips.rotation.x += ((z.state === "crawl" ? 1.50 : 0) - z.hips.rotation.x) * Math.min(1, dt * 9);

          const dx = player.pos.x - z.group.position.x;
          const dy = player.groundY - z.groundY;
          const dz = player.pos.z - z.group.position.z;
          const horizDist = Math.hypot(dx, dz);
          const dist3D = Math.hypot(dx, dy, dz);
          const sameVerticalReach = Math.abs(dy) < 1.35;
          if (dist3D < minZombieDist) minZombieDist = dist3D;

          // --- CRAWL ---
          if (z.state === "crawl") {
            z.crawlTimer -= dt;
            if (gameActive && sameVerticalReach && horizDist < 1.15 && z.grabCooldown <= 0) {
              const dmg = 18;
              player.hp = Math.max(0, player.hp - dmg);
              player.hitShake = 0.85;
              player.hitFlashTimer = 0.28;
              player.shoveBannerTimer = 1.6;
              vignetteEl.classList.add("hit-flash");
              playShoveHitSound();
              z.grabCooldown = 2.0;
              if (player.hp <= 0) {
                handlePlayerDeath();
              } else {
                showToast(`🩸 โดนซอมบี้ที่คลานอยู่กัดขา! (-${dmg}% HP)`);
              }
            }

            let moveX = 0, moveZ = 0, targetDist = 0;
            if (gameActive && sameVerticalReach && horizDist < 5.5 && horizDist > 0.85) {
              moveX = dx; moveZ = dz; targetDist = horizDist;
            } else if (z.lureTimer > 0) {
              z.lureTimer -= dt;
              moveX = z.lureTarget.x - z.group.position.x;
              moveZ = z.lureTarget.z - z.group.position.z;
              targetDist = Math.hypot(moveX, moveZ);
            }
            if (targetDist > 0.6) {
              const crawlSpd = 0.42 * dt;
              z.group.position.x += (moveX / targetDist) * crawlSpd;
              z.group.position.z += (moveZ / targetDist) * crawlSpd;
              z.groundY = resolveEntityCollisions(z.group.position, 0.34, z.groundY);
              z.group.position.y = z.groundY;
              z.group.rotation.y = Math.atan2(moveX, moveZ);
              z.phase += dt * Math.PI * 0.42 / (2 * 0.6 * Math.sin(0.45));
            }

            const cr = Math.sin(z.phase);
            z.hips.position.y      += (0.14 + Math.abs(cr) * 0.008 - z.hips.position.y) * blend;
            z.upperBody.rotation.x += (0.0 - z.upperBody.rotation.x) * blend;
            z.upperBody.rotation.y += (cr * 0.10 - z.upperBody.rotation.y) * blend;
            z.upperBody.rotation.z += (cr * 0.06 - z.upperBody.rotation.z) * blend;
            z.head.rotation.x      += (-1.18 - z.head.rotation.x) * blend;
            z.head.rotation.z      += (cr * 0.10 - z.head.rotation.z) * blend;
            z.armLPivot.rotation.x += (3.26 + cr * 0.08 - z.armLPivot.rotation.x) * blend;
            z.armLPivot.rotation.z += (-0.38 - z.armLPivot.rotation.z) * blend;
            z.elbowL.rotation.x    += ( 0.22 - z.elbowL.rotation.x) * blend;
            z.armRPivot.rotation.x += (3.26 - cr * 0.08 - z.armRPivot.rotation.x) * blend;
            z.armRPivot.rotation.z += ( 0.38 - z.armRPivot.rotation.z) * blend;
            z.elbowR.rotation.x    += ( 0.22 - z.elbowR.rotation.x) * blend;
            z.legL.rotation.x      += (-0.10 + cr * 0.18 - z.legL.rotation.x) * blend;
            z.legL.rotation.z      += (-0.08 - z.legL.rotation.z) * blend;
            z.kneeL.rotation.x     += ( 0.18 - z.kneeL.rotation.x) * blend;
            z.legR.rotation.x      += (-0.10 - cr * 0.18 - z.legR.rotation.x) * blend;
            z.legR.rotation.z      += ( 0.08 - z.legR.rotation.z) * blend;
            z.kneeR.rotation.x     += ( 0.18 - z.kneeR.rotation.x) * blend;

            if (z.crawlTimer <= 0) { z.state = "recover"; z.recoverTimer = 0.65; }
            continue;
          }

          // --- SHOVED ---
          if (z.state === "shoved") {
            z.knockTimer -= dt;
            const moveDx = z.knockVelX * dt;
            const moveDz = z.knockVelZ * dt;
            const moveDist = Math.hypot(moveDx, moveDz);
            if (moveDist > 1e-4) {
              const dirX = moveDx / moveDist;
              const dirZ = moveDz / moveDist;
              const subSteps = Math.max(1, Math.ceil(moveDist / 0.10));
              const sx = moveDx / subSteps;
              const sz = moveDz / subSteps;
              const sLen = moveDist / subSteps;
              for (let ss = 0; ss < subSteps; ss++) {
                const px = z.group.position.x;
                const pz = z.group.position.z;
                z.group.position.x += sx;
                z.group.position.z += sz;
                z.groundY = resolveEntityCollisions(z.group.position, 0.34, z.groundY);
                z.group.position.y = z.groundY;
                const progressed = (z.group.position.x - px) * dirX + (z.group.position.z - pz) * dirZ;
                if (progressed < sLen * 0.25) {
                  z.knockVelX = 0;
                  z.knockVelZ = 0;
                  break;
                }
              }
            }

            const friction = Math.exp(-4.2 * dt);
            z.knockVelX *= friction; z.knockVelZ *= friction;
            const t = THREE.MathUtils.clamp(z.knockTimer / 0.62, 0, 1);
            const recoil = Math.sin(t * Math.PI);
            z.hips.position.y += (0.76 - 0.035 * recoil - z.hips.position.y) * blend;
            z.upperBody.rotation.x += (-0.38 * recoil - z.upperBody.rotation.x) * blend;
            z.upperBody.rotation.y += ( 0.14 * recoil - z.upperBody.rotation.y) * blend;
            z.upperBody.rotation.z += (-0.18 * recoil - z.upperBody.rotation.z) * blend;
            z.head.rotation.x += (-0.28 * recoil - z.head.rotation.x) * blend;
            z.armLPivot.rotation.x += (-0.95 * recoil - z.armLPivot.rotation.x) * blend;
            z.armLPivot.rotation.z += (-0.55 * recoil - z.armLPivot.rotation.z) * blend;
            z.armRPivot.rotation.x += (-0.65 * recoil - z.armRPivot.rotation.x) * blend;
            z.armRPivot.rotation.z += ( 0.48 * recoil - z.armRPivot.rotation.z) * blend;

            if (z.knockTimer <= 0) { z.state = "idle"; z.knockVelX = 0; z.knockVelZ = 0; }
            continue;
          }

          // --- KNOCKBACK ---
          if (z.state === "knockback") {
            z.knockTimer -= dt;
            z.group.position.x += z.knockVelX * dt;
            z.group.position.z += z.knockVelZ * dt;
            z.groundY = resolveEntityCollisions(z.group.position, 0.34, z.groundY);
            z.group.position.y = z.groundY;
            const friction = Math.exp(-4.6 * dt);
            z.knockVelX *= friction; z.knockVelZ *= friction;
            if (z.knockTimer <= 0) { z.state = "recover"; z.recoverTimer = 0.95; }
            continue;
          }

          // --- RECOVER ---
          if (z.state === "recover") {
            z.recoverTimer -= dt;
            const k = THREE.MathUtils.clamp(z.recoverTimer / 0.95, 0, 1);
            const down = Math.sin(k * Math.PI);
            z.hips.position.y += (0.80 - 0.44 * down - z.hips.position.y) * blend;
            z.upperBody.rotation.x += (0.78 * down - z.upperBody.rotation.x) * blend;
            z.head.rotation.x += (-0.48 * down - z.head.rotation.x) * blend;
            z.armLPivot.rotation.x += (-1.20 * down - z.armLPivot.rotation.x) * blend;
            z.armRPivot.rotation.x += (-1.12 * down - z.armRPivot.rotation.x) * blend;
            z.legL.rotation.x += (-1.15 * down - z.legL.rotation.x) * blend;
            z.kneeL.rotation.x += (1.85 * down - z.kneeL.rotation.x) * blend;
            z.legR.rotation.x += (-0.95 * down - z.legR.rotation.x) * blend;
            z.kneeR.rotation.x += (1.75 * down - z.kneeR.rotation.x) * blend;

            if (z.recoverTimer <= 0) {
              z.state = "investigate";
              z.lureTarget.set(player.pos.x, player.groundY, player.pos.z);
              z.lureTimer = 1.2;
            }
            continue;
          }

          // 3D Line of Sight (blocked by walls AND 2F floor slab!)
          const clearSight = dist3D <= 10.5 && hasLineOfSight(player.pos.x, player.pos.z, z.group.position.x, z.group.position.z, camera.position.y, z.groundY + 1.45);
          const zDot = (Math.sin(z.group.rotation.y) * dx + Math.cos(z.group.rotation.y) * dz) / Math.max(0.001, horizDist);
          const hasLOS = clearSight && zDot >= 0;
          if (z.loudTimer > 0) z.loudTimer = Math.max(0, z.loudTimer - dt);
          if (z.lastSeenTimer > 0) z.lastSeenTimer = Math.max(0, z.lastSeenTimer - dt);
          if (z.soundCooldown > 0) z.soundCooldown -= dt;

          let litByBeam = false;
          if (gameActive && player.flashlightOn && dist3D < 10.5 && dist3D > 0.45 && clearSight) {
            toVec.set(
              z.group.position.x - camera.position.x,
              (z.groundY + 1.1) - camera.position.y,
              z.group.position.z - camera.position.z
            ).normalize();
            if (toVec.dot(camForward) > 0.80) litByBeam = true;
          }
          z.luredByLight = litByBeam;
          if (litByBeam) anyLuredByLight = true;

          const p1SprintLOS = gameActive && hasLOS && dist3D <= 4.4;
          const p2LoudSound = gameActive && z.loudTimer > 0;
          const p3WalkLOS = gameActive && hasLOS && dist3D <= 8.4;
          if (p1SprintLOS || p3WalkLOS) {
            z.lastSeenPos.set(player.pos.x, player.groundY, player.pos.z);
            z.lastSeenTimer = 6.5;
          }
          const p3LastSeen = gameActive && z.lastSeenTimer > 0;
          z.luredByNoise = !p1SprintLOS && p2LoudSound;

          // PRIORITY 1: SPRINT / CHASE -> LUNGE
          if (p1SprintLOS) {
            anyChasing = true;
            z.state = dist3D < 2.25 ? "lunge" : "chase";

            if (sameVerticalReach && horizDist < 1.18 && z.grabCooldown <= 0) {
              const dmg = 20;
              player.hp = Math.max(0, player.hp - dmg);
              player.hitShake = 0.85;
              player.hitFlashTimer = 0.28;
              player.shoveBannerTimer = 1.6;
              vignetteEl.classList.add("hit-flash");
              playShoveHitSound();
              z.grabCooldown = 1.65;
              z.group.rotation.y = Math.atan2(dx, dz);

              if (player.hp <= 0) {
                handlePlayerDeath();
              } else {
                showToast(`🩸 โดนผู้ติดเชื้อกัด! (-${dmg}% HP)`);
              }
            }

            if (horizDist > 0.88 || !sameVerticalReach) {
              const st = getMultiFloorSteerTarget(z.group.position.x, z.groundY, z.group.position.z, player.pos.x, player.groundY, player.pos.z);
              const sdx = st.x - z.group.position.x, sdz = st.z - z.group.position.z;
              const sd = Math.hypot(sdx, sdz) || 1;
              const chaseSpeed = z.state === "lunge" ? 1.42 : 1.32;
              z.group.position.x += (sdx / sd) * chaseSpeed * dt;
              z.group.position.z += (sdz / sd) * chaseSpeed * dt;
              z.groundY = resolveEntityCollisions(z.group.position, 0.34, z.groundY);
              z.group.position.y = z.groundY;
              z.group.rotation.y = Math.atan2(sdx, sdz);
              z.phase += dt * Math.PI * chaseSpeed / (2 * 0.8 * Math.sin(0.62));
            } else {
              z.group.rotation.y = Math.atan2(dx, dz);
              z.phase += dt * 3.6;
            }

            if (z.soundCooldown <= 0) {
              emitSoundSource(z.group.position.x, z.group.position.z, "loud", {
                y: z.groundY, strength: 0.88, radius: 9.5, maxAge: 0.65, lureDuration: 3.5, ignoreZombie: z,
              });
              z.soundCooldown = 0.50;
            }
          }
          // PRIORITY 2: LOUD SOUND
          else if (p2LoudSound) {
            anyLuredByNoise = true;
            z.state = "investigate";
            const st = getMultiFloorSteerTarget(z.group.position.x, z.groundY, z.group.position.z, z.loudTarget.x, z.loudTarget.y, z.loudTarget.z);
            const ldx = st.x - z.group.position.x, ldz = st.z - z.group.position.z;
            const ldist = Math.hypot(ldx, ldz);
            const fullDist = Math.hypot(z.loudTarget.x - z.group.position.x, z.loudTarget.y - z.groundY, z.loudTarget.z - z.group.position.z);

            if (fullDist > 0.65 && ldist > 0.15) {
              const spd = 1.02 * dt;
              z.group.position.x += (ldx / ldist) * spd;
              z.group.position.z += (ldz / ldist) * spd;
              z.groundY = resolveEntityCollisions(z.group.position, 0.34, z.groundY);
              z.group.position.y = z.groundY;
              z.group.rotation.y = Math.atan2(ldx, ldz);
              z.phase += dt * Math.PI * 1.02 / (2 * 0.8 * Math.sin(0.36));
            } else {
              z.loudTimer = 0; z.state = "idle"; z.wandering = false;
              z.wanderTimer = 2.5 + Math.random() * 4.0;
            }

            if (z.soundCooldown <= 0) {
              emitSoundSource(z.group.position.x, z.group.position.z, "soft", {
                y: z.groundY, strength: 0.44, radius: 7.5, maxAge: 0.72,
              });
              z.soundCooldown = 0.62;
            }
          }
          // PRIORITY 3: WALK TOWARD PLAYER IN LOS
          else if (p3WalkLOS) {
            z.state = "investigate";
            const st = getMultiFloorSteerTarget(z.group.position.x, z.groundY, z.group.position.z, player.pos.x, player.groundY, player.pos.z);
            const sdx = st.x - z.group.position.x, sdz = st.z - z.group.position.z;
            const sd = Math.hypot(sdx, sdz) || 1;
            const spd = 1.02 * dt;
            z.group.position.x += (sdx / sd) * spd;
            z.group.position.z += (sdz / sd) * spd;
            z.groundY = resolveEntityCollisions(z.group.position, 0.34, z.groundY);
            z.group.position.y = z.groundY;
            z.group.rotation.y = Math.atan2(sdx, sdz);
            z.phase += dt * Math.PI * 1.02 / (2 * 0.8 * Math.sin(0.36));

            if (z.soundCooldown <= 0) {
              emitSoundSource(z.group.position.x, z.group.position.z, "soft", {
                y: z.groundY, strength: 0.44, radius: 7.5, maxAge: 0.72,
              });
              z.soundCooldown = 0.62;
            }
          }
          // PRIORITY 3b: LAST-SEEN POSITION
          else if (p3LastSeen) {
            z.state = "investigate";
            const st = getMultiFloorSteerTarget(z.group.position.x, z.groundY, z.group.position.z, z.lastSeenPos.x, z.lastSeenPos.y, z.lastSeenPos.z);
            const ldx = st.x - z.group.position.x, ldz = st.z - z.group.position.z;
            const ldist = Math.hypot(ldx, ldz);
            const fullDist = Math.hypot(z.lastSeenPos.x - z.group.position.x, z.lastSeenPos.y - z.groundY, z.lastSeenPos.z - z.group.position.z);
            if (fullDist > 0.65 && ldist > 0.15) {
              const prevX = z.group.position.x, prevZ = z.group.position.z;
              const spd = 1.02 * dt;
              z.group.position.x += (ldx / ldist) * spd;
              z.group.position.z += (ldz / ldist) * spd;
              z.groundY = resolveEntityCollisions(z.group.position, 0.34, z.groundY);
              z.group.position.y = z.groundY;
              const moved = Math.hypot(z.group.position.x - prevX, z.group.position.z - prevZ);
              if (moved < spd * 0.2) z.lastSeenTimer = Math.max(0, z.lastSeenTimer - dt * 2.5);
              z.group.rotation.y = Math.atan2(ldx, ldz);
              z.phase += dt * Math.PI * 1.02 / (2 * 0.8 * Math.sin(0.36));
            } else {
              z.lastSeenTimer = 0; z.state = "idle"; z.wandering = false;
              z.wanderTimer = 2.5 + Math.random() * 4.0;
            }
          }
          // PRIORITY 4: IDLE / WANDER ON CURRENT FLOOR
          else {
            z.state = "idle";
            if (gameActive) {
              z.wanderTimer -= dt;
              if (z.wandering) {
                const wdx = z.wanderTarget.x - z.group.position.x;
                const wdz = z.wanderTarget.z - z.group.position.z;
                const wdist = Math.hypot(wdx, wdz);
                if (wdist > 0.35 && z.wanderTimer > 0) {
                  const prevX = z.group.position.x, prevZ = z.group.position.z;
                  const spd = 0.56 * dt;
                  z.group.position.x += (wdx / wdist) * spd;
                  z.group.position.z += (wdz / wdist) * spd;
                  z.groundY = resolveEntityCollisions(z.group.position, 0.34, z.groundY);
                  z.group.position.y = z.groundY;
                  const moved = Math.hypot(z.group.position.x - prevX, z.group.position.z - prevZ);
                  if (moved < spd * 0.25) {
                    z.wandering = false;
                    z.wanderTimer = 2.2 + Math.random() * 3.5;
                  } else {
                    const targetYaw = Math.atan2(wdx, wdz);
                    let diff = targetYaw - z.group.rotation.y;
                    while (diff > Math.PI) diff -= Math.PI * 2;
                    while (diff < -Math.PI) diff += Math.PI * 2;
                    z.group.rotation.y += diff * Math.min(1, dt * 4.5);
                    z.phase += dt * Math.PI * 0.56 / (2 * 0.8 * Math.sin(0.28));
                  }
                } else {
                  z.wandering = false;
                  z.wanderTimer = 3.0 + Math.random() * 4.5;
                }
              } else if (z.wanderTimer <= 0) {
                let found = false;
                for (let tries = 0; tries < 16; tries++) {
                  const ang = Math.random() * Math.PI * 2;
                  const r = 1.4 + Math.random() * 2.2;
                  const tx = z.group.position.x + Math.cos(ang) * r;
                  const tz = z.group.position.z + Math.sin(ang) * r;
                  if (isSpotClear(tx, tz, 0.45, z.groundY) && hasLineOfSight(z.group.position.x, z.group.position.z, tx, tz, z.groundY + 1.2, z.groundY + 1.2)) {
                    z.wanderTarget.set(tx, z.groundY, tz);
                    z.wandering = true;
                    z.wanderTimer = 3.5 + Math.random() * 4.0;
                    found = true; break;
                  }
                }
                if (!found) z.wanderTimer = 2.0 + Math.random() * 2.5;
              }
              if (z.soundCooldown <= 0) {
                emitSoundSource(z.group.position.x, z.group.position.z, "soft", {
                  y: z.groundY, strength: z.wandering ? 0.44 : 0.36, radius: z.wandering ? 7.5 : 6.8, maxAge: 0.78,
                });
                z.soundCooldown = 0.68;
              }
            } else {
              z.wandering = false;
            }
          }

          // APPLY 6-STATE POSE ANIMATIONS (Smoothly blended per joint!)
          // =====================================================================
          if (z.state === "idle") {
            if (z.wandering) {
              // Slow shambling wander gait (hunched, dragging footsteps)
              const st = Math.sin(z.phase);
              z.hips.position.y      += (0.76 + Math.abs(st) * 0.018 - z.hips.position.y) * blend;
              z.upperBody.rotation.x += (0.25 - z.upperBody.rotation.x) * blend;
              z.upperBody.rotation.y += (st * 0.06 - z.upperBody.rotation.y) * blend;
              z.upperBody.rotation.z += (st * 0.055 - z.upperBody.rotation.z) * blend;
              z.head.rotation.x      += (-0.08 - z.head.rotation.x) * blend;
              z.head.rotation.z      += ((i % 2 === 0 ? 0.20 : -0.18) + st * 0.05 - z.head.rotation.z) * blend;
              z.armLPivot.rotation.x += (-0.22 - st * 0.14 - z.armLPivot.rotation.x) * blend;
              z.armLPivot.rotation.z += (-0.08 - z.armLPivot.rotation.z) * blend;
              z.elbowL.rotation.x    += (-0.34 - z.elbowL.rotation.x) * blend;
              z.armRPivot.rotation.x += (-0.18 + st * 0.14 - z.armRPivot.rotation.x) * blend;
              z.armRPivot.rotation.z += ( 0.08 - z.armRPivot.rotation.z) * blend;
              z.elbowR.rotation.x    += (-0.30 - z.elbowR.rotation.x) * blend;
              z.legL.rotation.x      += (-0.12 + st * 0.28 - z.legL.rotation.x) * blend;
              z.legL.rotation.z      += (-0.05 - z.legL.rotation.z) * blend;
              z.kneeL.rotation.x     += (0.26 + Math.max(0, -st) * 0.34 - z.kneeL.rotation.x) * blend;
              z.legR.rotation.x      += (-0.12 - st * 0.28 - z.legR.rotation.x) * blend;
              z.legR.rotation.z      += ( 0.05 - z.legR.rotation.z) * blend;
              z.kneeR.rotation.x     += (0.26 + Math.max(0, st) * 0.34 - z.kneeR.rotation.x) * blend;
            } else {
              // PANEL 1: IDLE — Standing still, hunched forward, head cocked sideways, arms hanging limp
              const sway = Math.sin(elapsed * 1.4 + i * 2.1);
              z.hips.position.y      += (0.77 + sway * 0.01 - z.hips.position.y) * blend;
              z.upperBody.rotation.x += (0.36 - z.upperBody.rotation.x) * blend;
              z.upperBody.rotation.y += (0 - z.upperBody.rotation.y) * blend;
              z.upperBody.rotation.z += (sway * 0.045 - z.upperBody.rotation.z) * blend;
              z.head.rotation.x      += (-0.16 - z.head.rotation.x) * blend;
              z.head.rotation.z      += ((i % 2 === 0 ? 0.30 : -0.28) + sway * 0.05 - z.head.rotation.z) * blend;
              z.armLPivot.rotation.x += (-0.16 + sway * 0.04 - z.armLPivot.rotation.x) * blend;
              z.armLPivot.rotation.z += (-0.06 - z.armLPivot.rotation.z) * blend;
              z.elbowL.rotation.x    += (-0.30 - z.elbowL.rotation.x) * blend;
              z.armRPivot.rotation.x += (-0.12 - sway * 0.04 - z.armRPivot.rotation.x) * blend;
              z.armRPivot.rotation.z += ( 0.06 - z.armRPivot.rotation.z) * blend;
              z.elbowR.rotation.x    += (-0.26 - z.elbowR.rotation.x) * blend;
              z.legL.rotation.x      += (-0.16 - z.legL.rotation.x) * blend;
              z.legL.rotation.z      += (-0.04 - z.legL.rotation.z) * blend;
              z.kneeL.rotation.x     += ( 0.30 - z.kneeL.rotation.x) * blend;
              z.legR.rotation.x      += (-0.12 - z.legR.rotation.x) * blend;
              z.legR.rotation.z      += ( 0.04 - z.legR.rotation.z) * blend;
              z.kneeR.rotation.x     += ( 0.24 - z.kneeR.rotation.x) * blend;
            }
          } else if (z.state === "investigate") {
            // PANEL 2: ALERTED / EAVESDROPPING — Wide predatory stance, arms spread ready
            const st = Math.sin(z.phase);
            z.hips.position.y      += (0.74 + Math.abs(st) * 0.025 - z.hips.position.y) * blend;
            z.upperBody.rotation.x += (0.28 - z.upperBody.rotation.x) * blend;
            z.upperBody.rotation.y += (st * 0.10 - z.upperBody.rotation.y) * blend;
            z.upperBody.rotation.z += (st * 0.06 - z.upperBody.rotation.z) * blend;
            z.head.rotation.x      += (-0.18 - z.head.rotation.x) * blend;
            z.head.rotation.z      += (0.04 - z.head.rotation.z) * blend;
            z.armLPivot.rotation.x += (-0.42 + st * 0.16 - z.armLPivot.rotation.x) * blend;
            z.armLPivot.rotation.z += (-0.34 - z.armLPivot.rotation.z) * blend;
            z.elbowL.rotation.x    += (-0.58 - z.elbowL.rotation.x) * blend;
            z.armRPivot.rotation.x += (-0.38 - st * 0.16 - z.armRPivot.rotation.x) * blend;
            z.armRPivot.rotation.z += ( 0.34 - z.armRPivot.rotation.z) * blend;
            z.elbowR.rotation.x    += (-0.54 - z.elbowR.rotation.x) * blend;
            z.legL.rotation.x      += (-0.18 + st * 0.36 - z.legL.rotation.x) * blend;
            z.legL.rotation.z      += (-0.12 - z.legL.rotation.z) * blend;
            z.kneeL.rotation.x     += (0.35 + Math.max(0, -st) * 0.45 - z.kneeL.rotation.x) * blend;
            z.legR.rotation.x      += (-0.18 - st * 0.36 - z.legR.rotation.x) * blend;
            z.legR.rotation.z      += ( 0.12 - z.legR.rotation.z) * blend;
            z.kneeR.rotation.x     += (0.35 + Math.max(0,  st) * 0.45 - z.kneeR.rotation.x) * blend;
          } else if (z.state === "lunge") {
            // PANEL 5: GRAPPLING / LUNGING — Low forward lunge, BOTH arms wide & forward!
            const st = Math.sin(z.phase);
            z.hips.position.y      += (0.66 + Math.abs(st) * 0.03 - z.hips.position.y) * blend;
            z.upperBody.rotation.x += (0.50 - z.upperBody.rotation.x) * blend;
            z.upperBody.rotation.y += (st * 0.12 - z.upperBody.rotation.y) * blend;
            z.upperBody.rotation.z += (st * 0.07 - z.upperBody.rotation.z) * blend;
            z.head.rotation.x      += (-0.36 - z.head.rotation.x) * blend;
            z.head.rotation.z      += (0 - z.head.rotation.z) * blend;
            z.armLPivot.rotation.x += (-1.75 + st * 0.14 - z.armLPivot.rotation.x) * blend;
            z.armLPivot.rotation.z += (-0.36 - z.armLPivot.rotation.z) * blend;
            z.elbowL.rotation.x    += (-0.38 - z.elbowL.rotation.x) * blend;
            z.armRPivot.rotation.x += (-1.75 - st * 0.14 - z.armRPivot.rotation.x) * blend;
            z.armRPivot.rotation.z += ( 0.36 - z.armRPivot.rotation.z) * blend;
            z.elbowR.rotation.x    += (-0.38 - z.elbowR.rotation.x) * blend;
            z.legL.rotation.x      += (-0.32 + st * 0.48 - z.legL.rotation.x) * blend;
            z.legL.rotation.z      += (-0.08 - z.legL.rotation.z) * blend;
            z.kneeL.rotation.x     += (0.45 + Math.max(0, -st) * 0.65 - z.kneeL.rotation.x) * blend;
            z.legR.rotation.x      += (-0.32 - st * 0.48 - z.legR.rotation.x) * blend;
            z.legR.rotation.z      += ( 0.08 - z.legR.rotation.z) * blend;
            z.kneeR.rotation.x     += (0.45 + Math.max(0,  st) * 0.65 - z.kneeR.rotation.x) * blend;
          } else {
            // PANEL 3: SPRINT / CHARGING — Forward lean, pumping bent arms, high knees!
            const st = Math.sin(z.phase);
            z.hips.position.y      += (0.73 + Math.abs(st) * 0.055 - z.hips.position.y) * blend;
            z.upperBody.rotation.x += (0.52 - z.upperBody.rotation.x) * blend;
            z.upperBody.rotation.y += (st * 0.22 - z.upperBody.rotation.y) * blend;
            z.upperBody.rotation.z += (st * 0.08 - z.upperBody.rotation.z) * blend;
            z.head.rotation.x      += (-0.40 - z.head.rotation.x) * blend;
            z.head.rotation.z      += (st * 0.06 - z.head.rotation.z) * blend;
            // Pumping sprint arms (opposite to legs!)
            z.armLPivot.rotation.x += (-0.75 - st * 1.0 - z.armLPivot.rotation.x) * blend;
            z.armLPivot.rotation.z += (-0.22 - z.armLPivot.rotation.z) * blend;
            z.elbowL.rotation.x    += (-1.15 - z.elbowL.rotation.x) * blend;
            z.armRPivot.rotation.x += (-0.75 + st * 1.0 - z.armRPivot.rotation.x) * blend;
            z.armRPivot.rotation.z += ( 0.22 - z.armRPivot.rotation.z) * blend;
            z.elbowR.rotation.x    += (-1.15 - z.elbowR.rotation.x) * blend;
            z.legL.rotation.x      += (-0.22 + st * 0.62 - z.legL.rotation.x) * blend;
            z.legL.rotation.z      += (-0.05 - z.legL.rotation.z) * blend;
            z.kneeL.rotation.x     += (0.28 + Math.max(0, -st) * 0.95 - z.kneeL.rotation.x) * blend;
            z.legR.rotation.x      += (-0.22 - st * 0.62 - z.legR.rotation.x) * blend;
            z.legR.rotation.z      += ( 0.05 - z.legR.rotation.z) * blend;
            z.kneeR.rotation.x     += (0.28 + Math.max(0,  st) * 0.95 - z.kneeR.rotation.x) * blend;
          }
        }

        // Zombie-to-zombie collision separation (only when on the same vertical level)
        const ZOMBIE_MIN_SEP = 0.72;
        for (let a = 0; a < zombies.length; a++) {
          const zaObj = zombies[a];
          const za = zaObj.group.position;
          for (let b = a + 1; b < zombies.length; b++) {
            const zbObj = zombies[b];
            if (Math.abs(zaObj.groundY - zbObj.groundY) > 1.2) continue;
            const zb = zbObj.group.position;
            const sx = zb.x - za.x;
            const sz = zb.z - za.z;
            const d = Math.hypot(sx, sz);
            if (d < ZOMBIE_MIN_SEP) {
              const overlap = (ZOMBIE_MIN_SEP - d) * 0.5;
              const nx = d > 0.001 ? sx / d : 1;
              const nz = d > 0.001 ? sz / d : 0;
              za.x -= nx * overlap; za.z -= nz * overlap;
              zb.x += nx * overlap; zb.z += nz * overlap;
              zaObj.groundY = resolveEntityCollisions(za, 0.34, zaObj.groundY);
              za.y = zaObj.groundY;
              zbObj.groundY = resolveEntityCollisions(zb, 0.34, zbObj.groundY);
              zb.y = zbObj.groundY;
            }
          }
        }

        for (let zi = 0; zi < zombies.length; zi++) syncZombieRig(zombies[zi]);

        // 7) Update Vitals, 3D Heard Noise Meter & Alert Banner
        let heardNoise = 0.04;
        for (let si = activeSounds.length - 1; si >= 0; si--) {
          const s = activeSounds[si];
          s.age += dt;
          if (s.age >= s.maxAge) {
            activeSounds.splice(si, 1);
            continue;
          }
          const d = Math.hypot(s.x - player.pos.x, (s.y - player.groundY) * 1.35, s.z - player.pos.z);
          if (d < s.radius) {
            const distAtten = Math.pow(1 - d / s.radius, 1.3);
            const timeFade = 1 - (s.age / s.maxAge) * 0.65;
            const contrib = s.strength * distAtten * timeFade;
            heardNoise = Math.min(1.0, Math.max(heardNoise, contrib) + Math.min(heardNoise, contrib) * 0.22);
          }
        }
        player.noise += (heardNoise - player.noise) * Math.min(1, dt * 8);

        if (!player.dead) {
          const prevHunger = player.hunger ?? 100;
          if (prevHunger > 0) {
            player.hunger = Math.max(0, prevHunger - dt * VITALS_RATE_PER_SEC);
          }
          if (player.hp < 100 && (player.hp < 25 || prevHunger > 0)) {
            const cap = prevHunger > 0 ? 100 : 25;
            player.hp = Math.min(cap, player.hp + dt * VITALS_RATE_PER_SEC);
          }
        }

        const hc = animate._hud || (animate._hud = { hp: -1, hg: -1, sta: -1, exh: null, bars: -1, lure: null, bTxt: null, bCls: null, vig: null, dbgT: 0 });
        const hpPct = Math.max(0, Math.min(100, Math.round(player.hp)));
        const hgPct = Math.max(0, Math.min(100, Math.round(player.hunger ?? 100)));
        const staPct = Math.max(0, Math.min(100, Math.round(player.stamina)));
        if (hpPct !== hc.hp) {
          hc.hp = hpPct;
          hpValEl.textContent = `${hpPct}%`;
          hpValEl.classList.toggle("low", hpPct <= 40);
          if (hpBarFillEl) {
            hpBarFillEl.style.width = `${hpPct}%`;
            hpBarFillEl.classList.toggle("low", hpPct <= 40);
          }
        }
        if (hgPct !== hc.hg) {
          hc.hg = hgPct;
          if (hungerValEl) {
            hungerValEl.textContent = `${hgPct}%`;
            hungerValEl.classList.toggle("low", hgPct <= 20);
          }
          if (hungerBarFillEl) {
            hungerBarFillEl.style.width = `${hgPct}%`;
            hungerBarFillEl.style.background = hgPct <= 20
              ? "linear-gradient(90deg,#dc2626,#f97316)"
              : "linear-gradient(90deg,#f59e0b,#facc15)";
          }
        }
        if (staPct !== hc.sta || player.exhausted !== hc.exh) {
          hc.sta = staPct;
          hc.exh = player.exhausted;
          staminaValEl.textContent = `${staPct}%`;
          if (staminaBarFillEl) {
            staminaBarFillEl.style.width = `${staPct}%`;
            staminaBarFillEl.classList.toggle("low", player.exhausted);
          }
        }

        if (debugLogEnabled) {
          hc.dbgT += dt;
          if (hc.dbgT >= 0.20) {
            hc.dbgT = 0;
            const fl = getFloorNum(player.groundY);
            if (debugPosEl) debugPosEl.textContent = `${fl}F · POS: ${player.pos.x.toFixed(1)}, ${player.groundY.toFixed(1)}, ${player.pos.z.toFixed(1)}`;
            if (debugAiEl) {
              let chaseN = 0, invN = 0, crawlN = 0;
              for (let zi = 0; zi < zombies.length; zi++) {
                const st = zombies[zi].state;
                if (st === "chase" || st === "lunge") chaseN++;
                else if (st === "investigate") invN++;
                else if (st === "crawl") crawlN++;
              }
              debugAiEl.textContent = `AI: ${zombies.length}/${zombiePool.length} · ${chaseN} CHASE · ${invN} INV · ${crawlN} CRAWL`;
            }
          }
        }

        const litBars = Math.round(player.noise * noiseBarsEls.length);
        if (litBars !== hc.bars) {
          hc.bars = litBars;
          for (let i = 0; i < noiseBarsEls.length; i++) {
            noiseBarsEls[i].className = i < litBars ? (i >= 6 ? "high" : i >= 4 ? "warn" : "on") : "";
          }
        }

        const lureNow = !!(anyLuredByLight && player.flashlightOn);
        if (lureNow !== hc.lure) {
          hc.lure = lureNow;
          btnFlashlight.classList.toggle("lure-warn", lureNow);
        }

        const allCollected = lootItems.every((i) => i.collected || i.broken);
        if (!allCollected && !player.dead) {
          let bTxt = "", bCls = "", vigDanger = false;
          if (player.shoveBannerTimer > 0) {
            bTxt = t("bannerGrabbed"); bCls = "alert";
          } else if (player.meleeBannerTimer > 0) {
            bTxt = t("bannerDowned"); bCls = "warn";
          } else if (player.distractionBannerTimer > 0) {
            bTxt = t("bannerDistracted"); bCls = "success";
          } else if (anyLuredByLight) {
            bTxt = t("bannerLightLure"); bCls = "warn"; vigDanger = minZombieDist < 2.6;
          } else if (anyChasing) {
            bTxt = t("bannerPursuit"); bCls = "alert"; vigDanger = minZombieDist < 2.4;
          } else if (anyLuredByNoise) {
            bTxt = t("bannerFootsteps"); bCls = "warn";
          }
          if (bTxt !== hc.bTxt) { hc.bTxt = bTxt; statusBannerEl.textContent = bTxt; }
          if (bCls !== hc.bCls) { hc.bCls = bCls; statusBannerEl.className = bCls; }
          if (vigDanger !== hc.vig) { hc.vig = vigDanger; vignetteEl.classList.toggle("danger", vigDanger); }
        }

        // 8) Render 3D Scene & Throttled Minimap Radar (15fps)
        if (introHidden || (introFrameCount++ % 4 === 0)) {
          renderer.render(scene, camera);
        }
        radarAccum += dt;
        if (radarAccum >= 0.066) {
          radarAccum = 0;
          drawRadar();
        }
      }

      addManagedListener(window, "resize", () => {
        if (disposed) return;
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
        markPausedFrameDirty();
      });

      drawRadar();
      animate();

      return {
        dispose() {
          if (disposed) return;
          disposed = true;
          if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
          }
          clearInterval(deathRedirectTimer);
          deathRedirectTimer = null;
          if (bgmAudio) {
            try {
              bgmAudio.pause();
              bgmAudio.src = "";
            } catch (_) {}
            bgmAudio = null;
          }
          if (audioCtx && typeof audioCtx.close === "function") {
            try {
              audioCtx.close().catch(() => {});
            } catch (_) {}
            audioCtx = null;
          }
          if (document.pointerLockElement && document.exitPointerLock) {
            try { document.exitPointerLock(); } catch (_) {}
          }
          while (cleanups.length > 0) {
            const fn = cleanups.pop();
            try { fn(); } catch (_) {}
          }
          try {
            const disposedGeos = new Set();
            const disposedMats = new Set();
            const disposedTexs = new Set();
            const texKeys = [
              "map",
              "normalMap",
              "bumpMap",
              "roughnessMap",
              "metalnessMap",
              "emissiveMap",
              "alphaMap",
              "aoMap",
              "envMap",
            ];
            scene.traverse((obj) => {
              if (obj.geometry && !disposedGeos.has(obj.geometry)) {
                disposedGeos.add(obj.geometry);
                if (!obj.geometry.userData || !obj.geometry.userData.__cachedGlb) {
                  try { obj.geometry.dispose(); } catch (_) {}
                }
              }
              const mats = Array.isArray(obj.material)
                ? obj.material
                : obj.material
                  ? [obj.material]
                  : [];
              for (let i = 0; i < mats.length; i++) {
                const mat = mats[i];
                if (!mat || disposedMats.has(mat)) continue;
                disposedMats.add(mat);
                for (let k = 0; k < texKeys.length; k++) {
                  const tex = mat[texKeys[k]];
                  if (!tex || disposedTexs.has(tex)) continue;
                  disposedTexs.add(tex);
                  if (!tex.userData || !tex.userData.__cachedGlb) {
                    try { tex.dispose(); } catch (_) {}
                  }
                }
                try { mat.dispose(); } catch (_) {}
              }
            });
          } catch (_) {}
          try {
            renderer.dispose();
          } catch (_) {}
          if (mountRoot && mountRoot !== document.body) {
            mountRoot.innerHTML = "";
          }
        },
      };
}
