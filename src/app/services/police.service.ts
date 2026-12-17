import type { SightLines } from './graphics/sight-lines';
import { environment } from '../../environments/environment';
import { PoliceRecorder, type PoliceMode } from './police/street/police-recorder';
import { Injectable, isDevMode } from '@angular/core';
import * as THREE from 'three';
import { AssetsService } from './assets.service';
import { GraphicsService } from './graphics.service';
import { VehicleFactoryService } from './vehicle-factory.service';
import { CityService } from './city.service';
import { AudioService } from './audio.service';
import { Vehicle } from '../models/vehicle';
import { CONFIG } from '../models/constants';
import { WaveEscalation, escalationFor } from '../models/escalation';
import { PoliceState } from '../models/types';
import { PoliceContext } from './police/model';
import { SpawnView } from './police/spawn-view';
import { pursuitNetwork } from './police/street/campos-navigation';
import { StreetPolice } from './police/street/street-police';
import { StreetHeli } from './police/street/street-heli';
import { StreetPit } from './police/street/street-pit';

const NO_HEAD_ON: readonly Vehicle[] = [];

export type { PoliceContext } from './police/model';

@Injectable({
  providedIn: 'root'
})
export class PoliceService {
  private readonly cops: Vehicle[] = [];
  private readonly copPool: Vehicle[] = [];
  private readonly spawnView: SpawnView;
  private street: StreetPolice | null = null;
  private streetPit: StreetPit | null = null;
  private streetAir: StreetHeli | null = null;
  private esc: WaveEscalation = escalationFor(1);
  public enabled = true;
  readonly telemetry = !environment.production && isDevMode() ? new PoliceRecorder(false) : null;

  startTelemetry(mode: PoliceMode = 'team'): void {
    const recorder = this.telemetry;
    if (!recorder) return;
    recorder.clearLive();
    recorder.mode = mode;
    recorder.enabled = true;
    this.street?.setRecorder(recorder);
  }

  stopTelemetry(): boolean {
    if (!this.telemetry?.enabled) return false;
    const recorded = !!this.telemetry.latest?.pursuit;
    this.telemetry.enabled = false;
    this.telemetry.clearLive();
    this.street?.setRecorder(undefined);
    return recorded;
  }

  constructor(
    private readonly graphics: GraphicsService,
    private readonly vehicleFactory: VehicleFactoryService,
    private readonly city: CityService,
    private readonly audio: AudioService,
    private readonly assets: AssetsService
  ) {
    this.spawnView = new SpawnView(() => graphics.spawnCamera, () => city.chunks.values());
  }

  init(sc: THREE.Scene) {
    const lanes = this.city.streetWorld?.lanes;
    this.streetPit = lanes ? new StreetPit(this.graphics) : null;
    const heliModel = lanes
      ? this.assets.loadModel('assets/helicopters/aguia/model.glb').then(({ scene }) => scene).catch((error: unknown) => {
        console.warn('Failed to load the Águia helicopter model', error);
        return null;
      })
      : undefined;
    this.streetAir = lanes ? new StreetHeli(this.graphics, this.city, sc, Math.random, heliModel) : null;
    this.street = lanes ? new StreetPolice({
      graph: lanes, signals: this.city.streetWorld?.signals, cops: this.cops, pool: this.copPool, city: this.city, graphics: this.graphics, audio: this.audio,
      vehicleFactory: this.vehicleFactory, hidden: this.spawnView.hidden, scene: sc, esc: () => this.esc,
      pit: this.streetPit ?? undefined, air: this.streetAir ?? undefined,
    }) : null;
    if (this.telemetry?.enabled) this.street?.setRecorder(this.telemetry);
  }

  reset() {
    this.stopTelemetry();
    this.street?.clear();
    this.setWave(1);
  }

  setWave(w: number) {
    this.esc = escalationFor(w);
    if (this.telemetry) this.telemetry.wave = this.esc.wave;
  }

  get escalation(): WaveEscalation { return this.esc; }

  list() { return this.cops; }
  canTakeCruiser(car: Vehicle): boolean { return this.street?.canTakeCruiser(car) ?? false; }
  takeCruiser(car: Vehicle): boolean { return this.street?.takeCruiser(car) ?? false; }

  headOn(): readonly Vehicle[] { return this.street?.headOn ?? NO_HEAD_ON; }

  addSightLines(lines: SightLines, px: number, pz: number, y: number): void {
    this.street?.addSightLines(lines, px, pz, y);
  }

  heliPos(): THREE.Vector2 | null { return this.streetAir?.pos ?? null; }
  hasContact(): boolean { return this.street?.hasContact() ?? false; }
  trailCold(): boolean { return this.street?.trailCold() ?? true; }
  trailProgress(): number { return this.street?.trailProgress() ?? 1; }
  report(x: number, z: number): void { this.street?.report(x, z); }
  bustPressure(x: number, z: number, radius: number): number { return this.street?.bustPressure(x, z, radius) ?? 0; }
  playerPinned(): boolean { return (this.streetPit?.pinT ?? 0) > 0; }
  seesPlayer(): boolean { return this.street?.seesPlayer() ?? false; }
  get leadState(): PoliceState | null { return this.street?.leadState ?? null; }

  witnessCrime(x: number, z: number, radius: number = CONFIG.COP_PATROL_DETECT): boolean {
    return this.street?.witnessCrime(x, z, radius) ?? false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.stopTelemetry();
      this.street?.clear();
    }
  }

  update(dt: number, ctx: PoliceContext) {
    if (!this.enabled || !this.street) return;
    const town = this.city.town?.pursuit;
    const lanes = this.city.streetWorld?.lanes;
    if (town && lanes) {
      const graph = pursuitNetwork(town, lanes);
      if (this.telemetry?.enabled) {
        this.telemetry.network = graph.version === undefined ? 'campos-serra' : 'atlas';
        this.telemetry.atlasVersion = lanes.version;
      }
      this.street.useGraph(graph, true);
    }
    this.street.update(dt, ctx);
  }

  stun(cop: Vehicle, seconds: number) {
    cop.stun = Math.max(cop.stun || 0, seconds);
  }
}
