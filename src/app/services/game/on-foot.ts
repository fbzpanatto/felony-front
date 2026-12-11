import { ViaductSupport, pilotViaduct } from '../../models/viaduct';
import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import { angleDamp, clamp, damp } from '../../models/utils';
import { AudioService } from '../audio.service';
import { CityService, type ServiceZone } from '../city.service';
import { GameStateService } from '../game-state.service';
import { GarageService } from '../garage.service';
import { GraphicsService } from '../graphics.service';
import { PoliceService } from '../police.service';
import { TrafficService } from '../traffic.service';
import { isInsideHomeFootprint, SERVICE_ZONE_R } from '../city/service-markers';
import { LoopHost } from './loop-host';
import { VehicleCollisions } from './vehicle-collisions';
import { WaveHeat } from './wave-heat';
import { makePlayerPerson, PlayerPerson, posePlayerPerson } from './player-model';
import { installPlayerGlb } from './player-glb';
import { advancePersonPhase } from './person-rig';
import { streetOverpassBlocks } from './street-overpass-support';
import { streetDeckY } from './vehicle-support';

const SUP: ViaductSupport = {
  s: 0, y: 0, tx: 1, tz: 0, grade: 0, curvature: 0, lateral: 0,
  section: 'deck', lane: 0, lanes: 1, edgeL: 0, edgeR: 0,
};

export class OnFoot {
  person!: PlayerPerson;
  onFoot = false;
  jackingTimer = 0;
  jackingTarget: Vehicle | null = null;
  private pendingEntry: Vehicle | null = null;
  get enteringVehicle(): boolean { return this.pendingEntry !== null; }
  abandonedTimer = 0;
  footHp = 100;
  private batonProtection = 0;
  footVel = new THREE.Vector2();
  private walkPhase = 0;
  private breathPhase = 0;
  private groundY = CONFIG.SIDEWALK_H; // NOVO: altura atual do chão
  private viaS = -1;
  private streetY = 0;
  get footY(): number { return this.viaS >= 0 ? this.groundY : this.streetY; }
  private readonly _tmp = new THREE.Vector2();
  private readonly _camF = new THREE.Vector3();
  footVehicle?: Vehicle;
  private readonly _n = new THREE.Vector2();

  constructor(
    private readonly host: Pick<LoopHost, 'player' | 'state' | 'elapsed' | 'keys' | 'distance' | 'gameOver' | 'refreshPlayerBaseTop'>,
    private readonly waves: WaveHeat,
    private readonly collisions: VehicleCollisions,
    private readonly gameState: GameStateService,
    private readonly graphics: GraphicsService,
    private readonly audio: AudioService,
    private readonly city: CityService,
    private readonly traffic: TrafficService,
    private readonly police: PoliceService,
    private readonly garage: GarageService,
    private readonly confirmEntry?: (vehicle: Vehicle) => boolean | Promise<boolean>,
  ) {}

  actorX(): number {
    return this.onFoot ? this.person.position.x : this.host.player.pos.x;
  }

  actorZ(): number {
    return this.onFoot ? this.person.position.z : this.host.player.pos.y;
  }

  actorAngle(): number {
    return this.onFoot ? this.person.rotation.y : this.host.player.angle;
  }

  prepareForRun(scene: THREE.Scene): void {
    this.jackingTarget = this.pendingEntry = null;
    this.jackingTimer = 0;
    if (!this.person) {
      this.person = this.makePerson();
      scene.add(this.person);
    }
    this.person.visible = false;
    this.onFoot = false;
    this.viaS = -1;
    this.footHp = 100;
    this.batonProtection = 0;
    this.abandonedTimer = 0;
    this.footVel.set(0, 0);
  }

  forceExitCar(): void {
    if (this.onFoot) return;
    this.onFoot = true;
    this.walkPhase = 0;
    this.host.player.speed = 0;
    this.host.player.vel.set(0, 0);
    this.footVel.set(0, 0);
    this.person.visible = true;
    const exit = this.exitOffset();
    const sx = exit.x, sz = exit.y;
    this.person.position.set(this.host.player.pos.x + sx, CONFIG.SIDEWALK_H, this.host.player.pos.y + sz);
    this.person.rotation.y = this.host.player.angle;

    // NOVO: Define a altura inicial baseada em onde o carro parou
    this.groundY = this.city.isOnRoad(this.person.position.x, this.person.position.z) ? 0 : CONFIG.SIDEWALK_H;
    this.viaS = this.host.player.roadSegS;
    if (this.viaS >= 0) {
      const lat = pilotViaduct().supportAt(this.host.player.pos.x, this.host.player.pos.y, SUP, this.viaS)?.lateral ?? 0;
      const side = lat > 0 ? -1.6 : 1.6;
      this.person.position.x = this.host.player.pos.x + SUP.tz * side;
      this.person.position.z = this.host.player.pos.y - SUP.tx * side;
      this.groundY = this.host.player.roadY;
    }
    this.person.position.y = this.groundY;
    posePlayerPerson(this.person, 0, 0, this.viaS >= 0 ? undefined : this.city);
    this.person.userData.updateModel?.(0, 0, 0);
    this.standOnStreetDeck();
    this.groundY = this.person.position.y;

    this.abandonedTimer = 60.0;
    this.gameState.toast('A PÉ — E para entrar num carro', '#2ff3ff');
  }

