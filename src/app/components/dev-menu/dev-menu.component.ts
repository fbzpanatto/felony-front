import { PostProcessingService } from '../../services/post-processing.service';
import { ORIGINAL, REFINED, type PixelArtSettings } from '../../services/graphics/pixel-art-settings';
import { atmosphereSettings, ORIGINAL_ATMOSPHERE, REFINED_ATMOSPHERE, type AtmosphereSettings } from '../../services/graphics/atmosphere-settings';
import { setShadowMode, shadowMode, type ShadowTrial } from '../../services/graphics/sun-trial';
import { bavarianSound, bavarianSounds, devPanelOpen, leafSpots, realHeadlights, realNitro, realRears, realTyres, richSparks, tailTrails, tireSmoke, wheelInSight } from '../../services/game/dev-trials';
import { DevPoliceComponent } from './dev-police.component';
import { DevSpeedComponent } from './dev-speed.component';
import { TownTeleportService } from '../../services/places/campos-town/town-teleport.service';
import { SAO_PAULO_SPOTS, type SaoPauloSpot } from '../../services/places/sao-paulo/sao-paulo-spots';
import { ChangeDetectionStrategy, Component, OnDestroy, computed, effect, inject, input, signal } from '@angular/core';
import { PoliceService } from '../../services/police.service';
import { TrafficService } from '../../services/traffic.service';
import { GameLoopService } from '../../services/game-loop.service';
import { GameStateService } from '../../services/game-state.service';
import type { Sp070DevSpotKind } from '../../services/places/sp070/sp070-dev-spots';
import { POLICE_CONFIG } from '../../models/police-constants';
import { Vehicle } from '../../models/vehicle';
import { CARDEX_CATALOG } from '../../services/garage/cardex-catalog';
import { GraphicsService } from '../../services/graphics.service';
import { VehicleFactoryService } from '../../services/vehicle-factory.service';
import { FIXED_COLORS } from '../../services/vehicles/factory/vehicle-mix';
import { repaintRig } from '../../services/vehicles/stylized/kaido/glb';

