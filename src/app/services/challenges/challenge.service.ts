import { mountainAssets, type ForestAssets } from '../places/campos-town/forest-assets';
import { Injectable, computed, inject, signal } from '@angular/core';
import * as THREE from 'three';
import { CONFIG, VEHICLE_SPECS } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { AudioService, type AudioState } from '../audio.service';
import { CityService } from '../city.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { VehicleFactoryService } from '../vehicle-factory.service';
import { fireNitroExhaust } from '../game/nitro-exhaust';
import { DriveControls } from '../game/drive-controls';
import { CARDEX_CATALOG } from '../garage/cardex-catalog';
import { PART_BY_ID } from '../garage/parts-catalog';
import { PartsService } from '../parts.service';
import { Attempt } from './attempt';
import { challengeVehicleSpec } from './challenge-vehicle';
import { Course, COURSES, FACTORY_CAR, FIRST_C_COURSE, segment } from './course';
import { courseMarkers } from './course-markers';
import { cityCourse } from './street-route';

import { loadCampos, camposSurvey, localAxis, mountainOrigin, type SerraDirection } from './mountain/campos-data';
import { camposChallenge, type MountainRoute } from './mountain/campos-route';
import { roadBends } from '../places/real-road/real-road';
import { camposStage } from './mountain/campos-scene';

type Screen = 'closed' | 'list' | 'drive' | 'paused' | 'result';

@Injectable({ providedIn: 'root' })
export class ChallengeService {
  readonly screen = signal<Screen>('closed');
  readonly index = signal(0);
  readonly mountain = signal(false);
  readonly practice = signal(true);
  readonly short = signal(true);
  readonly direction = signal<SerraDirection>('down');
  readonly roadHud = signal<ReturnType<MountainRoute['telemetry']>>(null);
  readonly mountainReady = signal(false);
  readonly routeInfo = computed(() => {
    if (!this.mountainReady()) return { startKm: 0, endKm: 0, length: 0 };
    const { startKm, endKm, axisXY } = camposSurvey(this.direction(), this.short()).properties;
    return { startKm, endKm, length: roadBends(localAxis(axisXY), mountainOrigin).length };
  });
  private mountainSky?: Pick<THREE.Scene, 'background' | 'fog'>;
  private forest?: ForestAssets;
  private stage?: ReturnType<typeof camposStage>;
  readonly course = computed(() => this.mountain() ? camposChallenge : COURSES[this.index()]);
  readonly license = computed(() => this.index() < FIRST_C_COURSE ? 'D' : 'C');
  readonly vehicleType = computed(() => this.course().build?.type ?? FACTORY_CAR);
  readonly vehicleEntry = computed(() => CARDEX_CATALOG.find(entry => entry.id === this.vehicleType()));
  readonly preparation = computed(() => (this.course().build?.parts ?? [])
    .map(id => this.parts.def(id) ?? PART_BY_ID.get(id))
    .filter(part => part !== undefined));
  readonly preparationNames = computed(() => this.preparation().map(part => part.name).join(' · '));
  readonly records = signal<Readonly<Record<number, number>>>({});
  readonly count = signal(3);
  readonly driftState = signal<'off' | 'on' | 'spin'>('off');
  readonly driftRatio = signal(0);
  readonly degrees = signal(0);
  readonly driftPoints = signal(0);
  readonly gear = signal('D');
  readonly speed = signal(0);
  readonly boost = signal(100);
  readonly boostExhausted = signal(false);
  private gate = 0;
  readonly stopMeters = signal<number | null>(null);
  readonly insideStop = signal(false);
  readonly distance = signal(0);
  readonly result = signal<Attempt['result']>(null);
  private readonly audio = inject(AudioService);
  private readonly audioState: AudioState = {
    driving: true, speed: 0, skid: false, heat: 0, copDist: Infinity, copPan: 0, heliDist: Infinity, heliPan: 0,
  };
  private readonly graphics = inject(GraphicsService);
  readonly cameraExperiment = this.graphics.mountainCameraExperiment.asReadonly();
  readonly cameraFollow = this.graphics.mountainCameraFollow.asReadonly();
  private readonly factory = inject(VehicleFactoryService);
  private readonly settings = inject(GameStateService);
  private readonly city = inject(CityService);
  private readonly parts = inject(PartsService);

  readonly notice = signal('');
  get cityName(): string { return this.city.streetWorld ? 'Organic City' : 'Cidade'; }
  private readonly routes = new Map<number, Course>();
  private markers?: THREE.Group;
  private car?: Vehicle;
  private attempt?: Attempt;
  private controls = new DriveControls();
  private readonly keys: Record<string, boolean> = {};
  private countdown = 3;
  private accum = 0;

  open(mountain = this.mountain()): void {
    this.mountain.set(mountain);
    if (mountain && !this.mountainReady()) {
      void Promise.all([loadCampos(), mountainAssets()]).then(([, assets]) => {
        this.forest = assets ?? undefined;
        this.mountainReady.set(true);
      }).catch(() => {
        if (this.mountain()) this.notice.set('Falha ao carregar a serra. Reabra o desafio para tentar de novo.');
      });
    }
    this.clearCar();
    this.notice.set('');
    this.audio.aplicarPausa(true);
    this.screen.set('list');
  }

