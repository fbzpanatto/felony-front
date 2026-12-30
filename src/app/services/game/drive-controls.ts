import { CONFIG } from '../../models/constants';
import type { VehicleControls } from '../../models/vehicle-physics';
import type { Vehicle } from '../../models/vehicle';
import type { Throttle } from '../challenges/drift-run';
import { Powertrain } from '../powertrain-physics';
import type { PadDrive } from './gamepad';
import { HandbrakeLatch } from './handbrake-latch';

function pedalTime(base: number, linearity: number): number {
  return (base + linearity * (100 - base) / 100) / 100;
}

export class DriveControls {
  boost = 100;
  boostExhausted = false;
  boosting = false;
  readonly input: VehicleControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  readonly powertrain = new Powertrain();
  private readonly handbrake = new HandbrakeLatch();
  private lever?: number;
  private throttleHeldFor = 0;
  private throttleTime = 0;
  private keyboardPedal = false;
  private brakeHeldFor = 0;

  reset(): void {
    this.handbrake.reset();
    this.boost = 100;
    this.boostExhausted = false;
    this.throttleHeldFor = 0;
    this.keyboardPedal = false;
    this.brakeHeldFor = 0;
  }

  read(dt: number, keys: Readonly<Record<string, boolean>>, onFoot: boolean,
    settings: { keyboardThrottle(): Throttle }, player: Pick<Vehicle, 'usesDriftBrake' | 'drifting' | 'speed'>, pad?: PadDrive): void {
    const { linearity, saturation, steer = 0, manual } = settings.keyboardThrottle();
    this.lever = manual ? (keys['KeyX'] ? 1 : 0) - (keys['KeyZ'] ? 1 : 0) : undefined;
    const wheel = (keys['ArrowLeft'] || keys['KeyA'] ? 1 : 0) - (keys['ArrowRight'] || keys['KeyD'] ? 1 : 0);
    const drifting = !!player?.drifting;
    const steerBase = drifting && wheel !== 0 ? CONFIG.DRIFT_STEER_LINEARITY : CONFIG.STEER_BASE_LINEARITY;
    const turn = dt / ((steerBase + steer * (100 - steerBase) / 100) / 100);
    this.input.steer += Math.max(-turn, Math.min(turn, wheel - this.input.steer));
    if (!onFoot && (keys['ArrowUp'] || keys['KeyW'])) {
      this.keyboardPedal = true;
      if (this.throttleHeldFor === 0) this.throttleTime = pedalTime(CONFIG.THROTTLE_BASE_LINEARITY, linearity);
      this.throttleHeldFor = Math.min(1, this.throttleHeldFor + dt);
      const progress = this.throttleTime === 0 ? 1 : Math.min(1, this.throttleHeldFor / this.throttleTime);
      const demand = drifting
        ? this.input.throttle + dt / pedalTime(CONFIG.DRIFT_THROTTLE_LINEARITY, linearity) * saturation / 100
        : Math.max(this.input.throttle, progress * saturation / 100);
      this.input.throttle = Math.min(saturation / 100, demand);
    } else {
      this.throttleHeldFor = 0;
      // Keyboard feathering in a slide: releasing W eases the pedal off so tap rhythm becomes a partial throttle.
      this.input.throttle = drifting ? Math.max(0, this.input.throttle - dt / CONFIG.DRIFT_THROTTLE_FALL) : 0;
      if (!this.input.throttle) this.keyboardPedal = false;
    }
    this.brakeHeldFor = keys['ArrowDown'] || keys['KeyS'] ? Math.min(1, this.brakeHeldFor + dt) : 0;
    this.input.brake = this.brakeHeldFor > 0 ? Math.min(1, this.brakeHeldFor / pedalTime(CONFIG.THROTTLE_BASE_LINEARITY, linearity)) : 0;
    // A pad is already analog: no ramps. Any key held still wins over it.
    if (pad) {
      if (!wheel) this.input.steer = pad.steer;
      if (!onFoot && this.throttleHeldFor === 0 && (!this.keyboardPedal || pad.throttle > 0)) {
        this.keyboardPedal = false;
        this.input.throttle = pad.throttle;
      }
      if (this.brakeHeldFor === 0) this.input.brake = pad.brake;
    }
    this.input.handbrake = onFoot ? !!keys['Space'] : this.handbrake.step(dt, !!keys['Space'], this.input.throttle, player);
    this.boosting = !!(keys['ShiftLeft'] || keys['ShiftRight']) && this.boost > 0 && !this.boostExhausted && !onFoot
      && this.input.throttle > 0 && (!this.input.handbrake || player.usesDriftBrake);
  }

  /** Turns this tick's pedals and shifter into drive and engine braking, before the car steps. */
  engage(dt: number, player: Vehicle): void {
    this.powertrain.step(dt, player, this.input, this.lever);
    if (player.engineLife <= 0) this.boosting = false;
  }

  protected clearInput(): void {
    this.input.steer = 0;
    this.input.throttle = 0;
    this.throttleHeldFor = 0;
    this.keyboardPedal = false;
    this.brakeHeldFor = 0;
    this.input.brake = 0;
    this.input.handbrake = false;
    this.boosting = false;
  }

  /**
   * Nitro instalado (slot `nitro`): potência e duração vêm do SPEC efetivo,
   * que já soma os percentuais das peças (`applyPartMods`). De fábrica = 1.
   */
  speedMultiplier(player: Vehicle): number {
    return this.boosting ? CONFIG.BOOST_MULT * (1 + (player.spec.boostPower ?? 0) / 100) : 1;
  }

  advanceBoost(dt: number, player: Vehicle): void {
    if (player.drifting) {
      this.boost = Math.min(CONFIG.BOOST_MAX, this.boost + CONFIG.BOOST_PER_DRIFT * dt);
      if (this.boost >= CONFIG.BOOST_MAX * 0.25) this.boostExhausted = false;
    }
    if (this.boosting) {
      // O frasco dura mais dividindo a drenagem — a barra da HUD segue 0..100.
      const duration = 1 + (player.spec.boostDuration ?? 0) / 100;
      this.boost = Math.max(0, this.boost - (CONFIG.BOOST_DRAIN / duration) * dt);
      if (this.boost === 0) this.boostExhausted = true;
    } else if (Math.abs(player.speed) > 8) {
      this.boost = Math.min(CONFIG.BOOST_MAX, this.boost + CONFIG.BOOST_REGEN * dt);
      if (this.boost >= CONFIG.BOOST_MAX * 0.25) this.boostExhausted = false;
    }
  }
}
