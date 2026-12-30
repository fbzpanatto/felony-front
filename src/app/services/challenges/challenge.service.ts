import { ControlsService } from '../game/controls.service';
import { gamepad } from '../game/gamepad';
import { mouseSteering } from '../game/mouse-steering';
import { loadCheers } from './mountain/fafe-cheers';
import { FafeTrail } from './mountain/fafe-trail';
import { rallySurface } from './mountain/fafe-contact';
import { updateTape } from './mountain/fafe-tape';
import { TyreContactService } from './tyre-contact.service';
import { RallySpectators } from './mountain/fafe-spectators';
import { rallyCars } from './drift-build';
import { loadFafeLand } from '../places/real-road/fafe-land';
import { loadWind } from './mountain/fafe-wind';
import { mountainHours, SerraFog } from '../graphics/campos-atmosphere';
import { sceneInk } from '../graphics/anime-light';
import { updateTownHeadlights } from '../places/campos-town/town-headlights';
import { DriftGhost } from './drift-ghost';
import { cycleNeon, updateNeon } from '../vehicles/neon';
import { DriftRun, encodeKeys } from './drift-run';
import { DriftRanking } from './drift-ranking';
import { Sectors, ghostSplits } from './sectors';
import { integrity } from '../game/integrity';
import { playerWallEffects } from '../game/player-wall-effects';
import { RailCrash } from './mountain/rail-crash';
import { forestAssets, mountainAssets, type ForestAssets } from '../places/campos-town/forest-assets';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { AudioService, type AudioState } from '../audio.service';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';
import { HoodCamera } from '../graphics/hood-camera';
import { VehicleFactoryService } from '../vehicle-factory.service';
import { fireNitroExhaust } from '../game/nitro-exhaust';
import { CatalogService } from '../catalog.service';
import { DriftSetup } from './drift-setup';
import { Attempt } from './attempt';
import type { RaceHost } from './circuit/race-host';
import { RaceRoom, type RaceView } from './circuit/race-room.service';
import { StageRace } from './mountain/stage-race';
import { challengeVehicleSpec } from './challenge-vehicle';
import { courseMarkers } from './course-markers';
import { mountainOrigin, type SerraDirection } from './mountain/campos-data';
import { driftRules, type MountainRoute } from './mountain/campos-route';
import { pastRail } from '../audio/passing';
import { roadBends } from '../places/real-road/real-road';
import { loadTrack, mountainSurvey, rallyTracks, runSurface, tracks, type ChallengeMode, type DriftTrack } from './mountain/mountain-tracks';
import { mountainStage } from './mountain/campos-scene';

type Screen = 'closed' | 'list' | 'drive' | 'paused' | 'result';

