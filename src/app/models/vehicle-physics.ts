import type { Vector2 } from 'three';
import { WeightTransfer } from './weight-transfer';
import { rearWheelspin } from './drift-wheelspin';
import { driftLateralSpeed } from './drift-axles';
import { differentialCarry, differentialFwdUndersteer, differentialPowerSlip, differentialSpin, differentialTurn } from './differential';
import { CONTACT_RECOVERY, DriftContact, HARD_RECOVERY } from './drift-contact';
import { DriftDynamics } from './drift-dynamics';
import { CONFIG } from './constants';
import type { VehicleRole, VehicleSpec } from './types';
import { clamp } from './utils';
import type { Vehicle } from './vehicle';
import { BIKE_LEAN_LIMIT, updatePitch, updateRoll } from './vehicle-suspension';
import { applyWallResponse } from './vehicle-wall-response';

export { SUSPENSION_TRAVEL } from './vehicle-suspension';

export interface VehicleControls {
  throttle: number;
  brake: number;
  reverseThrottle?: number;
  steer: number;
  handbrake: boolean;
  selfAlign?: boolean;
}

export type WheelFinish = 'asphalt' | 'paving' | 'grass';

function finishOffroad(finish: WheelFinish): number {
  if (finish === 'asphalt') return 0;
  return finish === 'paving' ? CONFIG.OFFROAD_PAVING : CONFIG.OFFROAD_GRASS;
}

export interface VehicleDriveAdapter {
  readonly wheels?: readonly WheelContact[];
  readonly random?: () => number;
  readonly canMove?: (x: number, z: number, angle: number) => boolean;
  readonly surfaceAt?: (x: number, z: number) => WheelFinish;
  readonly offroad?: number;
}

