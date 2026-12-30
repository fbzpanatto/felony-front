import { ControlsService } from '../../game/controls.service';
import { gamepad } from '../../game/gamepad';
import { mouseSteering } from '../../game/mouse-steering';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { WRECK } from '../../../models/engine-wear';
import { SUPERBIKE_RACE_PAINTS } from '../../../models/vehicle-paints';
import { SerraFog } from '../../graphics/campos-atmosphere';
import { mountainAssets, type ForestAssets } from '../../places/campos-town/forest-assets';
import { AudioService, type AudioState } from '../../audio.service';
import { CatalogService } from '../../catalog.service';
import { GameStateService } from '../../game-state.service';
import { GraphicsService } from '../../graphics.service';
import { HoodCamera } from '../../graphics/hood-camera';
import { VehicleFactoryService } from '../../vehicle-factory.service';
import { fireNitroExhaust } from '../../game/nitro-exhaust';
import { integrity } from '../../game/integrity';
import { playerWallEffects } from '../../game/player-wall-effects';
import { updateTownHeadlights } from '../../places/campos-town/town-headlights';
import { cycleNeon, updateNeon } from '../../vehicles/neon';
import { RaceRider } from '../../vehicles/stylized/moto/race-rider';
import { riderSuitReady } from '../../vehicles/stylized/moto/rider-suit';
import { challengeVehicleSpec } from '../challenge-vehicle';
import { DriftGhost } from '../drift-ghost';
import { DriftRun, encodeKeys } from '../drift-run';
import { DriftSetup } from '../drift-setup';
import { TyreContactService } from '../tyre-contact.service';
import { loadCircuit } from './circuit-pack';
import { circuitVehicles } from './circuit-vehicles';
import { circuitStage, type CircuitStage } from './circuit-stage';
import type { CircuitRoute } from './circuit-track';
import type { RaceMode, RoomCourse } from '../../api/drift-api.service';
import { CircuitSuspension } from './circuit-suspension';
import { CircuitRace } from './circuit-race';
import { LapRanking } from './lap-ranking';
import { circuitTick, gridBox, gridStart, launch, type LapRecord, type LapTimer } from './lap-timer';
import type { RaceHost } from './race-host';
import type { Standing } from './race-order';
import { RaceRoom, type RaceView } from './race-room.service';
import { Sectors, lapSplits } from '../sectors';

type Screen = 'closed' | 'list' | 'drive' | 'paused' | 'result';
const push = new THREE.Vector2();
const DRIVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyX', 'KeyZ'];

@Injectable({ providedIn: 'root' })
export class CircuitService implements RaceHost {
  readonly screen = signal<Screen>('closed');
  readonly ready = signal(false);
  readonly notice = signal('');
  private readonly catalog = inject(CatalogService);
  private readonly graphics = inject(GraphicsService);
  private readonly factory = inject(VehicleFactoryService);
  private readonly tyres = inject(TyreContactService);
  private readonly audio = inject(AudioService);
  private readonly settings = inject(GameStateService);
  private readonly camera = inject(ControlsService).camera;
  readonly setup = new DriftSetup(() => this.catalog.rules?.garage.maxPfPerVehicle ?? 100, circuitVehicles);
  readonly ranking = inject(LapRanking);
  readonly online = inject(RaceRoom);
  readonly mode = signal<'solo' | 'online'>('solo');
  readonly raceMode = signal<RaceMode>('circuit').asReadonly();
  readonly place = signal('Interlagos').asReadonly();
  readonly course = signal<RoomCourse>({ track: 'interlagos', direction: 'down' }).asReadonly();
  /** The car on track belongs to an online race. */
  readonly racing = signal(false);
  readonly standings = signal<Standing[]>([]);
  readonly count = signal('');
  readonly laps = signal(0);
  readonly ghost = inject(DriftGhost);
  private readonly sectors = inject(Sectors);
  readonly racePaint = signal<typeof SUPERBIKE_RACE_PAINTS[number]>(SUPERBIKE_RACE_PAINTS[0]);
  readonly vehicleEntry = computed(() => {
    const entry = circuitVehicles.find(vehicle => vehicle.id === this.setup.car())!;
    return entry.id === 'superbike' ? { ...entry, livery: this.racePaint() } : entry;
  });
  readonly vehicleSpec = computed(() => challengeVehicleSpec(this.catalog.specDe(this.setup.car()), this.setup.build()));
  readonly cameraExperiment = this.graphics.mountainCameraExperiment.asReadonly();

