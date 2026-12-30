import { CONFIG } from './constants';
import { launchWheelspin } from './drift-wheelspin';
import { playerBrake } from './player-brake';
import { driveAcceleration, roadLoad, specificPower, terminalSpeed } from './drive-power';
import type { VehicleRole, VehicleSpec } from './types';
import { clamp } from './utils';
import type { Vehicle } from './vehicle';
import type { RoadForces, VehicleControls } from './vehicle-physics';
import { updatePitch } from './vehicle-suspension';

export function realTopSpeed(spec: VehicleSpec): number {
  return terminalSpeed(spec.accel, spec.maxSpeed);
}

export function rollingResistance(speedMagnitude: number): number {
  return speedMagnitude > 0.05 ? Math.min(speedMagnitude, CONFIG.ROLLING_RESIST) : 0;
}

export function driveLaunchFactor(spec: { cls: string; drivetrain?: VehicleSpec['drivetrain'] }, speedMagnitude: number, role: VehicleRole = 'player'): number {
  if (spec.cls !== 'heavy' || spec.drivetrain !== 'rwd') return 1;
  if (role === 'player') return 1 + CONFIG.HEAVY_PLAYER_LAUNCH_GAIN * Math.max(0, 1 - speedMagnitude / CONFIG.HEAVY_PLAYER_LAUNCH_END);
  return 1 - CONFIG.HEAVY_LAUNCH_REDUCTION * (1 - Math.min(1, speedMagnitude / CONFIG.HEAVY_LAUNCH_SPEED));
}

export function terrainSpeedScale(offroad: number): number {
  return 1 - CONFIG.OFFROAD_SPEED_LOSS * offroad;
}

export function terrainGrip(offroad: number): number {
  return 1 - 0.25 * offroad;
}

export function terrainDrag(offroad: number, multiplier: number, speed: number): number {
  return offroad * CONFIG.OFFROAD_DRAG * (multiplier || 1) * Math.min(1, Math.abs(speed) / CONFIG.OFFROAD_DRAG_SPEED);
}

export function driftAssist(speed: number): number {
  return clamp((CONFIG.DRIFT_ASSIST_SPEED - speed) / CONFIG.DRIFT_ASSIST_FADE, 0, 1);
}

export class VehicleLongitudinal {
  drive = 0;
  /** Share of the braking grip left while the tyres also corner. */
  brakeShare = 1;
  private baseAccel = 0;
  private baseSpeed = 0;
  private power = 0;
  private carryingBoostSpeed = false;

