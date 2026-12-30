import { clamp, lerp } from '../../models/utils';

// Scaling road speed back to stock can leave a shift boundary a few ULPs away.
const RPM_EPSILON = 1e-8;

export interface VirtualTransmissionProfile {
  readonly idleRpm: number;
  readonly redlineRpm: number;
  readonly gearRedlineSpeedsMps: readonly [number, ...number[]];
  readonly reverseRedlineSpeedMps: number;
  readonly upshiftRpm: readonly [light: number, full: number];
  readonly downshiftRpm: number;
  readonly shiftSeconds: number;
  readonly shiftLoadCut: number;
}

export class VirtualTransmission {
  gear: number | null = null;
  manualGear: number | null = null;
  /** How far over the redline the wheels may turn the engine, 1 for not at all. */
  ceiling = 1;
  rpm: number;
  load = 0;
  private shiftRemaining = 0;
  private downshifting = false;

  constructor(readonly profile: VirtualTransmissionProfile) {
    this.rpm = profile.idleRpm;
  }

  update(speed: number, throttle: number, load: number, reverseDemand: boolean, dt: number, forwardSpeedScale = 1): void {
    const profile = this.profile;
    this.load = load;
    if (speed < -0.4 || (speed <= 0.4 && reverseDemand && throttle === 0)) {
      this.gear = -1;
      this.shiftRemaining = 0;
      const coupling = clamp(Math.abs(speed) / profile.reverseRedlineSpeedMps, 0, 1);
      this.rpm = lerp(profile.idleRpm, profile.redlineRpm, coupling + (1 - coupling) * load * 0.30);
      return;
    }

    const forwardSpeed = Math.max(0, speed) / forwardSpeedScale;
    const upshift = lerp(profile.upshiftRpm[0], profile.upshiftRpm[1], throttle);
    const topGear = profile.gearRedlineSpeedsMps.length - 1;
    let gear = this.gear ?? -1;
    if (this.manualGear !== null) {
      this.shiftRemaining = Math.max(0, this.shiftRemaining - dt);
      if (gear >= 0 && this.manualGear !== gear) {
        this.downshifting = this.manualGear < gear;
        this.shiftRemaining = profile.shiftSeconds;
      }
      gear = Math.min(this.manualGear, topGear);
    } else if (gear < 0) {
      gear = 0;
      while (gear < topGear && this.coupledRpm(forwardSpeed, gear) + RPM_EPSILON >= upshift) gear++;
    } else {
      this.shiftRemaining = Math.max(0, this.shiftRemaining - dt);
      if (this.shiftRemaining === 0) {
        const rpm = this.coupledRpm(forwardSpeed, gear);
        if (gear < topGear && rpm + RPM_EPSILON >= (throttle > 0 ? upshift : profile.redlineRpm)) {
          gear++;
          this.downshifting = false;
          this.shiftRemaining = profile.shiftSeconds;
        } else if (gear > 0) {
          const lowerGearRpm = this.coupledRpm(forwardSpeed, gear - 1);
          const kickdownRpm = throttle * upshift * 0.90;
          if (lowerGearRpm + RPM_EPSILON < upshift && (rpm <= profile.downshiftRpm + RPM_EPSILON || lowerGearRpm + RPM_EPSILON < kickdownRpm)) {
            gear--;
            this.downshifting = true;
            this.shiftRemaining = profile.shiftSeconds;
          }
        }
      }
    }

    this.gear = gear;
    const coupled = this.coupledRpm(forwardSpeed, gear);
    const rpm = gear === 0 ? lerp(profile.idleRpm, upshift, coupled / upshift) : coupled;
    this.rpm = clamp(rpm, profile.idleRpm, profile.redlineRpm * this.ceiling);
    const shiftFraction = this.shiftRemaining / profile.shiftSeconds;
    this.load *= 1 - profile.shiftLoadCut * shiftFraction;
    if (this.downshifting) {
      const blip = 0.40 * Math.min(1, coupled / profile.downshiftRpm);
      this.load = Math.max(this.load, blip * shiftFraction);
    }
  }

  /** 0 with the clutch open at the start of a shift, 1 once the gear is fully engaged. */
  get engagement(): number {
    return 1 - this.shiftRemaining / this.profile.shiftSeconds;
  }

  private coupledRpm(speed: number, gear: number): number {
    return speed * this.profile.redlineRpm / this.profile.gearRedlineSpeedsMps[gear];
  }
}
