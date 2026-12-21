import type { Sp070Plaza } from '../places/sp070/sp070-sites';
import type { ApiFrontier, ApiRunEvent, ApiWallet } from '../api/api.types';
import type { TrafficObservation } from '../traffic/street/traffic-identity';
import { firstValueFrom, timeout } from 'rxjs';
import { streetClockCorrection, streetFailure, temporaryEntryFailure } from './street-entry';
import { STREET_VERSION } from './street-version';
import type { CollectibleItem } from '../../models/collectibles';
import { hasSpecialPaint, SUPERBIKE_SOLID_PAINTS, VEHICLE_PAINTS } from '../../models/vehicle-paints';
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
  readonly solidPaint?: number;
}

type StreetAction =
  | { readonly kind: 'progress' }
  | { readonly kind: 'busStop'; readonly index: number }
  | { readonly kind: 'ride'; readonly index: number }
  | { readonly kind: 'deposit' }
  | { readonly kind: 'withdraw'; readonly instanceId: string }
  | { readonly kind: 'temporaryPolice'; readonly position: StreetPoint }
  | { readonly kind: 'enter'; readonly source: string }
  | { readonly kind: 'pick'; readonly origin: StreetPoint; readonly direction: StreetPoint; readonly clickMs?: number }
  | { readonly kind: 'toll'; readonly plaza: Sp070Plaza['id']; readonly pass: string; readonly intent: 'pay' | 'run' };

export interface StreetToll {
  readonly outcome: 'paid' | 'ran';
  readonly cashCents: number;
  readonly priceCents: number;
}

export interface StreetEconomy {
  take(): readonly ApiRunEvent[];
  settle(batch: readonly ApiRunEvent[]): void;
  pending(): boolean;
  apply(wallet: ApiWallet): void;
}

export interface StreetRequest {
  readonly streetVersion: string;
  readonly traffic?: readonly TrafficObservation[];
  readonly action: StreetAction;
  readonly events?: readonly ApiRunEvent[];
  readonly trail: readonly StreetTrailSample[];
}

export interface BusReceipt {
  readonly accepted: boolean;
  readonly next: number;
  readonly passengers: number;
  readonly onBoard: number;
  readonly leg: number;
  readonly paidCents: number;
  readonly completed: boolean;
}

export interface RideReceipt {
  readonly accepted: boolean;
  readonly phase: 'pickup' | 'dropoff' | 'none';
  readonly to: number;
  readonly deadlineS: number | null;
  readonly paidCents: number;
  readonly onTime: boolean;
}

export interface StreetResponse {
  readonly bus?: BusReceipt;
  readonly ride?: RideReceipt;
  readonly trafficIds?: readonly string[];
  readonly trafficMs?: number;
  readonly frontier?: ApiFrontier | null;
  readonly receipt: StreetEventReceipt | null;
  readonly collected: CollectibleItem | null;
  readonly toll?: StreetToll | null;
  readonly wallet?: ApiWallet;
}

