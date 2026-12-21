import { SerraFog } from '../graphics/campos-atmosphere';
import { sceneInk } from '../graphics/anime-light';
import { updateTownHeadlights } from '../places/campos-town/town-headlights';
import { DriftGhost } from './drift-ghost';
import { gutterHeight } from '../graphics/gutter-height';
import { cycleNeon, updateNeon } from '../vehicles/neon';
import { DriftRun, encodeKeys } from './drift-run';
import { DriftRanking } from './drift-ranking';
import { integrity } from '../game/integrity';
import { playerWallEffects } from '../game/player-wall-effects';
import { mountainAssets, type ForestAssets } from '../places/campos-town/forest-assets';
import { Injectable, computed, inject, signal } from '@angular/core';
import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { AudioService, type AudioState } from '../audio.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { VehicleFactoryService } from '../vehicle-factory.service';
import { fireNitroExhaust } from '../game/nitro-exhaust';
import { CatalogService } from '../catalog.service';
import { DriftSetup, driftCars } from './drift-setup';
import { Attempt } from './attempt';
import { challengeVehicleSpec } from './challenge-vehicle';
import { courseMarkers } from './course-markers';
import { mountainOrigin, type SerraDirection } from './mountain/campos-data';
import { driftRules, type MountainRoute } from './mountain/campos-route';
import { roadBends } from '../places/real-road/real-road';
import { loadTrack, mountainSurvey, tracks, type DriftTrack } from './mountain/mountain-tracks';
import { mountainStage } from './mountain/campos-scene';

type Screen = 'closed' | 'list' | 'drive' | 'paused' | 'result';

@Injectable({ providedIn: 'root' })
export class ChallengeService {
  readonly screen = signal<Screen>('closed');
  readonly track = signal<DriftTrack>('sp123');
  readonly mountain = computed(() => tracks[this.track()]);
  readonly direction = signal<SerraDirection>('down');
  readonly roadHud = signal<ReturnType<MountainRoute['telemetry']>>(null);
  readonly mountainReady = signal(false);
  readonly survey = computed(() => this.mountainReady() ? mountainSurvey(this.track(), this.direction()) : null);
  readonly routeInfo = computed(() => {
    const survey = this.survey();
    if (!survey) return { startKm: 0, endKm: 0, length: 0 };
    const { startKm, endKm } = survey.properties;
    return { startKm, endKm, length: roadBends(survey.bendAxis, mountainOrigin, survey.bendNodes).length };
  });
  private mountainSky?: Pick<THREE.Scene, 'background' | 'fog'>;
  private forest?: ForestAssets;
  private readonly wheelSurface = (x: number, z: number) => {
    const route = this.stage!.route;
    const road = route.surfaceSample(x, z);
    const y = road.offset > road.radius ? gutterHeight(road.height, x, z, route.gutterProbe) : road.height;
    return { y, grass: road.offset > road.radius && y === road.height };
  };
  private stage?: ReturnType<typeof mountainStage>;
  readonly rules = driftRules;
  private readonly catalog = inject(CatalogService);
  readonly ghost = inject(DriftGhost);
  readonly ranking = inject(DriftRanking);
  readonly setup = new DriftSetup(() => this.catalog.rules?.garage.maxPfPerVehicle ?? 100);
  readonly vehicleEntry = computed(() => driftCars.find(entry => entry.id === this.setup.car())!);
  readonly vehicleSpec = computed(() => challengeVehicleSpec(this.catalog.specDe(this.setup.car()), this.setup.build()));
  readonly timeMs = signal(0);
  private run?: DriftRun;
  readonly count = signal(3);
  readonly driftState = signal<'off' | 'on' | 'spin'>('off');
  readonly driftRatio = signal(0);
  readonly degrees = signal(0);
  readonly driftPoints = signal(0);
  readonly combo = signal(0);
  readonly award = signal<{ total: number; gain: number } | null>(null);
  readonly progress = signal(0);
  readonly driftMeters = signal(0);
  readonly averageDriftSpeed = signal<number | null>(null);
  readonly projectedSeconds = computed(() => {
    const progress = this.progress();
    return progress >= .01 ? Math.round(this.timeMs() / (1000 * progress)) : null;
  });
  readonly driftCredit = signal(0);
  readonly speedCredit = signal(0);
  readonly timeCredit = signal(0);
  readonly gear = signal('D');
  private readonly hp = signal(100);
  private readonly maxHp = signal(100);
  readonly health = integrity(this.hp, this.maxHp);
  readonly speed = signal(0);
  readonly boost = signal(100);
  readonly boostExhausted = signal(false);
  private gate = 0;
  readonly remaining = signal(0);
  readonly remainingKm = computed(() => (Math.ceil(this.remaining() / 10) / 100).toFixed(2).replace('.', ',') + ' km');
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