  private exitOffset(): THREE.Vector2 {
    const player = this.host.player;
    const sx = Math.cos(player.angle) * 3.0, sz = -Math.sin(player.angle) * 3.0;
    const offDeck = player.roadY > 0 && streetDeckY(player.pos.x + sx, player.pos.y + sz) === 0;
    return this._n.set(offDeck ? -sx : sx, offDeck ? -sz : sz);
  }

  private standOnStreetDeck(): void {
    this.streetY = this.viaS < 0 ? streetDeckY(this.person.position.x, this.person.position.z) : 0;
    this.person.position.y += this.streetY;
  }

  makePerson(): PlayerPerson {
    const person = makePlayerPerson();
    void installPlayerGlb(person).catch(error => console.warn('Player GLB unavailable', error));
    return person;
  }

  takeBatonHit(): void {
    if (!this.onFoot || this.host.state !== 'PLAYING' || this.batonProtection > 0) return;
    this.batonProtection = 1.2;
    this.footHp = Math.max(0, this.footHp - 20);
    this.graphics.addShake(0.35);
    this.audio.crash(0.25);
    this.gameState.hp.set(this.footHp);
    this.gameState.toast(this.footHp > 0 ? 'GOLPE! SHIFT PARA ESCAPAR — VIDA ' + this.footHp : 'RENDIDO PELA POLÍCIA', '#ff2b2b');
    if (this.footHp === 0) this.host.gameOver('PRESO A PÉ');
  }