  step(vehicle: Vehicle, dt: number, ctl: VehicleControls, grade: number, offroad: number, surfaceGrip: number,
    driftHb: boolean, random: () => number, road?: RoadForces): number {
    const S = vehicle.spec;
    const isBike = S.cls === 'bike';
    const vAbs = Math.abs(vehicle.speed);
    const towMassRatio = vehicle.trailer ? vehicle.trailer.mass / S.mass : 0;

    let vmax = S.maxSpeed * vehicle.speedMult;
    let accel = S.accel * vehicle.speedMult / (1 + towMassRatio * CONFIG.TRAILER_DRIVE_MASS_FACTOR);

    const hpRatio = vehicle.hp / vehicle.maxHp;
    if (hpRatio < 0.35) {
      if (random() < 0.3) accel *= (0.2 + hpRatio);
      vmax *= (0.6 + hpRatio);
    }

    if (vehicle.limiter) vmax = Math.min(vmax, CONFIG.SPEED_LIMIT);

    if (vehicle.punctureTimer > 0) {
      vehicle.punctureTimer -= dt;
      vmax *= 0.55;
      accel *= 0.6;
    }

    if (vehicle.flatTires > 0) {
      if (vehicle.punctureTimer <= 0 && (vehicle.tireHealT += dt) >= CONFIG.TIRE_REINFLATE_TIME) {
        vehicle.flatTires--;
        vehicle.tireHealT = 0;
      }
      const tirePenalty = Math.min(vehicle.flatTires, 4);
      vmax *= Math.max(0.25, 1 - tirePenalty * 0.18);
      accel *= Math.max(0.3, 1 - tirePenalty * 0.15);
    }

    const terrainSpeed = vmax * terrainSpeedScale(offroad);
    if (this.baseAccel !== S.accel || this.baseSpeed !== S.maxSpeed) {
      this.baseAccel = S.accel;
      this.baseSpeed = S.maxSpeed;
      this.power = specificPower(S.accel, S.maxSpeed, S.cls);
    }
    const power = S.accel > 0 ? this.power * (accel / S.accel) * vehicle.speedMult : 0;
    const gearDrive = ctl.gearDrive ?? 1;
    this.drive = driveAcceleration(accel * driveLaunchFactor(S, vAbs, vehicle.role), power * gearDrive, vAbs);
    const brakeLoad = (1 + towMassRatio * CONFIG.TRAILER_BRAKE_EFFICIENCY) / (1 + towMassRatio);
    const baseBrake = (S.brake || CONFIG.BRAKE_DECEL) * brakeLoad;
    const grip = terrainGrip(offroad) * (vehicle.gutter?.grip ?? 1);
    const brake = this.brakeShare * (vehicle.role === 'player' ? playerBrake.share : 1) * baseBrake * (road?.brakeGrip === undefined ? surfaceGrip : grip * road.brakeGrip);
    const speedSign = Math.sign(vehicle.speed);
    // Too slow to slide, or against a rail, a car stops where the handbrake holds it, throttle or not.
    const parking = vehicle.rearLocked && vehicle.usesDriftBrake && !vehicle.drifting
      && (vehicle.speed < CONFIG.DRIFT_MIN_SPEED || vehicle.driftBlocked || vehicle.traumaTimer > 0 || vehicle.driftSpinT > 0);
    const spaceBrake = ctl.handbrake && road?.rearGrip !== 0 && (parking || !vehicle.usesDriftBrake);
    const driveGrip = (road?.driveGrip ?? 1) * (vehicle.gutter?.grip ?? 1);
    let a = 0;
    const brakeOnly = ctl.reverseThrottle === 0 && !!ctl.brake;
    vehicle.braking = spaceBrake && !parking || (!!ctl.brake && vehicle.speed > (brakeOnly ? 0 : .4));

    if (spaceBrake) {
      a -= speedSign * baseBrake * grip * (road?.rearGrip ?? 1) * (isBike ? .30 : parking ? .5 : 1);
      if ((isBike || parking) && ctl.brake && speedSign > 0) a -= brake * (parking ? .5 * ctl.brake : 1);
    } else {
      if (ctl.throttle) {
        const offroadLoad = S.cls === 'heavy' && S.drivetrain === 'rwd' ? offroad * clamp(S.offroadMult, 0, 2) : 0;
        const recoveryMult = speedSign < 0 && !ctl.brake && !ctl.handbrake ? CONFIG.REVERSE_RECOVERY_MULT : 1;
        a += ctl.throttle * this.drive * driveGrip * recoveryMult * (1 - CONFIG.HEAVY_OFFROAD_DRIVE_LOSS * offroadLoad);
      }
      if (ctl.brake) {
        // Ré: no carro é marcha (fração da aceleração); na moto é o piloto empurrando.
        a -= vehicle.braking ? brake * clamp(ctl.brake, 0, 1) : isBike ? CONFIG.REVERSE_BIKE_ACCEL * driveGrip : accel * driveGrip * (ctl.reverseThrottle ?? (S.cls === 'heavy' ? 0.75 : 0.55));
      }
    }

    if (vehicle.role === 'player' && !vehicle.drifting && !vehicle.braking && !ctl.handbrake && speedSign >= 0) {
      vehicle.wheelspin = launchWheelspin(vehicle, this.drive, ctl.throttle, driveGrip * terrainGrip(offroad));
    }
    vehicle.driveForce = vehicle.braking || ctl.handbrake ? 0 : a * vehicle.mass;
    const drag = vehicle.braking ? accel / (terrainSpeed * terrainSpeed) : roadLoad(accel, terrainSpeed, power);
    a -= drag * vehicle.speed * vAbs;

    // Componente da gravidade ao longo da ladeira (9,81·sen ≈ 9,81·declive).
    if (grade !== 0 && (vAbs > 0.05 || ctl.throttle || ctl.brake)) a -= 9.81 * grade;

    a -= speedSign * rollingResistance(vAbs);
    if (ctl.engineBrake) a -= speedSign * ctl.engineBrake * driveGrip / (1 + towMassRatio);
    // A braked tyre already spends its grip: soft ground drags only by what exceeds that.
    const braked = vehicle.role === 'player' && vehicle.braking && !spaceBrake ? brake * clamp(ctl.brake, 0, 1) : 0;
    const groundDrag = Math.max(0, terrainDrag(offroad, S.offroadMult, vAbs) + (road?.drag ?? 0) - braked);
    if (vAbs > 0.05) {
      a -= speedSign * groundDrag;
      if (driftHb && !parking) {
        const relief = clamp((CONFIG.DRIFT_HB_DRAG_END - vAbs) / (CONFIG.DRIFT_HB_DRAG_END - CONFIG.DRIFT_HB_DRAG_START), 0, 1);
        const brakeDrag = CONFIG.DRIFT_HB_DRAG - ctl.throttle * relief * (CONFIG.DRIFT_HB_DRAG - CONFIG.DRIFT_HB_POWERED_DRAG);
        a -= (ctl.throttle * accel * CONFIG.DRIFT_HB_THRUST_CUT + speedSign * brakeDrag) * (road?.rearGrip ?? 1);
      }
      if (vehicle.driftSpinT > 0) {
        const loss = CONFIG.DRIFT_SPIN_DECEL * Math.sin(Math.PI * vehicle.driftSpinT / CONFIG.DRIFT_SPIN_TIME);
        a -= speedSign * Math.min(loss, Math.max(0, vAbs / dt + speedSign * a));
      }

      // Arrasto de esterçamento (scrub). É perda por deslizamento de pneu, então cresce
      // com a velocidade — como constante ele era uma força de 3,5·|steer| m/s² presente
      // até parado, e isso IMPEDIA a manobra de ré virando nos veículos pesados: o ônibus
      // tem empuxo de ré accel·0,55 = 2,09 m/s² contra 0,55 (rolamento) + 0,46·3,5 = 2,16,
      // ou seja, saldo positivo — ele não saía do lugar. Acima de STEER_DRAG_SPEED o valor
      // é idêntico ao anterior, então a dirigibilidade em velocidade não muda.
      let driftLoss = 0;
      if (vehicle.drifting) {
        const deep = clamp((Math.abs(vehicle.slipAngle) - CONFIG.DRIFT_DEEP_ANGLE) / CONFIG.DRIFT_DEEP_RANGE, 0, 1);
        a -= speedSign * CONFIG.DRIFT_DEEP_DRAG * deep * deep * (3 - 2 * deep);
      }
      if (vehicle.drifting && !ctl.handbrake) {
        const scrubLoss = CONFIG.DRIFT_SCRUB * Math.sin(Math.atan2(Math.abs(vehicle.lateral), vAbs));
        a -= speedSign * scrubLoss;
        driftLoss += scrubLoss;
      }
      const scrub = clamp(vAbs / CONFIG.STEER_DRAG_SPEED, 0, 1);
      const steerDrag = Math.abs(vehicle.steer) * CONFIG.STEER_DRAG * scrub * (road?.frontGrip ?? 1);
      a -= speedSign * steerDrag;
      driftLoss += steerDrag;

      if (vehicle.role === 'player' && vehicle.drifting && vehicle.driftSpinT <= 0 && ctl.throttle > 0 && !ctl.handbrake && vAbs < CONFIG.DRIFT_ASSIST_SPEED) {
        // a already holds -9.81*grade, so adding it back isolates the drive/drag part.
        const fwd = speedSign * (a + 9.81 * grade);
        if (fwd < -CONFIG.DRIFT_ASSIST_BLEED && !ctl.brake) {
          a += speedSign * driftAssist(vAbs) * gearDrive * Math.min(driftLoss, -CONFIG.DRIFT_ASSIST_BLEED - fwd);
        }
      }
    }

    if (vehicle.contact > 0) vehicle.contact = Math.max(0, vehicle.contact - dt);

    if (vehicle.gutter && vAbs > .05) a += vehicle.gutter.longitudinal;
    const before = vehicle.speed;
    vehicle.speed += a * dt;
    if ((spaceBrake || brakeOnly) && before * vehicle.speed <= 0) vehicle.speed = 0;

    const accelReal = (vehicle.speed - before) / dt;
    updatePitch(vehicle, accelReal);
    if (!ctl.throttle && !ctl.brake && before * vehicle.speed < 0) vehicle.speed = 0;
    const revMax = isBike ? CONFIG.REVERSE_BIKE_SPEED : vmax * CONFIG.REVERSE_MAX;
    const forwardCap = this.carryingBoostSpeed && !vehicle.limiter ? Math.max(vmax, before) : vmax;
    vehicle.speed = clamp(vehicle.speed, -revMax, forwardCap);
    this.carryingBoostSpeed = vehicle.speed > vmax / vehicle.speedMult;
    return accelReal;
  }
}
