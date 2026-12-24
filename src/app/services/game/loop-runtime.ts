import { syncBodyKit } from '../vehicles/stylized/body-kits/live';
import { prepareDestination, type Destination } from './test-drive';
import { HomeVisit } from '../interiors/home-visit';
import { BusDriver } from './bus-driver';
import { RideOffer, type RideWanted } from './ride-offer';
import { effect, signal, inject, isDevMode } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { environment } from '../../../environments/environment';
import * as THREE from 'three';
import { ChallengeService } from '../challenges/challenge.service';
import { CircuitService } from '../challenges/circuit/circuit.service';
import { GraphicsService } from '../graphics.service';
import { Carteira, novaCarteira } from './wallet';
import * as sync from './server-sync';
import { RoadRage } from './road-rage';
import { WaveHeat } from './wave-heat';
import { Economy } from './economy';
import { LoopHost } from './loop-host';
import { VehicleCollisions } from './vehicle-collisions';
import { OnFoot } from './on-foot';
import { ServiceZones } from './zones';
import { LoopClock } from './loop-clock';
import { AutoQuality, QUALITY_LEVELS } from './auto-quality';
import { SkyClock } from './sky-clock';
import { PlayerDriving, DriveInput } from './player-driving';
import { ridePlaceRoad, setPlaceRoad } from './place-support';
import { GameOverFlow } from './game-over';
import { HudPublisher } from './hud-publisher';
import { KeyBindings } from './key-bindings';
import { entryMessage } from './street-entry';
import { StreetWorldAuthority } from './street-world-authority';
import { TollGate } from './toll-gate';
import { CollectiblesService } from '../collectibles.service';
import { StickerTargetHighlights } from '../graphics/sticker-target-highlights';
import { RunTelemetry } from './run-telemetry';
import { AiContextBuilder } from './ai-context';
import { workshopRepaint } from './player-spawn';
import { VehicleFactoryService } from '../vehicle-factory.service';
import { CityService } from '../city.service';
import { sp070DevSpot, type Sp070DevSpotKind } from '../places/sp070/sp070-dev-spots';
import { TrafficService } from '../traffic.service';
import { PoliceService } from '../police.service';
import { GameStateService } from '../game-state.service';
import { AudioService } from '../audio.service';
import { GarageService } from '../garage.service';
import { MissionService } from '../mission.service';
import { AuthService } from '../auth.service';
import { RunService } from '../run.service';
import { PlayerSyncService } from '../player-sync.service';
import { PlayerApiService } from '../api/player-api.service';
import { Vehicle, realTopSpeed } from '../../models/vehicle';
import { QualityLevel, VehicleType } from '../../models/types';
import { ApiRunTickResponse } from '../api/api.types';
import { alignTrailer, canCouple, coupleTrailer, uncoupleTrailer } from '../traffic/trailer';

declare const FELONY_DEV_SERVE: boolean;

export abstract class LoopRuntime {
  abstract restart(closeLegacyRun?: boolean): Promise<void>;
  abstract backToMenu(): void;
  protected abstract setStreetRespawn(): Promise<void>;

  public readonly playerSync = inject(PlayerSyncService);
  protected state = 'MENU';
  protected worldEpoch = 0;

  protected player!: Vehicle;

  protected wallet: Carteira = novaCarteira();

  private publicarCarteira(): void {
    // `set` com valor igual não notifica o HUD (Object.is), então publicar os dois é barato.
    this.gameState.cash.set(this.wallet.cash);
    this.gameState.banked.set(this.wallet.banked);
  }

