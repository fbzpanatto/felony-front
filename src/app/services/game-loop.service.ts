import { TrafficDamageFrame } from '../models/paint-scuffs';
import { RenderInterpolator } from './graphics/render-interpolator';
import { updateTownHeadlights } from './places/campos-town/town-headlights';
import { Injectable } from '@angular/core';
import * as THREE from 'three';
import { streetServiceGpsArrived } from './game/street-gps';
import { pickTrafficVehicle } from './game/pick-traffic-vehicle';
import { type StreetEventReceipt } from './game/street-world-authority';
import { truckStickerBrand, type CollectibleItem } from '../models/collectibles';
import { renderOrigin } from './graphics/render-origin';
import { updateTrafficLod } from './vehicles/traffic-lod';
import { GPS_ARRIVE_M, GPS_ICONS, GPS_LABELS } from './game-state.service';
import { Vehicle } from '../models/vehicle';
import { CAMPOS_SERVICES } from './places/campos-town/town-services';
import { CONFIG } from '../models/constants';
import { POLICE_CONFIG } from '../models/police-constants';
import { perfBegin, perfEnd, perfFrameEnd, perfFrameStart } from '../models/perf-probe';
import { followTrailer, stopAtHitchLimit } from './traffic/trailer';
import { updateNeon } from './vehicles/neon';
import { updateHydraulics } from './vehicles/hydraulics';
import { GameSession } from './game/game-session';
import { devPanelOpen } from './game/dev-trials';
import { gamepad, type PadPort } from './game/gamepad';
import { mouseButtons } from './game/mouse-buttons';
import { confirmFocus, moveFocus, sendKey } from './game/gamepad-menu';

const NEAREST_COP_RANGE = 70;

@Injectable({
  providedIn: 'root'
})
export class GameLoopService extends GameSession {
  private readonly damageFrame = new TrafficDamageFrame();
  private readonly interp = new RenderInterpolator();
  private readonly padPort: PadPort = {
    key: sendKey,
    bindings: () => this.controls.bindings(),
    buttons: kind => {
      this.controls.padKind.set(kind);
      return this.controls.padLayouts()[kind];
    },
    look: (yaw, pitch) => this.graphics.rotateCamera(yaw, pitch),
    recenter: () => this.graphics.recenterCamera(),
    inCar: () => this.challenges.screen() !== 'closed' || this.circuit.screen() !== 'closed' || !this.onFoot,
    steerLinearity: () => this.gameState.padSteerLinearity(),
    navigate: moveFocus,
    confirm: confirmFocus,
    back: () => this.padBack(),
    unsupported: () => this.gameState.toast('CONTROLE NÃO RECONHECIDO POR ESTE NAVEGADOR. TENTE CHROME OU EDGE.', '#ff8a3d'),
  };
  private hiddenChallengeVehicles: THREE.Object3D[] | null = null;
  private readonly copMarks: Vehicle[] = [];

  private drawSightLines(px: number, pz: number): void {
    const lines = this.graphics.sightLines, y = (this.player?.roadY ?? 0) + 1.5;
    lines.begin();
    this.police.addSightLines(lines, px, pz, y);
    lines.commit(this.graphics.scene);
  }

