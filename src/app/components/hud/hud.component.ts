import { ControlsService } from '../../services/game/controls.service';
import { CameraHintComponent } from './camera-hint.component';
import { TestDriveComponent } from '../test-drive/test-drive.component';
import { DriftMeterComponent } from './drift-meter/drift-meter.component';
import { PauseMenuComponent } from './pause-menu/pause-menu.component';
import { Component, ElementRef, viewChild, effect, inject, signal, computed, untracked, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';
import { GameStateService, GPS_ICONS, GPS_LABELS, GpsPoint } from '../../services/game-state.service';
import { GameLoopService } from '../../services/game-loop.service';
import { GraphicsService } from '../../services/graphics.service';
import { GarageManagerComponent } from '../garage-manager/garage-manager.component';
import { StickerRewardComponent } from '../cardex/sticker-reward.component';
import { CardexComponent } from '../cardex/cardex.component';
import { GarageAppComponent } from '../garage-app/garage-app.component';
import { GarageService } from '../../services/garage.service';
import { MissionService } from '../../services/mission.service';
import { MissionPhoneComponent } from '../mission-phone/mission-phone.component';
import { WorkshopComponent } from '../workshop/workshop.component';
import { SpeedometerComponent } from './speedometer/speedometer.component';
import { DevTelemetryDialogComponent } from '../dev-menu/dev-telemetry-dialog.component';
import { DevMenuComponent } from '../dev-menu/dev-menu.component';
import { PoliceInstrumentsComponent } from './police-instruments/police-instruments.component';
import { MINIMAP_PX, MINIMAP_ZOOM } from '../../services/game/hud';
import { CityService } from '../../services/city.service';
import { StreetMapComponent } from './street-map/street-map.component';
import { RideDialogComponent } from './ride-dialog/ride-dialog.component';

// 222 = diâmetro da lente do #panel-map (inset 13%) no viewBox 300 da bússola; muda junto com o scss.
const BUSSOLA_POR_METRO = MINIMAP_ZOOM * 222 / MINIMAP_PX;
const RAIO_DO_ARO = 124;
const MAPA_RAIO = 250;

@Component({
  selector: 'app-hud',
  standalone: true,
  imports: [CameraHintComponent, TestDriveComponent, DriftMeterComponent, PauseMenuComponent, PoliceInstrumentsComponent, SpeedometerComponent, CommonModule, DecimalPipe, MissionPhoneComponent, WorkshopComponent, GarageManagerComponent, GarageAppComponent, CardexComponent, StickerRewardComponent, DevMenuComponent, DevTelemetryDialogComponent, StreetMapComponent, RideDialogComponent],
  templateUrl: './hud.component.html',
  styleUrls: ['./hud.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HudComponent {
  protected readonly controls = inject(ControlsService);
  #gameState = inject(GameStateService);
  public readonly mission = inject(MissionService);
  readonly gameLoop = inject(GameLoopService);
  public readonly garage = inject(GarageService);
  public readonly graphics = inject(GraphicsService);
  private readonly city = inject(CityService);
  get streetWorld() { return this.city.streetWorld; }
  
  readonly navigationRotation = signal(0);
  readonly navigationMotionReady = signal(false);
  private navigationInitialized = false;

  readonly compassTicks = Array.from({ length: 32 }, (_, index) => ({ angle: index * 11.25, major: index % 4 === 0 }));
  readonly compassPoints = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'].map((label, index) => {
    const radians = index * Math.PI / 4;
    return { label, cardinal: index % 2 === 0, x: 150 + Math.sin(radians) * 138, y: 150 - Math.cos(radians) * 138 };
  });
  readonly compassBearing = computed(() => ((Math.round(this.gameState.navigationHeading()) % 360) + 360) % 360);
  readonly playerTurn = computed(() => this.gameState.navigationHeading() - this.gameState.mapHeading());
  readonly compassDirection = computed(() => this.compassPoints[Math.round(this.compassBearing() / 45) % 8].label);
  readonly compassTargets = computed(() => {
    if (this.streetWorld) return [];
    const gs = this.#gameState;
    return [
      { id: 'casa', dist: gs.nearestHomeDist(), mapa: gs.nearestHomeMarkDist(), rumo: gs.nearestHomeBearing() },
      { id: 'oficina', dist: gs.nearestWorkshopDist(), mapa: gs.nearestWorkshopMarkDist(), rumo: gs.nearestWorkshopBearing() },
      { id: 'cofre', dist: gs.nearestVaultDist(), mapa: gs.nearestVaultMarkDist(), rumo: gs.nearestVaultBearing() },
    ].filter((alvo) => alvo.dist >= 0).map((alvo) => {
      const radians = alvo.rumo * Math.PI / 180;
      const raio = Math.min(alvo.mapa * BUSSOLA_POR_METRO, RAIO_DO_ARO);
      return { id: alvo.id, x: 150 + Math.sin(radians) * raio, y: 150 - Math.cos(radians) * raio };
    });
  });

  readonly gpsIcons = GPS_ICONS;
  readonly mapView = computed(() => {
    const gs = this.#gameState;
    const alvos = gs.mapServices();
    const alcance = Math.max(300, ...alvos.map((a) => a.dist)) * 1.15;
    const k = MAPA_RAIO / alcance;
    return {
      rings: [1, 2, 3].map((i) => ({ r: MAPA_RAIO * i / 3, label: gs.formatDistance(alcance * i / 3) })),
      targets: alvos.map((a) => {
        const rad = a.rumo * Math.PI / 180;
        return { point: a, label: GPS_LABELS[a.kind], text: gs.formatDistance(a.dist),
          x: 300 + Math.sin(rad) * a.dist * k, y: 300 - Math.cos(rad) * a.dist * k };
      }),
    };
  });

  setGps(target: GpsPoint | null): void {
    this.#gameState.gpsTarget.set(target);
    this.#gameState.isMapOpen.set(false);
    if (target) this.#gameState.toast(`GPS: ${GPS_LABELS[target.kind].toUpperCase()}`, '#ffc23d');
  }

  canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('minimapCanvas');

  constructor() {
    effect(() => {
      const heading = this.gameState.mapHeading();
      untracked(() => {
        if (!this.navigationInitialized) {
          // A primeira orientação aparece pronta, sem girar desde zero.
          this.navigationRotation.set(heading);
          this.navigationInitialized = true;
          return;
        }
        const current = this.navigationRotation();
        const delta = ((heading - current) % 360 + 540) % 360 - 180;
        this.navigationRotation.set(current + delta);
        this.navigationMotionReady.set(true);
      });
    }, { allowSignalWrites: true });

    effect(() => {
      this.gameState.minimapRef = this.canvasRef().nativeElement;
    });
  }
  
  restart(): void {
    this.gameLoop.restart();
  }

  backToMenu(): void {
    this.gameLoop.backToMenu();
  }

  getFloor(num: number): number {
    return Math.floor(num);
  }


  get gameState() {
    return this.#gameState
  }
}
