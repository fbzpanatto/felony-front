import { Injectable, computed, inject, signal } from '@angular/core';
import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { SUPERBIKE_RACE_PAINTS } from '../../../models/vehicle-paints';
import { SerraFog } from '../../graphics/campos-atmosphere';
import { mountainAssets, type ForestAssets } from '../../places/campos-town/forest-assets';
import { AudioService, type AudioState } from '../../audio.service';
import { CatalogService } from '../../catalog.service';
import { GameStateService } from '../../game-state.service';
import { GraphicsService } from '../../graphics.service';
import { VehicleFactoryService } from '../../vehicle-factory.service';
import { fireNitroExhaust } from '../../game/nitro-exhaust';
import { integrity } from '../../game/integrity';
import { playerWallEffects } from '../../game/player-wall-effects';
import { updateTownHeadlights } from '../../places/campos-town/town-headlights';
import { cycleNeon, updateNeon } from '../../vehicles/neon';
import { RaceRider } from '../../vehicles/stylized/moto/race-rider';
import { riderSuitReady } from '../../vehicles/stylized/moto/rider-suit';
import { challengeVehicleSpec } from '../challenge-vehicle';
import { DriftRanking } from '../drift-ranking';
import { DriftRun, encodeKeys } from '../drift-run';
import { DriftSetup } from '../drift-setup';
import { TyreContactService } from '../tyre-contact.service';
import { loadCircuit } from './circuit-pack';
import { circuitVehicles } from './circuit-vehicles';
import { circuitStage, type CircuitStage } from './circuit-stage';
import { CircuitSuspension } from './circuit-suspension';
import { CircuitSpray } from './circuit-spray';
import { CircuitTrail } from './circuit-trail';
import { CircuitImprints } from './circuit-imprints';
import { CircuitTread } from './circuit-tread';
import { LAPS, LapTimer, circuitTick, type LapRecord } from './lap-timer';

type Screen = 'closed' | 'list' | 'drive' | 'paused' | 'result';
const DRIVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'];

@Injectable({ providedIn: 'root' })
export class CircuitService {
  readonly screen = signal<Screen>('closed');
  readonly ready = signal(false);
  readonly notice = signal('');
  readonly laps = LAPS;
  private readonly catalog = inject(CatalogService);
  private readonly graphics = inject(GraphicsService);
  private readonly factory = inject(VehicleFactoryService);
  private readonly tyres = inject(TyreContactService);
  private readonly audio = inject(AudioService);
  private readonly settings = inject(GameStateService);
  readonly setup = new DriftSetup(() => this.catalog.rules?.garage.maxPfPerVehicle ?? 100, circuitVehicles);
  readonly ranking = new DriftRanking();
  readonly racePaint = signal<typeof SUPERBIKE_RACE_PAINTS[number]>(SUPERBIKE_RACE_PAINTS[0]);
  readonly vehicleEntry = computed(() => {
    const entry = circuitVehicles.find(vehicle => vehicle.id === this.setup.car())!;
    return entry.id === 'superbike' ? { ...entry, livery: this.racePaint() } : entry;
  });
  readonly vehicleSpec = computed(() => challengeVehicleSpec(this.catalog.specDe(this.setup.car()), this.setup.build()));
  readonly cameraExperiment = this.graphics.mountainCameraExperiment.asReadonly();

  readonly count = signal(3);
  readonly lap = signal(1);
  readonly lapMs = signal(0);
  readonly totalMs = signal(0);
  readonly bestMs = signal<number | null>(null);
  readonly lastLap = signal<LapRecord | null>(null);
  readonly invalid = signal(false);
  readonly corner = signal('');
  readonly results = signal<LapRecord[]>([]);
  readonly speed = signal(0);
  readonly gear = signal('D');
  readonly boost = signal(100);
  readonly boostExhausted = signal(false);
  private readonly hp = signal(100);
  private readonly maxHp = signal(100);
  readonly health = integrity(this.hp, this.maxHp);

  private stage?: CircuitStage;
  private forest?: ForestAssets;
  private run?: DriftRun;
  private rider?: RaceRider;
  private suspension?: CircuitSuspension;
  private spray?: CircuitSpray;
  private trail?: CircuitTrail;
  private imprints?: CircuitImprints;
  private readonly tread = new CircuitTread();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private timer?: LapTimer;
  private readonly keys: Record<string, boolean> = {};
  private countdown = 3;
  private accum = 0;
  private sky?: Pick<THREE.Scene, 'background' | 'fog'>;
  private previousFar = this.graphics.chaseFar;
  private readonly audioState: AudioState = {
    driving: true, speed: 0, skid: false, heat: 0, copDist: Infinity, copPan: 0, heliDist: Infinity, heliPan: 0,
  };
  private readonly wheelSurface = (x: number, z: number) => {
    const { route, pavement } = this.stage!;
    const { finish } = route.surfaceSample(x, z);
    return this.tyres.surface(finish, pavement.height(x, z));
  };

