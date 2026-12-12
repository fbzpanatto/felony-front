import type { ApiFrontier } from '../api/api.types';
import type { TrafficObservation } from '../traffic/street/traffic-identity';
import { firstValueFrom, timeout } from 'rxjs';
import type { CollectibleItem } from '../../models/collectibles';
import type { Vehicle } from '../../models/vehicle';
import type { PlayerApiService } from '../api/player-api.service';

export interface StreetEventReceipt {
  readonly runId: string;
  readonly eventId: string;
}

export interface StreetPoint { readonly x: number; readonly y: number; readonly z: number }
type StreetPose = { readonly position: StreetPoint; readonly onFoot: boolean };
export type StreetTrailSample = readonly [x: number, y: number, z: number, elapsedMs: number, onFoot: boolean];
export interface StreetGarageReceipt extends StreetEventReceipt {
  readonly arrival: readonly StreetTrailSample[];
}

type StreetAction =
  | { readonly kind: 'progress' }
  | { readonly kind: 'withdraw'; readonly instanceId: string }
  | { readonly kind: 'enter'; readonly source: string }
  | { readonly kind: 'pick'; readonly origin: StreetPoint; readonly direction: StreetPoint };

export interface StreetRequest {
  readonly traffic?: readonly TrafficObservation[];
  readonly action: StreetAction;
  readonly trail: readonly StreetTrailSample[];
}

export interface StreetResponse {
  readonly frontier?: ApiFrontier | null;
  readonly receipt: StreetEventReceipt | null;
  readonly collected: CollectibleItem | null;
}

interface StreetSession {
  readonly runId: string;
  readonly trail: StreetTrailSample[];
  readonly clockStart: number;
  lastSample?: StreetTrailSample;
  lastProgressAttempt?: StreetTrailSample;
  lastProgress: number;
  entering: boolean;
  nextProgress: number;
  reporting: boolean;
  nextSample: number;
  jobs: Promise<unknown>;
}

const MAX_TRAIL_SAMPLES = 8192;
const roundPosition = (value: number) => Math.round(value * 100) / 100;

export class StreetWorldAuthority {
  private readonly thefts = new WeakMap<Vehicle, StreetEventReceipt>();
  private session: StreetSession | null = null;

  constructor(
    private readonly api: PlayerApiService,
    private readonly pose: () => StreetPose,
    private readonly traffic: () => TrafficObservation[],
    private readonly applyFrontier: (result: ApiFrontier) => void,
  ) {}

  start(runId: string, clockStart: number): void {
    this.session = {
      runId, clockStart,
      lastProgress: -Infinity, entering: false, nextProgress: 0, reporting: false, nextSample: 0, jobs: Promise.resolve(), trail: [],
    };
    this.update();
  }

  stop(): void {
    this.session = null;
  }

  update(): void {
    const session = this.session;
    if (!session || session.entering) return;
    const now = performance.now();
    const pose = this.pose();
    this.record(session, pose, now);
    if (!session.reporting && now >= session.nextProgress && session.trail.length
        && session.lastSample !== session.lastProgressAttempt) {
      session.reporting = true;
      session.nextProgress = now + 2000;
      void this.send({ kind: 'progress' }).finally(() => { session.reporting = false; });
    }
  }

  finalTrail(runId: string): readonly StreetTrailSample[] | undefined {
    const session = this.session;
    if (!session || session.runId !== runId) return undefined;
    this.record(session, this.pose(), performance.now(), true);
    const trail = session.trail.slice();
    this.stop();
    return trail.length ? trail : undefined;
  }

  async enter(vehicle: Vehicle): Promise<boolean> {
    const source = vehicle.streetId ?? (vehicle.instanceId && 'owned:' + vehicle.instanceId);
    const session = this.session;
    if (!source || !session || session.entering) return false;
    session.entering = true;
    try {
      if (!await this.prepareTraffic(session) || this.session !== session) return false;
      const result = await this.send({ kind: 'enter', source });
      if (!result || session !== this.session) return false;
      if (result.receipt) this.thefts.set(vehicle, result.receipt);
      return true;
    } finally {
      session.entering = false;
    }
  }

  async withdraw(instanceId: string): Promise<boolean> {
    const session = this.session;
    if (!session || session.entering) return false;
    session.entering = true;
    try {
      return !!await this.send({ kind: 'withdraw', instanceId });
    } finally {
      session.entering = false;
    }
  }

  garageReceipt(runId: string | null, vehicle: Vehicle): StreetGarageReceipt | null {
    const proof = this.thefts.get(vehicle);
    const session = this.session;
    if (!proof || !session || proof.runId !== runId || session.runId !== runId) return null;
    this.record(session, this.pose(), performance.now(), true);
    return { ...proof, arrival: session.trail.slice() };
  }

  async collect(origin: StreetPoint, direction: StreetPoint, trafficTarget: boolean): Promise<StreetResponse | null> {
    const session = this.session;
    if (!session) return null;
    if (trafficTarget && (!await this.prepareTraffic(session) || this.session !== session)) return null;
    return this.send({
      kind: 'pick',
      origin: { x: origin.x, y: origin.y, z: origin.z },
      direction: { x: direction.x, y: direction.y, z: direction.z },
    });
  }

  private async prepareTraffic(session: StreetSession): Promise<boolean> {
    if (performance.now() - session.lastProgress < 2000) return true;
    if (!await this.send({ kind: 'progress' })) return false;
    // The server needs two observations at least 300 ms apart to confirm a traffic vehicle.
    await new Promise(resolve => setTimeout(resolve, 310));
    return this.session === session;
  }

  private record(session: StreetSession, pose: StreetPose, now: number, force = false): void {
    const trail = session.trail;
    const last = session.lastSample;
    const changedMode = last !== undefined && pose.onFoot !== last[4];
    if (!force && !changedMode && now < session.nextSample) return;
    const { x, y, z } = pose.position;
    if (!force && !changedMode && last && Math.hypot(x - last[0], y - last[1], z - last[2]) < 0.1) return;
    const elapsed = Math.max(0, Math.floor(now - session.clockStart));
    if (last && elapsed <= last[3]) return;
    if (trail.length >= MAX_TRAIL_SAMPLES) return;
    session.nextSample = now + 300;
    const sample: StreetTrailSample = [roundPosition(x), roundPosition(y), roundPosition(z), elapsed, pose.onFoot];
    session.lastSample = sample;
    trail.push(sample);
  }

  private send(action: StreetAction): Promise<StreetResponse | null> {
    const session = this.session;
    if (!session) return Promise.resolve(null);
    const operation = session.jobs.then(async () => {
      if (this.session !== session) return null;
      const pose = this.pose();
      this.record(session, pose, performance.now(), true);
      const pending = session.trail.length;
      const trail = session.trail.slice();
      if (!pending && session.lastSample) trail.push(session.lastSample);
      if (action.kind === 'progress') session.lastProgressAttempt = session.lastSample;
      try {
        const request = { action, trail, traffic: this.traffic() };
        const result = await firstValueFrom(this.api.playStreet(session.runId, request).pipe(timeout(12000)));
        if (this.session !== session) return null;
        if (result.frontier) this.applyFrontier(result.frontier);
        session.trail.splice(0, pending);
        if (action.kind === 'progress') session.lastProgress = performance.now();
        return result;
      } catch {
        return null;
      }
    });
    session.jobs = operation;
    return operation;
  }
}
