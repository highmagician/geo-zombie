import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { type FpsRaidHandle, launchFpsRaid } from '@geo-lib/fps-raid-engine.js';
import type { RaidSceneType } from '@geo-zombie/contracts';
import { RAID_SESSION_GATEWAY } from '../../core/ports/raid-session.gateway';
import { GameStateService } from '../../core/services/game-state.service';
import { RaidEngineBridgeService } from '../../core/services/raid-engine-bridge.service';

const RAID_STYLE_ID = 'geo-zombie-fps-raid-css';
const scriptPromises = new Map<string, Promise<void>>();
let gltfDepsPromise: Promise<void> | null = null;

function loadScriptOnce(src: string): Promise<void> {
  if (scriptPromises.has(src)) return scriptPromises.get(src)!;
  const promise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(
      `script[src="${src}"]`
    ) as HTMLScriptElement | null;
    if (existing?.dataset['loaded'] === 'true') {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      script.dataset['loaded'] = 'true';
      resolve();
    };
    script.onerror = () => {
      scriptPromises.delete(src);
      reject(new Error(`Failed to load script: ${src}`));
    };
    document.head.appendChild(script);
  });
  scriptPromises.set(src, promise);
  return promise;
}

function ensureGltfDeps(): Promise<void> {
  const t = (globalThis as any).THREE;
  if (t?.GLTFLoader && t?.SkeletonUtils) return Promise.resolve();
  if (!gltfDepsPromise) {
    gltfDepsPromise = Promise.all([
      t?.GLTFLoader ? Promise.resolve() : loadScriptOnce('vendor/GLTFLoader.js'),
      t?.SkeletonUtils
        ? Promise.resolve()
        : loadScriptOnce('vendor/SkeletonUtils.js'),
    ])
      .then(() => undefined)
      .catch((err) => {
        gltfDepsPromise = null;
        throw err;
      });
  }
  return gltfDepsPromise;
}

/**
 * Maps raid scene types to shared lib scene builders.
 * Note: 'office' currently falls back to createStoreScene until lib/scenes/office-scene.js
 * is extracted from test/raid-office.html.
 */
function createOfficeFallbackScene(
  createStoreScene: (ctx: any) => any,
  ctx: any
) {
  const world = createStoreScene(ctx);
  return {
    ...world,
    sceneLabelTh: 'ฉากภายในอาคาร (ใช้ผังร้านค้าชั่วคราว)',
    sceneLabelEn: 'Indoor Building Scene (Store Layout)',
    exitHintTh: 'เก็บของแล้วออกทางประตูทางออกอาคาร',
    i18nOverrides: {
      th: {
        ...(world.i18nOverrides?.th || {}),
        btnStart: 'เริ่มสำรวจอาคาร',
        hudObjDesc: 'เก็บเสบียงฉุกเฉินภายในอาคาร',
        missionName: 'ปฏิบัติการ: สำรวจอาคารพาณิชย์/คลินิก',
        missionLocation: '📍 พื้นที่ภายในอาคาร (ใช้ผังชั้นเดียวชั่วคราว)',
        journalDiary:
          '“เสบียงและเวชภัณฑ์ในที่หลบภัยใกล้หมดแล้ว คืนนี้ฉันต้องแอบเข้ามาค้นหาของภายในอาคารพาณิชย์/คลินิกแห่งนี้ ข้างในเงียบผิดปกติแต่มีเงาผู้ติดเชื้อยืนอยู่ตามซอกชั้นวางและโถงทางเดิน ระวังแสงไฟฉายและเสียงฝีเท้าให้ดี รีบเก็บเสบียงแล้วหนีออกทางประตูหลัก”',
        journalObjText: 'เก็บเสบียงฉุกเฉินภายในอาคารให้ได้มากที่สุดแล้วหลบหนีออกทางประตูทางออก',
        doorInteractName: '🚪 ประตูทางออกอาคาร',
        exitModalBadge: '🚪 ประตูทางออกอาคาร',
        exitModalTitle: 'ยืนยันการออกจากอาคาร?',
        btnConfirmExit: '🚪 หลบหนีออกจากอาคาร',
        debugLightsTitle: '💡 ทดสอบระบบแสงในอาคาร',
      },
      en: {
        ...(world.i18nOverrides?.en || {}),
        btnStart: 'Start Building Raid',
        hudObjDesc: 'Scavenge emergency supplies inside the building',
        missionName: 'Operation: Indoor Office / Clinic Raid',
        missionLocation: '📍 Indoor Commercial Area (Temporary 1F Layout)',
        journalDiary:
          '“Our shelter is running low on medicine and emergency supplies. Tonight I slipped into this commercial/clinic building. It is eerily quiet inside, with infected silhouettes lingering between the aisles. Keep your flashlight and noise low—grab what you can and get out through the main exit.”',
        journalObjText: 'Scavenge as many emergency supplies as possible and escape via the exit door.',
        doorInteractName: '🚪 Building Exit Door',
        exitModalBadge: '🚪 BUILDING EXIT',
        exitModalTitle: 'Leave the Building?',
        btnConfirmExit: '🚪 Escape Building',
        debugLightsTitle: '💡 Building Lights Debug',
      },
    },
  };
}