  close(): void {
    this.clearCar();
    this.notice.set('');
    this.audio.aplicarPausa(this.settings.isPaused());
    this.screen.set('closed');
  }

  start(): void {
    if (this.mountain() && !this.mountainReady()) return;
    this.clearCar();
    const id = this.index();
    this.stage = this.mountain() ? camposStage(this.direction(), this.short(), this.graphics.mat, this.forest) : undefined;
    const route = this.stage?.route.course ?? this.routes.get(id) ?? cityCourse(this.course(), this.city.streetWorld,
      (x, z) => this.city.isOnRoad(x, z));
    if (!route) {
      this.notice.set('Nenhum percurso disponível para esta prova nesta cidade.');
      this.screen.set('list');
      return;
    }
    this.notice.set('');
    if (this.stage) {
      const scene = this.graphics.scene;
      this.mountainSky = { background: scene.background, fog: scene.fog };
      const sky = new THREE.Color(0xb6c9c5);
      scene.background = sky;
      scene.fog = new THREE.FogExp2(sky, 0.0038);
      scene.add(this.stage.mesh);
    } else this.routes.set(id, route);

    this.markers = courseMarkers(route, this.stage && !this.short() ? 10 : 1);
    if (this.stage) {
      const heights = this.stage.route.heights;
      this.markers.children.forEach(gate => gate.position.y = heights[gate.userData['gate'] + 1]);
    }
    this.graphics.scene.add(this.markers);
    this.showGates(0);
    const type = this.vehicleType();
    const customSpec = challengeVehicleSpec(VEHICLE_SPECS[type], this.course().build, this.preparation());
    this.car = new Vehicle('player', type, this.vehicleEntry()?.livery ?? 0xeeeeee, { variant: 0, customSpec });
    this.car.pos.set(...route.start);
    const leg = segment(route, 0);
    this.car.angle = Math.atan2(leg.sin, leg.cos);
    this.stage?.route.support(this.car);
    this.roadHud.set(this.stage?.route.telemetry(...route.start) ?? null);
    this.factory.createMesh(this.car, this.graphics.scene);
    this.graphics.resetCamera();
    this.graphics.updateCamera(1, this.car.pos.x, this.car.pos.y, 0, 0, false, this.car.angle, this.car.roadY, this.stage ? this.car.roadY : 0);
    this.attempt = new Attempt(route);
    this.controls = new DriveControls();
    this.accum = 0;
    this.countdown = 3;
    this.count.set(3);
    this.distance.set(0);
    this.stopMeters.set(null);
    this.insideStop.set(false);
    this.driftState.set('off');
    this.driftPoints.set(0);
    this.gear.set('D');
    this.speed.set(0);
    this.boost.set(this.controls.boost);
    this.boostExhausted.set(false);
    this.gate = 0;
    this.result.set(null);
    this.audio.init();
    this.audio.resume();
    this.audio.aplicarPausa(false);
    this.screen.set('drive');
  }

  private showGates(next: number): void {
    const gates = this.markers?.children;
    if (!gates) return;
    const stopIndex = this.course().stop ? gates.length - 1 : -1;
    gates.forEach((gate, i) => { const index = gate.userData['gate'] as number;
      gate.visible = i === stopIndex || (index >= next && index <= next + (this.stage && !this.short() ? 20 : 2)); });
  }

  private clearCar(): void {
    this.car?.dispose(this.graphics.scene);
    if (this.markers) this.graphics.scene.remove(this.markers);
    if (this.stage) {
      this.graphics.setMountainCamera();
      this.graphics.setNitro(false);
      this.graphics.scene.remove(this.stage.mesh);
      if (this.mountainSky) Object.assign(this.graphics.scene, this.mountainSky);
      this.mountainSky = undefined;
    }
    this.stage = undefined;
    this.attempt = undefined;
    this.markers = undefined;
    this.car = undefined;
    this.clearKeys();
  }

  pause(): void {
    if (this.screen() !== 'drive') return;
    this.clearKeys();
    this.audio.aplicarPausa(true);
    this.screen.set('paused');
  }

  resume(): void {
    if (this.screen() !== 'paused') return;
    this.audio.resume();
    this.audio.aplicarPausa(false);
    this.screen.set('drive');
  }

  private clearKeys(): void {
    for (const key of Object.keys(this.keys)) delete this.keys[key];
  }

  toggleCameraExperiment(): void {
    this.graphics.toggleDriveCamera();
  }

  toggleCameraFollow(): void {
    this.graphics.mountainCameraFollow.update(enabled => !enabled);
  }