  step(dt: number): boolean {
    this.batonProtection = Math.max(0, this.batonProtection - dt);
    let mx = 0, mz = 0;
    if (this.host.keys['ArrowUp'] || this.host.keys['KeyW']) mz += 1;
    if (this.host.keys['ArrowDown'] || this.host.keys['KeyS']) mz -= 1;
    if (this.host.keys['ArrowLeft'] || this.host.keys['KeyA']) mx -= 1;
    if (this.host.keys['ArrowRight'] || this.host.keys['KeyD']) mx += 1;

    this.graphics.getFootMoveForward(this._camF);
    this._camF.y = 0;
    if (this._camF.lengthSq() < 1e-6) this._camF.set(0, 0, 1);
    this._camF.normalize();

    const rx = -this._camF.z, rz = this._camF.x;
    let wx = this._camF.x * mz + rx * mx;
    let wz = this._camF.z * mz + rz * mx;
    const len = Math.hypot(wx, wz);
    if (len > 0.001) {
      wx /= len;
      wz /= len;
    }

    const targetSpeed = this.host.keys['ShiftLeft'] || this.host.keys['ShiftRight']
      ? CONFIG.FOOT_RUN_SPEED : CONFIG.FOOT_SPEED;
    const targetVx = wx * targetSpeed;
    const targetVz = wz * targetSpeed;
    this.footVel.x = damp(this.footVel.x, targetVx, CONFIG.FOOT_ACCEL, dt);
    this.footVel.y = damp(this.footVel.y, targetVz, CONFIG.FOOT_ACCEL, dt);

    const previousX = this.person.position.x, previousZ = this.person.position.z;
    this.person.position.x += this.footVel.x * dt;
    this.person.position.z += this.footVel.y * dt;

    const fspd = Math.hypot(this.footVel.x, this.footVel.y);
    if (fspd > 0.35) {
      this.person.rotation.y = angleDamp(this.person.rotation.y, Math.atan2(this.footVel.x, this.footVel.y), CONFIG.FOOT_TURN, dt);
    }

    const via = pilotViaduct();
    const sup = via.supportAt(this.person.position.x, this.person.position.z, SUP, this.viaS);
    if (this.viaS >= 0 && !sup && this.groundY > 1.2) {
      this.person.position.x = previousX;
      this.person.position.z = previousZ;
      this.footVel.set(0, 0);
    } else {
      const ends = !!sup && sup.y <= 1.2;
      this.viaS = sup && (this.viaS >= 0 || ends) ? sup.s : -1;
    }
    if (this.viaS < 0 && streetOverpassBlocks(this.person.position.x, this.person.position.z, 0.6) && !streetOverpassBlocks(previousX, previousZ, 0.6)) {
      const nextX = this.person.position.x, nextZ = this.person.position.z;
      if (!streetOverpassBlocks(previousX, nextZ, 0.6)) this.person.position.x = previousX;
      else if (!streetOverpassBlocks(nextX, previousZ, 0.6)) this.person.position.z = previousZ;
      else {
        this.person.position.x = previousX;
        this.person.position.z = previousZ;
      }
    }
    const deckY = this.viaS < 0 ? 0 : sup ? sup.y : this.groundY;

    this._tmp.set(this.person.position.x, this.person.position.z);
    if (deckY <= 1.2 && this.city.collideBuildings(this._tmp, 0.6, this._n, true)) {
      const vn = this.footVel.x * this._n.x + this.footVel.y * this._n.y;
      this.footVel.x -= vn * this._n.x;
      this.footVel.y -= vn * this._n.y;
    }
    if (deckY <= 1.2 && this.city.collideSignals(this._tmp, 0.6, this._n)) {
      const vn = this.footVel.x * this._n.x + this.footVel.y * this._n.y;
      this.footVel.x -= vn * this._n.x;
      this.footVel.y -= vn * this._n.y;
    }
    this.person.position.x = this._tmp.x;
    this.person.position.z = this._tmp.y;

    this.checkRunOver();

    if (this.host.state !== 'PLAYING') return false;

    const distance = Math.hypot(this.person.position.x - previousX, this.person.position.z - previousZ);
    const actualSpeed = dt > 0 ? distance / dt : 0;
    this.walkPhase = advancePersonPhase(this.walkPhase, distance, actualSpeed);
    const phase = this.walkPhase;
    const intensity = Math.min(1, actualSpeed / 1.4);

    this.breathPhase = (this.breathPhase + dt * 2.2) % (Math.PI * 2);
    const idleBreath = Math.sin(this.breathPhase) * 0.005 * Math.max(0, 1 - intensity);

    if (this.viaS >= 0) {
      this.groundY = damp(this.groundY, deckY, 12.0, dt);
      this.person.position.y = this.groundY;
    }
    posePlayerPerson(this.person, phase, actualSpeed, this.viaS >= 0 ? undefined : this.city);
    this.standOnStreetDeck();
    this.groundY = this.person.position.y;
    this.person.userData.bodyGroup.position.y += idleBreath;
    this.person.userData.updateModel?.(dt, actualSpeed, idleBreath);

    this.host.distance += fspd * dt;

    if (this.jackingTimer > 0) {
      this.jackingTimer -= dt;
      this.footVel.set(0, 0);
      if (this.jackingTimer <= 0 && this.jackingTarget) {
        const target = this.jackingTarget;
        this.jackingTarget = null;
        if (this.onFoot && target.alive && !target.isStored && target !== this.host.player
            && this.traffic.list().includes(target)
            && Math.abs(target.roadY - this.footY) <= 2.5
            && Math.hypot(this.person.position.x - target.pos.x, this.person.position.z - target.pos.y)
              <= (this.traffic.isStealable(target) ? CONFIG.ENTER_RADIUS + 2.5 : CONFIG.ENTER_RADIUS * 0.6)) {
          this.requestEntry(target);
        }
      }
    }
    return true;
  }

  // ... (tickAbandoned, syncFootVehicle, checkRunOver, toggleFoot, completeJacking inalterados)
  tickAbandoned(dt: number): void {
    if (this.onFoot && this.abandonedTimer > 0 && this.host.state === 'PLAYING') {
      this.abandonedTimer -= dt;
      if (this.abandonedTimer <= 0) {
        this.abandonedTimer = 0;
        if (this.host.player && !this.host.player.isStored) {
          this.traffic.absorbPlayerCar(this.host.player);
          this.graphics.addPopupOverlay(
            this.host.player.pos.x, 4.0, this.host.player.pos.y,
            'SEU CARRO FOI EMBORA', '#ff8a3d'
          );
          this.gameState.toast('ABANDONOU O CARRO — ELE FOI LEVADO', '#ff8a3d');
        }
      }
    }
  }

