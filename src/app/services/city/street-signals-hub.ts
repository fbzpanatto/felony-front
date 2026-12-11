import type { LightColor } from './signal-controller';
import { crossedLine, streetSignalPole, type StreetSignalApproach, type StreetSignalsApi, type StreetSignals } from './street-signals';
import type { GroundSampler } from './street-ground';
import { LaneAtlas, type LaneSlab } from '../traffic/street/lane-atlas';
import { nearestOnPaths, type PathHit } from '../traffic/street/lane-graph';

const FRONT_SNAP_M = 6;
const POLE_SLICE = 8;

interface Entry {
  readonly slab: LaneSlab;
  readonly signals: StreetSignals;
  readonly approaches: StreetSignalApproach[];
}

export class StreetSignalsHub implements StreetSignalsApi {
  approaches: readonly StreetSignalApproach[] = [];
  junctionCount = 0;
  version = 0;

  private readonly entries: (Entry | undefined)[] = [];
  private readonly hit: PathHit = { path: -1, seg: 0, s: 0, dist: 0 };
  private frontX = 0;
  private frontZ = 0;
  private frontLane = -1;
  private entry: Entry | undefined;
  private local = 0;

  constructor(private readonly atlas: LaneAtlas, private readonly ground: GroundSampler) {}

  *add(slab: LaneSlab, signals: StreetSignals): Generator<void, void, void> {
    const { base } = slab, jBase = slab.jBase;
    const approaches = signals.approaches.map((a): StreetSignalApproach => ({ ...a, junction: a.junction + jBase, lanes: a.lanes.map(lane => lane + base) }));
    for (let n = 0; n < approaches.length; n++) {
      approaches[n]!.pole = streetSignalPole(this.ground, approaches[n]!);
      if (n % POLE_SLICE === POLE_SLICE - 1) yield;
    }
    this.entries[slab.index] = { slab, signals, approaches };
    this.refresh();
  }

  remove(slab: LaneSlab): void {
    if (!this.entries[slab.index]) return;
    this.entries[slab.index] = undefined;
    this.refresh();
  }

  reset(): void {
    for (const entry of this.entries) entry?.signals.reset();
  }

  advance(time: number): void {
    for (const entry of this.entries) entry?.signals.advance(time);
  }

  controlsLane(lane: number): boolean {
    return this.locate(lane) && this.entry!.signals.controlsLane(this.local);
  }

  color(lane: number): LightColor {
    return this.locate(lane) ? this.entry!.signals.color(this.local) : 'green';
  }

  demand(lane: number, remaining: number): void {
    if (this.locate(lane)) this.entry!.signals.demand(this.local, remaining);
  }

  captureFront(x: number, z: number, angle: number, halfLength: number): void {
    const fx = Math.sin(angle), fz = Math.cos(angle);
    this.frontX = x + fx * halfLength;
    this.frontZ = z + fz * halfLength;
    this.frontLane = -1;
    if (!nearestOnPaths(this.atlas, this.frontX, this.frontZ, true, FRONT_SNAP_M, fx, fz, this.hit)) return;
    this.frontLane = this.hit.path;
    this.demand(this.hit.path, this.atlas.paths[this.hit.path]!.length - this.hit.s);
  }

  crossedRed(x: number, z: number, angle: number, halfLength: number): boolean {
    if (this.frontLane < 0 || this.color(this.frontLane) !== 'red') return false;
    const a = this.locate(this.frontLane) ? this.entry!.signals.approachOf(this.local) : undefined;
    return !!a && crossedLine(a, this.frontX, this.frontZ, x + Math.sin(angle) * halfLength, z + Math.cos(angle) * halfLength);
  }

  private locate(lane: number): boolean {
    const alias = this.atlas.alias[lane] ?? -1;
    const id = alias >= 0 ? alias : lane;
    this.entry = this.entries[this.atlas.owner[id] ?? -1];
    if (!this.entry) return false;
    this.local = id - this.entry.slab.base;
    return true;
  }

  private refresh(): void {
    const all: StreetSignalApproach[] = [];
    this.junctionCount = 0;
    for (const entry of this.entries) {
      if (!entry) continue;
      all.push(...entry.approaches);
      this.junctionCount += entry.signals.junctionCount;
    }
    this.approaches = all;
    this.version++;
  }
}