export interface WheelContact {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

/**
 * Caráter de drift de um carro: quanto a traseira está solta em relação ao carro de fábrica
 * (`driftGrip` efetivo ÷ o do catálogo). Pneu de drift solta (mais ângulo e mais tolerância
 * antes de rodar); slick prende (difícil de iniciar). Usado pela física e pelo dyno.
 */
export function driftCharacter(driftGrip: number, baseDriftGrip: number): { spinSlip: number; angle: number; kick: number } {
  const loose = clamp(1 - driftGrip / (baseDriftGrip || driftGrip || 1), -0.6, 0.6);
  return {
    spinSlip: CONFIG.DRIFT_SPIN_SLIP * (1 + CONFIG.DRIFT_LOOSE_TOLERANCE * Math.max(0, loose)),
    angle: 1 + CONFIG.DRIFT_LOOSE_ANGLE * loose,
    kick: 1 + CONFIG.DRIFT_LOOSE_KICK * loose,
  };
}

/**
 * Velocidade que o carro ATINGE em reta no asfalto, sem boost e sem dano: o equilíbrio de
 * step() entre accel, arrasto (accel/vmax²·v²) e ROLLING_RESIST — sempre abaixo de spec.maxSpeed.
 */
export function realTopSpeed(spec: VehicleSpec): number {
  if (spec.accel <= CONFIG.ROLLING_RESIST) return 0;
  return spec.maxSpeed * Math.sqrt(1 - CONFIG.ROLLING_RESIST / spec.accel);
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

export class VehiclePhysics {
  readonly driftContact = new DriftContact();
  private carryingBoostSpeed = false;
  private readonly load = new WeightTransfer();
  private steeringYawRate = 0;
  private driftYawRate: number = 0;
  private readonly dynamics = new DriftDynamics();
  private prevHandbrake: boolean = false;
  private driftRecoverT = 0;
  private recoverGrip = 0;
  private exitYaw = 0;
  private exitEase = false;
  private exitRate = 0;
  private lastFrontShift = 0;

  public driftSpinSlip(vehicle: Vehicle): number {
    return this.driftChar(vehicle).spinSlip;
  }

  private driftChar(vehicle: Vehicle): { spinSlip: number; angle: number; kick: number } {
    return driftCharacter(vehicle.spec.driftGrip || CONFIG.GRIP_DRIFT, CONFIG.VEHICLES[vehicle.type]?.driftGrip ?? vehicle.spec.driftGrip);
  }
  public resetDrift(): void {
    this.load.reset();
    this.steeringYawRate = 0;
    this.driftContact.reset();
    this.dynamics.reset();
    this.driftYawRate = 0;
    this.driftRecoverT = 0;
    this.recoverGrip = 0;
    this.exitYaw = 0;
    this.exitEase = false;
    this.lastFrontShift = 0;
    this.prevHandbrake = false;
  }

  private driftGripScale(vehicle: Vehicle, S: VehicleSpec): number {
    return S.cls === 'car' && vehicle.role !== 'police' ? CONFIG.DRIFT_GRIP_SCALE : 1;
  }

  private easeExitSlip(vl: number, previousSlip: number, vf: number, dt: number): number {
    this.exitRate = Math.min(CONFIG.DRIFT_EXIT_SLIP_RATE, this.exitRate + CONFIG.DRIFT_EXIT_SLIP_RAMP * dt);
    const floor = Math.abs(previousSlip) - this.exitRate * dt;
    if (floor <= CONFIG.DRIFT_EXIT_SLIP / 2) {
      this.exitEase = false;
      return vl;
    }
    const min = Math.max(1, Math.abs(vf)) * Math.tan(floor);
    const side = -Math.sign(previousSlip);
    return Math.sign(vl) === side && Math.abs(vl) >= min ? vl : side * min;
  }

  public contactDrift(vehicle: Vehicle, speed: number): void {
    const response = this.driftContact.hit(speed);
    if (response === 'scrape') return;
    this.load.reset();
    this.steeringYawRate = 0;
    if (response === 'hard') {
      vehicle.traumaTimer = HARD_RECOVERY;
      this.driftRecoverT = 0;
    } else if (vehicle.drifting && this.recoverGrip > 0) {
      this.driftRecoverT = CONFIG.DRIFT_GRIP_RECOVER;
    }
    vehicle.drifting = false;
    vehicle.driftSpinT = vehicle.driftKickT = vehicle.driftCarry = vehicle.driftSide = 0;
    this.driftYawRate = this.exitYaw = 0;
    this.exitEase = false;
    this.dynamics.reset();
  }

  public applyImpulse(vehicle: Vehicle, ix: number, iz: number, approach?: number): void {
    const inv = 1 / vehicle.mass;
    const dvx = ix * inv;
    const dvz = iz * inv;
    const fx = Math.sin(vehicle.angle);
    const fz = Math.cos(vehicle.angle);
    vehicle.vel.x += dvx;
    vehicle.vel.y += dvz;
    const forward = vehicle.vel.x * fx + vehicle.vel.y * fz;
    vehicle.lateral = vehicle.vel.x * fz - vehicle.vel.y * fx;
    const side = dvx * fz - dvz * fx;
    vehicle.push.x += fz * side;
    vehicle.push.y -= fx * side;
    if (approach !== undefined) this.contactDrift(vehicle, approach);
    const sliding = vehicle.drifting || vehicle.driftSpinT > 0 || vehicle.driftKickT > 0;
    vehicle.speed = sliding && vehicle.traumaTimer <= 0
      ? Math.sign(vehicle.speed) * vehicle.vel.length() : forward;
  }

  public decayPush(vehicle: Vehicle, dt: number, gripK: number): void {
    const k = Math.exp(-gripK * dt);
    vehicle.push.x *= k;
    vehicle.push.y *= k;
    if (Math.abs(vehicle.push.x) < 0.02) vehicle.push.x = 0;
    if (Math.abs(vehicle.push.y) < 0.02) vehicle.push.y = 0;
  }

  public offroadFraction(vehicle: Vehicle, wheels: readonly WheelContact[], isOnRoad: boolean,
    surfaceAt?: VehicleDriveAdapter['surfaceAt']): number {
    const ground = vehicle.groundAt;
    if (!wheels.length || (!ground && !surfaceAt)) {
      return surfaceAt ? finishOffroad(surfaceAt(vehicle.pos.x, vehicle.pos.y)) : isOnRoad ? 0 : 1;
    }
    const sin = Math.sin(vehicle.angle), cos = Math.cos(vehicle.angle);
    let offroad = 0;
    for (const { x, z } of wheels) {
      const wx = vehicle.pos.x + cos * x + sin * z, wz = vehicle.pos.y - sin * x + cos * z;
      offroad += surfaceAt ? finishOffroad(surfaceAt(wx, wz)) : Number(ground!(wx, wz) > 0);
    }
    return offroad / wheels.length;
  }

  /**
   * Executa um passo de física. `grade` é o declive assinado na direção do rumo
   * (positivo = subindo): a gravidade ao longo da ladeira entra como força
   * longitudinal — idêntica para jogador, tráfego e polícia (plano drivable-viaduct).
   */
  public step(vehicle: Vehicle, wheels: readonly WheelContact[], dt: number, ctl: VehicleControls, isOnRoad: boolean,
    grade: number, adapter?: VehicleDriveAdapter): number {
    const S = vehicle.spec;
    const isBike = S.cls === 'bike';
    const towMassRatio = vehicle.trailer ? vehicle.trailer.mass / S.mass : 0;

    let vmax = S.maxSpeed * vehicle.speedMult;
    let accel = S.accel * vehicle.speedMult / (1 + towMassRatio * CONFIG.TRAILER_DRIVE_MASS_FACTOR);

    const hpRatio = vehicle.hp / vehicle.maxHp;
    if (hpRatio < 0.35) {
      if ((adapter?.random ?? Math.random)() < 0.3) accel *= (0.2 + hpRatio);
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

    const vAbs = Math.abs(vehicle.speed);
    const tNorm = clamp(vAbs / S.maxSpeed, 0, 1);
    const fade = 1 - CONFIG.STEER_SPEED_FADE * Math.pow(tNorm, CONFIG.STEER_SPEED_CURVE);
    const steerMax = S.steerMax || CONFIG.STEER_MAX;
    const released = Math.abs(ctl.steer) < 0.01;
    // A released wheel self-aligns with the direction of travel, so a slide keeps its countersteer.
    const aligning = released && ctl.selfAlign === true && ctl.throttle < 0.05 && vehicle.drifting && vehicle.driftSide !== 0 && S.cls === 'car';
    const target = aligning
      ? -vehicle.driftSide * Math.min(Math.abs(vehicle.slipAngle), steerMax * fade)
      : ctl.steer * steerMax * fade;

    let steerRate = S.steerRate || CONFIG.STEER_RATE;
    // Light passenger cars turn in faster while tire grip still limits sustained cornering.
    if (S.cls === 'car') steerRate *= clamp(Math.sqrt(1.35 / S.mass), 1, 1.3);
    if (hpRatio < 0.35) steerRate *= 0.7;

    const rate = (aligning ? CONFIG.STEER_ALIGN_RATE : released ? CONFIG.STEER_RETURN : steerRate) * dt;
    vehicle.steer += clamp(target - vehicle.steer, -rate, rate);

    const offroad = adapter?.offroad ?? this.offroadFraction(vehicle, wheels, isOnRoad, adapter?.surfaceAt);
    const terrainSpeed = vmax * terrainSpeedScale(offroad);
    const surfaceGrip = terrainGrip(offroad) * (vehicle.gutter?.grip ?? 1);
    const drag = accel / (terrainSpeed * terrainSpeed);
    const brakeLoad = (1 + towMassRatio * CONFIG.TRAILER_BRAKE_EFFICIENCY) / (1 + towMassRatio);
    const brake = (S.brake || CONFIG.BRAKE_DECEL) * surfaceGrip * brakeLoad;
    const speedSign = Math.sign(vehicle.speed);
    this.driftContact.step(dt);
    const driftHb = ctl.handbrake && vehicle.usesDriftBrake && !this.driftContact.blocked;
    const spaceBrake = ctl.handbrake && !vehicle.usesDriftBrake;
    let a = 0;
    vehicle.braking = spaceBrake || (!!ctl.brake && vehicle.speed > 0.4);

    if (spaceBrake) {
      a -= speedSign * (isBike ? brake * 0.30 : brake);
      if (isBike && ctl.brake && speedSign > 0) a -= brake;
    } else {
      if (ctl.throttle) {
        const offroadLoad = S.cls === 'heavy' && S.drivetrain === 'rwd' ? offroad * clamp(S.offroadMult, 0, 2) : 0;
        const recoveryMult = speedSign < 0 && !ctl.brake && !ctl.handbrake ? CONFIG.REVERSE_RECOVERY_MULT : 1;
        a += ctl.throttle * accel * (vehicle.drifting ? Math.cos(vehicle.slipAngle) : 1) * (vehicle.gutter?.grip ?? 1) * recoveryMult * driveLaunchFactor(S, vAbs, vehicle.role) * (1 - CONFIG.HEAVY_OFFROAD_DRIVE_LOSS * offroadLoad);
      }
      if (ctl.brake) {
        // Ré: no carro é marcha (fração da aceleração); na moto é o piloto empurrando.
        a -= vehicle.braking ? brake * clamp(ctl.brake, 0, 1) : isBike ? CONFIG.REVERSE_BIKE_ACCEL : accel * (vehicle.gutter?.grip ?? 1) * (ctl.reverseThrottle ?? (S.cls === 'heavy' ? 0.75 : 0.55));
      }
    }

    vehicle.driveForce = vehicle.braking || ctl.handbrake ? 0 : a * vehicle.mass;
    a -= drag * vehicle.speed * Math.abs(vehicle.speed);

    // Componente da gravidade ao longo da ladeira (9,81·sen ≈ 9,81·declive).
    if (grade !== 0 && (vAbs > 0.05 || ctl.throttle || ctl.brake)) a -= 9.81 * grade;

    a -= speedSign * rollingResistance(vAbs);
    if (vAbs > 0.05) {
      a -= speedSign * terrainDrag(offroad, S.offroadMult, vAbs);
      if (driftHb) {
        const relief = clamp((CONFIG.DRIFT_HB_DRAG_END - vAbs) / (CONFIG.DRIFT_HB_DRAG_END - CONFIG.DRIFT_HB_DRAG_START), 0, 1);
        const brakeDrag = CONFIG.DRIFT_HB_DRAG - ctl.throttle * relief * (CONFIG.DRIFT_HB_DRAG - CONFIG.DRIFT_HB_POWERED_DRAG);
        a -= ctl.throttle * accel * CONFIG.DRIFT_HB_THRUST_CUT + speedSign * brakeDrag;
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
        const deep = clamp((Math.atan2(Math.abs(vehicle.lateral), vAbs) - CONFIG.DRIFT_DEEP_ANGLE) / 0.35, 0, 1);
        a -= speedSign * CONFIG.DRIFT_DEEP_DRAG * deep;
      }
      if (vehicle.drifting && !ctl.handbrake) {
        const scrubLoss = CONFIG.DRIFT_SCRUB * Math.max(1, vAbs / CONFIG.DRIFT_SCRUB_SPEED) * Math.sin(Math.atan2(Math.abs(vehicle.lateral), vAbs));
        a -= Math.sign(vehicle.speed) * scrubLoss;
        driftLoss += scrubLoss;
      }
      const scrub = clamp(vAbs / CONFIG.STEER_DRAG_SPEED, 0, 1);
      const steerDrag = Math.abs(vehicle.steer) * CONFIG.STEER_DRAG * scrub;
      a -= Math.sign(vehicle.speed) * steerDrag;
      driftLoss += steerDrag;

      if (vehicle.role === 'player' && vehicle.drifting && vehicle.driftSpinT <= 0 && ctl.throttle > 0 && !ctl.handbrake && vAbs < CONFIG.DRIFT_ASSIST_SPEED) {
        // a already holds -9.81*grade, so adding it back isolates the drive/drag part.
        const fwd = speedSign * (a + 9.81 * grade);
        if (fwd < -CONFIG.DRIFT_ASSIST_BLEED && !ctl.brake) {
          const relief = clamp((CONFIG.DRIFT_ASSIST_SPEED - vAbs) / CONFIG.DRIFT_ASSIST_FADE, 0, 1);
          a += speedSign * relief * Math.min(driftLoss, -CONFIG.DRIFT_ASSIST_BLEED - fwd);
        }
      }
    }

    if (vehicle.contact > 0) vehicle.contact = Math.max(0, vehicle.contact - dt);

    if (vehicle.gutter && vAbs > .05) a += vehicle.gutter.longitudinal;
    const before = vehicle.speed;
    vehicle.speed += a * dt;
    if (spaceBrake && before * vehicle.speed <= 0) vehicle.speed = 0;

    const accelReal = (vehicle.speed - before) / dt;
    updatePitch(vehicle, accelReal, ctl.throttle, isBike, dt);
    if (!ctl.throttle && !ctl.brake && before * vehicle.speed < 0) vehicle.speed = 0;
    const revMax = isBike ? CONFIG.REVERSE_BIKE_SPEED : vmax * CONFIG.REVERSE_MAX;
    const forwardCap = this.carryingBoostSpeed && !vehicle.limiter ? Math.max(vmax, before) : vmax;
    vehicle.speed = clamp(vehicle.speed, -revMax, forwardCap);
    this.carryingBoostSpeed = vehicle.speed > vmax / vehicle.speedMult;

    vehicle.driftThrottle += clamp(ctl.throttle - vehicle.driftThrottle, -dt / CONFIG.DRIFT_THROTTLE_RAMP, dt / CONFIG.DRIFT_THROTTLE_RAMP);

    const transfer = S.cls === 'car'
      && vehicle.driftSpinT <= 0 && vehicle.traumaTimer <= 0 && vehicle.speed > 2 && dt > 0;
    if (!transfer) this.load.reset();
    const tuning = transfer ? S.suspensionTuning : undefined;
    const frontBalance = this.load.axleGrip(tuning?.frontBalance);
    const rearBalance = this.load.axleGrip(tuning?.rearBalance);
    const frontShift = this.load.frontShift;
    const lock = vehicle.role === 'player' && S.cls === 'car' ? S.differentialLock ?? 0 : 0;
    const rawYaw = (vehicle.speed / vehicle.wheelbase) * Math.tan(vehicle.steer);
    let powerSlipAngle = 0;
    let yaw = rawYaw;
    let bankForce = vehicle.gutter?.lateral ?? 0;
    if (vAbs > 2.0) {
      // O pneu já está DENTRO do spec (é uma peça como motor/freio). Misturar
      // um multiplicador extra aqui aplicaria o pneu duas vezes.
      const maxG = (S.maxLateralG || 0.80) * surfaceGrip;
      const support = Math.sign(rawYaw * vehicle.speed) * bankForce;
      const lateralLimit = Math.max(.001, maxG * 9.81 + support);
      const maxYaw = lateralLimit * frontBalance / vAbs;
      const powerOversteer = S.drivetrain === 'rwd' || !S.drivetrain ? S.powerOversteer ?? 0 : 0;
      const scrub = vehicle.drifting ? 1 : differentialTurn(lock, vehicle.steer, vehicle.wheelbase, S.wid, ctl.throttle);
      yaw = clamp(rawYaw * (1 + frontShift) * frontBalance, -maxYaw, maxYaw) * scrub;
      if (support > 0) bankForce -= Math.sign(bankForce)*Math.max(0, Math.abs(yaw)*vAbs - maxG*9.81);
      if ((powerOversteer > 0 || S.drivetrain === 'fwd') && vehicle.speed > CONFIG.POWER_SLIP_MIN_SPEED
        && !this.driftContact.blocked && !ctl.handbrake && !vehicle.drifting && vehicle.driftSpinT <= 0 && vehicle.traumaTimer <= 0) {
        const cornerLoad = clamp(Math.abs(rawYaw) / maxYaw, 0, 1);
        const driveLoad = clamp(accelReal / lateralLimit, 0, 1) * vehicle.driftThrottle;
        const speedWindow = clamp((vAbs - CONFIG.POWER_SLIP_MIN_SPEED) / CONFIG.POWER_SLIP_MIN_SPEED, 0, 1) * (1 - tNorm);
        const combinedLoad = cornerLoad ** 2 * driveLoad * speedWindow;
        const leanLoad = isBike ? clamp(-vehicle.roll * Math.sign(yaw) / BIKE_LEAN_LIMIT, 0, 1) : 1;
        powerSlipAngle = powerOversteer * combinedLoad * leanLoad * differentialPowerSlip(lock);
        if (S.drivetrain === 'fwd') yaw *= 1 - CONFIG.FWD_POWER_UNDERSTEER * combinedLoad * differentialFwdUndersteer(lock);
      }
    }
    if ((vehicle.drifting || (this.driftRecoverT > 0 && !this.driftContact.blocked)) && yaw * vehicle.lateral > 0) {
      const response = vehicle.drifting ? CONFIG.DRIFT_COUNTER_RESPONSE : 0;
      yaw *= 1 - (1 - response) * Math.min(1, Math.abs(vehicle.lateral) / 2);
    }
    if (vehicle.role === 'player' && S.cls === 'car' && vehicle.driftSpinT <= 0 && vAbs > 2) {
      const reversingYaw = yaw * this.steeringYawRate < 0;
      const responseTime = (reversingYaw ? 0.085 : 0.03) * Math.min(1, (vAbs - 2) / 12);
      this.steeringYawRate += (yaw - this.steeringYawRate) * (1 - Math.exp(-dt / responseTime));
      yaw = this.steeringYawRate;
    } else {
      this.steeringYawRate = yaw;
    }
    if (vehicle.driftSpinT > 0) {
      yaw = this.dynamics.spinYaw(dt, vehicle.driftSpinT, yaw, (S.driftGrip || CONFIG.GRIP_DRIFT) * surfaceGrip * this.driftGripScale(vehicle, S));
      vehicle.driftSpinT = Math.max(0, vehicle.driftSpinT - dt);
    }
    const startAngle = vehicle.angle;
    vehicle.angle += yaw * dt;

    const yawScale = Math.max(CONFIG.DRIFT_YAW_FLOOR, Math.min(1, vAbs / CONFIG.DRIFT_FULL_SPEED));
    const wasDrifting = vehicle.drifting;
    const driftSpeedOk = vAbs >= (wasDrifting ? CONFIG.DRIFT_SUSTAIN_SPEED : CONFIG.DRIFT_MIN_SPEED);
    const hbEdge = driftHb && !this.prevHandbrake;
    this.prevHandbrake = driftHb;
    // Freio de mão escolhe o lado do drift; a troca segue a traseira quando ela cruza para o outro lado.
    if (hbEdge && vehicle.traumaTimer <= 0 && vehicle.driftSpinT <= 0 && driftSpeedOk && Math.abs(ctl.steer) > 0.01) {
      vehicle.driftKickT = CONFIG.DRIFT_KICK_TIME;
      vehicle.driftSide = Math.sign(ctl.steer);
    }
    if (vehicle.driftKickT > 0) {
      vehicle.driftKickT -= dt;
      vehicle.angle += vehicle.driftSide * CONFIG.DRIFT_KICK * this.driftChar(vehicle).kick * (1 - vehicle.driftKickT / CONFIG.DRIFT_KICK_TIME) * yawScale * dt;
    }
    const fx = Math.sin(vehicle.angle), fz = Math.cos(vehicle.angle);
    const rx = fz, rz = -fx;

    let vf = vehicle.vel.x * fx + vehicle.vel.y * fz;
    const initialLateral = vehicle.vel.x * rx + vehicle.vel.y * rz;
    let vl = initialLateral;

    // No drift a velocidade lateral sai da frontal: |vel| fica em |speed|, sem ganho ao virar de lado.
    const slidingSpeed = vehicle.drifting || vehicle.driftSpinT > 0 || powerSlipAngle > 0;
    const vfTarget = slidingSpeed ? Math.sign(vehicle.speed) * Math.sqrt(Math.max(0, vehicle.speed * vehicle.speed - vl * vl)) : vehicle.speed;
    vf += (vfTarget - vf) * (1 - Math.exp(-CONFIG.LONGITUDINAL_VELOCITY_RESPONSE * dt));

    if (vehicle.traumaTimer > 0) vehicle.traumaTimer -= dt;

    if (this.exitEase) vl = this.easeExitSlip(vl, vehicle.slipAngle, vf, dt);
    const slipSigned = Math.atan2(-vl, Math.max(1, Math.abs(vf)));
    const previousSlip = vehicle.slipAngle;
    vehicle.slipAngle = slipSigned;
    const sideLocked = vehicle.driftKickT > 0;
    const reversing = vehicle.driftSide * ctl.steer < -0.25 && vehicle.driftSide * slipSigned < 0;
    if ((reversing || Math.abs(slipSigned) > CONFIG.DRIFT_EXIT_SLIP) && (vehicle.driftSide === 0 || !sideLocked)) vehicle.driftSide = Math.sign(slipSigned);
    const into = clamp(vehicle.steer / (steerMax * fade), -1, 1) * vehicle.driftSide;
    const driftThrottle = vehicle.driftThrottle;
    const poweredRear = vehicle.role === 'player' && S.cls === 'car' && S.drivetrain !== 'fwd'
      && !driftHb && vehicle.driftKickT <= 0 && wasDrifting;
    const pedal = poweredRear ? 0.65 * driftThrottle + 0.35 * ctl.throttle : ctl.throttle;
    const driveShare = S.drivetrain === 'awd' ? 0.5 : 1;
    const throttleCarry = poweredRear ? 1 - (1 - pedal) ** differentialCarry(lock, driveShare) : wasDrifting ? pedal : 0;
    const regain = poweredRear ? clamp(1 + CONFIG.DRIFT_REGAIN_LOAD * (0.2 - 4 * Math.max(0, frontShift)), 0.5, 1.5) : 1;
    vehicle.driftCarry = driftHb || vehicle.driftKickT > 0 ? 1 : Math.max(throttleCarry, vehicle.driftCarry - dt / CONFIG.DRIFT_RELEASE * regain);
    const crossing = wasDrifting && this.dynamics.crossing(dt, vehicle.driftSide, ctl.steer, slipSigned);
    const sliding = driftHb || vehicle.driftKickT > 0
      || (vehicle.driftCarry > 0 && vehicle.drifting
        && (crossing || Math.abs(vl) > Math.max(2, CONFIG.DRIFT_EXIT_SLIP * vAbs) || Math.abs(this.driftYawRate) > CONFIG.DRIFT_SWING_HOLD));
    vehicle.drifting = sliding && driftSpeedOk && vehicle.traumaTimer <= 0 && vehicle.driftSpinT <= 0;
    if (!vehicle.drifting) {
      if (wasDrifting && vehicle.traumaTimer <= 0) {
        this.driftRecoverT = CONFIG.DRIFT_GRIP_RECOVER;
        this.exitYaw = (this.driftYawRate * vehicle.driftCarry - vehicle.driftSide * CONFIG.DRIFT_EXIT_SNAP * Math.max(0, -into)) * yawScale;
        this.exitEase = vehicle.role === 'player' && S.cls === 'car';
        this.exitRate = clamp(dt > 0 ? (Math.abs(previousSlip) - Math.abs(slipSigned)) / dt : 0, CONFIG.DRIFT_EXIT_SLIP_RATE / 4, CONFIG.DRIFT_EXIT_SLIP_RATE);
      }
      vehicle.driftCarry = 0;
      vehicle.driftSide = 0;
      this.driftYawRate = 0;
      if (vehicle.driftSpinT <= 0) this.dynamics.reset();
    } else {
      this.exitYaw = 0;
      this.exitEase = false;
    }
    let normalGrip = (S.grip || CONFIG.GRIP_NORMAL) * surfaceGrip;
    let driftGrip = (S.driftGrip || CONFIG.GRIP_DRIFT) * surfaceGrip * this.driftGripScale(vehicle, S);

    if (hpRatio < 0.35) {
      normalGrip *= (0.6 + hpRatio);
      driftGrip *= (0.6 + hpRatio);
    }

    const character = vehicle.drifting ? this.driftChar(vehicle) : null;
    if (character) {
      const edge = clamp((Math.abs(slipSigned) / character.spinSlip - 0.72) / 0.28, 0, 1);
      driftGrip *= 1 - CONFIG.DRIFT_BREAKAWAY * edge * driftThrottle;
    }
    const spin = poweredRear && vehicle.drifting
      ? rearWheelspin(pedal, accel, (S.maxLateralG || 0.8) * surfaceGrip * 9.81, frontShift, S.drivetrain === 'awd',
        differentialSpin(lock, this.load.lateralLoad, driveShare))
      : driftThrottle;
    const recoverR = 1 - this.driftRecoverT / CONFIG.DRIFT_GRIP_RECOVER;
    const ease = recoverR * recoverR * (3 - 2 * recoverR);
    const spinGrip = this.recoverGrip + (normalGrip - this.recoverGrip) * (1 - vehicle.driftSpinT / CONFIG.DRIFT_SPIN_TIME) ** 2;
    const grip = vehicle.driftSpinT > 0 ? spinGrip : vehicle.drifting ? driftGrip * (1 - CONFIG.DRIFT_SPIN_GRIP * spin) + (normalGrip - driftGrip) * (1 - vehicle.driftCarry) ** 2 : (vehicle.traumaTimer > 0 ? normalGrip * 2.5 : this.driftRecoverT > 0 ? this.recoverGrip + (normalGrip - this.recoverGrip) * ease : normalGrip);
    if (vehicle.drifting) {
      this.recoverGrip = grip;
      this.driftRecoverT = 0;
    } else if (this.driftRecoverT > 0) {
      const rate = this.driftContact.blocked ? CONFIG.DRIFT_GRIP_RECOVER / CONTACT_RECOVERY : 1;
      this.driftRecoverT = Math.max(0, this.driftRecoverT - dt * rate);
    }
    const lateralTarget = powerSlipAngle > 0 ? -Math.sign(yaw) * vehicle.speed * Math.sin(powerSlipAngle) : 0;
    if (dt > 0 && vehicle.drifting && vehicle.role === 'player' && S.cls === 'car') {
      const bodyRate = (vehicle.angle - startAngle) / dt + this.driftYawRate * vehicle.driftCarry * yawScale;
      const limit = (S.maxLateralG || 0.8) * surfaceGrip * 9.81;
      vl = driftLateralSpeed(vf, vl, vehicle.steer, bodyRate * vehicle.wheelbase * 0.5, normalGrip * frontBalance, grip * rearBalance, limit * this.load.cornerGrip, dt, frontShift);
    } else {
      const rearGrip = grip * rearBalance * (1 - frontShift) * this.load.cornerGrip;
      const lateralRetention = Math.exp(-rearGrip * dt);
      vl = vl * lateralRetention + lateralTarget * (1 - lateralRetention);
    }
    if (transfer) {
      const longitudinal = (vehicle.speed - before) / dt + 9.81 * grade;
      this.load.step(dt, longitudinal, (vl - initialLateral) / dt, S.hgt, vehicle.wheelbase, S.wid, tuning);
    }
    if (vAbs > .05) vl += bankForce * dt;
    vehicle.lateral = vl;

    updateRoll(vehicle, yaw, isBike, dt);

    const pitching = !driftHb && vehicle.driftKickT <= 0;
    if (character && vehicle.driftSide !== 0) {
      const shape = into >= 0 ? CONFIG.DRIFT_NEUTRAL + 0.45 * into : CONFIG.DRIFT_NEUTRAL + (CONFIG.DRIFT_NEUTRAL - CONFIG.DRIFT_COUNTER) * into;
      const target = vehicle.driftSide * CONFIG.DRIFT_ANGLE * character.angle * (0.6 + 0.6 * driftThrottle) * shape;
      // Mola + amortecedor no giro da carroceria: o embalo do contra-esterço passa a traseira para o outro lado.
      const pull = CONFIG.DRIFT_STIFFNESS * clamp(target - slipSigned, -CONFIG.DRIFT_ANGLE, CONFIG.DRIFT_ANGLE);
      this.driftYawRate += (pull - CONFIG.DRIFT_DAMPING * this.driftYawRate) * dt + (pitching ? vehicle.driftSide * CONFIG.DRIFT_LIFT_KICK * Math.max(0, frontShift - this.lastFrontShift) : 0);
      vehicle.angle += this.driftYawRate * vehicle.driftCarry * yawScale * dt;
    }
    if (this.exitYaw !== 0) {
      vehicle.angle += this.exitYaw * dt;
      this.exitYaw *= Math.exp(-CONFIG.DRIFT_DAMPING * dt);
      if (Math.abs(this.exitYaw) < 1e-3) this.exitYaw = 0;
    }
    if (character && this.dynamics.losesGrip(slipSigned, character.spinSlip, previousSlip, dt)) {
      vehicle.driftSpinT = CONFIG.DRIFT_SPIN_TIME;
      this.exitEase = false;
      this.dynamics.beginSpin((vehicle.angle - startAngle) / dt);
      vehicle.driftKickT = 0;
      vehicle.drifting = false;
      vehicle.driftCarry = 0;
      vehicle.driftSide = 0;
    }

    // Fast throttle taps must not pump the slide: the lift kick recharges only after the nose settles back.
    this.lastFrontShift = frontShift > this.lastFrontShift ? frontShift : this.lastFrontShift + (frontShift - this.lastFrontShift) * (1 - Math.exp(-dt / CONFIG.DRIFT_LIFT_RECHARGE));
    vehicle.vel.x = fx * vf + rx * vl;
    vehicle.vel.y = fz * vf + rz * vl;

    if (adapter?.canMove) {
      const angle = vehicle.angle;
      const x = vehicle.pos.x + vehicle.vel.x * dt;
      const z = vehicle.pos.y + vehicle.vel.y * dt;
      vehicle.angle = startAngle;
      if (!adapter.canMove(x, z, angle)) return 0;
      vehicle.angle = angle;
      vehicle.pos.set(x, z);
    } else {
      vehicle.pos.x += vehicle.vel.x * dt;
      vehicle.pos.y += vehicle.vel.y * dt;
    }

    return Math.abs(vehicle.speed) * dt;
  }

  public resolveWorldCollision(vehicle: Vehicle, n: Vector2, dt: number, slide: boolean = false): number {
    const vn = vehicle.vel.x * n.x + vehicle.vel.y * n.y;
    const firstTouch = vehicle.contact <= 0;
    vehicle.contact = 0.12;

    this.contactDrift(vehicle, -vn);
    if (vn >= 0) return 0;
    this.exitYaw = 0;
    this.exitEase = false;

    const impact = -vn;

    applyWallResponse(vehicle, n, dt, slide, impact, firstTouch);
    return firstTouch ? impact : 0;
  }
}