  syncFootVehicle(): void {
    if (!this.footVehicle) {
      this.footVehicle = new Vehicle('player', 'sedan', 0);
      this.footVehicle.halfLen = 0.5;
      this.footVehicle.radius = 0.5;
    }
    if (this.onFoot) {
      this.footVehicle.pos.set(this.person.position.x, this.person.position.z);
      this.footVehicle.vel.set(this.footVel.x, this.footVel.y);
      this.footVehicle.speed = Math.hypot(this.footVel.x, this.footVel.y);
      this.footVehicle.angle = this.person.rotation.y;
      this.footVehicle.roadSegS = this.viaS;
      this.footVehicle.roadY = this.footY;
    }
  }

  private checkRunOver(): void {
    if (!this.onFoot || this.host.state !== 'PLAYING') return;
    const fx = this.person.position.x, fz = this.person.position.z;

    this.collisions.grid.query(fx, fz, (v: Vehicle) => {
      if (!v.alive || Math.abs(v.roadY - this.footY) > 2.5) return;
      const dx = v.pos.x - fx, dz = v.pos.y - fz;
      const fwdX = Math.sin(v.angle), fwdZ = Math.cos(v.angle);
      const along = Math.abs(dx * fwdX + dz * fwdZ);
      const side = Math.abs(dx * fwdZ - dz * fwdX);
      if (along > v.halfLen + 0.45 || side > v.spec.wid * 0.5 + 0.45) return;

      const impact = v.groundSpeed();
      if (impact < 2.2) return;

      if (impact > 12) {
        this.footHp = 0;
      } else {
        this.footHp -= (impact - 2.2) * 9 * (v.mass / 1.5);
      }

      this.graphics.sparks(fx, fz, 0xff2b2b, Math.min(26, impact * 2));
      this.graphics.addShake(Math.min(1.2, impact * 0.1));
      this.audio.crash(clamp(impact * 0.07, 0.2, 1));

      if (this.footHp <= 0) {
        this.footHp = 0;
        this.graphics.explosion(fx, fz, 0xff2b2b, 24);
        this.host.gameOver('ATROPELADO');
      }
    });
  }

  toggleFoot(): void {
    if (this.pendingEntry || this.jackingTimer > 0) return;
    if (this.gameState.isShopOpen()) {
      this.gameState.isShopOpen.set(false);
      this.gameState.toast('SAINDO DA OFICINA...', '#2ff3ff');
      return;
    }

    if (!this.onFoot) {
      const sv = this.serviceAtInteraction(this.host.player.pos.x, this.host.player.pos.y, this.host.player.roadY);
      const isAtRepairZone = !!sv && sv.type === 'repair';
      const workshopDist = this.gameState.nearestWorkshopDist();

      if (this.host.player.temporaryPolice) {
        if (Math.abs(this.host.player.speed) > 4) {
          this.gameState.toast('REDUZA PARA SAIR', '#ff8a3d');
          return;
        }
        this.forceExitCar();
        return;
      }

      if (sv?.type !== 'home' && (isAtRepairZone || (workshopDist >= 0 && workshopDist < 8))) {
        if (this.waves.heat > 0) {
          this.gameState.toast('PERCA A POLÍCIA ANTES DE ENTRAR NA OFICINA!', '#ff2b2b');
          return;
        }
        if (Math.abs(this.host.player.speed) > 2) {
          this.gameState.toast('ESTACIONE PARA ENTRAR NA OFICINA', '#ff8a3d');
          return;
        }
        this.gameState.isShopOpen.set(true);
        this.gameState.toast('BEM-VINDO À OFICINA!', '#3dff9e');
        return;
      }

      const atHome = sv?.type === 'home';
      if (atHome) {
        if (this.waves.heat > 0) {
          this.gameState.toast('PERCA A POLÍCIA ANTES DE GUARDAR O CARRO!', '#ff2b2b');
        } else {
          if (Math.abs(this.host.player.speed) > 4) {
            this.gameState.toast('ESTACIONE PARA ACESSAR A GARAGEM', '#ff8a3d');
            return;
          }
          this.graphics.setMouseLook(false);
          this.garage.isGarageManagerModalOpen.set(true);
          return;
        }
      }

      if (Math.abs(this.host.player.speed) > 4) {
        this.gameState.toast('REDUZA PARA SAIR', '#ff8a3d');
        return;
      }
      this.forceExitCar();
    } else {
      const pp = this._tmp.set(this.person.position.x, this.person.position.z);
      let best: Vehicle | null = null;
      let bd = Infinity;
      const candidates = [this.host.player, ...this.traffic.list().filter(car => !car.isTrailer)];

      for (const c of candidates) {
        if (!c.alive && c.fireTimer <= 0) continue;
        if (c.isStored || Math.abs(c.roadY - this.footY) > 2.5) continue;
        const stopped = c === this.host.player || this.traffic.isStealable(c);
        const reach = stopped ? CONFIG.ENTER_RADIUS + 2.5 : CONFIG.ENTER_RADIUS * 0.6;
        const d = pp.distanceTo(c.pos);
        if (d > reach) continue;
        const score = d - (stopped ? 3 : 0);
        if (score < bd) {
          bd = score;
          best = c;
        }
      }

      if (best) {
        if (best !== this.host.player) {
          this.jackingTimer = 1.2;
          this.jackingTarget = best;
          this.graphics.addPopupOverlay(best.pos.x, 3.5, best.pos.y, 'ROUBANDO...', '#ffd23f');
        } else {
          this.requestEntry(this.host.player);
        }
        return;
      }

      const atHome = this.serviceAtInteraction(this.person.position.x, this.person.position.z, this.footY)?.type === 'home';
      if (atHome) {
        if (this.waves.heat > 0) {
          this.gameState.toast('PERCA A POLÍCIA ANTES DE ACESSAR A GARAGEM!', '#ff2b2b');
        } else {
          this.graphics.setMouseLook(false);
          this.garage.isGarageAppOpen.set(true);
        }
        return;
      }

      this.graphics.addPopupOverlay(this.person.position.x, this.person.position.y + 1.8, this.person.position.z, 'NENHUM CARRO POR PERTO', '#ff8a3d');
    }
  }

