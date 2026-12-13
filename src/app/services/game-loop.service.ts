import { Injectable, effect, inject, isDevMode } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { environment } from '../../environments/environment';
import * as THREE from 'three';
import { ChallengeService } from './challenges/challenge.service';
import { GraphicsService } from './graphics.service';
import { Carteira, novaCarteira } from './game/wallet';
import * as sync from './game/server-sync';
import { RoadRage } from './game/road-rage';
import { WaveHeat } from './game/wave-heat';
import { Economy } from './game/economy';
import { LoopHost } from './game/loop-host';
import { VehicleCollisions } from './game/vehicle-collisions';
import { OnFoot } from './game/on-foot';
import { ServiceZones } from './game/zones';
import { LoopClock } from './game/loop-clock';
import { AutoQuality, QUALITY_LEVELS } from './game/auto-quality';
import { SkyClock } from './game/sky-clock';
import { PlayerDriving, DriveInput } from './game/player-driving';
import { GameOverFlow } from './game/game-over';
import { HudPublisher } from './game/hud-publisher';
import { streetServiceGpsArrived } from './game/street-gps';
import { streetMapLayer } from './game/street-map';
import { KeyBindings } from './game/key-bindings';
import { pickTrafficVehicle } from './game/pick-traffic-vehicle';
import { StreetWorldAuthority, type StreetEventReceipt } from './game/street-world-authority';
import { TollGate } from './game/toll-gate';
import { CollectiblesService } from './collectibles.service';
import { truckStickerBrand, type CollectibleItem } from '../models/collectibles';
import { pickCityArtwork } from './game/pick-city-artwork';
import { CINEMA_POSTERS } from './graphics/cinema-posters';
import { renderOrigin } from './graphics/render-origin';
import { MURAL_ART } from './graphics/mural-art';
import { StickerTargetHighlights } from './graphics/sticker-target-highlights';
import { RenderInterpolator } from './graphics/render-interpolator';
import { RunTelemetry } from './game/run-telemetry';
import { AiContextBuilder } from './game/ai-context';
import { createPlayerVehicle, placeAtHome, resolveStartVehicleType, rollSpawnOrigin, workshopRepaint } from './game/player-spawn';
import { updateTrafficLod } from './vehicles/traffic-lod';
import { VehicleFactoryService } from './vehicle-factory.service';
import { CityService } from './city.service';
import { DEFAULT_STREET_SEED, streetCityRequested } from './city/street-world';
import { TrafficService } from './traffic.service';
import { PoliceService } from './police.service';
import { GameStateService, GPS_ARRIVE_M, GPS_ICONS, GPS_LABELS } from './game-state.service';
import { AudioService } from './audio.service';
import { GarageService } from './garage.service';
import { MissionService } from './mission.service';
import { AuthService } from './auth.service';
import { RunService } from './run.service';
import { PlayerSyncService } from './player-sync.service';
import { PlayerApiService } from './api/player-api.service';
import { firstValueFrom } from 'rxjs';
import { SERVICE_ZONE_R } from './city/service-markers';
import { Vehicle, realTopSpeed } from '../models/vehicle';
import { CONFIG } from '../models/constants';
import { guestPilotRequested, guestWorldForStart } from '../models/guest-world';
import { RunAdmissionError } from './api/run-admission';
import { POLICE_CONFIG } from '../models/police-constants';
import { QualityLevel, VehicleType } from '../models/types';
import { ApiRunTickResponse } from './api/api.types';

import { perfBegin, perfEnd, perfFrameEnd, perfFrameStart } from '../models/perf-probe';
import { loadingFrame } from './game/loading-frame';
import { canCouple, coupleTrailer, followTrailer, stopAtHitchLimit, uncoupleTrailer } from './traffic/trailer';
import { updateNeon } from './vehicles/neon';
import { updateHydraulics } from './vehicles/hydraulics';

declare const FELONY_DEV_SERVE: boolean;

const NEAREST_COP_RANGE = 70;
const STREET_SPAWN_WAIT_MS = 60000;

@Injectable({
  providedIn: 'root'
})
export class GameLoopService {
  private readonly interp = new RenderInterpolator();
  public readonly playerSync = inject(PlayerSyncService);
  private state = 'MENU';
  private worldEpoch = 0;
  private pilotTransition = false;
  private pilotSession: number | null = null;

  private player!: Vehicle;

  private wallet: Carteira = novaCarteira();

  private publicarCarteira(): void {
    // `set` com valor igual não notifica o HUD (Object.is), então publicar os dois é barato.
    this.gameState.cash.set(this.wallet.cash);
    this.gameState.banked.set(this.wallet.banked);
  }

  private depsSync(): sync.DepsSync {
    return {
      wallet: this.wallet,
      player: this.player,
      aPe: this.onFoot,
      gameState: this.gameState,
      garage: this.garage,
      mission: this.mission,
      graphics: this.graphics,
      audio: this.audio,
      runs: this.runs,
      publicarCarteira: () => this.publicarCarteira(),
    };
  }
  private lastType = 'sedan';
  private lastColor = 0xff2e88;
  private playerBaseTop = 0;
  private stealthMode = false;

  private distance = 0;

  private elapsed = 0;

  /** Ponte: o harness de `tools/perf` escreve em `window.__nh.input`. */
  public get input(): DriveInput { return this.driving.input; }

  /** Sai do carro (usado também pelo gerenciador de garagem) — corpo em `game/on-foot.ts`. */
  public forceExitCar() { this.foot.forceExitCar(); }

  public isTemporaryPoliceCar(): boolean { return this.player?.temporaryPolice === true; }

  devPaintPreviewSpot(): { x: number; y: number; z: number; angle: number } | null {
    const street = this.city.streetWorld;
    if (!this.devTools || !street || !this.player) return null;
    const angle = this.foot.actorAngle();
    const distance = this.onFoot ? 3.5 : this.player.halfLen + 3.5;
    const x = this.foot.actorX() + Math.sin(angle) * distance;
    const z = this.foot.actorZ() + Math.cos(angle) * distance;
    return street.ground.sample(x, z) ? { x, y: street.ground.y, z, angle } : null;
  }

  devTeleport(x: number, z: number): boolean {
    if (!this.devTools || !this.player || this.onFoot || !this.city.isOpenLand(x, z)) return false;
    this.player.pos.set(x, z);
    this.player.speed = 0;
    this.player.vel.set(0, 0);
    // dt 60, not 1: with dt 1 about 2% of a 50 km jump stays in the camera focus.
    this.graphics.updateCamera(60, x, z, 0, 0, false, this.player.angle, this.player.roadY);
    return true;
  }

  public getPlayerType(): VehicleType {
    return this.player.type;
  }

  /**
   * Qualidade gráfica escolhida nas Configurações da tela inicial. Passa pelo
   * `AutoQuality` de propósito: é o mesmo caminho dos atalhos 1/2/3, então a
   * escolha desliga o auto-ajuste e fica salva para a próxima sessão.
   */
  public setQualityLevel(level: QualityLevel): void {
    this.quality.setLevel(QUALITY_LEVELS.indexOf(level), level);
  }

