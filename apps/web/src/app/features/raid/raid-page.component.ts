import {
  AfterViewInit,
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
import { createHouseScene } from '@geo-lib/scenes/house-scene.js';
import { createStoreScene } from '@geo-lib/scenes/store-scene.js';
import type { RaidSceneType } from '@geo-zombie/contracts';
import { RAID_SESSION_GATEWAY } from '../../core/ports/raid-session.gateway';
import { GameStateService } from '../../core/services/game-state.service';
import { RaidEngineBridgeService } from '../../core/services/raid-engine-bridge.service';

const RAID_STYLE_ID = 'geo-zombie-fps-raid-css';

/**
 * Maps raid scene types to shared lib scene builders.
 * Note: 'office' currently falls back to createStoreScene until lib/scenes/office-scene.js
 * is extracted from test/raid-office.html.
 */
const SCENE_REGISTRY: Record<RaidSceneType, (ctx: any) => any> = {
  house: createHouseScene,
  store: createStoreScene,
  office: createStoreScene,
};

@Component({
  selector: 'app-raid-page',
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
    const sceneFactory = SCENE_REGISTRY[sceneType] || createStoreScene;

    try {
      await this.attachRaidStylesheet();
      await this.gameState.init();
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
