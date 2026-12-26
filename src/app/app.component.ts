import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, viewChild, inject, computed } from '@angular/core';
import { ChallengeService } from './services/challenges/challenge.service';
import { ChallengesComponent } from './components/challenges/challenges.component';
import { CircuitComponent } from './components/circuit/circuit.component';
import { CircuitService } from './services/challenges/circuit/circuit.service';
import { MouseZonesComponent } from './components/hud/mouse-zones/mouse-zones.component';
import { HudComponent } from './components/hud/hud.component';
import { MainMenuComponent } from './components/main-menu/main-menu.component';
import { GameLoopService } from './services/game-loop.service';
import { GraphicsService } from './services/graphics.service';
import { CityService } from './services/city.service';
import { VehicleFactoryService } from './services/vehicle-factory.service';
import { TrafficService } from './services/traffic.service';
import { PoliceService } from './services/police.service';

import { GameStateService } from './services/game-state.service';
import { LoadingScreenComponent } from './components/loading-screen/loading-screen.component';
import { loadingFrame } from './services/game/loading-frame';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [ChallengesComponent, CircuitComponent, HudComponent, MouseZonesComponent, MainMenuComponent, LoadingScreenComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AppComponent implements AfterViewInit, OnDestroy {
  readonly challenges = inject(ChallengeService);
  readonly circuit = inject(CircuitService);
  readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('gameCanvas');

  private readonly gameLoop = inject(GameLoopService);
  private readonly graphics = inject(GraphicsService);
  private readonly city = inject(CityService);
  private readonly vehicleFactory = inject(VehicleFactoryService);
  private readonly traffic = inject(TrafficService);
  private readonly police = inject(PoliceService);

  private readonly gameState = inject(GameStateService);

  readonly stickerCursor = computed(() => this.isStarted() && this.gameLoop.collectibles.picking());

  readonly isStarted = computed(() => this.gameState.isGameStarted());

  readonly webglError = computed(() => this.gameState.webglError());

  readonly carregando = computed(() => !this.gameState.loadingDone());
  private destroyed = false;

  ngAfterViewInit(): void {
    void this.initialize();
  }

  private async initialize(): Promise<void> {
    await loadingFrame();
    if (this.destroyed) return;
    try {
      this.graphics.init(this.canvasRef().nativeElement, position => void this.gameLoop.collectFromScene(position));
    } catch {
      this.gameState.webglError.set(true);
      return;
    }

    const scene = this.graphics.scene;

    // Chunk initialization into a queue to free the main thread for LCP rendering
    const initQueue: [string, () => void | Promise<void>][] = [
      ['PREPARANDO A CIDADE', () => this.city.initAsync(scene)],
      ['PREPARANDO OS VEÍCULOS', () => this.vehicleFactory.init()],
      ['PREPARANDO O TRÂNSITO', () => this.traffic.init(scene)],
      ['PREPARANDO AS PATRULHAS', () => this.police.init(scene)],
      ['PREPARANDO O MUNDO', () => this.gameLoop.start(scene, this.graphics.activeCamera)]
    ];

    try {
      for (const [stage, task] of initQueue) {
        this.gameState.loadingStage.set(stage);
        await loadingFrame();
        if (this.destroyed) return;
        await task();
      }
      if (this.destroyed) this.gameLoop.stop();
    } catch (error) {
      this.gameLoop.stop();
      this.gameState.failLoading(error);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.gameLoop.stop();
  }
}