  private hiddenChallengeVehicles: THREE.Object3D[] | null = null;
  private readonly challenges = inject(ChallengeService);
  private readonly graphics = inject(GraphicsService);
  private readonly vehicleFactory = inject(VehicleFactoryService);
  private readonly city = inject(CityService);
  private readonly traffic = inject(TrafficService);
  readonly collectibles = inject(CollectiblesService);
  private readonly stickerHighlights = new StickerTargetHighlights();
  private readonly police = inject(PoliceService);

  private readonly gameState = inject(GameStateService);
  private readonly audio = inject(AudioService);
  private readonly garage = inject(GarageService);
  private readonly mission = inject(MissionService);
  private readonly auth = inject(AuthService);
  private readonly api = inject(PlayerApiService);
  private readonly runs = inject(RunService);
  private readonly streetAuthority = new StreetWorldAuthority(this.api, () => ({
    onFoot: this.onFoot,
    position: { x: this.foot.actorX(), y: this.onFoot ? this.foot.footY : this.player.roadY, z: this.foot.actorZ() },
  }), () => this.traffic.observations(),
  result => sync.aplicarFronteira(this.depsSync(), result), {
    take: () => this.runs.retirarLoteDeRua(),
    settle: batch => this.runs.confirmarLoteDeRua(batch),
    pending: () => this.runs.temEventosDeRua,
    apply: wallet => this.reconciliarCarteira(wallet),
  });

  private document = inject(DOCUMENT);

  private readonly host: LoopHost;
  /** Heat, onda, fuga e prisão — `game/wave-heat.ts`. */
  private readonly waves: WaveHeat;
  /** Pedágios da SP-070 — `game/toll-gate.ts`. */
  private readonly tolls: TollGate;
  /** Pagamentos de direção perigosa, ônibus e depósito — `game/economy.ts`. */
  private readonly economy: Economy;
  /** Grade espacial e colisão entre veículos — `game/vehicle-collisions.ts`. */
  private readonly collisions: VehicleCollisions;
  /** O jogador a pé — `game/on-foot.ts`. */
  private readonly foot: OnFoot;
  /** Casa, cofre e oficina — `game/zones.ts`. */
  private readonly zones: ServiceZones;
  private readonly clock: LoopClock;
  private readonly quality: AutoQuality;
  private readonly sky: SkyClock;
  private readonly driving: PlayerDriving;
  private readonly gameOverFlow: GameOverFlow;
  private readonly hud: HudPublisher;
  private readonly aiContext: AiContextBuilder;
  private readonly telemetry: RunTelemetry;
  private readonly bindings: KeyBindings;
  /** Ponte: o estado a pé mora em `foot`; o harness de `tools/perf` lê `window.__nh.onFoot`. */
  private get onFoot(): boolean { return this.foot.onFoot; }
  private set onFoot(v: boolean) { this.foot.onFoot = v; }
  /** Ponte: o heat mora em `waves`; o harness de `tools/perf` escreve `window.__nh.heat`. */
  private get heat(): number { return this.waves.heat; }
  private readonly copMarks: Vehicle[] = [];
  private set heat(v: number) { this.waves.heat = v; }

  constructor() {
    const svc = this;
    this.host = {
      get player(): Vehicle { return svc.player; },
      set player(v: Vehicle) { svc.player = v; },
      get state(): string { return svc.state; },
      get onFoot(): boolean { return svc.onFoot; },
      get footVel(): THREE.Vector2 { return svc.foot.footVel; },
      get footY(): number { return svc.foot.footY; },
      get stealthMode(): boolean { return svc.stealthMode; },
      set stealthMode(v: boolean) { svc.stealthMode = v; },
      get elapsed(): number { return svc.elapsed; },
      get keys(): { [key: string]: boolean } { return svc.bindings.keys; },
      get distance(): number { return svc.distance; },
      set distance(v: number) { svc.distance = v; },
      gameOver: (reason: string): void => svc.gameOver(reason),
      reconciliarCarteira: (w: { cash: number; banked: number }): void => svc.reconciliarCarteira(w),
      refreshPlayerBaseTop: (): void => svc.refreshPlayerBaseTop(),
    };
    this.waves = new WaveHeat(this.host, this.wallet, this.gameState, this.graphics, this.audio, this.police, this.city, this.runs);
    this.tolls = new TollGate({
      host: this.host, gameState: this.gameState, waves: this.waves, city: this.city, authority: this.streetAuthority,
      runId: () => this.runs.idAtual, others: () => [...this.traffic.list(), ...this.police.list()],
    });
    this.economy = new Economy(this.host, this.wallet, this.waves, this.gameState, this.graphics, this.audio, this.city, this.police,
      this.traffic, this.runs, this.auth, this.api, this.streetAuthority);
    this.collisions = new VehicleCollisions(this.host, this.wallet, this.waves, this.gameState, this.graphics, this.audio, this.police,
      this.traffic, this.runs, () => this.driving.input);
    this.foot = new OnFoot(this.host, this.waves, this.collisions, this.gameState, this.graphics, this.audio, this.city, this.traffic,
      this.police, this.garage, (vehicle) => {
        if (!this.city.streetWorld || !this.auth.autenticado() || vehicle.temporaryPolice) return true;
        return this.streetAuthority.enter(vehicle).then(allowed => {
          if (!allowed && this.state === 'PLAYING') {
            this.gameState.toast('O servidor não confirmou a entrada no veículo. Tente de novo.', '#ffd369');
          }
          return allowed;
        });
      });
    this.telemetry = new RunTelemetry(this.host, this.foot, this.mission, this.runs);
    this.zones = new ServiceZones(this.host, this.wallet, this.economy, this.waves, this.gameState, this.graphics, this.audio, () => this.repaintPlayer());
    this.clock = new LoopClock(this.gameState);
    this.quality = new AutoQuality(this.gameState, this.graphics);
    this.sky = new SkyClock(this.host, this.foot, this.city, this.graphics, this.vehicleFactory);
    this.driving = new PlayerDriving(this.host, this.waves, this.gameState, this.graphics, this.audio, this.city);
    this.runs.finalStreetTrail = runId => this.streetAuthority.finalTrail(runId);
    this.runs.onFinalFrontier = result => sync.aplicarFronteira(this.depsSync(), result);
    this.gameOverFlow = new GameOverFlow(this.host, this.wallet, this.waves, this.foot, this.gameState, this.graphics, this.audio,
      this.auth, this.runs, () => this.worldEpoch);
    this.hud = new HudPublisher(this.host, this.wallet, this.waves, this.foot, this.driving, this.sky, this.gameState, this.graphics,
      this.audio, this.city, this.traffic, this.police);
    this.aiContext = new AiContextBuilder(this.host, this.foot, this.collisions, this.gameState, this.traffic, this.police,
      this.graphics, this.audio);
    this.bindings = new KeyBindings(this.document, this.host, this.clock, this.quality, this.roadRage, this.foot, this.waves,
      this.gameState, this.graphics, this.audio, this.mission,
      {
        restart: () => { void this.restart(true); },
        backToMenu: () => this.backToMenu(),
        toggleHitch: () => this.toggleHitch(),
        setRespawn: () => { void this.setStreetRespawn(); },
        handleMenuKeys: event => this.handleMenuKeys(event),
      });
    effect(() => {
      this.garage.progression(); // Reage a upgrade de PF…
      const player = this.player;
      if (!player) return;
      // …e a peça equipada (getModifiedVehicleSpec lê o signal de peças).
      // O spec agora é POR INSTÂNCIA: procurar pelo TIPO aplicaria as peças do
      // carro da garagem num carro roubado do mesmo modelo.
      const instancia = typeof player.instanceId === 'string' ? player.instanceId : '';
      const carro = instancia ? this.garage.getStoredCar(instancia) : null;
      if (carro && carro.type === player.type) {
        const newSpec = this.garage.getModifiedVehicleSpec(instancia);
        if (newSpec) {
          player.spec = newSpec;
          this.refreshPlayerBaseTop();
          player.maxHp = newSpec.hp;
          player.hp = Math.min(player.hp, player.maxHp);
        }
      }
    });

    this.bindings.install();
  }

