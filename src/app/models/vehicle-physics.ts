import type { Vector2 } from 'three';
import { driftAssist, terrainGrip, VehicleLongitudinal } from './vehicle-longitudinal';
import { WeightTransfer } from './weight-transfer';
import { rearWheelspin } from './drift-wheelspin';
import { driftBrakeShare, driftExitWeight, driftFrontWheel, driftLateralSpeed, driftPathExcess, driftTarget } from './drift-axles';
import { steerReach, steerSoft, yawStep } from './steering-response';
import { differentialCarry, differentialFwdUndersteer, differentialPowerSlip, differentialSpin, differentialTurn } from './differential';
import { CONTACT_RECOVERY, DriftContact, HARD_RECOVERY } from './drift-contact';
import { DriftDynamics } from './drift-dynamics';
import { CONFIG } from './constants';
import type { VehicleSpec } from './types';
import { clamp } from './utils';
import type { Vehicle } from './vehicle';
import { BIKE_LEAN_LIMIT, updateRoll } from './vehicle-suspension';
import { applyWallResponse, WALL_CONTACT_TIME, type WallSurface } from './vehicle-wall-response';

export { SUSPENSION_TRAVEL } from './vehicle-suspension';

export interface VehicleControls {
  throttle: number;
  brake: number;
  reverseThrottle?: number;
  /** Share of the drive a hand-picked gear delivers (limiter, tall gear); absent = automatic. */
  gearDrive?: number;
  /** Deceleration of the engine turned by the driven wheels, m/s². */
  engineBrake?: number;
  steer: number;
  handbrake: boolean;
  selfAlign?: boolean;
}

export type WheelFinish = 'asphalt' | 'paving' | 'grass' | 'soil' | 'gravel' | 'paint' | 'kerb' | 'runoff';

export interface VehicleDriveAdapter {
  readonly road?: RoadForces;
  readonly wheels?: readonly WheelContact[];
  readonly random?: () => number;
  readonly canMove?: (x: number, z: number, angle: number) => boolean;
  readonly offroad?: number;
}

export interface RoadForces {
  readonly frontGrip: number;
  readonly rearGrip: number;
  readonly driveGrip: number;
  readonly brakeGrip?: number;
  readonly lateral: number;
  readonly drag: number;
  readonly yawRate: number;
}