@Injectable({ providedIn: 'root' })
export class ChallengeService implements RaceHost {
  readonly screen = signal<Screen>('closed');
  readonly mode = signal<ChallengeMode>('drift');
  readonly modeTracks = computed(() => (Object.keys(tracks) as DriftTrack[])
    .filter(track => rallyTracks.has(track) === (this.mode() === 'rally')));
  readonly track = signal<DriftTrack>('sp123');
  readonly mountain = computed(() => tracks[this.track()]);
  readonly direction = signal<SerraDirection>('down');
  readonly roadHud = signal<ReturnType<MountainRoute['telemetry']>>(null);
  readonly mountainReady = signal(false);
  readonly online = inject(RaceRoom);
  /** The menu shows the online rooms. */
  readonly multiplayer = signal(false);
  /** The hour the player chose, or null for the one each track was painted at. */
  readonly hour = signal<number | null>(null);
  private readonly horizon = computed(() => { const track = this.track(); return track === 'sp123' ? 'mountains' : track; });
  readonly stageHour = computed(() => this.hour() ?? mountainHours[this.horizon()]);
  readonly raceMode = this.mode.asReadonly();
  readonly place = computed(() => this.mountain().name);
  readonly course = computed(() => ({ track: this.track(), direction: this.direction() }));
  readonly ready = this.mountainReady.asReadonly();
  readonly survey = computed(() => this.mountainReady() ? mountainSurvey(this.track(), this.direction()) : null);
  readonly routeInfo = computed(() => {
    const survey = this.survey();
    if (!survey) return { startKm: 0, endKm: 0, length: 0 };
    const { startKm, endKm } = survey.properties;
    return { startKm, endKm, length: roadBends(survey.bendAxis, mountainOrigin, survey.bendNodes, survey.bendRadius).length };
  });
  private previousFar = 0;
  private mountainSky?: Pick<THREE.Scene, 'background' | 'fog'>;
  private forest?: ForestAssets;
  private readonly wheelSurface = (x: number, z: number) => {
    const route = this.stage!.route;
    const { height, finish } = route.tarmac ? rallySurface(route, x, z, 0, this.tyres.terrain) : route.driftSurface(x, z, this.tyres.terrain);
    return this.tyres.surface(finish, height);
  };
  private stage?: ReturnType<typeof mountainStage>;
  readonly rules = driftRules;
  private readonly catalog = inject(CatalogService);
  private readonly tyres = inject(TyreContactService);
  readonly ghost = inject(DriftGhost);
  readonly ranking = inject(DriftRanking);
  private readonly race = new StageRace(this.online, this.ranking, inject(VehicleFactoryService));
  readonly racing = this.race.on.asReadonly();
  readonly standings = this.race.standings.asReadonly();
  readonly sectors = inject(Sectors);
  private readonly rail = new RailCrash();
  private readonly budget = () => this.catalog.rules?.garage.maxPfPerVehicle ?? 100;
  private readonly driftSetup = new DriftSetup(this.budget);
  private readonly rallySetup = new DriftSetup(this.budget, rallyCars);
  get setup() { return this.mode() === 'rally' ? this.rallySetup : this.driftSetup; }
  readonly vehicleEntry = computed(() => this.setup.vehicles.find(entry => entry.id === this.setup.car())!);
  readonly vehicleSpec = computed(() => challengeVehicleSpec(this.catalog.specDe(this.setup.car()), this.setup.build()));
  readonly timeMs = signal(0);
  private run?: DriftRun;
  readonly count = signal<number | string>(3);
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
  readonly failure = computed(() => this.result()?.reason ?? '');
  private readonly audio = inject(AudioService);
  private readonly audioState: AudioState = {
    driving: true, speed: 0, skid: false, heat: 0, copDist: Infinity, copPan: 0, heliDist: Infinity, heliPan: 0,
    solid: (x, z) => !this.run?.rally && pastRail(this.stage?.route.sample(x, z)),
  };
  private readonly graphics = inject(GraphicsService);
  readonly cameraExperiment = this.graphics.mountainCameraExperiment.asReadonly();
  readonly cameraFollow = this.graphics.mountainCameraFollow.asReadonly();
  private readonly factory = inject(VehicleFactoryService);
  private readonly settings = inject(GameStateService);
  private readonly camera = inject(ControlsService).camera;

  readonly notice = signal('');
  private spectators?: RallySpectators;
  private readonly effects = this.tyres.effects.create();
  private readonly pavement = { height: (x: number, z: number) => this.wheelSurface(x,z).y };
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private markers?: THREE.Group;
  private readonly keys: Record<string, boolean> = {};
  private countdown = 3;
  private accum = 0;

  constructor() {
    this.online.started.subscribe(race => { if (this.screen() !== 'closed') this.start(race); });
    this.online.lost.subscribe(() => { if (this.racing()) this.open(); });
    effect(() => { if (this.screen() !== 'closed') this.online.car(this.setup.car()); });
    effect(() => {
      const room = this.online.room();
      if (!room || this.screen() !== 'list') return;
      this.chooseTrack(room.track as DriftTrack);
      this.chooseDirection(room.direction);
    }, { allowSignalWrites: true });
  }

  chooseTrack(track: DriftTrack): void {
    if (this.track() === track || !this.modeTracks().includes(track)) return;
    this.ghost.clear();
    this.mountainReady.set(false);
    this.track.set(track);
    this.notice.set('');
    this.prepareTrack();
  }

  private prepareTrack(): void {
    const track = this.track();
    if (!this.mountainReady()) {
      void Promise.all([
        loadTrack(track), track === 'fafe' ? forestAssets() : mountainAssets(),
        track === 'fafe' && Promise.all([loadWind(), loadFafeLand()]), track === 'fafe' && loadCheers(),
      ]).then(([, assets, , cheers]) => {
        if (track !== this.track()) return;
        if (cheers) this.spectators ??= new RallySpectators(cheers);
        this.forest = assets ?? undefined;
        this.mountainReady.set(true);
      }).catch(() => {
        if (track !== this.track()) return;
        this.notice.set('Falha ao carregar a pista. Reabra o desafio para tentar de novo.');
      });
    } else if (!this.forest && track !== 'fafe') {
      void mountainAssets().then(assets => { if (assets) this.forest = assets; });
    }
  }

  open(mode = this.mode()): void {
    if (mode !== this.mode()) {
      this.mode.set(mode);
      this.chooseDirection('down');
      this.chooseTrack(this.modeTracks()[0]);
    } else {
      this.prepareTrack();
    }
    this.clearCar();
    this.notice.set('');
    this.audio.aplicarPausa(true);
    this.screen.set('list');
  }

  chooseDirection(direction: SerraDirection): void {
    if (this.mode() === 'rally' && direction !== 'down') return;
    if (direction !== this.direction()) this.ghost.clear();
    this.direction.set(direction);
  }

