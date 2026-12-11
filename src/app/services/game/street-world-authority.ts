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
  | { readonly kind: 'enter'; readonly source: string }
  | { readonly kind: 'pick'; readonly origin: StreetPoint; readonly direction: StreetPoint };

export interface StreetRequest {
  readonly action: StreetAction;
  readonly trail: readonly StreetTrailSample[];
}

export interface StreetResponse {
  readonly receipt: StreetEventReceipt | null;
  readonly collected: CollectibleItem | null;
}

interface StreetSession {
  readonly runId: string;
  readonly taken: Set<string>;
  readonly trail: StreetTrailSample[];
  readonly clockStart: number;
  nextVisual: number;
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
    private readonly updateCars: (x: number, z: number, seconds: number, taken: ReadonlySet<string>) => void,
  ) {}

  start(runId: string, clockStart: number): void {
    this.session = {
      runId, clockStart,
      nextVisual: 0, nextSample: 0, jobs: Promise.resolve(), taken: new Set(), trail: [],
    };
    this.update();
  }

  stop(): void {
    this.session = null;
  }

  update(): void {
    const session = this.session;
    if (!session) return;
    const now = performance.now();
    const pose = this.pose();
    this.record(session, pose, now);
    if (now < session.nextVisual) return;
    session.nextVisual = now + 100;
    this.updateCars(pose.position.x, pose.position.z, (now - session.clockStart) / 1000, session.taken);
  }

  async enter(vehicle: Vehicle): Promise<boolean> {
    const source = vehicle.streetId ?? (vehicle.instanceId && 'owned:' + vehicle.instanceId);
    const session = this.session;
    if (!source || !session) return false;
    const result = await this.send({ kind: 'enter', source });
    if (!result || session !== this.session) return false;
    if (result.receipt) {
      this.thefts.set(vehicle, result.receipt);
      session.taken.add(source);
    }
    return true;
  }

  garageReceipt(runId: string | null, vehicle: Vehicle): StreetGarageReceipt | null {
    const proof = this.thefts.get(vehicle);
    const session = this.session;
    if (!proof || !session || proof.runId !== runId || session.runId !== runId) return null;
    this.record(session, this.pose(), performance.now(), true);
    return { ...proof, arrival: session.trail.slice() };
  }

  collect(origin: StreetPoint, direction: StreetPoint): Promise<StreetResponse | null> {
    return this.send({
      kind: 'pick',
      origin: { x: origin.x, y: origin.y, z: origin.z },
      direction: { x: direction.x, y: direction.y, z: direction.z },
    });
  }

  private record(session: StreetSession, pose: StreetPose, now: number, force = false): void {
    const trail = session.trail;
    const last = trail.at(-1);
    const changedMode = last !== undefined && pose.onFoot !== last[4];
    if (!force && !changedMode && now < session.nextSample) return;
    const { x, y, z } = pose.position;
    if (!force && !changedMode && last && Math.hypot(x - last[0], y - last[1], z - last[2]) < 0.1) return;
    const elapsed = Math.floor(now - session.clockStart);
    if (last && elapsed <= last[3]) return;
    if (trail.length >= MAX_TRAIL_SAMPLES) return;
    session.nextSample = now + 300;
    trail.push([roundPosition(x), roundPosition(y), roundPosition(z), elapsed, pose.onFoot]);
  }

  private send(action: StreetAction): Promise<StreetResponse | null> {
    const session = this.session;
    if (!session) return Promise.resolve(null);
    const operation = session.jobs.then(async () => {
      if (this.session !== session) return null;
      const pose = this.pose();
      this.record(session, pose, performance.now(), true);
      const trail = session.trail.slice();
      try {
        const result = await firstValueFrom(this.api.playStreet(session.runId, { action, trail }).pipe(timeout(12000)));
        if (this.session !== session) return null;
        session.trail.splice(0, trail.length);
        return result;
      } catch {
        return null;
      }
    });
    session.jobs = operation;
    return operation;
  }
}