  readonly notice = signal('');
  private markers?: THREE.Group;
  private readonly keys: Record<string, boolean> = {};
  private countdown = 3;
  private accum = 0;

  chooseTrack(track: DriftTrack): void {
    if (this.track() === track) return;
    this.ghost.clear();
    this.mountainReady.set(false);
    this.track.set(track);
    this.notice.set('');
    this.prepareTrack();
  }

  private prepareTrack(): void {
    const track = this.track();
    if (!this.mountainReady()) {
      void Promise.all([loadTrack(track), mountainAssets()]).then(([, assets]) => {
        if (track !== this.track()) return;
        this.forest = assets ?? undefined;
        this.mountainReady.set(true);
      }).catch(() => {
        if (track !== this.track()) return;
        this.notice.set('Falha ao carregar a serra. Reabra o desafio para tentar de novo.');
      });
    } else if (!this.forest) {
      void mountainAssets().then(assets => { if (assets) this.forest = assets; });
    }
  }

  open(): void {
    this.clearCar();
    this.notice.set('');
    this.prepareTrack();
    this.audio.aplicarPausa(true);
    this.screen.set('list');
  }

  chooseDirection(direction: SerraDirection): void {
    if (direction !== this.direction()) this.ghost.clear();
    this.direction.set(direction);
  }

  close(): void {
    this.ghost.clear();
    this.clearCar();
    this.notice.set('');
    this.audio.aplicarPausa(this.settings.isPaused());
    this.setup.stock();
    this.screen.set('closed');
  }

  start(): void {
    if (!this.mountainReady() || this.ghost.loading()) return;
    this.clearCar();
    this.stage = mountainStage(this.track(), this.direction(), this.graphics.mat, this.forest);
    const route = this.stage.route.course;
    this.notice.set('');
    const scene = this.graphics.scene;
    this.mountainSky = { background: scene.background, fog: scene.fog };
    scene.fog = new SerraFog();
    scene.background = scene.fog.color;
    scene.add(this.stage.mesh);

    this.markers = courseMarkers(route, this.mountain().markerInterval);
    const heights = this.stage.route.heights;
    this.markers.children.forEach(gate => gate.position.y = heights[gate.userData['gate'] + 1]);
    this.graphics.scene.add(this.markers);
    this.showGates(0);
    const { id, livery } = this.vehicleEntry();
    this.run = new DriftRun(this.stage.route, id, this.vehicleSpec(), this.settings.keyboardThrottle(), livery);
    const { car } = this.run;
    this.ranking.start({ track: this.track(), direction: this.direction(), carId: id }, this.setup.levels(), this.run);
    this.timeMs.set(0);
    this.roadHud.set(this.stage.route.telemetry(...route.start));
    this.factory.createMesh(car, this.graphics.scene);
    this.ghost.attach(scene);
    this.graphics.resetCamera();
    this.graphics.updateCamera(1, car.pos.x, car.pos.y, 0, 0, false, car.angle, car.roadY, car.roadY);
    this.accum = 0;
    this.countdown = 3;
    this.count.set(3);
    this.remaining.set(route.length);
    this.driftState.set('off');
    this.driftPoints.set(0);
    this.combo.set(0);
    this.award.set(null);
    this.progress.set(0);
    this.driftMeters.set(0);
    this.averageDriftSpeed.set(null);
    this.driftCredit.set(0);
    this.speedCredit.set(0);
    this.timeCredit.set(0);
    this.gear.set('D');
    this.hp.set(car.hp);
    this.maxHp.set(car.maxHp);
    this.speed.set(0);
    this.boost.set(this.run.controls.boost);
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
    const ahead = this.mountain().markerInterval * 2;
    gates.forEach(gate => {
      const index = gate.userData['gate'] as number;
      gate.visible = index >= next && index <= next + ahead;
    });
  }

  private clearCar(): void {
    this.ghost.detach();
    this.run?.car.dispose(this.graphics.scene);
    if (this.markers) this.graphics.scene.remove(this.markers);
    if (this.stage) {
      this.graphics.resetFx();
      this.graphics.fxY = 0;
      this.graphics.resetCamera();
      this.graphics.setNitro(false);
      this.graphics.scene.remove(this.stage.mesh);
      if (this.mountainSky) Object.assign(this.graphics.scene, this.mountainSky);
      this.mountainSky = undefined;
    }
    this.stage = undefined;
    this.run = undefined;
    this.markers = undefined;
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
    if (event.code === 'KeyN' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (pressed && !event.repeat && this.run) cycleNeon(this.run.car);
      return;
    }
    const nitro = event.code === 'ShiftLeft' || event.code === 'ShiftRight';
    if (nitro || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space'].includes(event.code)) {
      if (event.target instanceof HTMLButtonElement && event.code === 'Space') return;
      event.preventDefault();
      this.keys[event.code] = pressed;
    }
  }

