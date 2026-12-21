import { CONFIG } from '../../models/constants';
import type { VehicleControls } from '../../models/vehicle-physics';
import type { Vehicle } from '../../models/vehicle';
import type { Throttle } from '../challenges/drift-run';

export class DriveControls {
  boost = 100;
  boostExhausted = false;
  boosting = false;
  readonly input: VehicleControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  private throttleHeldFor = 0;

  reset(): void {
    this.boost = 100;
    this.boostExhausted = false;
    this.throttleHeldFor = 0;
  }

  read(dt: number, keys: Readonly<Record<string, boolean>>, onFoot: boolean,
    settings: { keyboardThrottle(): Throttle }, player: Pick<Vehicle, 'usesDriftBrake'>): void {
    this.input.steer = (keys['ArrowLeft'] || keys['KeyA'] ? 1 : 0) - (keys['ArrowRight'] || keys['KeyD'] ? 1 : 0);
    if (!onFoot && (keys['ArrowUp'] || keys['KeyW'])) {
      const { linearity, saturation } = settings.keyboardThrottle();
      this.throttleHeldFor = Math.min(1, this.throttleHeldFor + dt);
      const progress = linearity === 0 ? 1 : Math.min(1, this.throttleHeldFor / (linearity / 100));
      this.input.throttle = progress * saturation / 100;
    } else {
      this.throttleHeldFor = 0;
      this.input.throttle = 0;
    }
    this.input.brake = (keys['ArrowDown'] || keys['KeyS']) ? 1 : 0;
    this.input.handbrake = !!keys['Space'];
    this.input.selfAlign = settings.keyboardThrottle().selfAlign !== false;
    this.boosting = !!(keys['ShiftLeft'] || keys['ShiftRight']) && this.boost > 0 && !this.boostExhausted && !onFoot
      && this.input.throttle > 0 && (!this.input.handbrake || player.usesDriftBrake);
  }

  protected clearInput(): void {
    this.input.steer = 0;
    this.input.throttle = 0;
    this.throttleHeldFor = 0;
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