/** MENU DEV — só em `ng serve` (`GameLoopService.devTools`); sem fundo, o jogo segue rodando atrás. */
@Component({
  selector: 'app-dev-menu',
  standalone: true,
  imports: [DevPoliceComponent, DevSpeedComponent],
  templateUrl: './dev-menu.component.html',
  styleUrls: ['./dev-menu.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DevMenuComponent implements OnDestroy {
  public readonly gameLoop = inject(GameLoopService);
  public readonly gameState = inject(GameStateService);

  readonly traffic = inject(TrafficService);
  readonly police = inject(PoliceService);
  readonly campos = inject(TownTeleportService);
  public readonly open = signal(false);
  private readonly freeMouse = effect(() => devPanelOpen.set(this.open()), { allowSignalWrites: true });
  readonly showPolice = signal(false);

  /** A rally stage has no city, traffic or map: only the driving is left to try. */
  readonly drivingOnly = input(false);
  private readonly allTabs = ['Luz', 'Trânsito', 'Mapa', 'Pintura', 'Direção', 'Velocidade'] as const;
  readonly tabs = computed(() => this.drivingOnly() ? this.allTabs.slice(-2) : this.allTabs);
  readonly tab = signal<typeof this.allTabs[number]>('Luz');
  readonly shown = computed(() => this.tabs().includes(this.tab()) ? this.tab() : 'Direção');
  readonly left = signal(false);
  private readonly post = inject(PostProcessingService);
  readonly visualStyle = this.post.visualStyle;
  readonly styles = [
    { id: 'natural', name: 'Natural' },
    { id: 'pixel', name: 'Pixel Art 3D' },
    { id: 'anime', name: 'Anime' },
  ] as const;
  readonly pixelArt = this.post.pixelArt;
  readonly pixelSettings = this.post.pixelSettings;
  readonly original = ORIGINAL;
  readonly refined = REFINED;
  readonly artControls = [
    { key: 'general', label: 'Dithering geral' },
    { key: 'asphalt', label: 'Asfalto' },
    { key: 'foliage', label: 'Vegetação distante' },
  ] as const;

  matchesArt(settings: PixelArtSettings): boolean {
    return this.artControls.every(({ key }) => this.pixelSettings()[key] === settings[key]);
  }

  adjustArt(key: keyof PixelArtSettings, value: number): void {
    this.pixelSettings.update(current => ({ ...current, [key]: value }));
  }

  readonly atmosphere = atmosphereSettings;
  readonly atmosphereOriginal = ORIGINAL_ATMOSPHERE;
  readonly atmosphereRefined = REFINED_ATMOSPHERE;
  readonly atmosphereControls = [
    { key: 'twilight', label: 'Gradiente do crepúsculo' },
    { key: 'ridges', label: 'Profundidade das cristas' },
  ] as const;
  readonly atmosphereName = computed(() => {
    const current = this.atmosphere();
    const matches = (preset: AtmosphereSettings) => this.atmosphereControls.every(({ key }) => current[key] === preset[key]);
    if (matches(ORIGINAL_ATMOSPHERE)) return 'Original';
    if (matches(REFINED_ATMOSPHERE)) return 'Refinada';
    return 'Personalizada';
  });

  adjustAtmosphere(key: keyof AtmosphereSettings, value: number): void {
    this.atmosphere.update(current => ({ ...current, [key]: value }));
  }

  readonly shadowMode = shadowMode;
  readonly setShadowMode = setShadowMode;
  readonly trials = [
    { on: wheelInSight, name: 'Mouse e volante à vista', detail: 'No mouse como volante, o ponteiro fica na tela e o volante vai para baixo, no centro' },
    { on: richSparks, name: 'Faíscas no guard rail', detail: 'Raspar na mureta solta um rastro de faíscas' },
    { on: realTyres, name: 'Som realista do pneu', detail: 'No drift, cada pneu canta por si. Desligado, volta o chiado antigo' },
    { on: tailTrails, name: 'Rastro das lanternas', detail: 'A luz vermelha fica no caminho do carro e aumenta conforme escurece. Desligado, volta o feixe reto' },
    { on: realRears, name: 'Escape e lanternas de cada carro', detail: 'O nitro sai do cano, quem não tinha cano ganha um e o brilho vermelho segue o tamanho da lanterna. Desligado, volta o antigo' },
    { on: realHeadlights, name: 'Farol de verdade', detail: 'A luz cai em cada ponto do chão, sobe e desce com o relevo e para no que estiver na frente. Desligado, volta o farol plano' },
    { on: realNitro, name: 'Nitro realista', detail: 'Fogo azul no cano e laranja na ponta, com o som da válvula, do gás e do corte. Desligado, volta o antigo' },
    { on: leafSpots, name: 'Folhas em pontos da pista', detail: 'Montes nos hairpins e em alguns trechos, o resto limpo. Desligado, voltam as folhas na pista toda' },
    { on: tireSmoke, name: 'Fumaça do drift', detail: 'Os pneus levantam uma parede branca que fica na pista e some devagar. Desligado, volta a fumaça cinza antiga' },
  ] as const;
  readonly bavarianSound = bavarianSound;
  readonly bavarianSounds = bavarianSounds;
  readonly shadows = [
    { id: 'fixed', name: 'Original', detail: 'Luz fixa, limite nítido' },
    { id: 'stable', name: 'Suave', detail: 'Luz fixa, limite gradual' },
    { id: 'hybrid', name: 'Híbrida', detail: 'Sol em movimento, sombras em etapas' },
    { id: 'dynamic', name: 'Dinâmica · padrão', detail: 'Sol e sombras a cada quadro' },
  ] as const satisfies readonly { id: ShadowTrial; name: string; detail: string }[];
  readonly hours = [6, 9, 12, 15, 18, 22];
  readonly destinations = [
    ['serraPilot', 'SP-123 · km 34,5'],
    ['summit', 'SP-123 · km 46'], ['capivari', 'Capivari'],
    ['adhemar', 'Adhemar de Barros'], ['macedo', 'Macedo Soares'],
  ] as const;
  readonly saoPaulo = Object.entries(SAO_PAULO_SPOTS).map(([id, spot]) => [id as SaoPauloSpot, spot.name] as const);
  readonly highway = [
    ['exit', 'Saída da cidade'], ['toll', 'Pedágio'], ['station', 'Posto · km 55,3'],
    ['junction', 'Trevo de Taubaté'], ['uturn', 'Retorno da SP-123'],
  ] as const;

  panelKey(event: KeyboardEvent, trigger: HTMLButtonElement): void {
    if (event.defaultPrevented) return;
    if (this.open() && event.key === 'Escape') {
      event.stopPropagation();
      this.open.set(false);
      trigger.focus({ preventScroll: true });
      return;
    }
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement ||
        event.key === 'Enter' || event.key === ' ') event.stopPropagation();
  }

  downloadPolice(): void {
    const recorder = this.police.telemetry;
    if (!recorder?.hasFrames) {
      this.gameState.toast('Clique em 5★ no menu DEV para gravar a perseguição.', '#ffd23f');
      return;
    }
    recorder.download();
  }


  readonly policeModes = [
    { id: 'solo', label: 'Solo' }, { id: 'solo-air', label: 'Solo + helicóptero' }, { id: 'team', label: 'Equipe' }
  ] as const;

  readonly wantedLevel = () => this.gameState.isGameStarted() ? Math.floor(this.gameState.heat()) : this.gameLoop.devInitialWanted;
  readonly wantedLevels = Array.from({ length: POLICE_CONFIG.HEAT_MAX + 1 }, (_, level) => level);

  setWanted(level: number): void {
    this.gameLoop.devSetWanted(level);
    if (this.gameState.isGameStarted()) this.open.set(false);
  }

  private readonly factory = inject(VehicleFactoryService);
  private readonly graphics = inject(GraphicsService);
  readonly paintCars = CARDEX_CATALOG.filter(car => (FIXED_COLORS[car.id]?.length ?? 0) > 1);
  readonly preview = signal<Vehicle | null>(null);
  readonly paint = signal<number | null>(null);

  showPaintCar(id: string): void {
    const car = this.paintCars.find(entry => entry.id === id);
    if (!car) {
      this.clearPreview();
      return;
    }
    const spot = this.gameLoop.devPaintPreviewSpot();
    if (!spot) {
      this.gameState.toast('Aproxime-se de uma rua para testar a pintura.', '#ffd23f');
      return;
    }
    const color = FIXED_COLORS[car.id]![0];
    this.clearPreview();
    const vehicle = new Vehicle('traffic', car.id, color);
    this.factory.createMesh(vehicle, this.graphics.scene);
    vehicle.pos.set(spot.x, spot.z);
    vehicle.roadY = spot.y;
    vehicle.angle = spot.angle;
    vehicle.syncMesh(this.factory.lampMatTail, this.factory.lampMatBrake, 0);
    this.preview.set(vehicle);
    this.paint.set(color);
  }

  readonly colors = computed(() => {
    const vehicle = this.preview();
    return vehicle ? FIXED_COLORS[vehicle.type] ?? [] : [];
  });

  applyPaint(color: number): void {
    const car = this.preview();
    if (!car || !this.colors().includes(color) || !repaintRig(car.body, color)) return;
    car.color = color;
    this.paint.set(color);
  }

  rotatePreview(): void {
    const car = this.preview();
    if (!car) return;
    car.angle += Math.PI / 4;
    car.syncMesh(this.factory.lampMatTail, this.factory.lampMatBrake, 0);
  }

  clearPreview(): void {
    this.preview()?.dispose(this.graphics.scene);
    this.preview.set(null);
    this.paint.set(null);
  }

  ngOnDestroy(): void {
    devPanelOpen.set(false);
    this.clearPreview();
  }

  public teleport(x: number): void {
    if (!this.gameLoop.devTeleport(x, 0)) this.gameState.toast('Teleporte indisponível aqui.', '#ffd23f');
  }

  async teleportCampos(spot: Parameters<TownTeleportService['go']>[0]): Promise<void> {
    if (await this.campos.go(spot)) this.open.set(false);
    else this.gameState.toast('Teleporte indisponível aqui.', '#ffd23f');
  }

  async teleportSaoPaulo(spot: SaoPauloSpot): Promise<void> {
    if (await this.campos.goSaoPaulo(spot)) this.open.set(false);
    else this.gameState.toast('Teleporte indisponível aqui.', '#ffd23f');
  }

  public async teleportSp070(kind: Sp070DevSpotKind): Promise<void> {
    if (!await this.gameLoop.devTeleportSp070(kind)) this.gameState.toast('Teleporte indisponível aqui.', '#ffd23f');
  }

  /** `gameState.clock` é o pulso: o relógio anda sozinho e o slider acompanha. */
  public readonly hour = computed(() => {
    this.gameState.clock();
    return this.gameLoop.hour;
  });
}
