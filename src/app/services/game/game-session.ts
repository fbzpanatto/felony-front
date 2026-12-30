import { inject } from '@angular/core';
import { ControlsService } from './controls.service';
import { mountBodyKit } from '../vehicles/stylized/body-kits/live';
import * as THREE from 'three';
import * as sync from './server-sync';
import { ridePlaceRoad, setPlaceRoad } from './place-support';
import { streetMapLayer } from './street-map';
import { createPlayerVehicle, placeAtHome, resolveStartVehicleType, rollSpawnOrigin } from './player-spawn';
import { DEFAULT_STREET_SEED } from '../city/world-seed';
import { camposRespawn } from '../places/campos-town/town-services';
import { firstValueFrom } from 'rxjs';
import { streetServiceAt } from '../city/street-services';
import { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import { loadingFrame } from './loading-frame';
import { uncoupleTrailer } from '../traffic/trailer';
import type { PoliceMode } from '../police/street/police-recorder';
import { LoopRuntime } from './loop-runtime';
import { Pedestrians } from '../pedestrians/pedestrians';
import { TrafficHeadlights } from '../vehicles/traffic-headlights';

const STREET_SPAWN_WAIT_MS = 60000;

export abstract class GameSession extends LoopRuntime {
  protected readonly controls = inject(ControlsService);
  protected readonly pedestrians = new Pedestrians();
  protected readonly trafficHeadlights = new TrafficHeadlights();

  protected updatePedestrians(dt: number, initial = false): void {
    const x = this.foot.actorX(), z = this.foot.actorZ();
    const paths = this.city.town?.sidewalksAt(x, z) ?? this.city.streetWorld?.sidewalks;
    this.pedestrians.update(paths, this.graphics.activeCamera, x, z, dt, initial);
  }
  private beforeTest?: { traffic: boolean, police: boolean };
  private lastType = 'sedan';
  private lastColor = 0xff2e88;
  protected scene!: THREE.Scene;
  protected running = false;

  protected abstract loop(now: number): void;
  protected abstract playFrame(dt: number): void;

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

    this.trafficHeadlights.prepare(scene, this.graphics.tex['beam']);
    const sceneReady = this.pedestrians.prepare(scene).then(() => this.graphics.precompile(scene, camera));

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
    await sceneReady;
    await this.revealReadyWorld();
  }

  /** Renderiza o mundo antes de liberar menu/HUD. Falhas aqui chegam ao loading. */
  private async revealReadyWorld(epoch = this.worldEpoch): Promise<void> {
    this.gameState.loadingStage.set('PREPARANDO O PRIMEIRO QUADRO');
    await loadingFrame();
    if (epoch !== this.worldEpoch) return;
    const street = this.city.streetWorld;
    if (street) {
      if (!street.tiles) streetMapLayer(street, this.document);
    }
    this.playFrame(0);
    const draw = () => this.graphics.render(0, this.onFoot ? null : this.player, this.traffic.list(), this.police.list(),
      undefined, this.onFoot ? this.player : undefined);
    if (street) {
      // Only a drawn frame tells how far this camera sees.
      draw();
      this.traffic.initialSpawn(this.player, this.sky.gameTime);
      this.playFrame(0);
    }
    if (this.state === 'PLAYING') this.updatePedestrians(0, true);
    else this.pedestrians.reset();
    if (street && this.state === 'PLAYING') {
      const stillLoading = () => epoch === this.worldEpoch;
      await this.graphics.prewarmTrafficTextures([...this.traffic.list(), ...this.police.list()], stillLoading);
      if (!stillLoading()) return;
    }
    this.vehicleFactory.damagePrewarm.render(this.scene, draw);
    const renderEpoch = this.worldEpoch;
    await loadingFrame();
    if (renderEpoch !== this.worldEpoch) return;
    this.clock.lastNow = performance.now();
    this.running = true;
    this.graphics.setAnimationLoop((now) => this.loop(now));
    this.gameState.loadingStage.set('PRONTO PARA JOGAR');
    this.gameState.loadingProgress.set(1);
    this.gameState.loadingDone.set(true);
  }

  stop() {
    this.audio.silencePursuit();
    if (this.running) this.graphics.setMouseLook(false);
    this.running = false;
    this.stickerHighlights.hide();
    this.graphics.setAnimationLoop(null);
  }

  devInitialWanted = 0;
  devPoliceMode: PoliceMode = 'solo';
  private recordInitialPursuit = false;

  devSetWanted(level: number, initial = false): void {
    if (!this.devTools || !Number.isInteger(level) || level < 0 || level > CONFIG.HEAT_MAX) return;
    if (this.state === 'MENU') {
      this.devInitialWanted = level;
      this.recordInitialPursuit = level === 5;
      return;
    }
    if (this.state !== 'PLAYING') return;
    if (level > 0) this.police.setEnabled(true);
    if (level === 5 && (!initial || this.recordInitialPursuit)) this.police.startTelemetry(this.devPoliceMode);
    if (level > 0 && level < 5 && this.police.telemetry?.solo) this.police.telemetry.mode = 'team';
    this.recordInitialPursuit = false;
    this.waves.devSetWanted(level, this.foot.actorX(), this.foot.actorZ());
  }

  async startGame(instanceId: string, color: number): Promise<void> {
    if (!this.gameState.loadingDone()) return;
    const validVehicleId = instanceId || this.garage.activeVehicleId() || '';
    await this.enterGameplay(validVehicleId, color, false);
  }

  async restart(closeLegacyRun = false): Promise<void> {
    if (this.teleporting()) return;
    const epoch = this.worldEpoch;
    const street = this.city.streetWorld !== null;
    if (closeLegacyRun || street) await sync.encerrarRunAtual(this.runs, this.heat);
    if (epoch !== this.worldEpoch) return;
    this.gameState.isGameOver.set(false);
    this.gameState.gameOverReason.set('');
    if (!street && !this.testDrive()) await this.playerSync.hidratar();
    if (epoch !== this.worldEpoch) return;
    try {
      const validVehicleId = this.lastType || this.garage.activeVehicleId() || '';
      if (street) {
        this.gameState.beginLoading('PREPARANDO A VIZINHANÇA INICIAL');
        this.stop();
      }
      if (street) await this.settleStreetRespawn();
      if (epoch !== this.worldEpoch) return;
      this.resetGame(this.scene, validVehicleId, this.lastColor, false);
      this.gameState.isGameStarted.set(true);
      if (!validVehicleId) this.comecarAPe();
      if (this.devInitialWanted) this.devSetWanted(this.devInitialWanted, true);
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
    await this.enterGameplay('', this.lastColor, true);
  }

  private placePlayer(): void {
    const street = this.city.streetWorld;
    if (!street) {
      placeAtHome(this.player, this.gameState);
      return;
    }
    const spot = camposRespawn(this.gameState.streetRespawn());
    const at = spot ? { x: spot.x, z: spot.z, angle: spot.yaw } : street.spawn;
    this.player.pos.set(at.x, at.z);
    this.player.angle = at.angle;
    setPlaceRoad(this.city);
    ridePlaceRoad(this.player);
    this.gameState.homeChunkX.set(at.x / CONFIG.CHUNK);
    this.gameState.homeChunkY.set(at.z / CONFIG.CHUNK);
  }

  private async settleStreetRespawn(): Promise<void> {
    if (!this.city.town) return;
    const spot = camposRespawn(this.gameState.streetRespawn()) ?? this.city.streetWorld!.spawn;
    if (!await this.city.town.prepare(spot.x, spot.z)) throw new Error('Campos indisponível');
  }

  protected async setStreetRespawn(): Promise<void> {
    const street = this.city.streetWorld;
    if (!street) return;
    if (this.testDrive()) return this.gameState.toast('USE O TELEPORTE NO MENU DE PAUSA', '#ffd23f');
    if (!this.auth.autenticado()) return this.gameState.toast('ENTRE NA SUA CONTA PARA ESCOLHER ONDE RENASCER', '#ff8a3d');
    if (!this.onFoot && Math.abs(this.player.speed) > 2) return this.gameState.toast('PARE O CARRO PARA ESCOLHER ONDE RENASCER', '#ff8a3d');
    const x = this.foot.actorX(), z = this.foot.actorZ();
    const height = this.onFoot ? this.foot.footY : this.player.roadY;
    const spot = streetServiceAt(street.services, x, z, height);
    if (!spot || spot.type !== 'home' && !spot.chunk) return this.gameState.toast('VÁ ATÉ UMA OFICINA OU COFRE PARA RENASCER LÁ', '#ff8a3d');
    const chunk = spot.type === 'home' ? null : spot.chunk!;
    try {
      if (!await this.streetAuthority.syncRespawn()) return this.gameState.toast('O SERVIDOR NÃO SALVOU O PONTO DE RENASCIMENTO', '#ff2b2b');
      const { streetRespawn } = await firstValueFrom(this.api.setStreetRespawn(chunk));
      this.gameState.streetRespawn.set(streetRespawn);
      this.gameState.toast(`RENASCIMENTO: ${{ home: 'CASA', repair: 'OFICINA', safe: 'COFRE' }[spot.type]}`, '#3dff9e');
    } catch {
      this.gameState.toast('O SERVIDOR NÃO SALVOU O PONTO DE RENASCIMENTO', '#ff2b2b');
    }
  }

  private async awaitStreetSpawn(epoch: number): Promise<void> {
    const test = this.testDrive();
    if (test && this.state === 'PLAYING' && !await this.teleportTest(test.destination)) {
      throw new Error('Não foi possível carregar o ponto de teste.');
    }
    const source = this.city.streetWorld!.source;
    const x = this.foot.actorX(), z = this.foot.actorZ();
    const cx = Math.round(x / CONFIG.CHUNK), cz = Math.round(z / CONFIG.CHUNK);
    const around = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dz => `${cx + dx},${cz + dz}`));
    const start = performance.now();
    while (this.city.holdsAt(x, z) || !around.every(key => !source?.cells.has(key) || this.city.chunks.has(key))) {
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
      const test = this.testDrive();
      if (test) {
        this.beforeTest = { traffic: this.traffic.enabled, police: this.police.enabled };
        this.traffic.setEnabled(test.traffic);
        this.police.setEnabled(test.police);
      } else if (onFoot) this.garage.activeVehicleId.set(null);
      else this.garage.setActiveVehicle(instanceId);
      if (this.city.streetWorld) await this.settleStreetRespawn();
      if (initialEpoch !== this.worldEpoch) return;
      this.resetGame(this.scene, instanceId, color, false, false);
      if (onFoot) this.comecarAPe();
      if (this.devInitialWanted) this.devSetWanted(this.devInitialWanted, true);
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
    if (this.testDrive() || this.city.guestRun || this.city.streetWorld) return;
    sync.abrirRun(this.depsSync(), vehicleId);
  }

  private async iniciarRunRua(vehicleId: string): Promise<void> {
    if (this.testDrive() || !this.auth.autenticado()) return;
    const storedId = this.garage.getStoredCar(vehicleId)?.id ?? null;
    if (this.city.streetWorld?.seed !== DEFAULT_STREET_SEED) {
      throw new Error('Use o mapa padrão para jogar com sua conta.');
    }
    const epoch = this.worldEpoch;
    if (!await this.runs.iniciar(storedId, 'street')) {
      throw new Error('Não foi possível abrir a partida no servidor.');
    }
    const runId = this.runs.idAtual;
    if (!runId || epoch !== this.worldEpoch) return;
    const clockStart = this.runs.streetClockStart;
    if (clockStart === undefined) throw new Error('Relógio da partida indisponível.');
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
    mountBodyKit(this.player, () => this.garage.getStoredCar(instanceId));
    this.placePlayer();
  }

  backToMenu() {
    const epoch = this.worldEpoch;
    this.collectibles.picking.set(false);
    this.collectibles.clearReward();
    this.gameState.isGameOver.set(false);
    this.gameState.gameOverReason.set('');
    this.gameState.isGameStarted.set(false);

    if (this.testDrive()) {
      this.testDrive.set(null);
      this.teleporting.set(false);
      this.gameState.isMapOpen.set(false);
      this.gameState.isShopOpen.set(false);
      this.mission.closePhone();
      if (this.beforeTest) {
        this.traffic.setEnabled(this.beforeTest.traffic);
        this.police.setEnabled(this.beforeTest.police);
        this.beforeTest = undefined;
      }
      return this.showMenu();
    }

    const street = this.city.streetWorld !== null;
    void sync.encerrarRunAtual(this.runs, this.heat).then(async () => {
      if (epoch !== this.worldEpoch) return;
      if (!street) await this.playerSync.hidratar();
      if (epoch !== this.worldEpoch) return;
      this.showMenu();
    });
  }

  private showMenu(): void {
    this.state = 'MENU';
    this.waves.inHideout = false;
    this.heat = 0;
    this.resetGame(this.scene);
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
    mountBodyKit(newCar, () => this.garage.getStoredCar(instanceId));

    newCar.pos.set(this.foot.person.position.x, this.foot.person.position.z);
    newCar.angle = this.foot.person.rotation.y;
    ridePlaceRoad(newCar);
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

  public despawnPlayerCar() {
    if (!this.player) return;
    if (this.player.trailer) uncoupleTrailer(this.player);
    if (this.player.mesh) {
      this.player.dispose(this.scene);
    }
    this.player.isStored = true;
  }

  protected resetGame(scene: THREE.Scene, instanceId: string = '', color: number = 0xff2e88, isDemo: boolean = true,
    newOrigin: boolean = true) {
    this.worldEpoch++;
    this.homeVisit.reset();
    this.streetAuthority.stop();
    this.gameState.clearMessages();
    this.clock.clear();
    if (this.player) {
      if (this.player.role === 'traffic') {
        this.traffic.returnToPool(this.player);
      } else {
        this.player.dispose(scene);
      }
    }
    if (!this.city.streetWorld && newOrigin) rollSpawnOrigin(this.gameState, Math.random, this.devTools);
    this.audio.silencePursuit();
    this.city.reset();
    this.police.reset();

    this.graphics.resetFx();
    if (isDemo) this.graphics.resetCamera();
    else this.controls.camera.restore(this.graphics);

    const instanceOrEmpty = instanceId || '';
    const vehicleType = resolveStartVehicleType(this.garage, instanceOrEmpty);
    const ownedInstanceId = this.garage.getStoredCar(instanceOrEmpty) ? instanceOrEmpty : undefined;

    const test = !isDemo && this.testDrive();
    this.player = test
      ? new Vehicle('player', test.vehicle, color, { player: true, customSpec: { ...test.spec } })
      : createPlayerVehicle(this.garage, this.gameState, vehicleType, color, instanceOrEmpty, ownedInstanceId);
    this.refreshPlayerBaseTop();
    this.vehicleFactory.createMesh(this.player, scene);
    mountBodyKit(this.player, () => this.garage.getStoredCar(instanceOrEmpty));
    this.placePlayer();

    this.traffic.reset();

    this.foot.prepareForRun(scene);

    this.wallet.cash = 0;
    this.wallet.banked = test ? 0 : this.gameState.banked();
    this.gameState.cash.set(this.wallet.cash);
    this.waves.resetForNewRun();
    this.tolls.reset();
    this.driving.reset();
    this.collisions.hitCooldown = 0;
    this.sky.reset(test ? test.startHour : undefined);
    this.elapsed = 0;
    this.clock.accum = 0;
    this.stealthMode = false;
    this.distance = 0;
    this.state = isDemo ? 'MENU' : 'PLAYING';
    this.economy.resetSession();
  }

}