  readonly roadRage = new RoadRage(this.document, this.gameState);
  readonly devTools = !environment.production && isDevMode();
  private readonly guestPilot = !streetCityRequested() && guestPilotRequested(this.devTools, this.document.defaultView?.location.search ?? '');
  private readonly authenticatedPilot = this.devTools && !streetCityRequested()
    && new URLSearchParams(this.document.defaultView?.location.search ?? '').get('authenticatedPilot') === '1';

  private drawSightLines(px: number, pz: number): void {
    const lines = this.graphics.sightLines, y = (this.player?.roadY ?? 0) + 1.5;
    lines.begin();
    this.police.addSightLines(lines, px, pz, y);
    lines.commit(this.graphics.scene);
  }

  get hour(): number { return this.sky.gameTime; }
  setHour(hour: number): void { this.sky.setHour(hour); }

  // Sobe o jogo. É ASSÍNCRONO por causa do pré-aquecimento: o laço só começa quando todas as carrocerias estão montadas.
  // Sem isso a página congelava por cerca de um segundo e cada carro inédito ainda engasgava depois.
  async start(scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    this.scene = scene;
    (window as unknown as { __nh: unknown }).__nh = this;
    this.quality.restore();
    if (this.pendingPreview) {
      this.resetGame(scene, this.pendingPreview.instanceId, this.pendingPreview.color, true);
      this.pendingPreview = null;
    } else {
      this.resetGame(scene);
    }

    this.graphics.precompile(scene, camera);

    this.gameState.loadingStage.set('PREPARANDO OS VEÍCULOS');
    this.gameState.loadingProgress.set(0);
    await this.vehicleFactory.prewarmAllAsync(scene, camera, this.graphics, (feito, total) => {
      this.gameState.loadingProgress.set(total && feito < total ? feito / total : null);
      if (feito === total) this.gameState.loadingStage.set('FINALIZANDO VEÍCULOS E CIDADE');
    });

    // Spawn inicial DEPOIS do prewarm: voltar para antes reintroduz o engasgo, porque os carros colidiam
    // todos juntos ao acordar no primeiro tick (barulho de batida na abertura).
    this.gameState.loadingProgress.set(null);
    this.gameState.loadingStage.set('POSICIONANDO O TRÂNSITO');
    await loadingFrame();
    if (this.city.streetWorld) await this.awaitStreetSpawn(this.worldEpoch);
    await this.revealReadyWorld();
  }

  /** Renderiza o mundo antes de liberar menu/HUD. Falhas aqui chegam ao loading. */
  private async revealReadyWorld(epoch = this.worldEpoch, activate?: () => void): Promise<void> {
    this.gameState.loadingStage.set('PREPARANDO O PRIMEIRO QUADRO');
    await loadingFrame();
    if (epoch !== this.worldEpoch) return;
    const street = this.city.streetWorld;
    if (street) {
      if (!street.tiles) streetMapLayer(street, this.document);
      this.traffic.initialSpawn(this.player);
    }
    this.playFrame(0);
    if (street && this.state === 'PLAYING') {
      const stillLoading = () => epoch === this.worldEpoch;
      await this.graphics.prewarmTrafficTextures([...this.traffic.list(), ...this.police.list()], stillLoading);
      if (!stillLoading()) return;
    }
    this.graphics.render(0);
    const renderEpoch = this.worldEpoch;
    await loadingFrame();
    if (renderEpoch !== this.worldEpoch) return;
    activate?.();
    this.clock.lastNow = performance.now();
    this.running = true;
    this.graphics.setAnimationLoop((now) => this.loop(now));
    this.gameState.loadingStage.set('PRONTO PARA JOGAR');
    this.gameState.loadingProgress.set(1);
    this.gameState.loadingDone.set(true);
  }

  stop() {
    this.audio.silencePursuit();
    this.running = false;
    this.stickerHighlights.hide();
    this.graphics.setAnimationLoop(null);
  }

  async startGame(instanceId: string, color: number): Promise<void> {
    if (!this.gameState.loadingDone()) return;
    const validVehicleId = instanceId || this.garage.activeVehicleId() || '';
    if (this.authenticatedPilot) return this.enterAuthenticatedPilot(validVehicleId, color, !validVehicleId);
    await this.enterGameplay(validVehicleId, color, false);
  }

  async restart(closeLegacyRun = false): Promise<void> {
    if (this.authenticatedPilot) {
      const vehicleId = this.lastType || this.garage.activeVehicleId() || '';
      return this.enterAuthenticatedPilot(vehicleId, this.lastColor, !vehicleId);
    }
    const epoch = this.worldEpoch;
    const street = this.city.streetWorld !== null;
    if (closeLegacyRun || street) await sync.encerrarRunAtual(this.runs, this.heat);
    if (epoch !== this.worldEpoch) return;
    this.gameState.isGameOver.set(false);
    this.gameState.gameOverReason.set('');
    if (!street) await this.playerSync.hidratar();
    if (epoch !== this.worldEpoch) return;
    try {
      const validVehicleId = this.lastType || this.garage.activeVehicleId() || '';
      if (street) {
        this.gameState.beginLoading('PREPARANDO A VIZINHANÇA INICIAL');
        this.stop();
      }
      if (street) await this.settleStreetRespawn(epoch);
      if (epoch !== this.worldEpoch) return;
      this.resetGame(this.scene, validVehicleId, this.lastColor, false);
      this.gameState.isGameStarted.set(true);
      if (!validVehicleId) this.comecarAPe();
      if (street) {
        const revealEpoch = this.worldEpoch;
        await this.awaitStreetSpawn(revealEpoch);
        if (revealEpoch !== this.worldEpoch) return;
        await this.iniciarRunRua(validVehicleId);
        await this.revealReadyWorld(revealEpoch);
        return;
      }
      this.iniciarRunServidor(validVehicleId);
    } catch (error) {
      this.stop();
      this.gameState.failLoading(error);
    }
  }

  async startGameOnFoot(): Promise<void> {
    if (!this.gameState.loadingDone()) return;
    if (this.authenticatedPilot) return this.enterAuthenticatedPilot('', this.lastColor, true);
    await this.enterGameplay('', this.lastColor, true);
  }

  private async closePilotRun(): Promise<void> {
    if (!this.runs.temAdmissaoV1) return;
    const onFoot = this.onFoot;
    const police = !onFoot && this.player.temporaryPolice === true;
    const vehicle = onFoot || police ? null : this.player;
    const result = await this.runs.encerrar(this.heat > 0 ? 'arrested' : 'quit',
      this.foot.actorX(), this.foot.actorZ(), vehicle?.instanceId ?? null, vehicle?.type ?? null, onFoot, police);
    if (result) return;
    if (this.runs.encerramentoV1Recusado) throw new Error('O servidor recusou o encerramento. Esta página não pode abrir outra partida.');
    throw new Error('O servidor não confirmou o encerramento. Selecione Iniciar para repetir o mesmo pedido.');
  }

