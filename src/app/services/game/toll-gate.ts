import { CONFIG, TOLL_PRICE } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import type { CityService } from '../city.service';
import type { GameStateService } from '../game-state.service';
import { LANE_WIDTH } from '../places/real-road/real-road';
import { TOLL_PAY_MAX_MPS, type Sp070Plaza } from '../places/sp070/sp070-sites';
import type { ArmState, TollArms } from '../places/sp070/sp070-sites-mesh';
import type { LoopHost } from './loop-host';
import type { StreetToll, StreetWorldAuthority } from './street-world-authority';
import type { WaveHeat } from './wave-heat';

const REARM_M = 60;
const PROMPT_FROM_M = -80;
const LIFT_FROM_M = -14;
const LIFT_TO_M = 4;
const CLOSE_AFTER_S = 1.5;
const REPAIR_AFTER_S = 4;
const ATTEMPTS = 2;
const NEAR_M = 400;

export type TollPlaza = Pick<Sp070Plaza, 'lanes' | 'x' | 'z' | 'tx' | 'tz'>;

export function laneAt(lateral: number, lanes: number): number | null {
  const lane = Math.floor(lanes / 2 - lateral / LANE_WIDTH);
  return lane >= 0 && lane < lanes ? lane : null;
}

/** The lane crossed between two frames, or null when the booth line was not crossed in a lane. Lateral is positive to the left. */
export function tollCrossing(prevAlong: number | null, along: number, lateral: number, plaza: Pick<TollPlaza, 'lanes'>): number | null {
  if (prevAlong === null || prevAlong >= 0 || along < 0) return null;
  return laneAt(lateral, plaza.lanes);
}

interface PlazaState {
  prevAlong: number | null;
  armed: boolean;
  readonly hold: number[];
  readonly repair: number[];
}

export interface TollDeps {
  readonly host: Pick<LoopHost, 'player' | 'onFoot' | 'state'>;
  readonly gameState: Pick<GameStateService, 'hintText' | 'hintOpacity' | 'toast'>;
  readonly waves: Pick<WaveHeat, 'runToll'>;
  readonly city: Pick<CityService, 'placeSites' | 'placeTollArms'>;
  readonly authority: Pick<StreetWorldAuthority, 'toll'>;
  readonly runId: () => string | null;
  readonly others: () => Iterable<Vehicle>;
}

export class TollGate {
  private readonly states = new Map<string, PlazaState>();
  private prompting = false;

  constructor(private readonly deps: TollDeps) {}

  reset(): void {
    this.states.clear();
    this.hideHint();
  }

  update(dt: number, px: number, pz: number): void {
    const sites = this.deps.city.placeSites;
    if (!sites) return;
    let prompt = false;
    for (const plaza of sites.plazas) {
      if (Math.hypot(px - plaza.x, pz - plaza.z) > NEAR_M) continue;
      prompt = this.tick(plaza, dt, px, pz) || prompt;
    }
    if (prompt) this.showHint();
    else this.hideHint();
  }

  private stateOf(plaza: Sp070Plaza): PlazaState {
    let state = this.states.get(plaza.id);
    if (!state) {
      state = { prevAlong: null, armed: true, hold: plaza.islands.map(() => 0), repair: plaza.islands.map(() => 0) };
      this.states.set(plaza.id, state);
    }
    return state;
  }

  private tick(plaza: Sp070Plaza, dt: number, px: number, pz: number): boolean {
    const { host } = this.deps, state = this.stateOf(plaza), arms = this.deps.city.placeTollArms(plaza.id);
    const frame = (x: number, z: number): { along: number; lateral: number } => {
      const dx = x - plaza.x, dz = z - plaza.z;
      return { along: dx * plaza.tx + dz * plaza.tz, lateral: dx * plaza.tz - dz * plaza.tx };
    };
    const { along, lateral } = frame(px, pz);
    const speed = Math.abs(host.player.speed);
    const open = new Array<boolean>(plaza.lanes).fill(false);
    const lift = (x: number, z: number): void => {
      const at = frame(x, z), lane = laneAt(at.lateral, plaza.lanes);
      if (lane !== null && at.along >= LIFT_FROM_M && at.along <= LIFT_TO_M) open[lane] = true;
    };
    for (const vehicle of this.deps.others()) lift(vehicle.pos.x, vehicle.pos.y);
    if (!host.onFoot && speed <= TOLL_PAY_MAX_MPS) lift(px, pz);
    if (Math.abs(along) > REARM_M) state.armed = true;
    const crossed = host.onFoot || host.state !== 'PLAYING' || !state.armed ? null : tollCrossing(state.prevAlong, along, lateral, plaza);
    state.prevAlong = along;
    if (crossed !== null) {
      state.armed = false;
      this.cross(plaza, crossed, speed, state, px, pz);
    }
    this.driveArms(plaza, dt, state, open, arms);
    const lane = laneAt(lateral, plaza.lanes);
    return !host.onFoot && lane !== null && along >= PROMPT_FROM_M && along < 0;
  }

  private driveArms(plaza: Sp070Plaza, dt: number, state: PlazaState, open: readonly boolean[], arms: TollArms | undefined): void {
    if (!arms) return;
    for (let lane = 0; lane < plaza.lanes; lane++) {
      state.repair[lane] = Math.max(0, state.repair[lane]! - dt);
      state.hold[lane] = open[lane] ? CLOSE_AFTER_S : Math.max(0, state.hold[lane]! - dt);
      const wanted: ArmState = state.repair[lane]! > 0 ? 'broken' : state.hold[lane]! > 0 ? 'up' : 'down';
      arms.setArm(lane, wanted, dt);
    }
  }

  private cross(plaza: Sp070Plaza, lane: number, speed: number, state: PlazaState, px: number, pz: number): void {
    const { host, waves } = this.deps, guest = this.deps.runId() === null;
    if (speed <= TOLL_PAY_MAX_MPS) {
      if (!guest) void this.pay(plaza, crypto.randomUUID(), px, pz);
      return;
    }
    state.repair[lane] = REPAIR_AFTER_S;
    host.player.speed *= CONFIG.PROP_BREAK_SLOWDOWN;
    waves.runToll(px, pz);
    if (!guest) void this.settle(plaza, crypto.randomUUID(), 'run');
  }

  private async settle(plaza: Sp070Plaza, pass: string, intent: 'pay' | 'run'): Promise<StreetToll | null> {
    const runId = this.deps.runId();
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const result = await this.deps.authority.toll(plaza.id, pass, intent);
      if (runId !== this.deps.runId()) return null;
      if (result) return result;
    }
    return null;
  }

  private async pay(plaza: Sp070Plaza, pass: string, px: number, pz: number): Promise<void> {
    const runId = this.deps.runId();
    const result = await this.settle(plaza, pass, 'pay');
    if (runId !== this.deps.runId()) return;
    const { gameState } = this.deps;
    if (!result) {
      gameState.toast('Pedágio não confirmado', '#ffd369');
      return;
    }
    if (result.outcome === 'ran') {
      this.deps.waves.runToll(px, pz);
      return;
    }
    gameState.toast(`Pedágio pago: $${result.priceCents / 100}`, '#9be37a');
  }

  private showHint(): void {
    this.prompting = true;
    this.deps.gameState.hintText.set(`PEDÁGIO $${TOLL_PRICE}: reduza para pagar`);
    this.deps.gameState.hintOpacity.set(1);
  }

  private hideHint(): void {
    if (!this.prompting) return;
    this.prompting = false;
    this.deps.gameState.hintOpacity.set(0);
  }
}