  open(): void {
    this.clear();
    this.notice.set('');
    this.audio.aplicarPausa(true);
    this.screen.set('list');
    if (this.ready()) return;
    Promise.all([loadCircuit(), mountainAssets()]).then(([, forest]) => {
      this.forest = forest ?? undefined;
      this.ready.set(true);
    })
      .catch(() => this.notice.set('Falha ao carregar Interlagos. Reabra o desafio para tentar de novo.'));
  }

  close(): void {
    this.clear();
    this.audio.aplicarPausa(this.settings.isPaused());
    this.setup.stock();
    this.screen.set('closed');
  }

  start(): void {
    if (!this.ready()) return;
    this.clear();
    const stage = this.stage = circuitStage(this.graphics.mat, this.forest);
    const scene = this.graphics.scene;
    this.sky = { background: scene.background, fog: scene.fog };
    this.previousFar = this.graphics.chaseFar;
    this.graphics.chaseFar = 9000;
    scene.fog = new SerraFog('city');
    scene.fog.density = .00145;
    scene.background = scene.fog.color;
    scene.add(stage.mesh);
    const { id, livery } = this.vehicleEntry();
    const run = this.run = new DriftRun(stage.route, id, this.vehicleSpec(), this.settings.keyboardThrottle(), livery, {}, this.tyres);
    const track = stage.route.pack.track;
    this.timer = new LapTimer(track.length, track.start);
    this.ranking.start({ track: 'interlagos', direction: 'down', carId: id }, this.setup.levels(), run);
    this.factory.createMesh(run.car, scene);
    this.suspension = new CircuitSuspension(run.car, stage.pavement);
    if (run.contact) {
      this.spray ??= new CircuitSpray();
      this.imprints ??= new CircuitImprints();
      this.trail = new CircuitTrail(run.contact, this.spray, stage.pavement);
      scene.add(this.spray.group, this.imprints.mesh);
    }
    if (id === 'superbike') {
      void riderSuitReady().then(() => {
        if (this.run === run) this.rider = new RaceRider(run.car.body, run.car.frontWheelPivots[0], run.car.color);
      });
    }
    this.graphics.resetCamera();
    this.graphics.updateCamera(60, run.car.pos.x, run.car.pos.y, 0, 0, false, run.car.angle, run.car.roadY, run.car.roadY);
    this.accum = 0;
    this.countdown = 3;
    this.count.set(3);
    this.lap.set(1);
    this.lapMs.set(0);
    this.totalMs.set(0);
    this.bestMs.set(null);
    this.lastLap.set(null);
    this.invalid.set(false);
    this.results.set([]);
    this.hp.set(run.car.hp);
    this.maxHp.set(run.car.maxHp);
    this.audio.init();
    this.audio.resume();
    this.audio.aplicarPausa(false);
    this.screen.set('drive');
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

  toggleCameraExperiment(): void {
    const iso = this.graphics.activeCamera instanceof THREE.OrthographicCamera;
    this.graphics.setDriveCamera(iso ? 2 : this.cameraExperiment() ? 0 : 1);
  }

  key(event: KeyboardEvent, pressed: boolean): void {
    if (this.screen() !== 'drive') return;
    if (event.code === 'KeyY' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (pressed && !event.repeat) this.toggleCameraExperiment();
      return;
    }
    if (event.code === 'KeyN' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (pressed && !event.repeat && this.run) cycleNeon(this.run.car);
      return;
    }
    if (!DRIVE_KEYS.includes(event.code)) return;
    if (event.target instanceof HTMLButtonElement && event.code === 'Space') return;
    event.preventDefault();
    this.keys[event.code] = pressed;
  }

  frame(dt: number, headlamps?: number): void {
    const { stage, run, timer } = this;
    if (!stage || !run || !timer || this.screen() === 'paused') return;
    const { car, controls } = run;
    if (this.screen() === 'drive' && !document.hidden) {
      const quality = this.settings.quality();
      const density = (quality === 'LOW' ? CONFIG.QUALITY.low : quality === 'MEDIUM' ? CONFIG.QUALITY.medium : CONFIG.QUALITY.high).particles;
      this.accum += dt;
      while (this.accum >= CONFIG.FIXED_DT && !timer.done) {
        this.accum -= CONFIG.FIXED_DT;
        if (this.countdown > 0) {
          this.countdown -= CONFIG.FIXED_DT;
          this.count.set(Math.max(0, Math.ceil(this.countdown)));
          continue;
        }
        const laps = timer.laps.length;
        const key = encodeKeys(this.keys);
        circuitTick(stage.route, run, timer, key);
        this.trail?.step(car, CONFIG.FIXED_DT, density);
        if (run.contact) {
          this.imprints?.step(CONFIG.FIXED_DT, run.contact.wheels, stage.pavement);
          for (const w of run.contact.wheels) {
            if (w.hit > .08) this.audio.kerb(w.hit, w.x, w.front);
          }
        }
        this.ranking.append(key, run);
        if (timer.laps.length > laps) this.lastLap.set(timer.laps.at(-1)!);
        this.graphics.fxY = car.roadY;
        this.graphics.driftMarks(car, this.wheelSurface);
        car.drawEffects(this.graphics);
        playerWallEffects(car, run.impact, this.graphics, this.audio);
        if (!car.alive) break;
      }
      this.lap.set(timer.lap);
      this.lapMs.set(Math.round(timer.current));
      this.totalMs.set(Math.round(timer.elapsed));
      this.bestMs.set(timer.best);
      this.invalid.set(timer.invalid);
      this.corner.set(stage.cornerAt(car.pos.x, car.pos.y));
      this.boost.set(controls.boost);
      this.boostExhausted.set(controls.boostExhausted);
      this.graphics.setNitro(controls.boosting);
      this.hp.set(car.hp);
      this.speed.set(car.groundSpeed());
      this.gear.set(controls.boosting ? 'N2O' : car.drifting ? 'DRIFT' : car.speed < -0.5 ? 'R' : 'D');
      if (timer.done || !car.alive) {
        this.results.set([...timer.laps]);
        if (timer.done && timer.best !== null) this.ranking.finish(run);
        else if (timer.done) this.ranking.message.set('Nenhuma volta válida: nada a registrar.');
        this.graphics.setNitro(false);
        this.audio.aplicarPausa(true);
        this.screen.set('result');
      }
    }
    if (this.screen() === 'drive') {
      const state = this.audioState;
      state.boosting = controls.boosting;
      state.speed = car.speed;
      state.skid = this.tyres.skid(run);
      state.proceduralEngine = this.audio.vehicleTelemetry(car, controls.input, timer.elapsed / 1000);
      this.audio.update(dt, state);
      if (this.trail && !document.hidden) this.audio.tyreNoise(this.trail.tyres, this.trail.speed);
    }
    car.syncMesh(this.factory.lampMatTail, this.factory.lampMatBrake, dt);
    const contact = this.screen() === 'drive' ? this.trail : undefined;
    if (!contact) this.spray?.advance(dt);
    this.spray?.draw();
    this.suspension?.update(dt, contact);
    if (run.contact) this.tread.draw(car, run.contact);
    this.rider?.update(car.roll, car.speed, car.braking, dt);
    if (headlamps !== undefined) updateTownHeadlights(car, null, headlamps);
    updateNeon(car, dt, this.wheelSurface);
    this.graphics.updateFx(dt);
    if (controls.boosting && this.screen() === 'drive') fireNitroExhaust(car, this.graphics);
    const level = car.mesh.position.y;
    this.graphics.updateCamera(dt, car.pos.x, car.pos.y, car.vel.x, car.vel.y, false, car.angle, level, level);
    if (contact && !this.reducedMotion.matches) {
      const camera = this.graphics.activeCamera;
      camera.translateY(THREE.MathUtils.clamp(contact.heave * 4, -.05, .05));
      camera.rotateX(THREE.MathUtils.clamp(-contact.pitch * .55, -.006, .006));
      camera.rotateZ(THREE.MathUtils.clamp(contact.roll * .48, -.006, .006));
    }
    this.graphics.updatePlayerMarker(dt, true, car.pos.x, level + car.spec.hgt, car.pos.y);
    this.graphics.render(dt, car);
  }

  private clearKeys(): void {
    for (const key of Object.keys(this.keys)) delete this.keys[key];
  }

  private clear(): void {
    this.tread.reset();
    this.imprints?.reset();
    this.imprints?.mesh.removeFromParent();
    if (this.trail) {
      this.audio.tyreNoise([], 0);
      this.trail.spray.reset();
      this.trail.spray.group.removeFromParent();
      this.trail = undefined;
    }
    this.rider?.dispose();
    this.rider = undefined;
    this.suspension = undefined;
    this.run?.car.dispose(this.graphics.scene);
    if (this.stage) {
      this.graphics.resetFx();
      this.graphics.fxY = 0;
      this.graphics.resetCamera();
      this.graphics.setNitro(false);
      this.graphics.scene.remove(this.stage.mesh);
      this.graphics.chaseFar = this.previousFar;
      if (this.sky) Object.assign(this.graphics.scene, this.sky);
    }
    this.sky = undefined;
    this.stage = undefined;
    this.run = undefined;
    this.timer = undefined;
    this.clearKeys();
  }
}