  readonly approach = signal(true);
  readonly lap = signal(1);
  readonly lapMs = signal(0);
  readonly totalMs = signal(0);
  readonly bestMs = signal<number | null>(null);
  readonly lastLap = signal<LapRecord | null>(null);
  readonly invalid = signal(false);
  readonly penalty = signal(0);
  readonly corner = signal('');
  readonly speed = signal(0);
  readonly gear = signal('D');
  readonly boost = signal(100);
  readonly boostExhausted = signal(false);
  private readonly hp = signal(100);
  private readonly maxHp = signal(100);
  readonly health = integrity(this.hp, this.maxHp);
  readonly failure = computed(() => this.hp() > 0 ? '' : this.run?.controls.powertrain.broken ? 'Motor quebrado' : 'Carro destruído');

  private stage?: CircuitStage;
  private forest?: ForestAssets;
  private run?: DriftRun;
  private rider?: RaceRider;
  private suspension?: CircuitSuspension;
  private readonly effects = this.tyres.effects.create();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private timer?: LapTimer;
  private readonly keys: Record<string, boolean> = {};
  private accum = 0;
  private lapTick = 0;
  private sky?: Pick<THREE.Scene, 'background' | 'fog'>;
  private previousFar = this.graphics.chaseFar;
  private readonly audioState: AudioState = {
    driving: true, speed: 0, skid: false, heat: 0, copDist: Infinity, copPan: 0, heliDist: Infinity, heliPan: 0,
    solid: (x, z) => !!this.stage?.route.rails.push(x, z, .75, push),
  };
  private race?: CircuitRace;
  private readonly wheelSurface = (x: number, z: number) => {
    const { route, pavement } = this.stage!;
    const { finish } = route.surfaceSample(x, z);
    return this.tyres.surface(finish, pavement.height(x, z));
  };