  get hour(): number { return this.sky.gameTime; }
  setHour(hour: number): void { this.sky.setHour(hour); }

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
      if (arrived && !this.busDriver.owns(target) && !this.rideOffer.owns(target)) {
        this.gameState.gpsTarget.set(null);
        this.gameState.toast(`GPS: ${GPS_LABELS[target.kind].toUpperCase()} À FRENTE`, '#ffc23d');
      }
    }
    this.graphics.updateGpsIndicator(this.gpsMark, target ? GPS_ICONS[target.kind] : '', px, this.player?.roadY ?? 0, pz,
      !!this.gameState.gpsTarget() && this.state === 'PLAYING', this.fmtDist);
  }

  async collectFromScene(position: THREE.Vector2): Promise<void> {
    if (this.isTemporaryPoliceCar() || this.mustLeaveGuestWorld() || !this.streetInputAllowed() || this.foot.enteringVehicle || !this.collectibles.picking()) return;
    const camera = this.graphics.activeCamera;
    const raycaster = new THREE.Raycaster();
    raycaster.layers.mask = camera.layers.mask;
    raycaster.setFromCamera(position, camera);
    const runId = this.runs.idAtual;
    const chunks = this.city.chunks;
    const occluders = Array.from(chunks.values(), chunk => chunk.spawnOccluders ?? []);
    const vehicle = pickTrafficVehicle(raycaster, [this.player, ...this.traffic.list(), ...this.police.list()], occluders, renderOrigin);
    if (!vehicle || !this.canPickSticker(vehicle)) return;
    const brand = truckStickerBrand(vehicle.type, vehicle.geoOpt.liveryId ?? -1);
    let item: CollectibleItem | null | undefined = brand ? { kind: 'sticker', id: brand.id } : null;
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
      const picked = await this.streetAuthority.collect(origin, raycaster.ray.direction, (vehicle.tractor ?? vehicle).streetId);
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

  private pollControls(dt: number, challenge: { screen(): string } | null): void {
    const focused = document.hasFocus() && !document.hidden && !this.clock.telemetryPrompt();
    const driving = challenge ? challenge.screen() === 'drive' : this.state === 'PLAYING' && !this.clock.paused;
    const play = challenge ? driving : this.streetInputAllowed();
    gamepad.poll(navigator.getGamepads?.() ?? [], !focused ? 'off' : play ? 'play' : 'menu', driving || this.photo.open(), dt, this.padPort);
    document.documentElement.classList.toggle('gamepad', gamepad.active);
    mouseButtons.setEnabled(focused && play && !this.collectibles.picking());
    const mouse = this.controls.mouse().enabled ? this.controls.mouse() : undefined;
    const pointer = focused && !devPanelOpen() && (challenge ? challenge.screen() === 'drive' && !!mouse
      : this.streetInputAllowed() && !this.collectibles.picking() && !this.homeVisit.inside());
    this.graphics.setMouseLook(pointer, challenge || !this.onFoot ? mouse : undefined);
  }

  /** Closes the top screen directly: Escape would also leave the run behind it. */
  private padBack(): void {
    const inChallenge = this.challenges.screen() !== 'closed' || this.circuit.screen() !== 'closed';
    if (this.gameState.isSettingsOpen()) this.gameState.isSettingsOpen.set(false);
    else if (this.garage.isCardexOpen()) this.garage.closeCardex();
    else if (this.gameState.isShopOpen()) this.gameState.isShopOpen.set(false);
    else if (this.garage.isGarageAppOpen()) this.garage.closeGarageApp();
    else if (this.garage.isGarageManagerModalOpen()) this.garage.isGarageManagerModalOpen.set(false);
    else if (inChallenge || this.state !== 'PLAYING') sendKey('Escape', true);
    else if (this.mission.isPhoneOpen()) this.mission.closePhone();
    else if (this.gameState.isMapOpen()) this.gameState.isMapOpen.set(false);
    else if (this.clock.paused) this.clock.toggle();
  }

  protected loop(now: number) {
    if (!this.running || this.teleporting()) return;
    perfFrameStart();
    let dt = (now - this.clock.lastNow) / 1000;
    this.clock.lastNow = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.25);
    const challenge = this.challenges.screen() !== 'closed' ? this.challenges : this.circuit.screen() !== 'closed' ? this.circuit : null;
    this.pollControls(dt, challenge);
    if (challenge) {
      if (!this.hiddenChallengeVehicles) {
        this.hiddenChallengeVehicles = [this.player, ...this.traffic.list(), ...this.police.list()]
          .map(v => v.mesh).filter(mesh => mesh?.visible);
        for (const mesh of this.hiddenChallengeVehicles) mesh.visible = false;
      }
      this.trafficHeadlights.hide();
      this.city.town?.passengers?.hide();
      this.pedestrians.hide();
      challenge.frame(dt, this.sky.challengeLight());
      if (this.photo.open()) this.photo.draw(dt);
      if (challenge.screen() === 'drive') this.quality.track(dt, false);
      perfFrameEnd(this.graphics.renderInfo);
      return;
    }
    if (this.hiddenChallengeVehicles) {
      for (const mesh of this.hiddenChallengeVehicles) mesh.visible = true;
      this.hiddenChallengeVehicles = null;
      this.sky.challengeLight();
      this.graphics.updateCamera(1, this.player.pos.x, this.player.pos.y, 0, 0, false, this.player.angle);
    }
    if (this.devTools) this.roadRage.tickRoadRage(dt);   // atalho de calibragem (só em `ng serve`)

    try {
      if (this.mustLeaveGuestWorld()) this.leaveGuestWorld();
      if (!this.homeVisit.inside()) this.atHomeDoor();
      if (this.homeVisit.frame(this.graphics,this.bindings.keys,this.clock.paused ? 0 : dt,this.heat > 0)) {
        perfFrameEnd(this.graphics.renderInfo);
        return;
      }
      if ((this.state === 'PLAYING' || this.state === 'MENU') && !this.clock.paused) this.playFrame(dt);

      const streetInput = this.streetInputAllowed();
      const pickingCollectibles = this.collectibles.picking();
      const streetRun = this.state === 'PLAYING' && this.city.streetWorld ? this.runs.idAtual : null;
      const bus = streetRun && !this.onFoot && this.player?.type === 'bus' ? this.player : null;
      const car = this.state === 'PLAYING' && this.city.streetWorld && !this.onFoot && !bus && !this.player?.temporaryPolice ? this.player : null;
      const boarding = this.busDriver.update(streetRun, bus, streetInput, dt)
        || this.rideOffer.update(streetRun, car, streetInput, dt);
      const passengers = this.city.town?.passengers;
      if (this.state === 'PLAYING' && !this.clock.paused) {
        this.updatePedestrians(dt);
        const riding = !bus && this.rideOffer.active;
        passengers?.update(dt, this.foot.actorX(), this.foot.actorZ(), bus ?? (riding ? car : null),
          riding ? this.rideOffer : this.busDriver);
      } else if (this.state !== 'PLAYING') {
        passengers?.hide();
        this.pedestrians.hide();
      }
      if (this.state === 'PLAYING' && this.runs.idAtual) this.streetAuthority.update(streetInput && pickingCollectibles, boarding);
      if (streetInput && pickingCollectibles) {
        const collected = this.collectibles.collection();
        this.stickerHighlights.update(this.scene, this.traffic.list(), this.canPickSticker, collected.sticker);
      } else {
        this.stickerHighlights.hide();
      }
      this.foot.tickAbandoned(dt);
      this.hud.tickMinimap(dt);

      if (!this.clock.paused) this.quality.track(dt, this.state === 'MENU' || this.heat === 0);
      const _pg = perfBegin();
      this.foot.updateJackingBar();
      if (this.photo.open()) this.photo.draw(dt);
      else this.graphics.render(dt, this.onFoot ? null : this.player, this.traffic.list(), this.police.list(),
        this.trafficHeadlights.incoming, this.onFoot ? this.player : undefined,
        this.city.town ? CAMPOS_SERVICES : this.city.services);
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
    this.collectibles.picking.set(false);
    this.gameState.isGameStarted.set(false);
    this.resetGame(this.scene);
  }

  protected playFrame(dt: number) {
    if (this.mustLeaveGuestWorld()) {
      this.leaveGuestWorld();
      return;
    }
    this.wallet.cash = this.gameState.cash();
    this.wallet.banked = this.gameState.banked();

    this.driving.readInput(dt);

    if (!this.city.streetWorld) this.telemetry.tick(dt, (r) => this.aplicarTickServidor(r));
    this.runFixedSteps(dt);
    if (!this.gameState.isShopOpen()) {
      this.interp.apply(this.clock.accum / CONFIG.FIXED_DT);
      this.driving.renderTrails();
    }

    this.sky.update(dt);
    const level = this.sky.headlampLevel;
    this.graphics.mat['beam'].opacity = .27 * level;
    const pose = this.player.mesh?.position;
    updateTownHeadlights(this.player, pose && this.city.town?.at(pose.x, pose.z), level);
    this.driving.drawTyres(dt);
    updateNeon(this.player, dt, this.driving.wheelSurface);
    this.graphics.updateFx(dt);

    const px = this.foot.actorX();
    const pz = this.foot.actorZ();
    const py = this.onFoot ? this.foot.footY : this.player.roadY;
    const angle = this.onFoot ? this.foot.person.rotation.y : this.player.angle;

    this.city.updateLights(px, pz);
    this.graphics.setPursuitFraming(this.heat / POLICE_CONFIG.HEAT_MAX, this.onFoot ? null : this.nearestCop(px, pz)?.pos ?? null);
    const shown = this.onFoot ? null : this.player.mesh;
    const x = px + this.interp.lagX(shown), z = pz + this.interp.lagZ(shown);
    const y = py + this.interp.lagY(shown);
    this.graphics.updateCamera(dt, x, z,
      this.onFoot ? 0 : this.player.vel.x,
      this.onFoot ? 0 : this.player.vel.y,
      this.onFoot,
      angle,
      y,
      this.city.town?.at(x, z) ? y : 0, this.state === 'MENU', this.player);
    this.traffic.updateVisualLod(px, py, pz, this.damageFrame);
    if (level > 0) {
      this.trafficHeadlights.update(this.scene, this.graphics.tex['beam'], x, y, z,
        this.traffic.list(), this.police.list(), this.city.town?.at(x, z), level,
        this.graphics.post.enabled && this.graphics.post.visualStyle() === 'anime', this.player);
    } else this.trafficHeadlights.hide();
    this.graphics.updatePlayerMarker(dt, this.state !== 'MENU' && !this.onFoot && !!this.player,
      px, (this.player?.roadY ?? 0) + (this.player?.spec.hgt ?? 0), pz);
    this.copMarks.length = 0;
    for (const cop of this.police.list()) {
      if (cop.mesh?.visible) updateTrafficLod(cop, (px - cop.pos.x) ** 2 + (py - cop.roadY) ** 2 + (pz - cop.pos.y) ** 2, this.damageFrame);
      if (cop.alive && !cop.isBlock) this.copMarks.push(cop);
    }
    this.damageFrame.flush();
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

  private runFixedSteps(dt: number) {
    this.clock.accum += dt;
    if (this.gameState.isShopOpen()) {
      this.clock.accum = 0;
      return;
    }
    let steps = 0;
    this.cityStreamed = false;
    while (this.clock.accum >= CONFIG.FIXED_DT && steps < CONFIG.MAX_SUBSTEPS) {
      if (steps > 0) this.driving.renderTrails();
      this.interp.capture(this.interpolated());
      this.fixedUpdate(CONFIG.FIXED_DT);
      this.clock.accum -= CONFIG.FIXED_DT;
      steps++;
      if (this.clock.paused) break;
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
    if (this.player.trailer) followTrailer(this.player,dt,this.city.tyres.street);
    this.player.syncMesh(this.vehicleFactory.lampMatTail, this.vehicleFactory.lampMatBrake, dt);
    this.driving.syncNitro();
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
    if (ctx.heat <= 0 && this.police.telemetry?.enabled) this.finishDevPursuit();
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

}