interface StreetSession {
  readonly runId: string;
  readonly trail: StreetTrailSample[];
  clockStart: number;
  lastSample?: StreetTrailSample;
  lastProgressAttempt?: StreetTrailSample;
  lastProgress: number;
  lastTraffic?: Map<string, number>;
  failure?: string;
  entering: boolean;
  depositing: boolean;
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
    private readonly economy: StreetEconomy,
  ) {}

  start(runId: string, clockStart: number): void {
    this.session = {
      runId, clockStart,
      lastProgress: -Infinity, entering: false, depositing: false, nextProgress: 0, reporting: false, nextSample: 0, jobs: Promise.resolve(), trail: [],
    };
    this.update();
  }

  stop(): void {
    this.session = null;
  }

  async serveBusStop(index: number): Promise<BusReceipt | null> {
    return (await this.send({ kind: 'busStop', index }))?.bus ?? null;
  }

  async serveRide(index: number): Promise<RideReceipt | null> {
    return (await this.send({ kind: 'ride', index }))?.ride ?? null;
  }

  update(picking = false, boarding = false): void {
    const session = this.session;
    if (!session || session.entering) return;
    const now = performance.now();
    const pose = this.pose();
    if (boarding) {
      if (now >= session.nextSample) this.record(session, pose, now, true);
      return;
    }
    this.record(session, pose, now);
    if (!session.reporting && now >= session.nextProgress && session.lastSample
        && (picking || session.lastSample !== session.lastProgressAttempt || this.economy.pending())) {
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

  canPickSticker(vehicle: Vehicle, player: Vehicle): boolean {
    const source = vehicle.tractor ?? vehicle;
    if (player.temporaryPolice || source === player || vehicle === player.trailer || source.instanceId) return false;
    if (!this.session) return true;
    return !!source.streetId && this.thefts.get(source)?.runId !== this.session.runId;
  }

  async syncRespawn(): Promise<boolean> {
    const session = this.session;
    if (!session || session.entering) return false;
    const pose = this.pose();
    if (!pose.onFoot) {
      this.record(session, pose, performance.now(), true);
      await new Promise<void>(resolve => setTimeout(resolve, 160));
      if (session !== this.session || session.entering) return false;
    }
    return !!await this.send({ kind: 'progress' });
  }

  observeEntry(vehicle: Vehicle): void {
    const session = this.session;
    if (!session || !vehicle.streetId || session.entering) return;
    session.nextProgress = performance.now() + 2000;
    void this.send({ kind: 'progress' });
  }

  async enter(vehicle: Vehicle, refused?: (code: string) => void): Promise<boolean> {
    if (vehicle.temporaryPolice || vehicle.role === 'police') {
      const session = this.session;
      if (!session || session.entering || !this.pose().onFoot) return false;
      session.entering = true;
      try {
        await session.jobs;
        if (session !== this.session) return false;
        if (this.economy.pending() && !await this.send({ kind: 'progress' })) return false;
        if (session !== this.session || !this.pose().onFoot) return false;
        const position = { x: vehicle.pos.x, y: vehicle.roadY, z: vehicle.pos.y };
        const result = await this.send({ kind: 'temporaryPolice', position });
        if (!result) refused?.(session.failure ?? 'UNKNOWN');
        return !!result && session === this.session;
      } finally {
        session.entering = false;
      }
    }
    const source = vehicle.streetId ?? (vehicle.instanceId && 'owned:' + vehicle.instanceId);
    const session = this.session;
    if (!source || !session || session.entering) {
      const code = !source ? 'RUA_CARRO_SEM_ID' : !session ? 'RUA_SEM_SESSAO' : 'RUA_ENTRADA_PENDENTE';
      console.warn('Street entry', code);
      refused?.(code);
      return false;
    }
    session.entering = true;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const ready = await this.prepareTraffic(session, source, attempt > 0);
        if (session !== this.session) return false;
        const result = ready ? await this.send({ kind: 'enter', source }) : null;
        if (session !== this.session) return false;
        if (result) {
          if (result.receipt) this.thefts.set(vehicle, result.receipt);
          return true;
        }
        const code = session.failure ?? 'UNKNOWN';
        if (attempt || !temporaryEntryFailure(code)) {
          refused?.(code);
          return false;
        }
      }
      return false;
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

  get depositing(): boolean {
    return this.session?.depositing === true;
  }

  async deposit(): Promise<boolean> {
    const session = this.session;
    if (!session || session.entering || session.depositing) return false;
    session.depositing = true;
    try {
      return !!await this.send({ kind: 'deposit' });
    } finally {
      session.depositing = false;
    }
  }

  garageReceipt(runId: string | null, vehicle: Vehicle): StreetGarageReceipt | null {
    if (vehicle.temporaryPolice) return null;
    const proof = this.thefts.get(vehicle);
    const session = this.session;
    if (!proof || !session || proof.runId !== runId || session.runId !== runId) return null;
    this.record(session, this.pose(), performance.now(), true);
    const receipt = { ...proof, arrival: session.trail.slice() };
    const solids = vehicle.type === 'superbike' ? SUPERBIKE_SOLID_PAINTS
      : hasSpecialPaint(vehicle.type) ? VEHICLE_PAINTS[vehicle.type] : undefined;
    if (!solids?.some(hex => hex === vehicle.color)) return receipt;
    return { ...receipt, solidPaint: vehicle.color };
  }

  async collect(origin: StreetPoint, direction: StreetPoint, source?: string): Promise<StreetResponse | null> {
    const session = this.session;
    if (!session) return null;
    const action = { kind: 'pick' as const, origin: { x: origin.x, y: origin.y, z: origin.z },
      direction: { x: direction.x, y: direction.y, z: direction.z } };
    const now = performance.now();
    const firstSeen = source ? session.lastTraffic?.get(source) : undefined;
    const traffic = this.traffic();
    if (!source || (firstSeen !== undefined && now - firstSeen >= 310 && now - session.lastProgress < 2000)) {
      return this.send(action, traffic);
    }

    // Keep the ray and the traffic it hit together while the server confirms the truck.
    session.nextProgress = now + 2000;
    const sample = await this.send({ kind: 'progress' }, traffic);
    if (!sample || session !== this.session || !session.lastTraffic?.has(source)) return null;
    const wait = 310 - (performance.now() - session.lastProgress);
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    if (session !== this.session) return null;
    return this.send({ ...action, clickMs: sample.trafficMs });
  }

  async toll(plaza: Sp070Plaza['id'], pass: string, intent: 'pay' | 'run'): Promise<StreetToll | null> {
    const result = await this.send({ kind: 'toll', plaza, pass, intent });
    return result?.toll ?? null;
  }

  private async prepareTraffic(session: StreetSession, source?: string, refresh = false): Promise<boolean> {
    await session.jobs;
    if (this.session !== session) return false;
    const age = performance.now() - session.lastProgress;
    const missing = source && !session.lastTraffic?.has(source)
      && this.traffic().some(car => car.id === source);
    if (refresh || age >= 2000 || missing) {
      if (!await this.send({ kind: 'progress' })) return false;
    } else if (!source || !session.lastTraffic?.has(source)) {
      return true;
    }
    // The server needs two observations at least 300 ms apart to confirm a traffic vehicle.
    const firstSeen = source && !refresh ? session.lastTraffic?.get(source) : undefined;
    const wait = 310 - (performance.now() - (firstSeen ?? session.lastProgress));
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    return this.session === session;
  }

  private record(session: StreetSession, pose: StreetPose, now: number, force = false): void {
    const trail = session.trail;
    const last = session.lastSample;
    const changedMode = last !== undefined && pose.onFoot !== last[4];
    const { x, y, z } = pose.position;
    // The server joins samples with straight lines, so long gaps at speed cut building corners.
    const farEnough = last !== undefined && now >= session.nextSample - 200 && Math.hypot(x - last[0], z - last[2]) >= 4;
    if (!force && !changedMode && !farEnough && now < session.nextSample) return;
    if (!force && !changedMode && last && Math.hypot(x - last[0], y - last[1], z - last[2]) < 0.1) return;
    const elapsed = Math.max(0, Math.floor(now - session.clockStart));
    if (last && elapsed <= last[3]) return;
    if (trail.length >= MAX_TRAIL_SAMPLES) return;
    session.nextSample = now + 300;
    const sample: StreetTrailSample = [roundPosition(x), roundPosition(y), roundPosition(z), elapsed, pose.onFoot];
    session.lastSample = sample;
    trail.push(sample);
  }

  private send(action: StreetAction, clickTraffic?: readonly TrafficObservation[]): Promise<StreetResponse | null> {
    const session = this.session;
    if (!session) return Promise.resolve(null);
    const capture = action.kind === 'busStop' || action.kind === 'deposit' || clickTraffic !== undefined;
    if (capture) this.record(session, this.pose(), performance.now(), true);
    const capturedAt = capture ? session.lastSample : undefined;
    const operation = session.jobs.then(async () => {
      if (this.session !== session) return null;
      const sampledAt = performance.now();
      if (!capturedAt) this.record(session, this.pose(), sampledAt, true);
      const pending = capturedAt ? session.trail.indexOf(capturedAt) + 1 : session.trail.length;
      const trail = session.trail.slice(0, pending);
      const last = capturedAt ?? session.lastSample;
      if (!pending && last) trail.push(last);
      if (action.kind === 'progress') session.lastProgressAttempt = session.lastSample;
      const events = action.kind === 'enter' || action.kind === 'temporaryPolice' || action.kind === 'pick' ? [] : this.economy.take();
      try {
        const request: StreetRequest = { streetVersion: STREET_VERSION, action, trail, traffic: clickTraffic ?? this.traffic(), ...(events.length ? { events } : {}) };
        const result = await firstValueFrom(this.api.playStreet(session.runId, request).pipe(timeout(12000)));
        if (this.session !== session) return null;
        this.economy.settle(events);
        if (result.wallet) this.economy.apply(result.wallet);
        if (result.frontier) this.applyFrontier(result.frontier);
        session.trail.splice(0, pending);
        const ids = result.trafficIds ?? [];
        const previous = sampledAt - session.lastProgress < 6000 ? session.lastTraffic : undefined;
        session.lastTraffic = new Map(ids.map(id => [id, previous?.get(id) ?? sampledAt]));
        session.failure = undefined;
        session.lastProgress = sampledAt;
        return result;
      } catch (error) {
        session.failure = streetFailure(error);
        if (session.failure === 'RUA_ATRASO') {
          session.clockStart = streetClockCorrection(error, performance.now(), session.clockStart);
          session.lastTraffic = undefined;
          session.lastProgress = -Infinity;
          session.lastProgressAttempt = undefined;
        }
        console.warn('Street request failed', action.kind, session.failure);
        if (this.session === session) this.economy.settle(events);
        return null;
      }
    });
    session.jobs = operation;
    return operation;
  }
}