export function axleGrip(road?: RoadForces): number {
  return road ? (road.frontGrip + road.rearGrip) / 2 : 1;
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

export { driveLaunchFactor, realTopSpeed, rollingResistance, terrainDrag, terrainGrip, terrainSpeedScale } from './vehicle-longitudinal';

export class VehiclePhysics {
  readonly driftContact = new DriftContact();
  private readonly longitudinal = new VehicleLongitudinal();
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
  /** One tyre has one grip budget: braking and cornering split it instead of each taking all of it. */
  private shareTyre(vehicle: Vehicle, ctl: VehicleControls, surfaceGrip: number, steer: number): number {
    this.longitudinal.brakeShare = 1;
    if (vehicle.role !== 'player' || vehicle.speed <= 2 || !ctl.brake) return 1;
    const pedal = clamp(ctl.brake, 0, 1);
    if (vehicle.drifting) {
      const share = this.longitudinal.brakeShare = driftBrakeShare(pedal, vehicle.slipAngle);
      return (1 + share) / 2;
    }
    const lateral = vehicle.speed ** 2 / vehicle.wheelbase * Math.abs(Math.tan(steer));
    const corner = clamp(lateral / Math.max(.001, (vehicle.spec.maxLateralG || 0.8) * surfaceGrip * 9.81), 0, 1);
    return this.longitudinal.brakeShare = 1 / Math.max(1, Math.hypot(pedal, corner));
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

  coast(vehicle: Vehicle, dt: number, adapter: VehicleDriveAdapter): number {
    vehicle.braking = false;
    vehicle.gutter = undefined;
    this.steeringYawRate = 0;
    const x = vehicle.pos.x + vehicle.vel.x * dt, z = vehicle.pos.y + vehicle.vel.y * dt;
    if (adapter.canMove && !adapter.canMove(x, z, vehicle.angle)) return 0;
    vehicle.pos.set(x, z);
    return vehicle.groundSpeed() * dt;
  }

  public offroadFraction(vehicle: Vehicle, wheels: readonly WheelContact[], isOnRoad: boolean): number {
    const ground = vehicle.groundAt;
    if (!wheels.length || !ground) return isOnRoad ? 0 : 1;
    const sin = Math.sin(vehicle.angle), cos = Math.cos(vehicle.angle);
    let offroad = 0;
    for (const { x, z } of wheels) {
      const wx = vehicle.pos.x + cos * x + sin * z, wz = vehicle.pos.y - sin * x + cos * z;
      offroad += Number(ground(wx, wz) > 0);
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
    const hpRatio = vehicle.hp / vehicle.maxHp;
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
    const playerCar = vehicle.role === 'player' && S.cls === 'car';
    const steer = playerCar ? vehicle.steer * steerReach(vAbs, vehicle.wheelbase, S.maxLateralG || 0.8, steerMax * fade) * (vehicle.drifting ? 1 : steerSoft(vehicle.steer / (steerMax * fade), vAbs)) : vehicle.steer;

    const offroad = adapter?.offroad ?? this.offroadFraction(vehicle, wheels, isOnRoad);
    const road = adapter?.road;
    const gripScale = axleGrip(road);
    const surfaceGrip = terrainGrip(offroad) * (vehicle.gutter?.grip ?? 1) * gripScale;
    const tyreHold = (S.maxLateralG || 0.8) * surfaceGrip * 9.81;
    this.driftContact.step(dt);
    const driftHb = ctl.handbrake && road?.rearGrip !== 0 && vehicle.usesDriftBrake && !this.driftContact.blocked;
    const before = vehicle.speed;
    const tyreShare = this.shareTyre(vehicle, ctl, surfaceGrip, steer);
    const accelReal = this.longitudinal.step(vehicle, dt, ctl, grade, offroad, surfaceGrip, driftHb, adapter?.random ?? Math.random, road);

    const pull = ctl.throttle * (ctl.gearDrive ?? 1);
    vehicle.driftThrottle += clamp(pull - vehicle.driftThrottle, -dt / CONFIG.DRIFT_THROTTLE_RAMP, dt / CONFIG.DRIFT_THROTTLE_RAMP);

    const transfer = S.cls === 'car'
      && vehicle.driftSpinT <= 0 && vehicle.traumaTimer <= 0 && vehicle.speed > 2 && dt > 0;
    if (!transfer) this.load.reset();
    const tuning = transfer ? S.suspensionTuning : undefined;
    const frontBalance = this.load.axleGrip(tuning?.frontBalance) * (road ? road.frontGrip / gripScale : 1);
    const rearBalance = this.load.axleGrip(tuning?.rearBalance) * (road ? road.rearGrip / gripScale : 1);
    const frontShift = this.load.frontShift;
    const lock = playerCar ? S.differentialLock ?? 0 : 0;
    const front = playerCar && vehicle.drifting ? driftFrontWheel(vehicle, this.driftYawRate) : undefined;
    const pulledIn = front !== undefined && front * vehicle.driftSide > 0;
    const rawYaw = (vehicle.speed / vehicle.wheelbase) * Math.tan(front ?? steer);
    let powerSlipAngle = 0;
    let yaw = road?.frontGrip === 0 ? 0 : rawYaw;
    let bankForce = (road?.lateral ?? 0) + (vehicle.gutter?.lateral ?? 0);
    if (vAbs > 2.0) {
      // O pneu já está DENTRO do spec (é uma peça como motor/freio). Misturar
      // um multiplicador extra aqui aplicaria o pneu duas vezes.
      const maxG = (S.maxLateralG || 0.80) * surfaceGrip * tyreShare;
      const support = Math.sign(rawYaw * vehicle.speed) * bankForce;
      const lateralLimit = Math.max(.001, maxG * 9.81 + support);
      const maxYaw = lateralLimit * frontBalance / vAbs * (pulledIn ? CONFIG.DRIFT_PATH_GRIP : 1);
      const powerOversteer = S.drivetrain === 'rwd' || !S.drivetrain ? S.powerOversteer ?? 0 : 0;
      const scrub = vehicle.drifting ? 1 : differentialTurn(lock, vehicle.steer, vehicle.wheelbase, S.wid, ctl.throttle);
      yaw = clamp(rawYaw * (1 + frontShift) * frontBalance, -maxYaw, maxYaw) * scrub;
      if (support > 0) bankForce -= Math.sign(bankForce)*Math.max(0, Math.abs(yaw)*vAbs - maxG*9.81);
      if ((powerOversteer > 0 || S.drivetrain === 'fwd') && vehicle.speed > CONFIG.POWER_SLIP_MIN_SPEED
        && !this.driftContact.blocked && !ctl.handbrake && !vehicle.drifting && vehicle.driftSpinT <= 0 && vehicle.traumaTimer <= 0) {
        const cornerLoad = maxYaw > 0 ? clamp(Math.abs(rawYaw) / maxYaw, 0, 1) : 0;
        const driveLoad = clamp(accelReal / lateralLimit, 0, 1) * vehicle.driftThrottle;
        const speedWindow = clamp((vAbs - CONFIG.POWER_SLIP_MIN_SPEED) / CONFIG.POWER_SLIP_MIN_SPEED, 0, 1) * (1 - tNorm);
        const combinedLoad = cornerLoad ** 2 * driveLoad * speedWindow;
        const leanLoad = isBike ? clamp(-vehicle.roll * Math.sign(yaw) / BIKE_LEAN_LIMIT, 0, 1) : 1;
        powerSlipAngle = powerOversteer * combinedLoad * leanLoad * differentialPowerSlip(lock);
        if (S.drivetrain === 'fwd') yaw *= 1 - CONFIG.FWD_POWER_UNDERSTEER * combinedLoad * differentialFwdUndersteer(lock);
      }
    }
    if (road?.frontGrip === 0) this.steeringYawRate = 0;
    if (vehicle.drifting && yaw * vehicle.lateral > 0) {
      yaw *= 1 - (1 - CONFIG.DRIFT_COUNTER_RESPONSE) * Math.min(1, Math.abs(vehicle.lateral) / 2);
    }
    if (playerCar && vehicle.driftSpinT <= 0 && vAbs > 2) {
      // In a slide the drift spring already carries the body's mass.
      yaw = yawStep(this.steeringYawRate, pulledIn ? yaw : yaw * this.dynamics.swing(vAbs), vAbs, tyreHold * (vehicle.drifting ? 2 : 1), vehicle.wheelbase, dt);
    }
    this.steeringYawRate = yaw;
    if (vehicle.driftSpinT > 0) {
      yaw = this.dynamics.spinYaw(dt, vehicle.driftSpinT, yaw, (S.driftGrip || CONFIG.GRIP_DRIFT) * surfaceGrip * this.driftGripScale(vehicle, S));
      vehicle.driftSpinT = Math.max(0, vehicle.driftSpinT - dt);
    }
    const startAngle = vehicle.angle;
    if (road && vAbs > .05) yaw += road.yawRate;
    vehicle.angle += yaw * dt;

    const yawScale = Math.max(CONFIG.DRIFT_YAW_FLOOR, Math.min(1, vAbs / CONFIG.DRIFT_FULL_SPEED, CONFIG.DRIFT_HEAVY_SPEED / Math.max(1, vAbs)));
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
    let fx = Math.sin(vehicle.angle), fz = Math.cos(vehicle.angle);

    let vf = vehicle.vel.x * fx + vehicle.vel.y * fz;
    const initialLateral = vehicle.vel.x * fz - vehicle.vel.y * fx;
    let vl = initialLateral;
    if (vehicle.drifting && before > 0 && vehicle.speed < before) {
      // Keeping all lateral momentum while slowing can turn a controlled slide into a spin.
      vl *= 1 - (1 - driftAssist(before)) * (before - vehicle.speed) / before;
    }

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
    const driftThrottle = vehicle.driftThrottle;
    const poweredRear = vehicle.role === 'player' && S.cls === 'car' && S.drivetrain !== 'fwd'
      && !driftHb && vehicle.driftKickT <= 0 && wasDrifting;
    const pedal = poweredRear ? 0.65 * driftThrottle + 0.35 * pull : pull;
    const driveShare = S.drivetrain === 'awd' ? 0.5 : 1;
    const throttleCarry = poweredRear ? 1 - (1 - pedal) ** differentialCarry(lock, driveShare) : wasDrifting ? pedal : 0;
    const regain = poweredRear ? clamp(1 + CONFIG.DRIFT_REGAIN_LOAD * (0.2 - 4 * Math.max(0, frontShift)), 0.5, 1.5) : 1;
    vehicle.driftCarry = driftHb || vehicle.driftKickT > 0 ? 1 : Math.max(throttleCarry, vehicle.driftCarry - dt / CONFIG.DRIFT_RELEASE * regain);
    const crossing = wasDrifting && this.dynamics.crossing(dt, vehicle.driftSide, ctl.steer, slipSigned, playerCar ? vAbs : Infinity);
    const sliding = driftHb || vehicle.driftKickT > 0
      || (vehicle.driftCarry > 0 && vehicle.drifting
        && (crossing || Math.abs(vl) > Math.max(2, CONFIG.DRIFT_EXIT_SLIP * vAbs) || Math.abs(this.driftYawRate) > CONFIG.DRIFT_SWING_HOLD));
    vehicle.drifting = sliding && driftSpeedOk && vehicle.traumaTimer <= 0 && vehicle.driftSpinT <= 0;
    if (!vehicle.drifting) {
      if (wasDrifting && vehicle.traumaTimer <= 0) {
        this.driftRecoverT = CONFIG.DRIFT_GRIP_RECOVER;
        this.exitYaw = this.driftYawRate * vehicle.driftCarry * yawScale;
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
      ? rearWheelspin(pedal, this.longitudinal.drive, tyreHold, frontShift, S.drivetrain === 'awd',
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
    let axleWeight = 0;
    if (dt > 0 && vehicle.role === 'player' && S.cls === 'car') {
      if (vehicle.drifting) axleWeight = 1;
      else if (this.driftRecoverT > 0 && !this.driftContact.blocked) axleWeight = driftExitWeight(slipSigned, ease);
    }
    const lateral = vl;
    if (axleWeight < 1) {
      const rearGrip = grip * rearBalance * (1 - frontShift) * this.load.cornerGrip;
      const lateralRetention = Math.exp(-rearGrip * dt);
      vl = lateral * lateralRetention + lateralTarget * (1 - lateralRetention);
    }
    if (axleWeight > 0) {
      const bodyRate = (vehicle.angle - startAngle) / dt + this.driftYawRate * vehicle.driftCarry * yawScale;
      const limit = tyreHold * tyreShare * this.load.cornerGrip;
      const axleSpeed = driftLateralSpeed(vf, lateral, vehicle.steer, bodyRate * vehicle.wheelbase * 0.5, normalGrip * frontBalance, grip * rearBalance, limit, dt, frontShift);
      vl = axleWeight === 1 ? axleSpeed : vl + (axleSpeed - vl) * axleWeight;
      if (vehicle.drifting && poweredRear && vehicle.driveForce > 0) {
        // Rotate the velocity basis with the body so drive cannot add speed twice.
        const drive = Math.min(vehicle.driveForce / vehicle.mass, limit);
        const turnShare = driftThrottle * clamp(-CONFIG.DRIFT_POWER_TURN * vl / Math.max(1, Math.abs(vf)), -1, 1);
        vehicle.angle += drive * turnShare * dt / vAbs;
      }
    }
    if (playerCar && vehicle.drifting) {
      // Body and path hold back together, so the slide angle keeps its own balance.
      vehicle.angle -= driftPathExcess(vehicle.vel, vehicle.angle + Math.atan2(vl, vf), tyreHold + Math.abs(bankForce), dt);
      fx = Math.sin(vehicle.angle);
      fz = Math.cos(vehicle.angle);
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
      const target = driftTarget(vehicle, playerCar, clamp(vehicle.steer / (steerMax * fade), -1, 1) * vehicle.driftSide, character.angle, this.driftYawRate);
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
    vehicle.vel.x = fx * vf + fz * vl;
    vehicle.vel.y = fz * vf - fx * vl;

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

  public resolveWorldCollision(vehicle: Vehicle, n: Vector2, dt: number, surface?: WallSurface): number {
    const vn = vehicle.vel.x * n.x + vehicle.vel.y * n.y;
    const firstTouch = vehicle.contact <= 0;
    vehicle.contact = WALL_CONTACT_TIME;

    // The body is already leaving the rail while the tail still brushes it: the slide goes on.
    if (vn > 0 && (vehicle.drifting || vehicle.driftSpinT > 0)) return 0;
    this.contactDrift(vehicle, -vn);
    if (vn > 0) return 0;
    this.exitEase = false;

    const impact = -vn;
    this.exitYaw = applyWallResponse(vehicle, n, dt, surface, impact, firstTouch) * CONFIG.DRIFT_DAMPING;
    return firstTouch ? impact : 0;
  }
}