  private serviceAtInteraction(x: number, z: number, height: number): Pick<ServiceZone, 'type'> | null {
    if (height > 1.5) return null;
    const street = this.city.streetWorld;
    if (street) {
      return street.services.find((spot) => Math.hypot(spot.x - x, spot.z - z) < SERVICE_ZONE_R) ?? null;
    }
    if (isInsideHomeFootprint(this.gameState, x, z)) return { type: 'home' };
    const zone = this.city.serviceAt(x, z);
    return zone?.type === 'home' ? null : zone;
  }

  private requestEntry(target: Vehicle): void {
    const confirmation = this.confirmEntry?.(target) ?? true;
    if (typeof confirmation === 'boolean') {
      if (confirmation) this.completeJacking(target);
      return;
    }
    this.pendingEntry = target;
    void confirmation.then(allowed => {
      if (this.pendingEntry !== target) return;
      this.pendingEntry = null;
      if (allowed && this.onFoot && this.host.state === 'PLAYING' && target.alive && !target.isStored) {
        this.completeJacking(target);
      }
    });
  }

  completeJacking(target: Vehicle): void {
    this.abandonedTimer = 0;
    this.onFoot = false;
    this.viaS = -1;
    this.person.visible = false;
    this.walkPhase = 0;

    if (target !== this.host.player) {
      const old = this.host.player;
      this.traffic.absorbPlayerCar(old);
      this.traffic.extractCar(target);
      this.host.player = target;
      this.host.refreshPlayerBaseTop();

      old.justStolen = true;

      this.host.player['role'] = 'player';
      if (!target.temporaryPolice) {
        this.host.player.flatTires = 0;
        this.host.player.punctureTimer = 0;
      }
      if (this.host.player.mesh) this.host.player.mesh.visible = true;

      if (target.temporaryPolice) {
        this.garage.activeVehicleId.set(null);
        this.waves.heat = Math.max(1, this.waves.heat);
        this.police.report(target.pos.x, target.pos.y);
        this.gameState.toast('VIATURA ROUBADA — SÓ PARA FUGA: SEM OFICINA, GARAGEM, PF OU KM', '#ff8a3d');
        this.audio.blip('alarm');
      } else if (this.waves.heat >= 1 && this.waves.unseen > 1.5) {
        this.waves.completeEvasion('swap');
        this.graphics.addPopupOverlay(this.host.player.pos.x, 3.5, this.host.player.pos.y, 'TROCA FURTIVA — POLÍCIA DESPISTADA', '#3d6bff');
        this.audio.blip('eat');
      } else {
        this.waves.heat = Math.min(CONFIG.HEAT_MAX, this.waves.heat + 0.5);
        this.police.report(this.host.player.pos.x, this.host.player.pos.y);
        this.graphics.addPopupOverlay(this.host.player.pos.x, 3.5, this.host.player.pos.y, `ROUBOU UM ${this.host.player.type.toUpperCase()}`, '#ff2e88');
        this.audio.blip('alarm');
      }
    }
  }
}