  protected depsSync(): sync.DepsSync {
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
  protected playerBaseTop = 0;
  protected stealthMode = false;

  protected distance = 0;

  protected elapsed = 0;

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

  /** `roadY` picks the deck on layered roads; without it the car lands on the lowest street. */
  devTeleport(x: number, z: number, angle?: number, roadY?: number): boolean {
    return this.devTools && LoopRuntime.moveTo.call(this, x, z, angle, roadY);
  }

  readonly teleporting = signal(false);

  async teleportTest(id: Destination): Promise<boolean> {
    if (!this.testDrive() || this.onFoot || this.teleporting()) return false;
    const epoch = this.worldEpoch;
    this.teleporting.set(true);
    try {
      const at = await prepareDestination(this.city, id);
      if (epoch !== this.worldEpoch || !at || !LoopRuntime.moveTo.call(this, at.x, at.z, at.angle)) return false;
      this.city.update(at.x, at.z);
      if (this.clock.paused && !this.document.hidden) this.clock.resume();
      return true;
    } catch {
      return false;
    } finally {
      if (epoch === this.worldEpoch) this.teleporting.set(false);
    }
  }

  private static moveTo(this: LoopRuntime, x: number, z: number, angle?: number, roadY?: number): boolean {
    if (!this.player || this.onFoot) return false;
    const road = this.city.roadAt(x,z);
    const placeRoad = road?.covers(x, z) ? road : null;
    if (!placeRoad && !this.city.isOpenLand(x, z)) return false;
    this.player.pos.set(x, z);
    if (angle !== undefined) this.player.angle = angle;
    this.player.speed = 0;
    this.player.vel.set(0, 0);
    this.player.clearSupport();
    this.city.tyres?.street.forget(this.player);
    if (roadY !== undefined) this.player.roadY = roadY;
    // Physics runs before the next city streaming update.
    setPlaceRoad(this.city);
    ridePlaceRoad(this.player);
    alignTrailer(this.player);
    this.traffic.reset(this.player.trailer);
    // dt 60, not 1: with dt 1 about 2% of a 50 km jump stays in the camera focus.
    this.graphics.updateCamera(60, x, z, 0, 0, false, this.player.angle, this.player.roadY, placeRoad ? this.player.roadY : 0);
    return true;
  }

  async devTeleportSp070(kind: Sp070DevSpotKind): Promise<boolean> {
    if (!this.devTools) return false;
    const road = await this.city.placeRoadReady(kind);
    if (!road) return false;
    const spot = sp070DevSpot(road, kind);
    return this.devTeleport(spot.x, spot.z, spot.angle);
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

  protected readonly challenges = inject(ChallengeService);
  protected readonly circuit = inject(CircuitService);
  protected readonly graphics = inject(GraphicsService);
  protected readonly vehicleFactory = inject(VehicleFactoryService);
  protected readonly city = inject(CityService);
  protected readonly traffic = inject(TrafficService);
  readonly collectibles = inject(CollectiblesService);
  protected readonly canPickSticker = (vehicle: Vehicle) => this.streetAuthority.canPickSticker(vehicle, this.player);
  protected readonly stickerHighlights = new StickerTargetHighlights();
  protected readonly police = inject(PoliceService);

  protected readonly gameState = inject(GameStateService);
  protected readonly audio = inject(AudioService);
  protected readonly garage = inject(GarageService);
  protected readonly mission = inject(MissionService);
  protected readonly auth = inject(AuthService);
  readonly testDrive = this.auth.testDrive;
  protected readonly api = inject(PlayerApiService);
  protected readonly runs = inject(RunService);
  protected readonly streetAuthority = new StreetWorldAuthority(this.api, () => ({
    onFoot: this.onFoot,
    position: { x: this.foot.actorX(), y: this.onFoot ? this.foot.footY : this.player.roadY, z: this.foot.actorZ() },
  }), () => this.traffic.observations(),
  result => sync.aplicarFronteira(this.depsSync(), result), {
    take: () => this.runs.retirarLoteDeRua(),
    settle: batch => this.runs.confirmarLoteDeRua(batch),
    pending: () => this.runs.temEventosDeRua,
    apply: wallet => this.reconciliarCarteira(wallet),
  });

  readonly busDriver = new BusDriver(this.gameState, this.streetAuthority);
  readonly rideOffer = new RideOffer(this.gameState, this.streetAuthority, () => this.rideWanted(),
    (x, z, radius) => this.city.town?.passengers?.near(x, z, radius) ?? null);
  protected document = inject(DOCUMENT);

  private readonly host: LoopHost;
  /** Heat, onda, fuga e prisão — `game/wave-heat.ts`. */
  protected readonly waves: WaveHeat;
  /** Pedágios da SP-070 — `game/toll-gate.ts`. */
  protected readonly tolls: TollGate;
  /** Pagamentos de direção perigosa e depósito — `game/economy.ts`. */
  protected readonly economy: Economy;
  /** Grade espacial e colisão entre veículos — `game/vehicle-collisions.ts`. */
  protected readonly collisions: VehicleCollisions;
  readonly homeVisit = new HomeVisit();
  protected atHomeDoor(): boolean {
    if (!this.city.town || !this.onFoot || !this.streetInputAllowed() || this.foot.enteringVehicle) {
      this.homeVisit.reset();
      return false;
    }
    return this.homeVisit.approach(this.foot.actorX(),this.foot.footY,this.foot.actorZ(),this.graphics);
  }

  /** O jogador a pé — `game/on-foot.ts`. */
  protected readonly foot: OnFoot;
  /** Casa, cofre e oficina — `game/zones.ts`. */
  protected readonly zones: ServiceZones;
  protected readonly clock: LoopClock;
  protected readonly quality: AutoQuality;
  protected readonly sky: SkyClock;
  protected readonly driving: PlayerDriving;
  private readonly gameOverFlow: GameOverFlow;
  protected readonly hud: HudPublisher;
  protected readonly aiContext: AiContextBuilder;
  protected readonly telemetry: RunTelemetry;
  protected readonly bindings: KeyBindings;
  /** Ponte: o estado a pé mora em `foot`; o harness de `tools/perf` lê `window.__nh.onFoot`. */
  protected get onFoot(): boolean { return this.foot.onFoot; }
  protected set onFoot(v: boolean) { this.foot.onFoot = v; }
  /** Ponte: o heat mora em `waves`; o harness de `tools/perf` escreve `window.__nh.heat`. */
  protected get heat(): number { return this.waves.heat; }
  protected set heat(v: number) { this.waves.heat = v; }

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
    this.economy = new Economy(this.host, this.wallet, this.waves, this.gameState, this.graphics, this.city, this.police,
      this.runs, this.auth, this.api, this.streetAuthority);
    this.collisions = new VehicleCollisions(this.host, this.wallet, this.waves, this.gameState, this.graphics, this.audio, this.police,
      this.traffic, this.runs, () => this.driving.input);
    this.foot = new OnFoot(this.host, this.waves, this.collisions, this.gameState, this.graphics, this.audio, this.city, this.traffic,
      this.police, this.garage, (vehicle) => {
        if (!this.city.streetWorld || !this.auth.autenticado()) return true;
        return this.streetAuthority.enter(vehicle, code => {
          if (this.state === 'PLAYING') this.gameState.toast(entryMessage(code), '#ffd369');
        });
      }, vehicle => {
        if (this.city.streetWorld && this.auth.autenticado() && !vehicle.temporaryPolice && vehicle.role !== 'police') this.streetAuthority.observeEntry(vehicle);
      });
    this.telemetry = new RunTelemetry(this.host, this.foot, this.mission, this.runs);
    this.zones = new ServiceZones(this.host, this.wallet, this.economy, this.waves, this.graphics, this.audio, () => this.repaintPlayer());
    this.clock = new LoopClock(this.gameState);
    this.quality = new AutoQuality(this.gameState, this.graphics);
    this.sky = new SkyClock(this.host, this.foot, this.city, this.graphics, this.vehicleFactory);
    this.driving = new PlayerDriving(this.host, this.waves, this.gameState, this.graphics, this.audio, this.city);
    this.runs.finalStreetTrail = runId => this.streetAuthority.finalTrail(runId);
    this.runs.onFinalFrontier = result => sync.aplicarFronteira(this.depsSync(), result);
    this.gameOverFlow = new GameOverFlow(this.host, this.wallet, this.waves, this.foot, this.gameState, this.graphics, this.audio,
      this.auth, this.runs, () => this.worldEpoch);
    this.hud = new HudPublisher(this.host, this.wallet, this.waves, this.foot, this.driving, this.sky, this.gameState, this.graphics,
      this.audio, this.city, this.police);
    this.aiContext = new AiContextBuilder(this.host, this.foot, this.collisions, this.gameState, this.traffic, this.police);
    this.bindings = new KeyBindings(this.document, this.host, this.clock, this.quality, this.roadRage, this.foot, this.waves,
      this.gameState, this.graphics, this.audio, this.mission,
      {
        restart: () => this.testDrive() ? this.backToMenu() : void this.restart(true),
        backToMenu: () => this.backToMenu(),
        toggleHitch: () => this.toggleHitch(),
        honk: () => this.rideOffer.honk(),
        setRespawn: () => { void this.setStreetRespawn(); },
        handleMenuKeys: event => this.handleMenuKeys(event),
      });
    effect(() => {
      this.garage.progression(); // Reage a upgrade de PF…
      const player = this.player;
      if (!player || player.temporaryPolice) return;
      // …e a peça equipada (getModifiedVehicleSpec lê o signal de peças).
      // O spec agora é POR INSTÂNCIA: procurar pelo TIPO aplicaria as peças do
      // carro da garagem num carro roubado do mesmo modelo.
      const instancia = typeof player.instanceId === 'string' ? player.instanceId : '';
      const carro = instancia ? this.garage.getStoredCar(instancia) : null;
      if (carro && carro.type === player.type) {
        syncBodyKit(player, carro);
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

  private rideWanted(): RideWanted {
    if (this.waves.heat <= 0) return 'calm';
    if (this.police.seesPlayer() || this.police.hasContact()) return 'hot';
    this.waves.completeEvasion('ride');
    return 'clear';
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

  protected streetInputAllowed(): boolean {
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
    if (this.homeVisit.inside()) {
      if (event.code === 'KeyE' && !event.repeat && this.streetInputAllowed()) this.homeVisit.interact();
      return !['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Escape','KeyP'].includes(event.code);
    }
    if (event.code === 'KeyE') {
      if (event.repeat) return true;
      if (this.atHomeDoor()) {
        if (this.heat > 0) this.gameState.toast('PERCA A POLÍCIA ANTES DE ENTRAR EM CASA', '#ff8a3d');
        else {
          this.foot.footVel.set(0,0);
          this.homeVisit.interact();
        }
        return true;
      }
    }
    if (this.teleporting() && event.code !== 'Escape' && event.code !== 'KeyR') return true;
    const challenge = this.challenges.screen() !== 'closed' ? this.challenges : this.circuit.screen() !== 'closed' ? this.circuit : null;
    const cameraKey = /^Digit[1-5]$/.test(event.code);
    if (challenge) return challenge.screen() !== 'drive' || !cameraKey;
    if (cameraKey && this.state !== 'PLAYING') return true;
    if (event.code === 'KeyJ' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (!event.repeat && this.streetInputAllowed() && !this.onFoot && this.player.type === 'bus') {
        if (this.runs.idAtual) this.busDriver.toggle();
        else this.gameState.toast('ENTRE NA SUA CONTA PARA TRABALHAR NA LINHA');
      }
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

  protected mustLeaveGuestWorld(): boolean {
    return this.city.guestRun !== null && this.auth.autenticado();
  }

  get telemetryPromptOpen(): boolean {
    return this.clock.telemetryPrompt();
  }

  protected finishDevPursuit(): void {
    if (this.devTools && this.police.stopTelemetry()) this.clock.showTelemetry();
  }

  closeTelemetryPrompt(): void {
    if (!this.telemetryPromptOpen) return;
    this.clock.clear();
    this.clock.resync();
  }

  protected gameOver(reason: string) {
    if (this.state !== 'PLAYING') return;
    this.state = 'BUSTED';
    this.finishDevPursuit();
    this.audio.silencePursuit();
    this.gameOverFlow.run(reason);
  }

  protected aplicarTickServidor(r: ApiRunTickResponse): void {
    sync.aplicarTick(this.depsSync(), r);
  }

  // Reconcilia o saldo local com a verdade do servidor, preservando os eventos ainda não confirmados (fila/em voo)
  // para o HUD não "piscar".
  private reconciliarCarteira(w: { cash: number; banked: number }): void {
    sync.reconciliarCarteira(this.depsSync(), w);
  }

  protected refreshPlayerBaseTop(): void {
    this.playerBaseTop = realTopSpeed(this.player.spec);
  }
}
