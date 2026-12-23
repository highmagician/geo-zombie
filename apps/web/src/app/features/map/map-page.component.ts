import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  GeoRadarEngine,
  buildRaidablePlaces,
  findBuildingAtPoint,
  formatDistance,
  getInventorySortRank,
  getItemUseEffect,
  getLootProfile,
  latLngToMeters,
} from '@geo-lib/index.js';
import type {
  AppLanguage,
  AudioSettings,
  GpsPresetKey,
  GraphicsSettings,
  InventoryItem,
  JoystickMode,
  KeybindMap,
  RaidablePlace,
  ThemeMode,
  WorldPreset,
} from '@geo-zombie/contracts';
import { environment } from '../../../environments/environment';
import { MAP_DATA_GATEWAY } from '../../core/ports/map-data.gateway';
import { GameStateService } from '../../core/services/game-state.service';
import { RaidEngineBridgeService } from '../../core/services/raid-engine-bridge.service';

interface BagEntry {
  key: string;
  kind: 'hands' | 'melee' | 'throwable';
  rank: number;
  icon: string;
  title: string;
  subText: string;
  count: number;
  uids: string[];
  droppable: boolean;
  effect: ReturnType<typeof getItemUseEffect> | null;
}

const VALID_THEME_MODES: ThemeMode[] = ['time', 'system', 'light', 'dark'];

const DEFAULT_KEYBINDS: KeybindMap = {
  melee: 'Mouse0',
  throw: 'KeyQ',
  pickup: 'KeyE',
  flashlight: 'KeyF',
  crouch: 'ShiftLeft',
  bag: 'KeyB',
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
};

const KEYBIND_ITEMS: Array<{ key: string; th: string; en: string }> = [
  { key: 'melee', th: '🏏 ตี / ผลัก / ปา (Primary Action)', en: '🏏 Strike / Shove / Throw' },
  { key: 'throw', th: '🔄 สลับของที่ถือ (Quick Swap)', en: '🔄 Quick Swap Item' },
  { key: 'pickup', th: '✋ เก็บของ / สำรวจ (Interact)', en: '✋ Pick Up / Interact' },
  { key: 'flashlight', th: '🔦 เปิด/ปิดไฟฉาย (Flashlight)', en: '🔦 Toggle Flashlight' },
  { key: 'crouch', th: '🤫 ย่องเบา — กดค้าง (Hold Crouch)', en: '🤫 Crouch (Hold)' },
  { key: 'bag', th: '🎒 เปิด/ปิดกระเป๋า (Bag)', en: '🎒 Open / Close Bag' },
  { key: 'forward', th: '⬆️ เดินหน้า (Forward)', en: '⬆️ Move Forward' },
  { key: 'backward', th: '⬇️ ถอยหลัง (Backward)', en: '⬇️ Move Backward' },
  { key: 'left', th: '⬅️ เดินซ้าย (Left)', en: '⬅️ Move Left' },
  { key: 'right', th: '➡️ เดินขวา (Right)', en: '➡️ Move Right' },
];

const DEFAULT_AUDIO: AudioSettings = {
  music: { volume: 0.55, muted: false },
  effect: { volume: 0.85, muted: false },
  ambient: { volume: 0.65, muted: false },
};

const GFX_PRESETS: Record<'lite' | 'medium' | 'max', GraphicsSettings> = {
  lite: {
    preset: 'lite',
    maxDpr: 1.0,
    groundShadows: true,
    flashShadows: false,
    volumetricFog: false,
    reflections: false,
    shadowMapSize: 256,
  },
  medium: {
    preset: 'medium',
    maxDpr: 1.35,
    groundShadows: true,
    flashShadows: true,
    volumetricFog: false,
    reflections: true,
    shadowMapSize: 512,
  },
  max: {
    preset: 'max',
    maxDpr: 2.0,
    groundShadows: true,
    flashShadows: true,
    volumetricFog: true,
    reflections: true,
    shadowMapSize: 1024,
  },
};

function defaultGfxForDevice(): GraphicsSettings {
  const isTouch =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);
  return { ...(isTouch ? GFX_PRESETS.lite : GFX_PRESETS.max) };
}

