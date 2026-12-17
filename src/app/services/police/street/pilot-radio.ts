import { CONFIG } from '../../../models/constants';
import type { PoliceContext } from '../model';
import { nearestOnPaths, type StreetLaneGraph } from '../../traffic/street/lane-graph';
import type { AirObstruction } from './air-sight';
import type { StreetHeli } from './street-heli';
import type { StreetSense } from './street-sense';

const RADIO_INTERVAL = 0.5;

interface AirReport {
  time: number;
  x: number; z: number; y: number;
  vx: number; vz: number; speed: number; heading: number;
  path: number | null; edge: string | null;
}

export class PilotRadio {
  last?: AirReport;
  obstruction: AirObstruction | 'autonomia' | 'fim da perseguição' | null = null;
  private loss?: { time: number; reason: PilotRadio['obstruction'] };
  private next = -Infinity;
  private lastContact?: number;
  private ground = false;
  private airborne = false;
  private relayed = false;
  private readonly hit = { path: -1, seg: 0, s: 0, dist: 0 };

  update(ctx: PoliceContext, sense: StreetSense, graph: StreetLaneGraph, ground: boolean, lock: boolean): void {
    this.ground = ground;
    if (this.airborne && !lock) this.loss = { time: ctx.time, reason: this.obstruction };
    this.airborne = lock;
    if (ground || lock) this.lastContact = ctx.time;
    if (ground) {
      this.relayed = false;
      this.next = ctx.time + RADIO_INTERVAL;
      return;
    }
    if (!lock || ctx.time + 1e-6 < this.next) return;
    const p = ctx.player;
    const { x, y: z } = p.pos;
    const vx = ctx.onFoot ? 0 : p.vel.x, vz = ctx.onFoot ? 0 : p.vel.y;
    const speed = Math.hypot(vx, vz);
    const lane = nearestOnPaths(graph, x, z, false, 18, 0, 0, this.hit, p.roadY) ? graph.paths[this.hit.path] : undefined;
    this.last = { time: ctx.time, x, z, y: p.roadY, vx, vz, speed, heading: speed > 0.1 ? Math.atan2(vx,vz) : p.angle,
      path: lane?.id ?? null, edge: lane?.edgeId ?? null };
    this.next = ctx.time + RADIO_INTERVAL;
    this.relayed = true;
    sense.report(x,z);
    sense.observedY = p.roadY;
    sense.observedVelocity.set(vx,vz);
    sense.contactTimer = CONFIG.COP_CONTACT_TIME;
    sense.airReport = true;
  }

  snapshot(time: number, cold: boolean, air?: StreetHeli) {
    return {
      aircraft: air?.pos ? { x: air.pos.x, z: air.pos.y, y: air.altitude } : null,
      source: this.ground ? 'viatura' : this.airborne && this.relayed ? 'rádio' : cold ? 'sem pista' : 'última posição',
      unseen: this.lastContact === undefined ? null : time - this.lastContact,
      report: this.last, obstruction: this.obstruction, loss: this.loss
    };
  }
}