async function loadSceneFactory(
  sceneType: RaidSceneType
): Promise<(ctx: any) => any> {
  if (sceneType === 'house') {
    const mod = await import('@geo-lib/scenes/house-scene.js');
    return mod.createHouseScene;
  }
  const mod = await import('@geo-lib/scenes/store-scene.js');
  return sceneType === 'office'
    ? (ctx: any) => createOfficeFallbackScene(mod.createStoreScene, ctx)
    : mod.createStoreScene;
}

@Component({
  selector: 'app-raid-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #raidHost class="raid-host"></div>
    @if (loading()) {
      <div class="raid-loading">กำลังเตรียมฉาก Raid...</div>
    }
    @if (errorMsg()) {
      <div class="raid-loading raid-error">
        <p>{{ errorMsg() }}</p>
        <button type="button" (click)="exitToMap()">← กลับหน้าแผนที่</button>
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        position: fixed;
        inset: 0;
        background: #04060a;
      }
      .raid-host {
        position: fixed;
        inset: 0;
        width: 100%;
        height: 100%;
      }
      .raid-loading {
        position: fixed;
        inset: 0;
        z-index: 9999;
        display: flex;
        flex-direction: column;
        gap: 12px;
        align-items: center;
        justify-content: center;
        background: #04060a;
        color: #e6eef7;
        font-size: 14px;
        font-weight: 700;
      }
      .raid-error button {
        background: #0ea5e9;
        color: #fff;
        border: none;
        border-radius: 10px;
        padding: 10px 16px;
        font-weight: 700;
        cursor: pointer;
      }
    `,
  ],
})
export class RaidPageComponent implements AfterViewInit, OnDestroy {
  @ViewChild('raidHost', { static: true })
  private readonly raidHostRef!: ElementRef<HTMLElement>;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly ngZone = inject(NgZone);
  private readonly gameState = inject(GameStateService);
  private readonly raidGateway = inject(RAID_SESSION_GATEWAY);
  private readonly bridge = inject(RaidEngineBridgeService);

  readonly loading = signal(true);
  readonly errorMsg = signal<string | null>(null);

  private raidHandle: FpsRaidHandle | null = null;
  private styleLinkEl: HTMLLinkElement | null = null;
  private destroyed = false;

  async ngAfterViewInit(): Promise<void> {
    const rawScene = this.route.snapshot.paramMap.get('scene') || 'store';
    const sceneType: RaidSceneType =
      rawScene === 'house' || rawScene === 'office' ? rawScene : 'store';

    try {
      const [, , sceneFactory] = await Promise.all([
        this.attachRaidStylesheet(),
        ensureGltfDeps().catch((err) => {
          console.warn('Optional GLTF vendor scripts failed to load:', err);
        }),
        loadSceneFactory(sceneType),
        this.gameState.init(),
      ]);
      const activeRaid = await this.raidGateway.getActiveRaid(sceneType);
      this.gameState.setCachedActiveRaid(activeRaid);

      if (this.destroyed) {
        this.detachRaidStylesheet();
        return;
      }

      const hostEl = this.raidHostRef.nativeElement;
      this.loading.set(false);

      this.ngZone.runOutsideAngular(() => {
        this.raidHandle = launchFpsRaid(sceneFactory, {
          root: hostEl,
          assetBaseUrl: './',
          activeRaid,
          sessionStore: this.bridge.createRaidSessionStoreAdapter(),
          preferencesStore: this.bridge.createPreferencesAdapter(),
          registerServiceWorker: false,
          onExit: () => {
            this.ngZone.run(() => {
              void this.router.navigate(['/map']);
            });
          },
        });
      });
    } catch (err: any) {
      this.loading.set(false);
      this.errorMsg.set(`ไม่สามารถโหลดฉาก Raid ได้: ${err?.message || err}`);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.raidHandle) {
      try {
        this.raidHandle.dispose();
      } catch {
        // ignore dispose errors
      }
      this.raidHandle = null;
    }
    this.detachRaidStylesheet();
  }

  exitToMap(): void {
    void this.router.navigate(['/map']);
  }

  private attachRaidStylesheet(): Promise<void> {
    this.detachRaidStylesheet();
    return new Promise((resolve) => {
      const link = document.createElement('link');
      link.id = RAID_STYLE_ID;
      link.rel = 'stylesheet';
      link.href = 'fps-raid.css';
      link.onload = () => resolve();
      link.onerror = () => resolve();
      document.head.appendChild(link);
      this.styleLinkEl = link;
    });
  }

  private detachRaidStylesheet(): void {
    if (this.styleLinkEl?.parentNode) {
      this.styleLinkEl.parentNode.removeChild(this.styleLinkEl);
    }
    this.styleLinkEl = null;
    const stale = document.getElementById(RAID_STYLE_ID);
    if (stale?.parentNode) {
      stale.parentNode.removeChild(stale);
    }
  }
}