  key(event: KeyboardEvent, pressed: boolean): void {
    if (this.screen() !== 'drive') return;
    if (this.stage && event.code === 'KeyY' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (pressed && !event.repeat) this.toggleCameraExperiment();
      return;
    }
    const nitro = this.stage && (event.code === 'ShiftLeft' || event.code === 'ShiftRight');
    if (nitro || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space'].includes(event.code)) {
      if (event.target instanceof HTMLButtonElement && event.code === 'Space') return;
      event.preventDefault();
      this.keys[event.code] = pressed;
    }
  }

  frame(dt: number): void {
    const car = this.car, attempt = this.attempt;
    if (!car || !attempt || this.screen() === 'paused') return;
    if (!this.stage) this.city.update(car.pos.x, car.pos.y);
    const chunkKey = Math.round(car.pos.x / CONFIG.CHUNK) + ',' + Math.round(car.pos.y / CONFIG.CHUNK);
    if (this.screen() === 'drive' && !document.hidden && (this.stage || this.city.chunks.has(chunkKey))) {
      let distance = this.distance();
      this.accum += dt;
      while (this.accum >= CONFIG.FIXED_DT && !attempt.result) {
        this.accum -= CONFIG.FIXED_DT;
        if (this.countdown > 0) {
          this.countdown -= CONFIG.FIXED_DT;
          this.count.set(Math.max(0, Math.ceil(this.countdown)));
          continue;
        }
        this.controls.read(CONFIG.FIXED_DT, this.keys, false, this.settings, car);
        if (this.stage) car.speedMult = this.controls.speedMultiplier(car);
        const oldX = car.pos.x, oldZ = car.pos.y, oldAngle = car.angle;
        distance += car.step(CONFIG.FIXED_DT, this.controls.input, true, car.roadGrade);
        if (car.gutter?.impact) {
          this.audio.gutter(car.gutter.impact);
          this.graphics.addShake(.08 * car.gutter.impact);
        }
        if (this.stage) {
          this.stage.route.collide(car, oldX, oldZ, oldAngle);
          this.controls.advanceBoost(CONFIG.FIXED_DT, car);
          this.stage.route.support(car, this.practice());
        }
        const road = this.stage?.route.sample(car.pos.x, car.pos.y);
        const onRoad = road ? road.offset <= road.radius : this.city.isOnRoad(car.pos.x, car.pos.y);
        if (road && this.practice()) attempt.tickPractice(CONFIG.FIXED_DT, car, onRoad ? road.gate : null);
        else attempt.tick(CONFIG.FIXED_DT, car, onRoad);
      }
      this.boost.set(this.controls.boost);
      this.boostExhausted.set(this.controls.boostExhausted);
      if (this.stage) this.graphics.setNitro(this.controls.boosting && !attempt.result);
      this.distance.set(distance);
      this.stopMeters.set(attempt.stopMeters);
      this.insideStop.set(attempt.insideStop);
      this.speed.set(car.groundSpeed());
      this.gear.set(car.drifting ? 'DRIFT' : car.speed < -0.5 ? 'R' : 'D');
      this.driftState.set(car.driftSpinT > 0 ? 'spin' : car.drifting ? 'on' : 'off');
      this.driftRatio.set(Math.max(-1, Math.min(1, car.slipAngle / car.driftSpinSlip)));
      this.degrees.set(Math.round(Math.abs(car.slipAngle) * 180 / Math.PI));
      this.driftPoints.set(attempt.points);
      if (this.gate !== attempt.gate) this.showGates(attempt.gate);
      this.gate = attempt.gate;
      if (attempt.result) {
        this.result.set(attempt.result);
        const best = this.records()[this.index()], value = attempt.result.value;
        if (!this.stage && attempt.result.stars && (best === undefined || (attempt.course.drift ? value > best : value < best))) {
          this.records.update(records => ({ ...records, [this.index()]: value }));
        }
        this.audio.aplicarPausa(true);
        this.screen.set('result');
      }
    }
    if (this.screen() === 'drive') {
      const state = this.audioState;
      state.boosting = this.controls.boosting;
      state.speed = car.speed;
      state.skid = car.drifting;
      state.throttle = this.controls.input.throttle;
      state.vType = car.type;
      state.proceduralEngine = this.audio.vehicleTelemetry(car, this.controls.input, attempt.time);
      this.audio.update(dt, state);
    }
    car.syncMesh(this.factory.lampMatTail, this.factory.lampMatBrake, dt);
    if (this.stage) {
      this.roadHud.set(this.stage.route.telemetry(car.pos.x, car.pos.y, car));
      this.stage.update(car.pos.x, car.pos.y);
      this.graphics.updateFx(dt);
      if (this.controls.boosting && this.screen() === 'drive') fireNitroExhaust(car, this.graphics);
    }
    this.graphics.updateCamera(dt, car.pos.x, car.pos.y, car.vel.x, car.vel.y, false, car.angle, car.roadY, this.stage ? car.roadY : 0);
    this.graphics.updatePlayerMarker(dt, true, car.pos.x, car.roadY + car.spec.hgt, car.pos.y);
    if (!this.stage) this.city.updateLights(car.pos.x, car.pos.y);
    this.graphics.render(dt, car);
  }
}