  close(): void {
    this.ghost.clear();
    this.clearCar();
    this.online.leave();
    this.multiplayer.set(false);
    this.notice.set('');
    this.audio.aplicarPausa(this.settings.isPaused());
    this.setup.stock();
    this.screen.set('closed');
  }

  /** A solo run, or a place on the start line of an online race. */
  start(race?: RaceView): void {
    const me = race && this.online.racer();
    if (race && !(me && this.mountainReady())) return this.online.out();
    if (!this.mountainReady() || (this.ghost.loading() && !race) || !this.vehicleEntry()) return;
    this.clearCar();
    if (me) this.setup.select(me.carId);
    this.stage = mountainStage(this.track(), this.direction(), this.graphics.mat, this.forest);
    const route = this.stage.route.course;
    this.notice.set('');
    const scene = this.graphics.scene;
    this.mountainSky = { background: scene.background, fog: scene.fog };
    this.previousFar = this.graphics.chaseFar;
    const track = this.track();
    // Campos paints its skyline in the sky; the others show the surveyed relief, which ends at 40 km.
    this.graphics.chaseFar = track === 'sp123' ? 700 : track === 'fafe' ? 9000 : 40_000;
    scene.fog = new SerraFog(this.horizon(), this.hour() ?? undefined);
    scene.background = scene.fog.color;
    scene.add(this.stage.mesh);

    if (this.stage.route.stage) {
      this.spectators?.attach(scene, this.stage.route);
    } else {
      this.markers = courseMarkers(route, this.mountain().markerInterval);
      const heights = this.stage.route.heights;
      this.markers.children.forEach(gate => gate.position.y = heights[gate.userData['gate'] + 1]);
      scene.add(this.markers);
      this.showGates(0);
    }
    const { id, livery } = this.vehicleEntry();
    this.run = new DriftRun(this.stage.route, id, this.vehicleSpec(), this.settings.keyboardThrottle(), livery, runSurface(this.track()), this.tyres);
    const { car } = this.run;
    if (race && me) this.race.start(race, me, this.run, this.stage.route, this.pavement.height, scene);
    this.ranking.start({ ...this.course(), carId: id }, this.setup.levels(), this.run, race?.greenAt, race && (() => this.online.out()));
    this.sectors.start({ track: this.track(), direction: this.direction() }, (track, ms) => ghostSplits(route, track, ms));
    this.timeMs.set(0);
    this.roadHud.set(this.stage.route.telemetry(...route.start));
    this.factory.createMesh(car, this.graphics.scene);
    const road = this.tyres.forces(this.run);
    if (road) this.effects.attach(scene, car, road, this.pavement, this.run.rally ? 'rally' : 'street');
    if (!race) this.ghost.attach(scene);
    this.camera.restore(this.graphics);
    this.graphics.updateCamera(1, car.pos.x, car.pos.y, 0, 0, false, car.angle, car.roadY, car.roadY, false, car);
    this.accum = 0;
    this.countdown = race ? 0 : 3;
    this.count.set(race ? '' : 3);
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
    if (this.run.rally) this.audio.prepareCrowd();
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
    this.race.clear();
    this.rail.reset();
    this.ghost.detach();
    this.spectators?.detach();
    if (this.effects.trail) this.audio.stopRoadSounds();
    this.effects.reset();
    this.run?.car.dispose(this.graphics.scene);
    if (this.markers) this.graphics.scene.remove(this.markers);
    if (this.stage) {
      this.graphics.chaseFar = this.previousFar;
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

  private clearKeys(): void {
    for (const key of Object.keys(this.keys)) delete this.keys[key];
  }

  toggleCameraExperiment(): void {
    this.camera.cycle(this.graphics, this.mode());
  }

  toggleCameraFollow(): void {
    this.camera.toggleFollow(this.graphics);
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
    const nitro = code === 'ShiftLeft' || code === 'ShiftRight';
    if (nitro || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'KeyX', 'KeyZ'].includes(code)) {
      if (event.target instanceof HTMLButtonElement && code === 'Space') return;
      event.preventDefault();
      this.keys[code] = pressed;
    }
  }

  frame(dt: number, headlamps?: number): void {
    const { run, race } = this, racing = this.racing();
    if (!this.stage || !run || (this.screen() === 'paused' && !racing)) return;
    const { car, attempt, controls } = run;
    // An online race never pauses: its menu opens over the moving car.
    if (this.screen() !== 'result' && !document.hidden) {
      const quality = this.settings.quality(), running = !attempt.result;
      this.accum += dt;
      if (racing) this.accum = race.owed(run);
      while (this.accum >= CONFIG.FIXED_DT && !attempt.result) {
        this.accum -= CONFIG.FIXED_DT;
        if (this.countdown > 0) {
          this.countdown -= CONFIG.FIXED_DT;
          this.count.set(Math.max(0, Math.ceil(this.countdown)));
          continue;
        }
        const key = encodeKeys(this.keys, run.throttle.manual, mouseSteering.drive(gamepad.drive));
        run.tick(key);
        race.report(run);
        if (this.sectors.run(run)) this.audio.blip('checkpoint');
        if (run.rally?.snap) {
          this.audio.tapeSnap(run.rally.snap, run.rally.snapSide);
          if (!this.reducedMotion.matches) this.graphics.addShake(.06 * run.rally.snap);
        }
        this.effects.step(CONFIG.FIXED_DT, quality, run.flight.airborne);
        this.ranking.record(key, run);
        this.tyres.effects.landing(run.flight.landing, this.audio, this.graphics);
        if (car.gutter?.impact) {
          this.audio.gutter(car.gutter.impact);
          this.graphics.addShake(.08 * car.gutter.impact);
        }
        this.graphics.fxY = car.roadY;
        this.graphics.driftMarks(car, this.wheelSurface);
        car.drawEffects(this.graphics);
        playerWallEffects(car, run.impact, this.graphics, this.audio, !!run.rally);
        if (!run.rally) this.rail.hit(run, this.stage.mesh, this.stage.route, this.graphics, this.audio);
      }
      if (racing && running) race.referee(run);
      this.timeMs.set(run.timeMs);
      this.boost.set(controls.boost);
      this.boostExhausted.set(controls.boostExhausted);
      this.graphics.setNitro(controls.boosting && !attempt.result);
      this.remaining.set(attempt.remaining);
      this.hp.set(car.hp);
      this.speed.set(car.groundSpeed());
      this.gear.set(controls.boosting ? 'N2O' : 'D');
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
      if (attempt.result && !this.rail.falling(run, dt, this.graphics, this.audio)) {
        this.driftCredit.set(score.driftPoints);
        this.speedCredit.set(score.speedPoints);
        this.timeCredit.set(score.timePoints);
        this.result.set(attempt.result);
        this.audio.aplicarPausa(true);
        this.screen.set('result');
      }
    }
    const live = this.screen() !== 'result';
    if (live) {
      const state = this.audioState;
      state.boosting = controls.boosting;
      state.speed = car.speed;
      state.skid = this.tyres.skid(run);
      state.tunnel = this.stage.route.sample(car.pos.x, car.pos.y).structure === 'tunnel';
      state.proceduralEngine = this.audio.vehicleTelemetry(car, controls.powertrain, attempt.time);
      this.audio.update(dt, state);
    }
    const driving = live && !document.hidden && !run.fall;
    car.syncMesh(this.factory.lampMatTail, this.factory.lampMatBrake, dt);
    this.rail.place(car);
    this.effects.draw(dt, driving);
    this.effects.sound(this.audio, driving);
    if (headlamps !== undefined) {
      updateTownHeadlights(car, null, headlamps);
      const { fog, background } = this.graphics.scene;
      if (fog instanceof SerraFog && background instanceof THREE.Color) {
        fog.followRoute(background, sceneInk.inkNight.value, car.pos.x, car.pos.y);
      }
    }
    if (racing) this.count.set(race.draw(dt, run, this.graphics.activeCamera));
    else this.ghost.draw(run.ticks, car);
    updateNeon(car, dt, this.wheelSurface);
    this.roadHud.set(this.stage.route.telemetry(car.pos.x, car.pos.y, car));
    this.stage.update(car.pos.x, car.pos.y, attempt.gate);
    if (run.rally) updateTape(this.stage.mesh, run.rally.broken, run.ticks);
    this.stage.advanceWind?.(dt, car);
    this.graphics.updateFx(dt);
    if (controls.boosting && live) fireNitroExhaust(car, this.graphics);
    if (!this.rail.watch(this.graphics, dt, car)) {
      this.graphics.updateCamera(dt, car.pos.x, car.pos.y, car.vel.x, car.vel.y, false, car.angle, car.roadY, car.roadY, false, car);
    }
    const trail = this.effects.trail;
    if (trail instanceof FafeTrail && this.spectators) {
      const camera = this.graphics.activeCamera;
      if (driving && !this.reducedMotion.matches && !(camera instanceof HoodCamera)) trail.vibrate(camera);
      this.spectators.update(dt, car.pos.x, car.pos.y, camera, run.flight.airborne, car.angle);
      if (driving) this.audio.rallyCrowd(this.spectators.sound);
      else this.audio.stopRoadSounds();
    }
    this.graphics.updatePlayerMarker(dt, true, car.pos.x, car.roadY + car.spec.hgt, car.pos.y);
    this.graphics.render(dt, car);
  }
}
