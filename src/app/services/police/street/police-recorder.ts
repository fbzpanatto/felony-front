import { STREET_VERSION } from '../../game/street-version';
import type { Vehicle } from '../../../models/vehicle';
import type { PoliceContext } from '../model';
import type { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import type { StreetSense } from './street-sense';
import { CopTrace } from './cop-trace';
import type { PilotRadio } from './pilot-radio';
import type { StreetHeli } from './street-heli';

export type PoliceMode = 'solo' | 'solo-air' | 'team';

const INTERVAL = 0.25;
const CAPACITY = 600 / INTERVAL;
const TRAFFIC_RADIUS = 35;

function trafficSample(car: Vehicle) {
  return { id: car.id, type: car.type, x: car.pos.x, z: car.pos.y, y: car.roadY,
    speed: car.speed, heading: car.angle, parked: car.parked };
}
const round = Math.round;

export function preview(sc: StreetCop, nav: StreetNavigation) {
  const ids: number[] = [];
  const unavailable = (status: string) => ({ status, ids, meters: null, eta: null });
  const field = nav.field;
  if (sc.direct || !sc.onRail) return unavailable(sc.direct ? 'direta' : 'fora da rota');
  if (!field.valid || field.pending) return unavailable(field.pending ? 'calculando' : 'sem alvo');
  let id = sc.path, start = sc.s, distance = 0;
  for (let i = 0; i < 48; i++) {
    const path = nav.paths[id];
    if (!path) return unavailable('via ausente');
    ids.push(id);
    if (id === field.target && field.targetS >= start) {
      distance += field.targetS - start;
      const speed = Math.abs(sc.car.speed);
      return { status: 'alvo', ids, meters: round(distance), eta: speed >= 1 ? round(distance / speed) : null };
    }
    if (ids.indexOf(id) !== i) return unavailable('ciclo');
    const next = i ? nav.flank.next(sc, path) ?? field.next(id) : sc.next;
    if (next < 0) return unavailable('sem saída escolhida');
    if (!path.succ.includes(next)) return unavailable('saída inválida');
    distance += path.length - start;
    start = 0;
    id = next;
  }
  return unavailable('prévia parcial');
}

function sample(sc: StreetCop, ctx: PoliceContext, nav: StreetNavigation, intercept?: StreetCop, front?: StreetCop) {
  const t = sc.trace!, c = sc.car, path = nav.paths[sc.path];
  const role = sc === intercept ? 'interceptação' : sc === front ? 'cerco' : sc.pitArmed ? 'PIT' :
    sc === nav.flank.unit ? 'flanco' : nav.searchSplit?.unit === sc ? 'busca dividida' :
    sc.coverExit >= 0 ? 'cobertura' : sc.wing ? 'ala' : sc.support ? 'equipe ' + sc.support : sc.mode;
  return {
    id: t.id, type: c.type, role, mode: sc.mode, x: c.pos.x, z: c.pos.y, y: c.roadY, heading: c.angle,
    vehicleId: c.id, leader: t.leader, support: sc.support, coverExit: sc.coverExit,
    gap: round(c.pos.distanceTo(ctx.player.pos)), seenAge: sc.seenAge, radio: sc.radioAim,
    path: sc.path, station: sc.s, edge: path?.edgeId, kind: path?.kind, junction: path?.junction,
    exits: path ? Array.from(path.succ) : [], next: sc.next, fieldSeq: sc.fieldSeq, route: preview(sc, nav),
    decisions: t.takeDecisions(), lastChoice: t.route, lastCancel: t.cancellation, events: t.drain(), aim: [sc.aimX, sc.aimZ],
    bend: sc.bend, bendDistance: sc.bendDistance, railOffset: t.railOffset,
    speed: c.speed, target: t.limits.at(-1)?.mps, limits: t.limits.slice(), brake: t.brake,
    lastBrake: t.lastBrake, throttle: t.throttle, steer: t.steer, grip: sc.grip, wall: sc.wallContact,
    wallLimit: sc.wallLimit, wallSteer: sc.wallSteer, stuck: sc.stuckT, jam: sc.jamT, wing: sc.wing,
    flags: [sc.direct && 'direta', sc.onRail && 'via', sc.cornering && 'curva', sc.predicting && 'previsão',
      sc.turnSide && 'retorno', sc.threePoint.active && 'K', sc.queueRecovery && 'fila', sc.passing && 'ultrapassagem',
      sc.squeezing && 'lateral', sc.pitReady && 'PIT', sc.boxing && 'cerco', sc.escapeT > 0 && 'evasão'].filter(Boolean)
  };
}

export type CopSample = ReturnType<typeof sample>;
interface Frame {
  mode: PoliceMode;
  air?: ReturnType<PilotRadio['snapshot']>;
  solo: boolean; pursuit: number; wave: number; contraflow: boolean; interceptPath: number;
  trafficEnabled?: boolean; traffic: ReturnType<typeof trafficSample>[];
  playerId: string; playerType: string; heading: number; steer: number; drifting: boolean;
  onFoot: boolean; hidden: boolean; playerY: number; playerBaseTop: number;
  time: number; heat: number; heli: boolean; block: boolean; network: string; atlasVersion?: number; graphVersion?: number; paths: number;
  player: number[]; anchor: number[]; target: number; targetS: number; seq: number; pending: boolean;
  units: CopSample[];
}

export class PoliceRecorder {
  constructor(public enabled = true) {}
  mode: PoliceMode = 'team';
  get solo(): boolean { return this.mode !== 'team'; }
  wave = 1;
  private pursuit = 0;
  private active = false;
  private overwritten = false;
  private readonly nearby = new Set<Vehicle>();
  private readonly neighbors: Vehicle[] = [];
  network = 'local';
  atlasVersion?: number;
  latest?: Frame;
  live: readonly StreetCop[] = [];
  private readonly history: Frame[] = [];
  private cursor = 0;
  private serial = 0;
  private wait = 0;

  create(): CopTrace { return new CopTrace(++this.serial); }
  get hasFrames(): boolean { return !!this.history.length; }

  clearLive(): void {
    this.active = false;
    this.latest = undefined;
    this.live = [];
    this.wait = 0;
  }

  private traffic(ctx: PoliceContext, units: readonly StreetCop[]) {
    const query = ctx.forEachVehicleInto;
    if (!query) return [];
    const collect = (car: Vehicle) => {
      this.neighbors.length = 0;
      query(car.pos.x, car.pos.y, this.neighbors, TRAFFIC_RADIUS);
      for (const v of this.neighbors) {
        if (v.role === 'traffic' && v !== ctx.player && v.alive &&
          v.pos.distanceToSquared(car.pos) <= TRAFFIC_RADIUS ** 2) this.nearby.add(v);
      }
    };
    collect(ctx.player);
    for (const sc of units) collect(sc.car);
    const samples = Array.from(this.nearby, trafficSample);
    this.nearby.clear();
    this.neighbors.length = 0;
    return samples;
  }

  capture(dt: number, ctx: PoliceContext, units: readonly StreetCop[], nav: StreetNavigation,
          sense: StreetSense, heli: boolean, block: boolean, intercept?: StreetCop, front?: StreetCop,
          radio?: PilotRadio, air?: StreetHeli): void {
    if (!this.enabled) return;
    const active = ctx.heat > 0;
    const changed = active !== this.active;
    if (changed && active) this.pursuit++;
    this.active = active;
    if (changed) this.wait = 0;
    this.wait -= dt;
    if (this.wait > 1e-6) return;
    this.wait = Math.max(0, this.wait + INTERVAL);
    this.live = units;
    const field = nav.field;
    this.latest = {
      mode: this.mode, air: radio?.snapshot(ctx.time, sense.trailCold(), air),
      solo: this.solo, pursuit: active || changed ? this.pursuit : 0, wave: this.wave, contraflow: sense.contraflow, interceptPath: nav.interceptPath,
      trafficEnabled: ctx.traffic?.enabled, traffic: active ? this.traffic(ctx, units) : [],
      playerId: ctx.player.id, playerType: ctx.player.type, heading: ctx.player.angle, steer: ctx.player.steer,
      drifting: ctx.player.drifting, onFoot: !!ctx.onFoot, hidden: !!ctx.hidden, playerY: ctx.player.roadY, playerBaseTop: ctx.playerBaseTop,
      time: ctx.time, heat: ctx.heat, heli, block, network: this.network, atlasVersion: this.atlasVersion,
      graphVersion: nav.graph.version, paths: nav.paths.length,
      player: [ctx.player.pos.x, ctx.player.pos.y, ctx.player.speed], anchor: [sense.anchor.x, sense.anchor.y, sense.anchorAge],
      target: field.target, targetS: field.targetS, seq: field.seq, pending: field.pending,
      units: units.map(sc => sample(sc, ctx, nav, intercept, front))
    };
    if (!active && !changed) return;
    if (this.history.length === CAPACITY) this.overwritten = true;
    this.history[this.cursor] = this.latest;
    this.cursor = (this.cursor + 1) % CAPACITY;
  }

  snapshot() {
    return {
      streetVersion: STREET_VERSION, units: 'm, s, m/s, rad', intervalSeconds: INTERVAL,
      trafficRadius: TRAFFIC_RADIUS, truncated: this.overwritten,
      frames: this.history.slice(this.cursor).concat(this.history.slice(0, this.cursor))
    };
  }

  download(): void {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(this.snapshot())], { type: 'application/json' }));
    a.download = 'policia-' + Date.now() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