  private async enterAuthenticatedPilot(instanceId: string, color: number, onFoot: boolean): Promise<void> {
    if (this.pilotTransition) return;
    if (!this.auth.autenticado()) {
      this.gameState.runAdmissionNotice.set('Entre na sua conta para usar o piloto autenticado.');
      return;
    }
    this.pilotTransition = true;
    const session = this.auth.sessaoAtual;
    const accountId = this.auth.usuario()?.id;
    let epoch = this.worldEpoch;
    const ownsWorld = () => this.auth.sessaoAtual === session && this.auth.usuario()?.id === accountId && epoch === this.worldEpoch;
    this.gameState.runAdmissionNotice.set(null);
    this.gameState.beginLoading('CONFIRMANDO A PARTIDA COM O SERVIDOR');
    this.gameState.isGameStarted.set(false);
    this.stop();
    try {
      await this.closePilotRun();
      if (!ownsWorld()) return;
      const generation = await this.playerSync.hidratar(ownsWorld);
      if (!ownsWorld()) return;
      const admission = await this.runs.prepararV1(onFoot ? undefined : instanceId, generation);
      if (!ownsWorld()) return;
      this.lastType = instanceId;
      this.lastColor = color;
      this.gameState.homeChunkX.set(admission.originChunk.x);
      this.gameState.homeChunkY.set(admission.originChunk.y);
      this.gameState.isGameOver.set(false);
      this.gameState.gameOverReason.set('');
      try {
        this.resetGame(this.scene, instanceId, color, false, false, Object.freeze({
          descriptor: admission.worldDescriptor, runId: admission.runId, epoch: epoch + 1,
        }));
      } finally {
        epoch = this.worldEpoch;
      }
      this.pilotSession = session;
      if (onFoot) this.comecarAPe();
      this.gameState.loadingStage.set('PREPARANDO A VIZINHANÇA INICIAL');
      const x = this.foot.actorX(), z = this.foot.actorZ();
      const cx = Math.round(x / CONFIG.CHUNK), cz = Math.round(z / CONFIG.CHUNK);
      const nearby = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => `${cx + dx},${cz + dz}`));
      const start = performance.now();
      while (!nearby.every(key => this.city.chunks.has(key))) {
        this.city.update(x, z);
        await loadingFrame();
        if (!ownsWorld()) return;
        if (performance.now() - start > 15000) throw new Error('A vizinhança inicial não ficou pronta.');
      }
      await this.revealReadyWorld(epoch, () => {
        if (!ownsWorld() || !this.runs.ativarV1(admission)) throw new Error('A sessão mudou durante a admissão.');
        if (onFoot) this.garage.activeVehicleId.set(null);
        else if (this.garage.activeVehicleId() !== instanceId) this.garage.setActiveVehicle(instanceId);
        this.gameState.isGameStarted.set(true);
      });
    } catch (error) {
      if (ownsWorld()) this.gameState.runAdmissionNotice.set(this.pilotAdmissionMessage(error));
    } finally {
      try {
        if (!this.gameState.isGameStarted() && epoch === this.worldEpoch) await this.returnToPilotMenu();
      } finally {
        this.pilotTransition = false;
      }
    }
  }

  private pilotAdmissionMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.error?.codigo === 'RUN_GERACAO_DESATUALIZADA') return 'Outra partida foi aberta. Selecione Iniciar para uma nova tentativa.';
      if (error.error?.codigo === 'RUN_ADMISSAO_DESATIVADA') return 'O servidor está com o piloto autenticado desativado.';
      return 'O servidor não confirmou a partida. Selecione Iniciar com o mesmo veículo para verificar a tentativa.';
    }
    if (error instanceof RunAdmissionError) return 'O servidor recusou a partida ou enviou um mundo incompatível.';
    return error instanceof Error ? error.message : 'Não foi possível confirmar a partida do piloto.';
  }

  private async returnToPilotMenu(): Promise<void> {
    this.gameState.isGameStarted.set(false);
    this.gameState.isGameOver.set(false);
    this.collectibles.picking.set(false);
    this.resetGame(this.scene);
    await this.revealReadyWorld();
  }

  private placePlayer(): void {
    const street = this.city.streetWorld;
    if (!street) {
      placeAtHome(this.player, this.gameState);
      return;
    }
    const respawn = this.city.pinStreetRespawn(this.gameState.streetRespawn());
    const at = respawn?.settled ? { x: respawn.spot.x, z: respawn.spot.z, angle: respawn.spot.yaw } : street.spawn;
    this.player.pos.set(at.x, at.z);
    this.player.angle = at.angle;
  }

  private async settleStreetRespawn(epoch: number): Promise<void> {
    const chunk = this.gameState.streetRespawn();
    const start = performance.now();
    for (let at = this.city.pinStreetRespawn(chunk); at && !at.settled; at = this.city.pinStreetRespawn(chunk)) {
      this.city.update(at.spot.x, at.spot.z);
      await loadingFrame();
      if (epoch !== this.worldEpoch || performance.now() - start > STREET_SPAWN_WAIT_MS) return;
    }
  }

  private async setStreetRespawn(): Promise<void> {
    const street = this.city.streetWorld;
    if (!street) return;
    if (!this.auth.autenticado()) return this.gameState.toast('ENTRE NA SUA CONTA PARA ESCOLHER ONDE RENASCER', '#ff8a3d');
    if (!this.onFoot && Math.abs(this.player.speed) > 2) return this.gameState.toast('PARE O CARRO PARA ESCOLHER ONDE RENASCER', '#ff8a3d');
    const x = this.foot.actorX(), z = this.foot.actorZ();
    const spot = street.services.find(s => Math.hypot(s.x - x, s.z - z) < SERVICE_ZONE_R);
    if (!spot || spot.type !== 'home' && !spot.chunk) return this.gameState.toast('VÁ ATÉ UMA OFICINA OU COFRE PARA RENASCER LÁ', '#ff8a3d');
    const chunk = spot.type === 'home' ? null : spot.chunk!;
    try {
      const { streetRespawn } = await firstValueFrom(this.api.setStreetRespawn(chunk));
      this.gameState.streetRespawn.set(streetRespawn);
      this.city.pinStreetRespawn(streetRespawn);
      this.gameState.toast(`RENASCIMENTO: ${{ home: 'CASA', repair: 'OFICINA', safe: 'COFRE' }[spot.type]}`, '#3dff9e');
    } catch {
      this.gameState.toast('O SERVIDOR NÃO SALVOU O PONTO DE RENASCIMENTO', '#ff2b2b');
    }
  }

  private async awaitStreetSpawn(epoch: number): Promise<void> {
    const source = this.city.streetWorld!.source;
    const x = this.foot.actorX(), z = this.foot.actorZ();
    const cx = Math.round(x / CONFIG.CHUNK), cz = Math.round(z / CONFIG.CHUNK);
    const around = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => `${cx + dx},${cz + dz}`));
    const start = performance.now();
    while (this.city.holdsAt(x, z) || !around.every(key => !source.cells.has(key) || this.city.chunks.has(key))) {
      this.city.update(x, z);
      await loadingFrame();
      if (epoch !== this.worldEpoch) return;
      if (performance.now() - start > STREET_SPAWN_WAIT_MS) throw new Error('A vizinhança inicial da cidade de ruas não ficou pronta.');
    }
    if (this.devTools) console.info(`Street spawn: ready in ${Math.round(performance.now() - start)} ms`);
  }

  private async enterGameplay(instanceId: string, color: number, onFoot: boolean): Promise<void> {
    const initialEpoch = this.worldEpoch;
    let revealEpoch: number | undefined;
    this.gameState.beginLoading('PREPARANDO SUA PARTIDA');
    this.stop();
    try {
      await loadingFrame();
      if (initialEpoch !== this.worldEpoch) return;
      this.lastType = instanceId;
      this.lastColor = color;
      if (onFoot) this.garage.activeVehicleId.set(null);
      else this.garage.setActiveVehicle(instanceId);
      if (this.city.streetWorld) await this.settleStreetRespawn(initialEpoch);
      if (initialEpoch !== this.worldEpoch) return;
      this.resetGame(this.scene, instanceId, color, false, false);
      if (onFoot) this.comecarAPe();
      this.gameState.isGameStarted.set(true);
      revealEpoch = this.worldEpoch;
      if (this.city.streetWorld) {
        await this.awaitStreetSpawn(revealEpoch);
        if (revealEpoch !== this.worldEpoch) return;
        await this.iniciarRunRua(instanceId);
      }
      await this.revealReadyWorld(revealEpoch);
      if (revealEpoch !== this.worldEpoch) return;
      if (onFoot) this.gameState.toast('GARAGEM VAZIA — ROUBE UM CARRO (E) E GUARDE-O EM CASA', '#ffd23f');
      this.iniciarRunServidor(instanceId);
    } catch (error) {
      if (revealEpoch !== undefined && revealEpoch !== this.worldEpoch) return;
      this.stop();
      this.gameState.failLoading(error);
    }
  }

  private comecarAPe() {
    this.foot.forceExitCar(true);
    this.despawnPlayerCar();
  }

  private iniciarRunServidor(vehicleId: string) {
    if (this.city.guestRun || this.authenticatedPilot || this.city.streetWorld) return;
    sync.abrirRun(this.depsSync(), vehicleId);
  }

  private async iniciarRunRua(vehicleId: string): Promise<void> {
    if (!this.auth.autenticado()) return;
    const storedId = this.garage.getStoredCar(vehicleId)?.id ?? null;
    if (this.city.streetWorld?.seed !== DEFAULT_STREET_SEED) {
      throw new Error('Use o mapa padrão da Organic City para jogar com sua conta.');
    }
    const epoch = this.worldEpoch;
    if (!await this.runs.iniciar(storedId, 'street')) {
      throw new Error('Não foi possível abrir a partida da Organic City no servidor.');
    }
    const runId = this.runs.idAtual;
    if (!runId || epoch !== this.worldEpoch) return;
    const clockStart = this.runs.streetClockStart;
    if (clockStart === undefined) throw new Error('Relógio da partida da Organic City indisponível.');
    this.streetAuthority.start(runId, clockStart);
    this.collisions.rebuildGrid();
  }

  private pendingPreview: { instanceId: string, color: number } | null = null;

  previewCar(instanceId: string, color: number) {
    this.lastType = instanceId;
    this.lastColor = color;
    this.gameState.isGameOver.set(false);

    if (!this.scene) {
      this.pendingPreview = {instanceId, color};
      return;
    }

    if (this.state === 'MENU' && this.player && this.player.role !== 'traffic') {
      this.swapPreviewCar(instanceId, color);
      return;
    }
    this.resetGame(this.scene, instanceId, color, true);
  }

  private swapPreviewCar(instanceId: string, color: number) {
    this.player.dispose(this.scene);
    const vehicleType = resolveStartVehicleType(this.garage, instanceId);
    const ownedInstanceId = this.garage.getStoredCar(instanceId) ? instanceId : undefined;
    this.player = createPlayerVehicle(this.garage, this.gameState, vehicleType, color, instanceId, ownedInstanceId);
    this.refreshPlayerBaseTop();
    this.vehicleFactory.createMesh(this.player, this.scene);
    this.placePlayer();
  }

  backToMenu() {
    if (this.authenticatedPilot && this.city.guestRun) {
      if (!this.pilotTransition) void this.backToPilotMenu();
      return;
    }
    const epoch = this.worldEpoch;
    this.collectibles.picking.set(false);
    this.collectibles.clearReward();
    this.gameState.isGameOver.set(false);
    this.gameState.gameOverReason.set('');
    this.gameState.isGameStarted.set(false);

    const street = this.city.streetWorld !== null;
    void sync.encerrarRunAtual(this.runs, this.heat).then(async () => {
      if (epoch !== this.worldEpoch) return;
      if (!street) await this.playerSync.hidratar();
      if (epoch !== this.worldEpoch) return;
      this.gameState.clearMessages();
      this.state = 'MENU';
      this.waves.inHideout = false;
      this.heat = 0;
      this.police.reset();
      this.resetGame(this.scene);
    });
  }

  private async backToPilotMenu(): Promise<void> {
    this.pilotTransition = true;
    const epoch = this.worldEpoch;
    const session = this.auth.sessaoAtual;
    const ownsWorld = () => epoch === this.worldEpoch && session === this.auth.sessaoAtual;
    this.gameState.beginLoading('ENCERRANDO A PARTIDA');
    this.gameState.isGameStarted.set(false);
    this.stop();
    try {
      await this.closePilotRun();
      if (ownsWorld()) await this.playerSync.hidratar(ownsWorld);
    } catch (error) {
      if (ownsWorld()) {
        this.gameState.runAdmissionNotice.set(this.pilotAdmissionMessage(error));
      }
    } finally {
      try {
        if (epoch === this.worldEpoch) await this.returnToPilotMenu();
      } finally {
        this.pilotTransition = false;
      }
    }
  }

  get currentVehicle(): Vehicle { return this.player; }

  public finishVehicleRegistration(vehicle: Vehicle, id: string): void {
    if (vehicle !== this.player) return;
    vehicle.instanceId = id;
    vehicle.streetId = undefined;
    this.lastType = id;
  }

  public async spawnActiveVehicle(instanceId: string): Promise<boolean> {
    const storedCar = this.garage.getStoredCar(instanceId);
    if (!this.onFoot || !storedCar) return false;
    if (this.city.streetWorld && this.auth.autenticado()
        && !await this.streetAuthority.withdraw(instanceId)) return false;
    if (!this.onFoot) return false;

    const vehicleType = storedCar.type;
    const color = this.lastColor || 0xff2e88;

    const newCar = createPlayerVehicle(this.garage, this.gameState, vehicleType, color, instanceId, instanceId);

    this.vehicleFactory.createMesh(newCar, this.scene);

    newCar.pos.set(this.foot.person.position.x, this.foot.person.position.z);
    newCar.angle = this.foot.person.rotation.y;
    newCar.vel.set(0, 0);
    newCar.speed = 0;

    if (this.player.instanceId === instanceId && !this.player.isStored) this.despawnPlayerCar();
    this.foot.completeJacking(newCar);
    this.iniciarRunServidor(instanceId);
    return true;
  }

  public getPlayerTheftReceipt() {
    return this.streetAuthority.garageReceipt(this.runs.idAtual, this.player);
  }

  public getPlayerInstanceId(): string | undefined {
    return this.player?.instanceId;
  }

  private toggleHitch(): void {
    const p = this.player;
    if (!p || this.onFoot || p.type !== 'semi' || Math.abs(p.speed) >= 0.5) return;
    if (p.trailer) {
      uncoupleTrailer(p);
      this.gameState.toast('CARRETA DESENGATADA', '#ffd23f');
      return;
    }
    let best: Vehicle | null = null;
    let bestD = Infinity;
    for (const c of this.traffic.list()) {
      if (!c.isTrailer || c.tractor || !c.alive || !canCouple(p, c)) continue;
      const d = (c.pos.x - p.pos.x) ** 2 + (c.pos.y - p.pos.y) ** 2;
      if (d < bestD) { bestD = d; best = c; }
    }
    if (!best) {
      this.gameState.toast('ENCOSTE A QUINTA RODA NO PINO-REI', '#ff8a3d');
      return;
    }
    coupleTrailer(p, best);
    this.gameState.toast('CARRETA ENGATADA', '#3dff9e');
  }

  private repaintPlayer(): void {
    workshopRepaint(this.garage, this.player);
  }

  public despawnPlayerCar() {
    if (!this.player) return;
    if (this.player.trailer) uncoupleTrailer(this.player);
    if (this.player.mesh) {
      this.player.dispose(this.scene);
    }
    this.player.isStored = true;
  }

  private resetGame(scene: THREE.Scene, instanceId: string = '', color: number = 0xff2e88, isDemo: boolean = true,
    newOrigin: boolean = true, admittedWorld?: NonNullable<ReturnType<typeof guestWorldForStart>>) {
    const search = this.document.defaultView?.location.search ?? '';
    const world = admittedWorld ?? guestWorldForStart(!isDemo && this.guestPilot && !this.auth.autenticado(),
      search, this.worldEpoch + 1);
    this.worldEpoch++;
    this.streetAuthority.stop();
    this.pilotSession = null;
    this.gameState.clearMessages();
    this.clock.clear();
    if (this.player) {
      if (this.player.role === 'traffic') {
        this.traffic.returnToPool(this.player);
      } else {
        this.player.dispose(scene);
      }
    }
    if (this.city.streetWorld) {
      this.gameState.homeChunkX.set(0);
      this.gameState.homeChunkY.set(0);
    } else if (newOrigin) rollSpawnOrigin(this.gameState, Math.random, this.devTools);
    this.audio.silencePursuit();
    this.city.reset(world);
    this.police.reset();

    this.graphics.resetFx();
    if (isDemo) this.graphics.resetCamera();

    const instanceOrEmpty = instanceId || '';
    const vehicleType = resolveStartVehicleType(this.garage, instanceOrEmpty);
    const ownedInstanceId = this.garage.getStoredCar(instanceOrEmpty) ? instanceOrEmpty : undefined;

    this.player = createPlayerVehicle(this.garage, this.gameState, vehicleType, color, instanceOrEmpty, ownedInstanceId);
    this.refreshPlayerBaseTop();
    this.vehicleFactory.createMesh(this.player, scene);
    this.placePlayer();

    this.traffic.reset();

    this.foot.prepareForRun(scene);

    this.wallet.cash = 0;
    this.wallet.banked = this.gameState.banked();
    this.gameState.cash.set(this.wallet.cash);
    this.waves.resetForNewRun();
    this.tolls.reset();
    this.driving.reset();
    this.collisions.hitCooldown = 0;
    this.sky.reset();
    this.elapsed = 0;
    this.clock.accum = 0;
    this.stealthMode = false;
    this.distance = 0;
    this.state = isDemo ? 'MENU' : 'PLAYING';
    this.economy.resetSession();
  }

  private readonly fmtDist = (m: number) => this.gameState.formatDistance(m);
  private readonly gpsMark = [{ pos: new THREE.Vector2() }];

  private updateGps(px: number, pz: number): void {
    const target = this.gameState.gpsTarget();
    if (target) {
      this.gpsMark[0].pos.set(target.x, target.z);
      const street = this.city.streetWorld;
      const arrived = street && target.accessYaw !== undefined
        ? streetServiceGpsArrived(street.lanes, target, px, pz)
        : Math.hypot(target.x - px, target.z - pz) < GPS_ARRIVE_M;
      if (arrived) {
        this.gameState.gpsTarget.set(null);
        this.gameState.toast(`GPS: ${GPS_LABELS[target.kind].toUpperCase()} À FRENTE`, '#ffc23d');
      }
    }
    this.graphics.updateGpsIndicator(this.gpsMark, target ? GPS_ICONS[target.kind] : '', px, this.player?.roadY ?? 0, pz,
      !!this.gameState.gpsTarget() && this.state === 'PLAYING', this.fmtDist);
  }

  private streetInputAllowed(): boolean {
    return this.state === 'PLAYING' && this.gameState.isGameStarted() && !this.clock.paused && !this.gameState.isGameOver()
      && !this.gameState.isShopOpen() && !this.gameState.isSettingsOpen() && !this.mission.isPhoneOpen() && !this.gameState.isMapOpen()
      && !this.garage.isCardexOpen() && !this.garage.isGarageAppOpen() && !this.garage.isGarageManagerModalOpen();
  }

  toggleCollectiblePicking(): void {
    if (!this.streetInputAllowed()) return;
    this.collectibles.picking.update(active => !active);
    this.graphics.setMouseLook(!this.collectibles.picking());
  }

  openAlbum(): void {
    if (!this.streetInputAllowed()) return;
    this.garage.openCardex();
    this.graphics.setMouseLook(false);
  }

  private handleMenuKeys(event: KeyboardEvent): boolean {
    if (this.challenges.screen() !== 'closed') {
      return !(this.challenges.screen() === 'drive' && this.challenges.mountain() && ['Digit1', 'Digit2', 'Digit3'].includes(event.code));
    }
    if (event.code === 'KeyY' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (!event.repeat && this.streetInputAllowed()) this.graphics.toggleDriveCamera();
      return true;
    }
    if (typeof FELONY_DEV_SERVE !== 'undefined' && FELONY_DEV_SERVE && event.code === 'KeyV') {
      if (!event.repeat && this.streetInputAllowed()) this.graphics.toggleCamera();
      return true;
    }
    if (this.garage.isGarageAppOpen()) return true;
    if (this.garage.isCardexOpen()) {
      if (event.code === 'KeyB' && !event.repeat) this.garage.closeCardex();
      return true;
    }
    if (event.code !== 'KeyB' && event.code !== 'KeyF') return false;
    if (!event.repeat) {
      if (event.code === 'KeyF') this.toggleCollectiblePicking();
      else this.openAlbum();
    }
    return true;
  }

  async collectFromScene(position: THREE.Vector2): Promise<void> {
    if (this.mustLeavePilotWorld() || !this.streetInputAllowed() || this.foot.enteringVehicle || !this.collectibles.picking()) return;
    const camera = this.graphics.activeCamera;
    const raycaster = new THREE.Raycaster();
    raycaster.layers.mask = camera.layers.mask;
    raycaster.setFromCamera(position, camera);
    const runId = this.runs.idAtual;
    const chunks = this.city.chunks;
    const artwork = pickCityArtwork(raycaster, () => chunks.values(), this.graphics.mat[CINEMA_POSTERS], this.graphics.mat[MURAL_ART]);
    if (artwork) raycaster.far = artwork.distance;
    const occluders = Array.from(chunks.values(), chunk => chunk.spawnOccluders ?? []);
    const vehicle = pickTrafficVehicle(raycaster, [this.player, ...this.traffic.list(), ...this.police.list()], occluders, renderOrigin);
    const brand = vehicle && truckStickerBrand(vehicle.type, vehicle.geoOpt.liveryId ?? -1);
    let item: CollectibleItem | null | undefined = vehicle ? (brand ? { kind: 'sticker', id: brand.id } : null) : artwork?.item;
    if (!item || this.collectibles.collection()[item.kind].has(item.id)) return;
    let receipt: StreetEventReceipt | null = null;
    if (this.city.streetWorld && this.collectibles.signedIn()) {
      if (this.audio.soundEnabled()) {
        this.audio.init();
        this.audio.resume();
      }
      const origin = raycaster.ray.origin.clone();
      origin.x += renderOrigin.x;
      origin.z += renderOrigin.z;
      const picked = await this.streetAuthority.collect(origin, raycaster.ray.direction, item.kind === 'sticker');
      if (runId !== this.runs.idAtual) return;
      if (!picked) {
        this.gameState.toast('Coleta indisponível. Mire no item e tente de novo.', '#ffd369');
        return;
      }
      item = picked.collected;
      receipt = picked.receipt;
    }
    if (!item) return;
    const result = await this.collectibles.collect(item, receipt);
    if (!this.gameState.isGameStarted()) return;
    if (result === 'sign-in') {
      this.gameState.toast('Entre na sua conta para salvar colecionáveis.', '#ffd369');
    } else if (result === 'error') {
      this.gameState.toast('Coleta ainda não salva. Tente de novo.', '#ffd369');
    } else if (result === 'new') {
      const complete = this.collectibles.celebrate(item, (position.x + 1) * 50, (1 - position.y) * 50);
      this.audio.playStickerReward(complete);
    }
  }

  private loop(now: number) {
    if (!this.running) return;
    perfFrameStart();
    let dt = (now - this.clock.lastNow) / 1000;
    this.clock.lastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.25);
    if (this.challenges.screen() !== 'closed') {
      if (!this.hiddenChallengeVehicles) {
        this.hiddenChallengeVehicles = [this.player, ...this.traffic.list(), ...this.police.list()]
          .map(v => v.mesh).filter(mesh => mesh?.visible);
        for (const mesh of this.hiddenChallengeVehicles) mesh.visible = false;
      }
      this.challenges.frame(dt);
      perfFrameEnd(this.graphics.renderInfo);
      return;
    }
    if (this.hiddenChallengeVehicles) {
      for (const mesh of this.hiddenChallengeVehicles) mesh.visible = true;
      this.hiddenChallengeVehicles = null;
      this.graphics.updateCamera(1, this.player.pos.x, this.player.pos.y, 0, 0, false, this.player.angle);
    }
    if (this.devTools) this.roadRage.tickRoadRage(dt);   // atalho de calibragem (só em `ng serve`)

    try {
      if (this.mustLeavePilotWorld()) this.leaveGuestWorld();
      if ((this.state === 'PLAYING' || this.state === 'MENU') && !this.clock.paused) this.playFrame(dt);

      if (this.state === 'PLAYING' && this.runs.idAtual) this.streetAuthority.update();
      const streetInput = this.streetInputAllowed();
      const pickingCollectibles = this.collectibles.picking();
      this.graphics.setMouseLook(streetInput && !pickingCollectibles);
      if (streetInput && pickingCollectibles) {
        const collected = this.collectibles.collection();
        this.stickerHighlights.update(this.scene, this.traffic.list(), this.player, collected.sticker);
        this.stickerHighlights.updateArtwork(this.scene, this.city.chunks.values(), this.graphics.mat[CINEMA_POSTERS], this.graphics.mat[MURAL_ART], collected);
      } else {
        this.stickerHighlights.hide();
      }
      this.foot.tickAbandoned(dt);
      this.hud.tickMinimap(dt);

      this.quality.track(dt, this.elapsed);
      const _pg = perfBegin();
      this.foot.updateJackingBar();
      this.graphics.render(dt);
      perfEnd('gfx.render', _pg);
    } catch (e) {
      console.error('[GameLoop] exceção no frame — frame pulado, jogo continua:', e);
    } finally {
      this.interp.restore();
    }

    perfFrameEnd(this.graphics.renderInfo);
  }

  private nearestCop(px: number, pz: number): Vehicle | null {
    let best: Vehicle | null = null;
    let bestD = NEAREST_COP_RANGE * NEAREST_COP_RANGE;
    for (const c of this.police.list()) {
      if (!c.alive) continue;
      const d = (c.pos.x - px) ** 2 + (c.pos.y - pz) ** 2;
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  private leaveGuestWorld(): void {
    if (this.pilotSession !== null) {
      this.gameState.runAdmissionNotice.set(this.pilotSession === this.auth.sessaoAtual
        ? 'Esta partida não está mais ativa no servidor.'
        : null);
    }
    this.collectibles.picking.set(false);
    this.gameState.isGameStarted.set(false);
    this.resetGame(this.scene);
  }

  private playFrame(dt: number) {
    if (this.mustLeavePilotWorld()) {
      this.leaveGuestWorld();
      return;
    }
    this.wallet.cash = this.gameState.cash();
    this.wallet.banked = this.gameState.banked();

    this.driving.readInput(dt);

    if (!this.city.streetWorld) this.telemetry.tick(dt, (r) => this.aplicarTickServidor(r));
    this.runFixedSteps(dt);
    if (!this.gameState.isShopOpen()) this.interp.apply(this.clock.accum / CONFIG.FIXED_DT);

    this.sky.update(dt);
    this.graphics.updateFx(dt);

    const px = this.foot.actorX();
    const pz = this.foot.actorZ();
    const py = this.onFoot ? this.foot.footY : this.player.roadY;
    const angle = this.onFoot ? this.foot.person.rotation.y : this.player.angle;

    this.city.updateLights(px, pz);
    this.graphics.setPursuitFraming(this.heat / POLICE_CONFIG.HEAT_MAX, this.onFoot ? null : this.nearestCop(px, pz)?.pos ?? null);
    const shown = this.onFoot ? null : this.player.mesh;
    this.graphics.updateCamera(dt, px + this.interp.lagX(shown), pz + this.interp.lagZ(shown),
      this.onFoot ? 0 : this.player.vel.x,
      this.onFoot ? 0 : this.player.vel.y,
      this.onFoot,
      angle,
      py);
    this.traffic.updateVisualLod(px, py, pz);
    this.graphics.updatePlayerMarker(dt, !this.onFoot && !!this.player,
      px, (this.player?.roadY ?? 0) + (this.player?.spec.hgt ?? 0), pz);
    this.copMarks.length = 0;
    for (const cop of this.police.list()) {
      if (cop.mesh?.visible) updateTrafficLod(cop, (px - cop.pos.x) ** 2 + (py - cop.roadY) ** 2 + (pz - cop.pos.y) ** 2);
      if (cop.alive && !cop.isBlock) this.copMarks.push(cop);
    }
    this.graphics.updateCopIndicators(this.copMarks, px, this.player?.roadY ?? 0, pz, !this.onFoot && this.state === 'PLAYING' && this.heat < 1, this.fmtDist);
    this.graphics.updateThreatIndicators(this.police.headOn(), px, this.player?.roadY ?? 0, pz, !this.onFoot && this.state === 'PLAYING' && this.heat >= 1, this.fmtDist);
    this.updateGps(px, pz);
    if (this.devTools) this.drawSightLines(px, pz);

    if (this.waves.hintTimer > 0) this.waves.hintTimer -= dt;
    this.gameState.tickMessages(dt);

    this.graphics.updatePopupOverlays(
      dt,
      this.onFoot ? 0 : this.player?.vel.x ?? 0,
      this.onFoot ? 0 : this.player?.vel.y ?? 0
    );
    this.graphics.updateBustMeter(px, (this.player?.roadY ?? 0), pz,
      !this.onFoot && this.state === 'PLAYING' && this.heat >= 1, this.gameState.busted(), this.gameState.evasionProgress());

    this.driving.tickFire(dt);
    this.hud.updateAudio(dt, px, pz);
    this.hud.tick(dt, px, pz);
  }

  private mustLeavePilotWorld(): boolean {
    if (!this.city.guestRun) return false;
    if (this.pilotSession === null) return this.auth.autenticado();
    return this.pilotSession !== this.auth.sessaoAtual ||
      (!this.pilotTransition && this.state === 'PLAYING' && this.runs.idAtual !== this.city.guestRun.runId);
  }

  private runFixedSteps(dt: number) {
    this.clock.accum += dt;
    if (this.gameState.isShopOpen()) {
      this.clock.accum = 0;
      return;
    }
    let steps = 0;
    this.cityStreamed = false;
    while (this.clock.accum >= CONFIG.FIXED_DT && steps < CONFIG.MAX_SUBSTEPS) {
      this.interp.capture(this.interpolated());
      this.fixedUpdate(CONFIG.FIXED_DT);
      this.clock.accum -= CONFIG.FIXED_DT;
      steps++;
    }
    if (steps >= CONFIG.MAX_SUBSTEPS) {
      this.clock.accum = this.clock.accum % CONFIG.FIXED_DT;
    }
  }

  private *interpolated(): Generator<THREE.Object3D | null | undefined> {
    yield this.player?.mesh;
    yield this.player?.trailer?.mesh;
    for (const v of this.traffic.list()) yield v.mesh;
    for (const v of this.police.list()) yield v.mesh;
  }

  private scene!: THREE.Scene;
  private running = false;
  private cityStreamed = false;

  private fixedUpdate(dt: number) {
    this.elapsed += dt;
    const signals = this.city.streetWorld?.signals;
    if (signals) {
      signals.advance(this.elapsed);
      if (!this.onFoot) {
        const player = this.player;
        signals.captureFront(player.pos.x, player.pos.y, player.angle, player.halfLen);
      }
    }
    this.graphics.fxY = this.onFoot ? this.foot.footY : this.player.roadY;

    const held = this.city.holdsAt(this.foot.actorX(), this.foot.actorZ());
    if (this.onFoot) {
      if (!held && !this.foot.step(dt)) return;
    } else if (held) {
      this.player.speed = 0;
      this.player.vel.set(0, 0);
    } else {
      this.driving.step(dt);
    }

    if (!this.onFoot && this.player.type === 'semi' && !this.player.trailer && this.player.speed < 0) {
      for (const c of this.traffic.list()) if (c.isTrailer && !c.tractor) stopAtHitchLimit(this.player, c);
    }
    followTrailer(this.player);
    this.player.syncMesh(this.vehicleFactory.lampMatTail, this.vehicleFactory.lampMatBrake, dt);
    this.driving.syncNitro();
    updateNeon(this.player, dt);
    updateHydraulics(this.player, this.bindings.keys, !this.onFoot && this.state === 'PLAYING', dt);
    this.player.trailer?.syncMesh(this.vehicleFactory.lampMatTail, this.vehicleFactory.lampMatBrake, dt);
    this.player.drawEffects(this.graphics);

    const px = this.foot.actorX();
    const pz = this.foot.actorZ();

    this.collisions.rebuildGrid();

    this.foot.syncFootVehicle();

    const ctx = this.aiContext.build(px, pz, this.heat, this.sky.gameTime, this.playerBaseTop);

    // chunk build budget is per rendered frame; per step it multiplies on slow frames
    if (!this.cityStreamed) {
      this.cityStreamed = true;
      const _pc = perfBegin();
      this.city.update(px, pz);
      perfEnd('city.update', _pc);
    }

    const _pp = perfBegin();
    ctx.frameTime = this.clock.lastNow;
    this.police.update(dt, ctx);
    perfEnd('police.update', _pp);
    const _pt = perfBegin();
    this.traffic.update(dt, ctx);
    perfEnd('traffic.update', _pt);

    this.collisions.rebuildGrid();

    this.waves.checkRedLight(px, pz);
    this.tolls.update(dt, px, pz);

    this.collisions.buildAllVehicles();
    this.collisions.collideVehicles(dt);
    this.collisions.separateVehicles();

    this.economy.updateWrongWay(dt, px, pz);

    this.economy.updateDrift(dt, px, pz);

    this.updateWantedSystems(dt, px, pz);

    if (this.state !== 'PLAYING') return;

    if (!this.onFoot && this.player.hp <= 0) {
      this.graphics.explosion(this.player.pos.x, this.player.pos.y, 0xff2b2b, 30);
      this.gameOver('LATARIA DESTRUÍDA');
      return;
    }
  }

  private updateWantedSystems(dt: number, px: number, pz: number): void {
    const highSpeedFedWave = this.economy.updateHighSpeed(dt, px, pz);

    const seen = this.waves.updateEvasion(dt, px, pz, highSpeedFedWave);
    const sv = this.waves.updateHideout(px, pz, seen);

    this.waves.updateCooling(dt, seen);

    this.zones.apply(sv, dt, px, pz);
    this.zones.passiveRepair(dt, seen);

    this.waves.updateBusted(dt, px, pz);
  }

  private gameOver(reason: string) {
    if (this.state !== 'PLAYING') return;
    this.state = 'BUSTED';
    this.audio.silencePursuit();
    this.gameOverFlow.run(reason);
  }

  private aplicarTickServidor(r: ApiRunTickResponse): void {
    sync.aplicarTick(this.depsSync(), r);
  }

  // Reconcilia o saldo local com a verdade do servidor, preservando os eventos ainda não confirmados (fila/em voo)
  // para o HUD não "piscar".
  private reconciliarCarteira(w: { cash: number; banked: number }): void {
    sync.reconciliarCarteira(this.depsSync(), w);
  }

  private refreshPlayerBaseTop(): void {
    this.playerBaseTop = realTopSpeed(this.player.spec);
  }
}