@Component({
  selector: 'app-map-page',
  imports: [CommonModule],
  templateUrl: './map-page.component.html',
  styleUrl: './map-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapPageComponent implements AfterViewInit, OnDestroy {
  @ViewChild('radarCanvas', { static: true })
  private readonly radarCanvasRef!: ElementRef<HTMLCanvasElement>;

  private readonly router = inject(Router);
  private readonly ngZone = inject(NgZone);
  private readonly mapGateway = inject(MAP_DATA_GATEWAY);
  private readonly gameState = inject(GameStateService);
  private readonly bridge = inject(RaidEngineBridgeService);

  readonly homeUrl = environment.homeUrl;
  readonly themeOptions: Array<{ mode: ThemeMode; title: string; sub: string }> = [
    {
      mode: 'time',
      title: '🕒 ตามเวลาจริง (Real Time)',
      sub: '06:00–17:59 โหมดสว่าง · 18:00–05:59 โหมดมืด',
    },
    {
      mode: 'system',
      title: '📱 ตามการตั้งค่าเครื่อง (System)',
      sub: 'เปลี่ยนอัตโนมัติตาม Light / Dark Mode ของอุปกรณ์',
    },
    {
      mode: 'light',
      title: '☀️ โหมดสว่าง (Light)',
      sub: 'ใช้แผนที่และหน้าจอสว่างตลอดเวลา',
    },
    {
      mode: 'dark',
      title: '🌙 โหมดมืด (Dark)',
      sub: 'ใช้แผนที่และหน้าจอมืดตลอดเวลา',
    },
  ];

  // Reactive state from GameStateService
  readonly playerState = this.gameState.playerState;
  readonly carriedCount = this.gameState.carriedCount;
  readonly preferences = this.gameState.preferences;
  readonly themeMode = this.gameState.themeMode;
  readonly activeTheme = this.gameState.activeTheme;

  // Unified Settings UI signals (synced with Raid page via PlayerPreferences)
  readonly settingsTab = signal<'controls' | 'audio' | 'graphics' | 'debug'>('controls');
  readonly listeningKeyAction = signal<string | null>(null);
  readonly keybindItems = KEYBIND_ITEMS;
  readonly currentLang = computed<AppLanguage>(() => this.preferences().lang || 'th');
  readonly joyMode = computed<JoystickMode>(() => this.preferences().joyMode || 'clock');
  readonly effectiveKeybinds = computed<KeybindMap>(() => ({
    ...DEFAULT_KEYBINDS,
    ...(this.preferences().keybinds || {}),
  }));
  readonly effectiveAudio = computed<AudioSettings>(() => {
    const a = this.preferences().audio;
    return {
      music: { ...DEFAULT_AUDIO.music, ...(a?.music || {}) },
      effect: { ...DEFAULT_AUDIO.effect, ...(a?.effect || {}) },
      ambient: { ...DEFAULT_AUDIO.ambient, ...(a?.ambient || {}) },
    };
  });
  readonly effectiveGraphics = computed<GraphicsSettings>(() => ({
    ...defaultGfxForDevice(),
    ...(this.preferences().graphics || {}),
  }));
  readonly debugLogEnabled = computed(() => Boolean(this.preferences().debugLogEnabled));
  readonly disableZombieSpawn = computed(() => Boolean(this.preferences().disableZombieSpawn));

  // Map UI signals
  readonly isScanning = signal(true);
  readonly statusBarText = signal('กำลังโหลดแผนที่ OpenFreeMap...');
  readonly isRealMode = signal(false);
  readonly currentPresetKey = signal<GpsPresetKey>('city');
  readonly gpsSelectValue = computed<string>(() =>
    this.isRealMode() ? 'real' : this.currentPresetKey()
  );
  readonly compassActive = signal(false);
  readonly compassHeading = signal<number | null>(null);
  readonly compassButtonText = computed(() => {
    if (!this.compassActive()) return '🧭 เข็มทิศ: ปิด';
    const h = this.compassHeading();
    return h !== null ? `🧭 ${Math.round(h)}°` : '🧭 เข็มทิศ: เปิด';
  });

  readonly raidablePlaces = signal<RaidablePlace[]>([]);
  readonly selectedPlace = signal<RaidablePlace | null>(null);
  readonly activeFilter = signal<'all' | 'house' | 'office' | 'store'>('all');
  readonly placesModalOpen = signal(false);
  readonly bagModalOpen = signal(false);
  readonly settingsModalOpen = signal(false);
  readonly themeStatusText = signal('กำลังใช้งาน: —');
  readonly toastMessage = signal('');
  readonly toastVisible = signal(false);

  // Vitals derived signals
  readonly hpClamped = computed(() =>
    Math.max(0, Math.min(100, this.playerState().vitals?.hp ?? 100))
  );
  readonly hungerClamped = computed(() =>
    Math.max(0, Math.min(100, this.playerState().vitals?.hunger ?? 100))
  );
  readonly hpRounded = computed(() => Math.round(this.hpClamped()));
  readonly hungerRounded = computed(() => Math.round(this.hungerClamped()));
  readonly isRegening = computed(
    () => this.hpClamped() < 100 && (this.hpClamped() < 25 || this.hungerClamped() > 0)
  );
  readonly hpBarBackground = computed(() =>
    this.hpClamped() <= 25
      ? 'linear-gradient(90deg, #dc2626, #f87171)'
      : 'linear-gradient(90deg, #16a34a, #4ade80)'
  );
  readonly hungerBarBackground = computed(() =>
    this.hungerClamped() <= 20
      ? 'linear-gradient(90deg, #dc2626, #f97316)'
      : 'linear-gradient(90deg, #f59e0b, #facc15)'
  );

  // Bag derived signals (unified flat auto-sorted list — no separate categories)
  readonly pendingDropKey = signal<string | null>(null);
  readonly pendingDropReady = signal(false);
  private dropArmTimer: ReturnType<typeof setTimeout> | null = null;
  private dropCancelTimer: ReturnType<typeof setTimeout> | null = null;

  readonly suppliesCount = computed(
    () => this.playerState().inventory.filter((it) => it.kind === 'throwable').length
  );
  readonly raidedCount = computed(
    () => Object.keys(this.playerState().raidedPlaces || {}).length
  );

  readonly sortedBagEntries = computed<BagEntry[]>(() => {
    const entries: BagEntry[] = [
      {
        key: '__hands__',
        kind: 'hands',
        rank: 0,
        icon: '✋',
        title: 'มือเปล่า (Bare Hands)',
        subText: 'ผลักซอมบี้ออกไป (ไม่ล้ม) · วิ่งเร็วสุด',
        count: 1,
        uids: ['hands'],
        droppable: false,
        effect: null,
      },
    ];

    const inv = this.playerState().inventory || [];
    for (const w of inv) {
      if (w.kind !== 'melee') continue;
      entries.push({
        key: `melee_${w.uid}`,
        kind: 'melee',
        rank: 1,
        icon: w.icon || '🏏',
        title: w.nameTh || w.nameEn || 'อาวุธประชิด',
        subText: 'อาวุธประชิด — พกติดตัวเข้าทุกฉาก',
        count: 1,
        uids: [w.uid],
        droppable: false,
        effect: null,
      });
    }

    const grouped = new Map<
      string,
      { item: InventoryItem; count: number; uids: string[]; sources: Set<string> }
    >();
    for (const it of inv) {
      if (it.kind !== 'throwable') continue;
      const key = it.typeId || it.id;
      let g = grouped.get(key);
      if (!g) {
        g = { item: it, count: 0, uids: [], sources: new Set() };
        grouped.set(key, g);
      }
      g.count++;
      g.uids.push(it.uid);
      if (it.sourcePlace) g.sources.add(it.sourcePlace);
    }

    for (const [key, g] of grouped.entries()) {
      const effect = getItemUseEffect(g.item);
      const rank = getInventorySortRank(g.item);
      const srcArr = Array.from(g.sources).slice(0, 2);
      const subText = effect.usable
        ? `${effect.effectLabelTh}${srcArr.length ? ` · จาก ${srcArr.join(', ')}` : ''}`
        : srcArr.length
          ? `จาก: ${srcArr.join(', ')}`
          : 'ใช้ปาล่อซอมบี้ในฉาก FPS Raid';
      entries.push({
        key: `item_${key}`,
        kind: 'throwable',
        rank,
        icon: g.item.icon || '📦',
        title: g.item.nameTh || g.item.nameEn || key,
        subText,
        count: g.count,
        uids: g.uids,
        droppable: true,
        effect,
      });
    }

    entries.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.title.localeCompare(b.title);
    });
    return entries;
  });

  readonly totalFilteredCount = computed(() => {
    const filter = this.activeFilter();
    return this.raidablePlaces().filter((p) =>
      filter === 'all' ? true : p.targetScene === filter
    ).length;
  });

  readonly filteredPlaces = computed(() => {
    const filter = this.activeFilter();
    return this.raidablePlaces()
      .filter((p) => (filter === 'all' ? true : p.targetScene === filter))
      .slice(0, 60);
  });

  readonly filteredPlaceRows = computed(() => {
    const raidedPlaces = this.playerState().raidedPlaces || {};
    return this.filteredPlaces().map((p) => {
      const profile = getLootProfile(p.category);
      return {
        place: p,
        raided: Boolean(raidedPlaces[p.id]),
        distLabel: formatDistance(p.distance),
        minLoot: profile.minCount,
        maxLoot: profile.maxCount,
        actionLabel: this.listActionLabel(p),
      };
    });
  });

  readonly selectedPlaceView = computed(() => {
    const place = this.selectedPlace();
    if (!place) return null;
    const profile = getLootProfile(place.category);
    const raided = this.playerState().raidedPlaces?.[place.id] || null;
    return {
      place,
      tagClass: this.placeTagClass(place),
      sceneLabel: this.placeSceneLabel(place),
      distLabel: formatDistance(place.distance),
      raided,
      minLoot: profile.minCount,
      maxLoot: profile.maxCount,
      hintTh: profile.hintTh,
      enterRaidLabel: this.enterRaidButtonLabel(place),
    };
  });

  // Imperative Three.js / lifecycle state
  private radar: GeoRadarEngine | null = null;
  private worldPresets: Record<string, WorldPreset> = {};
  private defaultCoords = { lat: 13.7337, lng: 100.5285 };
  private emojiTextureCache = new Map<string, any>();
  private lastRoundedHeading: number | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private vitalsInterval: ReturnType<typeof setInterval> | null = null;
  private themeInterval: ReturnType<typeof setInterval> | null = null;
  private readonly cleanups: Array<() => void> = [];
  private destroyed = false;

  async ngAfterViewInit(): Promise<void> {
    await this.gameState.init();
    await this.gameState.refreshPreferences();
    this.worldPresets = await this.mapGateway.getWorldPresets();
    if (this.destroyed) return;

    const savedPos = this.gameState.getCachedMapPosition();
    const savedPreset = this.gameState.gpsPresetKey();
    const presetKey: GpsPresetKey =
      savedPreset && (savedPreset === 'real' || this.worldPresets[savedPreset])
        ? savedPreset
        : savedPos?.mode === 'real'
          ? 'real'
          : 'city';
    this.currentPresetKey.set(presetKey);

    const initialMode = presetKey === 'real' ? 'real' : 'mock';
    const initialPreset = this.worldPresets[presetKey] || this.worldPresets['city'];
    this.defaultCoords = {
      lat: savedPos?.lat ?? initialPreset?.lat ?? 13.7337,
      lng: savedPos?.lng ?? initialPreset?.lng ?? 100.5285,
    };

    const canvas = this.radarCanvasRef.nativeElement;
    this.ngZone.runOutsideAngular(() => {
      this.radar = new GeoRadarEngine({
        canvas,
        mode: initialMode,
        defaultCoords: this.defaultCoords,
        initialLat: this.defaultCoords.lat,
        initialLng: this.defaultCoords.lng,
        radiusM: 210,
        rescanDistanceM: 45,
        zoomDist: 155,
        osmClient: this.bridge.createOsmClientAdapter(),
        fallbackMapProvider: (lat: number, lng: number) =>
          this.mapGateway.getFallbackMap(lat, lng, 320),
      });
    });

    this.applyTheme(this.gameState.themeMode(), { persist: false, silent: true });
    this.syncGpsUI();
    this.bindRadarEvents();
    this.bindViewportAndThemeListeners();

    this.vitalsInterval = setInterval(() => {
      this.gameState.refreshVitalsLocal();
    }, 5000);

    this.themeInterval = setInterval(() => {
      if (this.gameState.themeMode() === 'time' || this.gameState.activeTheme() === 'light') {
        this.applyTheme(this.gameState.themeMode(), { persist: false, silent: true });
      }
    }, 60 * 1000);

    this.ngZone.runOutsideAngular(() => {
      this.radar?.start();
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopListeningKeybind();
    this.clearPendingDrop();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.vitalsInterval) clearInterval(this.vitalsInterval);
    if (this.themeInterval) clearInterval(this.themeInterval);
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      try {
        fn?.();
      } catch {
        // ignore cleanup errors
      }
    }
    this.emojiTextureCache.forEach((tex) => {
      try {
        tex?.dispose?.();
      } catch {
        // ignore
      }
    });
    this.emojiTextureCache.clear();
    if (this.radar) {
      try {
        this.radar.dispose();
      } catch {
        // ignore
      }
      this.radar = null;
    }
  }

  // Template helpers
  formatDist(m: number): string {
    return formatDistance(m);
  }

  getProfile(category: string) {
    return getLootProfile(category);
  }

  getRaidedInfo(placeId: string) {
    return this.playerState().raidedPlaces?.[placeId] || null;
  }

  placeTagClass(p: RaidablePlace): string {
    if (p.targetScene === 'house') return 'tag-house';
    if (p.targetScene === 'office') return 'tag-office';
    return 'tag-store';
  }

  placeSceneLabel(p: RaidablePlace): string {
    if (p.targetScene === 'house') return '🏠 ฉากบ้านพักอาศัย';
    if (p.targetScene === 'office') return '🏥 ฉากอาคารสำนักงาน/คลินิก 3 ชั้น';
    return '🏪 ฉากร้านสะดวกซื้อ';
  }

  enterRaidButtonLabel(p: RaidablePlace): string {
    if (p.targetScene === 'house') return '⚔️ เข้า Raid (ฉากบ้านเดี่ยว 2 ชั้น) →';
    if (p.targetScene === 'office') return '⚔️ เข้า Raid (อาคารสำนักงาน / คลินิก 3 ชั้น) →';
    return '⚔️ เข้า Raid (ฉากร้านสะดวกซื้อ) →';
  }

  listActionLabel(p: RaidablePlace): string {
    if (p.targetScene === 'house') return '🏠 เข้าบ้าน';
    if (p.targetScene === 'office') return '🏥 เข้าตึก 3F';
    return '🏪 เข้าร้าน';
  }

  // Actions
  openPlacesModal(): void {
    this.placesModalOpen.set(true);
  }

  openBagModal(): void {
    this.gameState.refreshVitalsLocal(true);
    this.bagModalOpen.set(true);
  }

  openSettingsModal(): void {
    this.listeningKeyAction.set(null);
    void this.gameState.refreshPreferences().then(() => this.syncThemeSettingsUI());
    this.settingsModalOpen.set(true);
  }

  closeSettingsModal(): void {
    this.stopListeningKeybind();
    this.settingsModalOpen.set(false);
  }

  setSettingsTab(tab: 'controls' | 'audio' | 'graphics' | 'debug'): void {
    this.stopListeningKeybind();
    this.settingsTab.set(tab);
  }

  formatBindCode(code: string | undefined): string {
    if (!code) return '-';
    if (code === 'Mouse0') return 'Left Click';
    if (code === 'Mouse1') return 'Middle Click';
    if (code === 'Mouse2') return 'Right Click';
    if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
    if (code === 'Space') return 'Space';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    return code;
  }

  private keybindKeyListener: ((e: KeyboardEvent) => void) | null = null;
  private keybindMouseListener: ((e: MouseEvent) => void) | null = null;

  private stopListeningKeybind(): void {
    if (this.keybindKeyListener) {
      window.removeEventListener('keydown', this.keybindKeyListener, true);
      this.keybindKeyListener = null;
    }
    if (this.keybindMouseListener) {
      window.removeEventListener('mousedown', this.keybindMouseListener, true);
      this.keybindMouseListener = null;
    }
    this.listeningKeyAction.set(null);
  }

  startListeningKeybind(action: string, event: Event): void {
    event.stopPropagation();
    this.stopListeningKeybind();
    this.listeningKeyAction.set(action);
    this.showToast(
      this.currentLang() === 'en'
        ? 'Press a key or mouse button (ESC to cancel)...'
        : 'กดปุ่มคีย์บอร์ดหรือเมาส์ที่ต้องการ (ESC ยกเลิก)...'
    );
    const assign = (code: string) => {
      const next: KeybindMap = { ...this.effectiveKeybinds(), [action]: code };
      void this.gameState.patchPreferences({ keybinds: next });
      this.stopListeningKeybind();
      this.showToast(`ตั้งค่าปุ่มแล้ว: ${this.formatBindCode(code)}`);
    };
    this.keybindKeyListener = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        this.stopListeningKeybind();
        this.showToast(this.currentLang() === 'en' ? 'Rebind cancelled' : 'ยกเลิกการตั้งปุ่ม');
      } else {
        assign(e.code);
      }
    };
    this.keybindMouseListener = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      assign(`Mouse${e.button}`);
    };
    setTimeout(() => {
      if (this.listeningKeyAction() !== action) return;
      if (this.keybindKeyListener) window.addEventListener('keydown', this.keybindKeyListener, true);
      if (this.keybindMouseListener) {
        window.addEventListener('mousedown', this.keybindMouseListener, true);
      }
    }, 50);
  }

  resetKeybinds(): void {
    this.stopListeningKeybind();
    void this.gameState.patchPreferences({ keybinds: { ...DEFAULT_KEYBINDS } });
    this.showToast(
      this.currentLang() === 'en' ? 'Keybinds reset to defaults' : 'รีเซ็ตปุ่มควบคุมเป็นค่าเริ่มต้นแล้ว'
    );
  }

  setLanguage(lang: AppLanguage): void {
    void this.gameState.patchPreferences({ lang });
    this.showToast(lang === 'en' ? 'Language set to English' : 'เปลี่ยนภาษาเป็นภาษาไทยแล้ว');
  }

  setJoyMode(mode: JoystickMode): void {
    void this.gameState.patchPreferences({ joyMode: mode });
    this.showToast(
      mode === 'clock'
        ? this.currentLang() === 'en'
          ? '🚗 Joystick mode: 8-Dir Drive (NEWS)'
          : '🚗 โหมดคันโยก: ขับรถ 8 ทิศ (NEWS)'
        : this.currentLang() === 'en'
          ? '🕹️ Joystick mode: Strafe left/right'
          : '🕹️ โหมดคันโยก: สไลด์ซ้าย/ขวา'
    );
  }

  onAudioSlider(channel: 'music' | 'effect' | 'ambient', event: Event): void {
    const val = Math.max(0, Math.min(100, Number((event.target as HTMLInputElement).value) || 0));
    const cur = this.effectiveAudio();
    const next: AudioSettings = {
      ...cur,
      [channel]: { volume: val / 100, muted: val === 0 ? true : cur[channel].muted },
    };
    void this.gameState.patchPreferences({ audio: next });
  }

  toggleAudioMute(channel: 'music' | 'effect' | 'ambient'): void {
    const cur = this.effectiveAudio();
    const nextMuted = !cur[channel].muted;
    const next: AudioSettings = {
      ...cur,
      [channel]: { ...cur[channel], muted: nextMuted },
    };
    void this.gameState.patchPreferences({ audio: next });
  }

  setGfxPreset(preset: 'lite' | 'medium' | 'max'): void {
    const next: GraphicsSettings = { ...GFX_PRESETS[preset] };
    void this.gameState.patchPreferences({ graphics: next });
    this.showToast(
      this.currentLang() === 'en'
        ? `Graphics preset: ${preset.toUpperCase()}`
        : `ตั้งค่ากราฟิกเป็น ${preset.toUpperCase()} แล้ว`
    );
  }

  toggleGfxFlag(flag: 'groundShadows' | 'flashShadows' | 'volumetricFog' | 'reflections'): void {
    const cur = this.effectiveGraphics();
    const next: GraphicsSettings = {
      ...cur,
      [flag]: !cur[flag],
      preset: 'custom',
    };
    void this.gameState.patchPreferences({ graphics: next });
  }

  toggleDebugLog(): void {
    const next = !this.debugLogEnabled();
    void this.gameState.patchPreferences({ debugLogEnabled: next });
    this.showToast(next ? '🛠️ เปิด Debug Log แล้ว' : 'ปิด Debug Log แล้ว');
  }

  toggleDisableZombies(): void {
    const next = !this.disableZombieSpawn();
    void this.gameState.patchPreferences({ disableZombieSpawn: next });
    this.showToast(next ? '🚫 ปิดการเกิดซอมบี้ใน Raid แล้ว' : '🧟 เปิดการเกิดซอมบี้ตามปกติ');
  }

  async resetAllSettings(): Promise<void> {
    this.stopListeningKeybind();
    await this.gameState.resetPreferences();
    this.applyTheme('time', { persist: false, silent: true });
    this.showToast(
      this.currentLang() === 'en'
        ? '⚙️ All settings reset to defaults'
        : '⚙️ รีเซ็ตการตั้งค่าทั้งหมดเป็นค่าเริ่มต้นแล้ว'
    );
  }

  closePlaceCard(): void {
    this.selectedPlace.set(null);
    this.radar?.renderer?.clearFocus?.();
  }

  selectPlace(place: RaidablePlace): void {
    this.selectedPlace.set(place);
    this.radar?.renderer?.focusLocation?.(place.lat, place.lng);
  }

  selectPlaceFromList(place: RaidablePlace): void {
    this.placesModalOpen.set(false);
    this.selectPlace(place);
  }

  async enterRaid(place: RaidablePlace): Promise<void> {
    if (!place || !this.radar) return;
    const pos = this.radar.gps.getPosition();
    await this.gameState.saveMapPosition(pos.lat, pos.lng, this.radar.gps.mode);
    const active = await this.gameState.startRaid(place, '#/map');
    await this.router.navigate(['/raid', active.targetScene]);
  }

  async useSupply(uid: string): Promise<void> {
    const res = await this.gameState.useItem(uid);
    if (!res.ok) {
      if (res.reason === 'hp_full') this.showToast('❤️ พลังชีวิตเต็ม 100% แล้ว');
      else if (res.reason === 'hunger_full') this.showToast('🍖 อิ่มเต็ม 100% แล้ว');
      else this.showToast('ไม่สามารถใช้ไอเท็มนี้ได้');
      return;
    }
    const parts: string[] = [];
    if (res.result?.hpDelta && res.result.hpDelta > 0) {
      parts.push(`❤️ +${res.result.hpDelta}% HP`);
    }
    if (res.result?.hungerDelta && res.result.hungerDelta > 0) {
      parts.push(`🍖 +${res.result.hungerDelta}% อิ่ม`);
    }
    this.showToast(`ใช้ ${res.item?.icon || ''} ${res.item?.nameTh || ''} (${parts.join(' · ')})`);
  }

  clearPendingDrop(): void {
    this.pendingDropKey.set(null);
    this.pendingDropReady.set(false);
    if (this.dropArmTimer) {
      clearTimeout(this.dropArmTimer);
      this.dropArmTimer = null;
    }
    if (this.dropCancelTimer) {
      clearTimeout(this.dropCancelTimer);
      this.dropCancelTimer = null;
    }
  }

  closeBagModal(): void {
    this.clearPendingDrop();
    this.bagModalOpen.set(false);
  }

  async onDropBagItem(key: string, uid: string): Promise<void> {
    if (this.pendingDropKey() === key) {
      if (!this.pendingDropReady()) return;
      this.clearPendingDrop();
      const removed = await this.gameState.dropItem(uid);
      if (removed) {
        this.showToast(`🗑️ ทิ้งแล้ว: ${removed.icon || ''} ${removed.nameTh || removed.nameEn}`);
      }
      return;
    }
    this.clearPendingDrop();
    this.pendingDropKey.set(key);
    this.pendingDropReady.set(false);
    this.dropArmTimer = setTimeout(() => {
      if (this.pendingDropKey() !== key) return;
      this.pendingDropReady.set(true);
    }, 500);
    this.dropCancelTimer = setTimeout(() => {
      if (this.pendingDropKey() !== key) return;
      this.clearPendingDrop();
    }, 4000);
  }

  onDebugHpChange(event: Event): void {
    const val = Math.max(1, Math.min(100, Number((event.target as HTMLInputElement).value) || 1));
    void this.gameState.setDebugVitals(val, this.hungerClamped());
  }

  onDebugHungerChange(event: Event): void {
    const val = Math.max(0, Math.min(100, Number((event.target as HTMLInputElement).value) || 0));
    void this.gameState.setDebugVitals(this.hpClamped(), val);
  }

  async addDebugItem(category: 'med' | 'food' | 'throwable'): Promise<void> {
    const item = await this.gameState.addDebugItem(category);
    this.showToast(
      this.currentLang() === 'en'
        ? `Added: ${item.icon || ''} ${item.nameEn}`
        : `เพิ่มเข้ากระเป๋าแล้ว: ${item.icon || ''} ${item.nameTh}`
    );
  }

  async resetAllData(): Promise<void> {
    const msg =
      this.currentLang() === 'en'
        ? 'Reset ALL data (save, backpack, vitals, stats, and all settings)?'
        : 'ต้องการรีเซ็ตข้อมูลทุกอย่าง (เซฟ กระเป๋า พลังชีวิต สถิติ และการตั้งค่าทั้งหมด) ใช่หรือไม่?';
    if (!confirm(msg)) return;
    this.stopListeningKeybind();
    this.clearPendingDrop();
    await this.gameState.resetAllData();
    this.applyTheme('time', { persist: false, silent: true });
    this.renderPlaceBeacons();
    this.showToast(
      this.currentLang() === 'en'
        ? '💣 All data & settings reset!'
        : '💣 รีเซ็ตข้อมูลทุกอย่างเรียบร้อยแล้ว!'
    );
  }

  selectThemeMode(mode: ThemeMode): void {
    if (!VALID_THEME_MODES.includes(mode)) return;
    this.applyTheme(mode, { persist: true, silent: false });
  }

  onGpsSelectChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.applyGpsSource(select.value as GpsPresetKey);
  }

  applyGpsSource(sourceKey: GpsPresetKey): void {
    if (!this.radar) return;
    this.currentPresetKey.set(sourceKey);
    void this.gameState.setGpsPreset(sourceKey);
    this.closePlaceCard();

    if (sourceKey === 'real') {
      this.radar.gps.setMode('real');
      const pos = this.radar.gps.getPosition();
      void this.gameState.saveMapPosition(pos.lat, pos.lng, 'real');
      this.showToast('📍 กำลังค้นหาสัญญาณ GPS จริง...');
    } else {
      const preset = this.worldPresets[sourceKey] || this.worldPresets['city'];
      if (this.radar.gps.mode !== 'mock') this.radar.gps.setMode('mock');
      this.radar.lastMapData = null;
      if (preset) {
        this.radar.gps.setMockPosition(preset.lat, preset.lng);
        void this.gameState.saveMapPosition(preset.lat, preset.lng, 'mock');
        void this.radar.scan();
        this.showToast(`ย้ายพิกัดไปที่ ${preset.label}`);
      }
    }
    this.syncGpsUI();
  }

  moveMock(dx: number, dz: number): void {
    if (!this.radar) return;
    this.radar.gps.moveMockMeters(dx, dz);
    const pos = this.radar.gps.getPosition();
    void this.gameState.saveMapPosition(pos.lat, pos.lng, 'mock');
    void this.radar.scan();
  }

  async toggleCompass(): Promise<void> {
    if (!this.radar) return;
    if (this.radar.compass.active) {
      this.radar.compass.stop();
      this.lastRoundedHeading = null;
      this.compassActive.set(false);
      this.compassHeading.set(null);
    } else {
      try {
        await this.radar.compass.start();
        this.compassActive.set(true);
      } catch (err: any) {
        this.showToast('ไม่สามารถเปิดเข็มทิศได้: ' + (err?.message || err));
      }
    }
  }

  scanNow(): void {
    if (!this.radar) return;
    void this.radar.scan();
    this.showToast('กำลังสแกนสิ่งก่อสร้างรอบตัว...');
  }

  private bindRadarEvents(): void {
    if (!this.radar) return;
    const radar = this.radar;

    this.cleanups.push(
      radar.on('status', ({ status, mode }) => {
        this.ngZone.run(() => {
          const pos = radar.gps.getPosition();
          this.isScanning.set(String(status).includes('SCAN'));
          this.statusBarText.set(
            `${String(mode).toUpperCase()} · ${status} · ${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}`
          );
        });
      })
    );

    this.cleanups.push(
      radar.on('position', (pos) => {
        void this.gameState.saveMapPosition(pos.lat, pos.lng, radar.gps.mode);
        if (this.raidablePlaces().length > 0 && radar.lastMapData) {
          const nextPlaces = buildRaidablePlaces(radar.lastMapData, pos.lat, pos.lng, 210);
          this.ngZone.run(() => {
            this.raidablePlaces.set(nextPlaces);
          });
        }
      })
    );

    this.cleanups.push(
      radar.on('heading', ({ displayHeading }) => {
        if (!radar.compass.active) return;
        const rounded = Math.round(displayHeading);
        if (rounded === this.lastRoundedHeading) return;
        this.lastRoundedHeading = rounded;
        this.ngZone.run(() => {
          this.compassHeading.set(rounded);
        });
      })
    );

    this.cleanups.push(
      radar.on('compassState', ({ active }) => {
        this.ngZone.run(() => {
          this.compassActive.set(Boolean(active));
          if (!active) {
            this.lastRoundedHeading = null;
            this.compassHeading.set(null);
          }
        });
      })
    );

    this.cleanups.push(
      radar.on('map', ({ mapData, isCachePreview }) => {
        this.ngZone.run(() => {
          const pos = radar.gps.getPosition();
          const places = buildRaidablePlaces(mapData, pos.lat, pos.lng, 210) as RaidablePlace[];
          this.raidablePlaces.set(places);
          this.renderPlaceBeacons();

          if (!isCachePreview) {
            const houses = places.filter((p) => p.targetScene === 'house').length;
            const offices = places.filter((p) => p.targetScene === 'office').length;
            const stores = places.length - houses - offices;
            this.showToast(
              `พบสิ่งก่อสร้าง ${places.length} แห่ง (🏠 ${houses} · 🏥 ${offices} · 🏪 ${stores})`
            );
          }
        });
      })
    );

    this.cleanups.push(
      radar.on('tap', ({ poi, hitPoiId, localPoint }) => {
        const places = this.raidablePlaces();
        let matched: RaidablePlace | null = null;

        if (hitPoiId) {
          matched =
            places.find((p) => p.id === hitPoiId || p.buildingId === hitPoiId) || null;
        }
        if (!matched && poi) {
          matched =
            places.find((p) => p.id === poi.id || p.buildingId === poi.id) || null;
        }
        if (!matched && localPoint && radar.lastMapData?.buildings?.length) {
          const bldg = findBuildingAtPoint(
            localPoint.x,
            localPoint.z,
            radar.lastMapData.buildings
          );
          if (bldg) {
            matched =
              places.find((p) => p.buildingId === bldg.id || p.id === bldg.id) || null;
          }
        }
        if (!matched && localPoint && places.length > 0) {
          let bestDist = 18;
          for (const p of places) {
            const d = Math.hypot(localPoint.x - p.x, localPoint.z - p.z);
            if (d < bestDist) {
              bestDist = d;
              matched = p;
            }
          }
        }

        this.ngZone.run(() => {
          if (matched) {
            this.selectPlace(matched);
          } else {
            this.closePlaceCard();
          }
        });
      })
    );
  }

  private bindViewportAndThemeListeners(): void {
    const syncViewportHeight = () => {
      const vh = Math.round(
        (window.visualViewport && window.visualViewport.height) ||
          window.innerHeight ||
          document.documentElement.clientHeight
      );
      if (vh > 100) {
        document.documentElement.style.setProperty('--app-h', `${vh}px`);
        this.radar?.renderer?.resize?.();
      }
    };
    syncViewportHeight();

    const onOrientation = () => setTimeout(syncViewportHeight, 120);
    window.addEventListener('resize', syncViewportHeight);
    window.addEventListener('orientationchange', onOrientation);
    this.cleanups.push(() => {
      window.removeEventListener('resize', syncViewportHeight);
      window.removeEventListener('orientationchange', onOrientation);
    });

    if (window.visualViewport) {
      const vv = window.visualViewport;
      vv.addEventListener('resize', syncViewportHeight);
      this.cleanups.push(() => vv.removeEventListener('resize', syncViewportHeight));
    }

    const t1 = setTimeout(syncViewportHeight, 150);
    const t2 = setTimeout(syncViewportHeight, 500);
    this.cleanups.push(() => {
      clearTimeout(t1);
      clearTimeout(t2);
    });

    const systemDarkMql = window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
    if (systemDarkMql) {
      const onSystemThemeChange = () => {
        if (this.gameState.themeMode() === 'system') {
          this.applyTheme('system', { persist: false, silent: true });
        }
      };
      if (typeof systemDarkMql.addEventListener === 'function') {
        systemDarkMql.addEventListener('change', onSystemThemeChange);
        this.cleanups.push(() =>
          systemDarkMql.removeEventListener('change', onSystemThemeChange)
        );
      }
    }
  }

  private syncGpsUI(): void {
    const real = this.radar?.gps?.mode === 'real';
    this.isRealMode.set(Boolean(real));
  }

  private syncThemeSettingsUI(): void {
    const sunSummary =
      this.radar?.renderer && typeof this.radar.renderer.getLightingSummary === 'function'
        ? this.radar.renderer.getLightingSummary()
        : '';
    if (sunSummary) {
      this.themeStatusText.set(sunSummary);
    } else {
      const activeLabel =
        this.gameState.activeTheme() === 'light'
          ? '☀️ สว่าง (Light)'
          : '🌙 มืด (Dark)';
      this.themeStatusText.set(`กำลังแสดง: ${activeLabel}`);
    }
  }

  private applyTheme(
    mode: ThemeMode,
    opts: { persist: boolean; silent: boolean }
  ): void {
    const prevTheme = this.gameState.activeTheme();
    const nextTheme = this.gameState.resolveTheme(mode);
    void this.gameState.setThemeMode(mode, opts.persist);

    const isLight = nextTheme === 'light';
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isLight ? '#e8e2d5' : '#101622');
    }
    if (this.radar?.renderer && typeof this.radar.renderer.setTheme === 'function') {
      const lat = this.radar.lastScannedCoords?.lat ?? this.defaultCoords.lat;
      this.radar.renderer.setTheme(nextTheme, {
        mode,
        date: new Date(),
        lat,
      });
    }
    this.syncThemeSettingsUI();
    if (prevTheme !== nextTheme && this.raidablePlaces().length > 0) {
      this.renderPlaceBeacons();
    }
    if (!opts.silent) {
      this.showToast(
        `เปลี่ยนการแสดงผลเป็น ${isLight ? '☀️ โหมดสว่าง' : '🌙 โหมดมืด'}`
      );
    }
  }

  private getEmojiPinTexture(emoji: string, isRaided: boolean): any {
    const symbol = emoji || '📍';
    const theme = this.gameState.activeTheme();
    const isLight = theme === 'light';
    const key = `${symbol}|${isRaided ? '1' : '0'}|${theme}`;
    if (this.emojiTextureCache.has(key)) return this.emojiTextureCache.get(key);

    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;

    ctx.save();
    ctx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.38)' : 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;

    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 47, 0, Math.PI * 2);
    ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 251, 242, 0.96)';
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.lineWidth = 5;
    ctx.strokeStyle = isLight ? '#ffffff' : '#0f172a';
    ctx.stroke();

    ctx.font = '60px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, size / 2, size / 2 + 3);

    if (isRaided) {
      ctx.beginPath();
      ctx.arc(98, 30, 18, 0, Math.PI * 2);
      ctx.fillStyle = isLight ? '#475569' : '#334155';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillText('✓', 98, 31);
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    this.emojiTextureCache.set(key, tex);
    return tex;
  }

  private renderPlaceBeacons(): void {
    if (!this.radar) return;
    this.radar.renderer.clearCustomObjects();
    const origin = this.radar.lastScannedCoords;
    if (!origin) return;

    const raidedMap = this.playerState().raidedPlaces || {};
    const isLight = this.gameState.activeTheme() === 'light';

    const visiblePlaces = this.raidablePlaces().slice(0, 55);
    const hasFallback = visiblePlaces.some((p) => p.isFallback);
    const fallbackBoxGeo = hasFallback ? new THREE.BoxGeometry(9.5, 7.2, 8.5) : null;
    const fallbackBoxMat = hasFallback
      ? new THREE.MeshStandardMaterial({
          color: isLight ? 0xf5efe4 : 0x1e293b,
          emissive: new THREE.Color(0xffb854),
          emissiveIntensity: isLight ? 0.0 : 0.16,
          roughness: 0.92,
          metalness: 0.0,
        })
      : null;
    const fallbackEdgeGeo = hasFallback && fallbackBoxGeo
      ? new THREE.EdgesGeometry(fallbackBoxGeo)
      : null;
    const fallbackEdgeMat = hasFallback
      ? new THREE.LineBasicMaterial({
          color: isLight ? 0x9c9282 : 0x4b6a8f,
          transparent: true,
          opacity: isLight ? 0.58 : 0.45,
        })
      : null;

    for (const place of visiblePlaces) {
      const isRaided = Boolean(raidedMap[place.id]);
      const p = latLngToMeters(place.lat, place.lng, origin.lat, origin.lng);

      if (place.isFallback && fallbackBoxGeo && fallbackBoxMat && fallbackEdgeGeo && fallbackEdgeMat) {
        const bldg = new THREE.Mesh(fallbackBoxGeo, fallbackBoxMat);
        bldg.position.set(p.x, 3.6, p.z);
        bldg.castShadow = true;
        bldg.receiveShadow = true;
        bldg.userData = { placeId: place.id, poiId: place.id };
        this.radar.renderer.addCustomObject(bldg, true);
        const edges = new THREE.LineSegments(fallbackEdgeGeo, fallbackEdgeMat);
        edges.position.set(p.x, 3.6, p.z);
        this.radar.renderer.addCustomObject(edges, false);
      }

      const tex = this.getEmojiPinTexture(place.emoji, isRaided);
      const spriteMat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: isRaided ? 0.56 : 0.98,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(p.x, (place.height || 8) + 7.0, p.z);
      sprite.scale.set(10.8, 10.8, 1);
      sprite.userData = { placeId: place.id, poiId: place.id, screenPx: 32 }; // screenPx: constant on-screen size, rescaled per frame
      this.radar.renderer.addCustomObject(sprite, true);
    }
  }

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    this.toastVisible.set(true);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastVisible.set(false), 2600);
  }
}