  constructor() {
    this.online.started.subscribe(race => { if (this.screen() !== 'closed') this.start(race); });
    this.online.lost.subscribe(() => { if (this.race) this.open(); });
    effect(() => { if (this.screen() !== 'closed') this.online.car(this.setup.car()); });
  }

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
    this.ghost.clear();
    this.clear();
    this.online.leave();
    this.mode.set('solo');
    this.audio.aplicarPausa(this.settings.isPaused());
    this.setup.stock();
    this.screen.set('closed');
  }

  /** A flying lap session, or a place on the grid of an online race. */
  start(race?: RaceView): void {
    if (!this.ready() || (this.ghost.loading() && !race)) return;
    const me = race && this.online.racer();
    if (race && !me) return;
    this.clear();
    if (me) this.setup.select(me.carId);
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
    if (race && me) {
      this.timer = gridStart(stage.route, run, me.slot, race.total);
      const { route } = stage;
      this.race = new CircuitRace(this.online, race, me, {
        length: route.pack.track.length, height: (x, z) => route.surfaceSample(x, z).height, box: (slot, halfLen) => gridBox(route, slot, halfLen),
      }, scene, this.factory);
    } else this.timer = launch(stage.route, run);
    this.racing.set(!!race);
    this.laps.set(race?.total ?? 0);
    this.standings.set([]);
    this.count.set('');
    this.ranking.start(id, this.setup.levels(), run.throttle, race?.greenAt);
    this.sectors.start({ track: 'interlagos', direction: 'down' }, (lap, ms) => lapSplits(stage.route, lap, ms));
    this.factory.createMesh(run.car, scene);
    if (!race) this.ghost.attach(scene);
    this.suspension = new CircuitSuspension(run.car, stage.pavement);
    if (run.contact) this.effects.attach(scene, run.car, run.contact, stage.pavement, 'circuit');
    if (id === 'superbike') {
      void riderSuitReady().then(() => {
        if (this.run === run) this.rider = new RaceRider(run.car.body, run.car.frontWheelPivots[0], run.car.color);
      });
    }
    this.camera.restore(this.graphics);
    this.graphics.updateCamera(60, run.car.pos.x, run.car.pos.y, 0, 0, false, run.car.angle, run.car.roadY, run.car.roadY, false, run.car);
    this.accum = 0;
    this.lapTick = 0;
    this.approach.set(!race);
    this.lap.set(1);
    this.lapMs.set(0);
    this.totalMs.set(0);
    this.bestMs.set(null);
    this.lastLap.set(null);
    this.invalid.set(false);
    this.penalty.set(0);
    this.hp.set(run.car.hp);
    this.maxHp.set(run.car.maxHp);
    this.audio.init();
    this.audio.resume();
    this.audio.aplicarPausa(false);
    this.screen.set('drive');
  }

  /** An online race goes on without the window: the car only loses its driver. */
  blur(): void {
    if (this.racing()) this.clearKeys();
    else this.pause();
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
    this.camera.cycle(this.graphics, 'circuit');
  }

  /** Leaves the race for good: the room marks the car as out. */
  quit(): void {
    this.online.out();
    this.open();
  }

  key(event: KeyboardEvent, pressed: boolean, code = event.code): void {
    if (this.screen() !== 'drive') return;
    if (code === 'KeyY' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (pressed && !event.repeat) this.toggleCameraExperiment();
      return;
    }
    if (code === 'KeyN' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (pressed && !event.repeat && this.run) cycleNeon(this.run.car);
      return;
    }
    if (!DRIVE_KEYS.includes(code)) return;
    if (event.target instanceof HTMLButtonElement && code === 'Space') return;
    event.preventDefault();
    if (code === 'Space' && this.run?.car.usesDriftBrake) return;
    this.keys[code] = pressed;
  }

  frame(dt: number, headlamps?: number): void {
    const { stage, run, timer, race } = this;
    if (!stage || !run || !timer || (this.screen() === 'paused' && !race)) return;
    const { car, controls } = run;
    // An online race never pauses: its menu opens over the moving car.
    const live = this.screen() === 'drive' || this.screen() === 'paused';
    if (live && !document.hidden) {
      const quality = this.settings.quality();
      this.accum += dt;
      if (race) this.accum = race.owed(run.ticks, () => this.coast(race, stage.route, run, timer)) * CONFIG.FIXED_DT;
      while (this.accum >= CONFIG.FIXED_DT && !timer.done) {
        this.accum -= CONFIG.FIXED_DT;
        const { approach } = timer, laps = timer.laps.length;
        const key = encodeKeys(this.keys, run.throttle.manual, mouseSteering.drive(gamepad.drive));
        circuitTick(stage.route, run, timer, key);
        if (controls.powertrain.broken > WRECK) car.damage(car.hp);
        if (this.sectors.lap(timer, run.timeMs)) this.audio.blip('checkpoint');
        this.effects.step(CONFIG.FIXED_DT, quality, run.flight.airborne);
        this.tyres.effects.landing(run.flight.landing, this.audio, this.graphics);
        if (run.contact) {
          for (const w of run.contact.wheels) {
            if (w.hit > .08) this.audio.kerb(w.hit, w.x, w.front);
          }
        }
        const finished = timer.laps.length > laps;
        this.ranking.append(key, finished);
        race?.report(car, run.ticks, timer.distance, true);
        if (finished) this.lastLap.set(timer.laps.at(-1)!);
        if (finished || approach !== timer.approach) this.lapTick = run.ticks;
        this.graphics.fxY = car.roadY;
        this.graphics.driftMarks(car, this.wheelSurface);
        car.drawEffects(this.graphics);
        playerWallEffects(car, run.impact, this.graphics, this.audio);
        if (!car.alive) break;
      }
      this.approach.set(timer.approach);
      this.lap.set(timer.lap);
      this.lapMs.set(Math.round(timer.current));
      this.totalMs.set(Math.round(timer.elapsed));
      this.bestMs.set(timer.best);
      this.invalid.set(timer.invalid);
      this.penalty.set(Math.ceil(timer.penalty / 1000));
      this.corner.set(stage.cornerAt(car.pos.x, car.pos.y));
      this.boost.set(controls.boost);
      this.boostExhausted.set(controls.boostExhausted);
      this.graphics.setNitro(controls.boosting);
      this.hp.set(car.hp);
      this.speed.set(car.groundSpeed());
      this.gear.set(controls.boosting ? 'N2O' : 'D');
      if (race && !car.alive) this.online.out();
      if (!car.alive || (race && this.raceEnded(race, timer))) {
        this.graphics.setNitro(false);
        this.audio.aplicarPausa(true);
        this.screen.set('result');
      }
    }
    if (race) {
      this.count.set(race.count);
      race.rank(this.standings);
    }
    const driving = live && this.screen() !== 'result';
    if (driving) {
      const state = this.audioState;
      state.boosting = controls.boosting;
      state.speed = car.speed;
      state.skid = this.tyres.skid(run);
      state.proceduralEngine = this.audio.vehicleTelemetry(car, controls.powertrain, timer.elapsed / 1000);
      this.audio.update(dt, state);
      this.effects.sound(this.audio, !document.hidden);
    }
    car.syncMesh(this.factory.lampMatTail, this.factory.lampMatBrake, dt);
    this.effects.draw(dt, driving);
    const contact = driving ? this.effects.trail : undefined;
    this.suspension?.update();
    this.rider?.update(car.roll, car.speed, car.braking, dt);
    if (race) race.draw(dt, car, this.graphics.activeCamera);
    else this.ghost.draw(timer.approach ? Infinity : run.ticks - this.lapTick, car);
    if (headlamps !== undefined) updateTownHeadlights(car, null, headlamps);
    updateNeon(car, dt, this.wheelSurface);
    this.graphics.updateFx(dt);
    if (controls.boosting && driving) fireNitroExhaust(car, this.graphics);
    const level = car.mesh.position.y;
    this.graphics.updateCamera(dt, car.pos.x, car.pos.y, car.vel.x, car.vel.y, false, car.angle, level, level, false, car);
    const camera = this.graphics.activeCamera;
    if (contact && !this.reducedMotion.matches && !(camera instanceof HoodCamera)) {
      camera.translateY(THREE.MathUtils.clamp(contact.heave * 4, -.05, .05));
      camera.rotateX(THREE.MathUtils.clamp(-contact.pitch * .55, -.006, .006));
      camera.rotateZ(THREE.MathUtils.clamp(contact.roll * .48, -.006, .006));
    }
    this.graphics.updatePlayerMarker(dt, true, car.pos.x, level + car.spec.hgt, car.pos.y);
    this.graphics.render(dt, car);
  }

  private coast(race: CircuitRace, route: CircuitRoute, run: DriftRun, timer: LapTimer): boolean {
    if (timer.done || !run.car.alive) return false;
    const idle = encodeKeys({}, run.throttle.manual), { length } = timer.laps;
    circuitTick(route, run, timer, idle);
    this.ranking.append(idle, timer.laps.length > length);
    race.report(run.car, run.ticks, timer.distance, false);
    return true;
  }

  private raceEnded(race: CircuitRace, timer: LapTimer): boolean {
    if (this.ranking.stopped()) this.online.out();
    return timer.done || this.ranking.stopped() || race.ended;
  }

  private clearKeys(): void {
    for (const key of Object.keys(this.keys)) delete this.keys[key];
  }

  private clear(): void {
    this.race?.dispose();
    this.race = undefined;
    this.racing.set(false);
    this.ghost.detach();
    this.effects.sound(this.audio, false);
    this.effects.reset();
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