  frame(dt: number, headlamps?: number): void {
    const run = this.run;
    if (!this.stage || !run || this.screen() === 'paused') return;
    const { car, attempt, controls } = run;
    if (this.screen() === 'drive' && !document.hidden) {
      this.accum += dt;
      while (this.accum >= CONFIG.FIXED_DT && !attempt.result) {
        this.accum -= CONFIG.FIXED_DT;
        if (this.countdown > 0) {
          this.countdown -= CONFIG.FIXED_DT;
          this.count.set(Math.max(0, Math.ceil(this.countdown)));
          continue;
        }
        const key = encodeKeys(this.keys);
        run.tick(key);
        this.ranking.record(key, run);
        if (car.gutter?.impact) {
          this.audio.gutter(car.gutter.impact);
          this.graphics.addShake(.08 * car.gutter.impact);
        }
        this.graphics.fxY = car.roadY;
        this.graphics.driftMarks(car, this.wheelSurface);
        car.drawEffects(this.graphics);
        playerWallEffects(car, run.impact, this.graphics, this.audio);
      }
      this.timeMs.set(run.timeMs);
      this.boost.set(controls.boost);
      this.boostExhausted.set(controls.boostExhausted);
      this.graphics.setNitro(controls.boosting && !attempt.result);
      this.remaining.set(attempt.remaining);
      this.hp.set(car.hp);
      this.speed.set(car.groundSpeed());
      this.gear.set(controls.boosting ? 'N2O' : car.drifting ? 'DRIFT' : car.speed < -0.5 ? 'R' : 'D');
      this.driftState.set(car.driftSpinT > 0 ? 'spin' : car.drifting ? 'on' : 'off');
      this.driftRatio.set(Math.max(-1, Math.min(1, car.slipAngle / car.driftSpinSlip)));
      this.degrees.set(Math.round(Math.abs(car.slipAngle) * 180 / Math.PI));
      this.progress.set(attempt.progress);
      const gain = attempt.points - this.driftPoints();
      if (gain > 0 && !attempt.result) this.award.set({ total: attempt.points, gain });
      this.driftPoints.set(attempt.points);
      this.combo.set(attempt.score.combo);
      const score = attempt.score;
      this.driftMeters.set(score.driftMeters);
      this.averageDriftSpeed.set(score.averageDriftSpeed);
      if (this.gate !== attempt.gate) this.showGates(attempt.gate);
      this.gate = attempt.gate;
      if (attempt.result) {
        this.driftCredit.set(score.driftPoints);
        this.speedCredit.set(score.speedPoints);
        this.timeCredit.set(score.timePoints);
        this.result.set(attempt.result);
        this.audio.aplicarPausa(true);
        this.screen.set('result');
      }
    }
    if (this.screen() === 'drive') {
      const state = this.audioState;
      state.boosting = controls.boosting;
      state.speed = car.speed;
      state.skid = car.drifting;
      state.proceduralEngine = this.audio.vehicleTelemetry(car, controls.input, attempt.time);
      this.audio.update(dt, state);
    }
    car.syncMesh(this.factory.lampMatTail, this.factory.lampMatBrake, dt);
    if (headlamps !== undefined) {
      updateTownHeadlights(car, null, headlamps);
      const { fog, background } = this.graphics.scene;
      if (fog instanceof SerraFog && background instanceof THREE.Color) {
        fog.followRoute(background, sceneInk.inkNight.value, car.pos.x, car.pos.y);
      }
    }
    this.ghost.draw(run.ticks, car);
    updateNeon(car, dt, this.wheelSurface);
    this.roadHud.set(this.stage.route.telemetry(car.pos.x, car.pos.y, car));
    this.stage.update(car.pos.x, car.pos.y);
    this.graphics.updateFx(dt);
    if (controls.boosting && this.screen() === 'drive') fireNitroExhaust(car, this.graphics);
    this.graphics.updateCamera(dt, car.pos.x, car.pos.y, car.vel.x, car.vel.y, false, car.angle, car.roadY, car.roadY);
    this.graphics.updatePlayerMarker(dt, true, car.pos.x, car.roadY + car.spec.hgt, car.pos.y);
    this.graphics.render(dt, car);
  }
}
