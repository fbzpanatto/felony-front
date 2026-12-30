import { CONFIG } from '../constants';
import { differentialPowerSlip } from '../differential';
import { driftBrakeShare } from '../drift-axles';
import { playerBrake } from '../player-brake';
import { clamp } from '../utils';
import type { Vehicle } from '../vehicle';
import { terrainGrip } from '../vehicle-longitudinal';
import { axleGrip, VehiclePhysics, type VehicleControls, type VehicleDriveAdapter, type WheelContact } from '../vehicle-physics';
import { updateRoll } from '../vehicle-suspension';
import { DRIFT } from './drift-modes';

export type { VehicleControls, VehicleDriveAdapter } from '../vehicle-physics';

const TICKS = 2;
const GRAVITY = 9.81;
const DEG = Math.PI / 180;
/** Catalog grip above this belongs to chase cars and would never slide. */
const MOST_GRIP = 1.05;
const SLIDE_ON = 10 * DEG;
const SLIDE_OFF = 5 * DEG;
/** Past this the car has turned around: still sliding, but no longer a drift. */
const TURNED = 100 * DEG;
/** Slide angle where the wheel is fully in slide steering. */
const OPEN = 20 * DEG;
const GRIP_SLIP = 8 * DEG;
/** In a slide the stick trims the angle in proportion; its last stretch throws the wheel across to change sides. */
const FINE = 0.6;
const THROW_FROM = 0.7;
const THROW = 30 * DEG;
const REAR_SOFT = 9 * DEG;
const SETTLE = 0.2;
/** A car still swinging faster than this (rad/s) is changing sides, not gripping. */
const CALM = 0.15;
/** Metres a tyre rolls to build its push, so a slow car never grabs all at once. */
const BUILD_UP = 0.7;
/** Fastest the line travelled may turn, rad/s, and the tightest circle a crawling car can slide, m. */
const LINE_TURN = 1.5;
const LINE_RADIUS = 3.5;
/** Swing calming added as the car crawls to a stop: full at rest (per second), gone at this speed (m/s). */
const STOP_CALM = 9;
const STOP_SPEED = 5;
/** The rear tyres hold until the slide has opened this far, more the faster the car goes (per m/s); once loose they need a moment to bite again. */
const LOOSE_FROM = 3.5 * DEG;
const LOOSE_PACE = 0.2 * DEG;
const LOOSE_RANGE = 9 * DEG;
/** A tyre that never let go holds this much more than one already sliding. */
const HELD_GRIP = 0.2;
const LOOSE_RATE = 10;
/** Per second: a spinning tyre barely bites, a rolling one does at once. */
const SPIN_BITE = 0.3;
const ROLL_BITE = 4;
/** Weight the front takes per m/s² of braking, and how fast it moves, per second. */
const NOSE_LOAD = 0.035;
const NOSE_RATE = 7;
const LOCKED_GRIP = 0.8;
/** Seconds the handbrake is held before the locked tyres stop the car, and until they do it with all they have. Shorter pulls only open the slide: recorded runs hold it up to 0.9 s in a hairpin. */
const HAUL_FROM = 1, HAUL_FULL = 1.4;
/** Forward push a loose, spinning tyre loses, so full throttle holds the slide instead of launching the car sideways. */
const SPIN_LOSS = 0.4;
/** Tightest circle the body itself can spin in, m: a car coming to rest stops turning with it. */
const BODY_RADIUS = 1.6;
/** From this angle on the body is turned back, so the car never swaps ends; per second² for each radian past it. */
const WALL = 70 * DEG;
const WALL_PULL = 45;
/** Share of the engine always felt at once, while `ease` holds the rest back. */
const READY = 0.4;
/** Speeds where `tempo` and `tempoFast` hold, m/s. */
const TEMPO_SLOW = 30 / 3.6;
const TEMPO_FAST = 100 / 3.6;
/** The body turning this much faster than its line (rad/s) is on its way to the other side, fully so this much later, and it takes this long, s, to count. */
const SWING_FROM = 0.2;
const SWING_RANGE = 0.4;
const SWING_LAG = 0.12;
/** Share of the calming that goes away while the car crosses over: tyres that slide freely hold the body back less. */
const CROSS_FREE = 0.35;
/** Angle past the middle, on the way to the other side, where all of `regain` is back. */
const REGAIN_BY = 12 * DEG;
/** Between these wheelbases, m, `long` comes in: only the longest cars reach it. */
const LONG_FROM = 2.9;
const LONG_TO = 3.1;
/** How much more the wheel straightens itself with the foot off the pedal. */
const LIFT_FOLLOW = 0.6;
/** Engine share of the rear axle in a slide. A real front-driven car would only pull itself straight, so it borrows some here. */
const REAR_DRIVE = { rwd: 1, awd: 0.9, fwd: 0.8 } as const;
/** A slide lives down to a walking pace, m/s; below it the tyres just roll. */
const CRAWL = 1.2;

/**
 * The player's drift. Only a held handbrake lets the tail go; from then until the car grips again the body moves
 * by what its tyres push, spin included, with no hand-over at a big angle. Every other car keeps the base physics.
 */
export class DriftModePhysics extends VehiclePhysics {
  private engaged = false;
  private turn = 0;
  private spin = 0;
  private loose = 0;
  private settled = 0;
  private nose = 0;
  private front = 0;
  private rear = 0;
  private gain = 0;
  private line = 0;
  private swing = 0;
  private across = false;
  private pulled = 0;

  override resetDrift(): void {
    super.resetDrift();
    this.engaged = false;
  }

  override step(vehicle: Vehicle, wheels: readonly WheelContact[], dt: number, ctl: VehicleControls, isOnRoad: boolean,
    grade: number, adapter?: VehicleDriveAdapter): number {
    if (!CONFIG.PLAYER_DRIFT || vehicle.role !== 'player' || vehicle.spec.cls !== 'car' || dt <= 0) {
      this.engaged = false;
      return super.step(vehicle, wheels, dt, ctl, isOnRoad, grade, adapter);
    }
    this.pulled = ctl.handbrake && playerBrake.locks ? this.pulled + dt : 0;
    const free = vehicle.traumaTimer <= 0 && vehicle.driftSpinT <= 0, fast = vehicle.speed >= CONFIG.DRIFT_MIN_SPEED;
    if (!this.engaged && free && fast && ctl.handbrake && !this.driftContact.blocked) this.engage();
    // A real hit ends the slide, so the tail does not throw the car back across the road.
    if (this.engaged && free && !this.driftContact.blocked) return this.slide(vehicle, wheels, dt, ctl, isOnRoad, grade, adapter);
    this.engaged = false;
    return super.step(vehicle, wheels, dt, ctl.handbrake && fast && this.pulled <= HAUL_FROM ? { ...ctl, handbrake: false } : ctl, isOnRoad, grade, adapter);
  }

  private engage(): void {
    this.engaged = true;
    this.turn = this.steeringYawRate;
    this.pulled = this.spin = this.loose = this.settled = this.nose = this.front = this.rear = this.gain = this.line = this.swing = 0;
    this.across = false;
  }

  private slide(vehicle: Vehicle, wheels: readonly WheelContact[], dt: number, ctl: VehicleControls, isOnRoad: boolean,
    grade: number, adapter?: VehicleDriveAdapter): number {
    const { spec, wheelbase } = vehicle, road = adapter?.road, locked = ctl.handbrake && road?.rearGrip !== 0;
    const offroad = adapter?.offroad ?? this.offroadFraction(vehicle, wheels, isOnRoad), axles = axleGrip(road);
    const surface = terrainGrip(offroad) * (vehicle.gutter?.grip ?? 1) * axles;
    const hold = Math.min(MOST_GRIP, spec.maxLateralG || 0.8) * surface * GRAVITY;
    this.driftContact.step(dt);

    let fx = Math.sin(vehicle.angle), fz = Math.cos(vehicle.angle);
    // Walls, nitro and gears change `speed` between ticks; the slide keeps its direction and takes the new pace.
    const ground = vehicle.vel.length(), pace = vehicle.drifting && ground > 1 ? vehicle.speed / ground : 1;
    // Speeds over `tempo`, forces over its square and time times it give the same line, driven faster.
    const brisk = clamp((ground - TEMPO_SLOW) / (TEMPO_FAST - TEMPO_SLOW), 0, 1);
    const tempo = DRIFT.tempo + (DRIFT.tempoFast - DRIFT.tempo) * brisk, force = 1 / (tempo * tempo);
    let forward = (vehicle.vel.x * fx + vehicle.vel.y * fz) * pace / tempo, side = (vehicle.vel.x * fz - vehicle.vel.y * fx) * pace / tempo;
    const time = dt * tempo, twist = (road?.yawRate ?? 0) / tempo, climb = GRAVITY * grade * force;
    this.turn /= tempo;

    const brake = ctl.brake ? driftBrakeShare(clamp(ctl.brake, 0, 1), vehicle.slipAngle) : 1;
    const engine = this.engine(vehicle, dt, ctl, grade, offroad, surface, locked, brake, adapter), along = engine.along * force, drive = engine.drive * force;
    const bank = ((road?.lateral ?? 0) + (vehicle.gutter?.lateral ?? 0)) * force, half = wheelbase / 2;
    const frontHold = hold * (0.5 + this.nose) * (1 + brake) / 2 * (road ? road.frontGrip / axles : 1);
    const rearHold = hold * (0.5 - this.nose) * (road ? road.rearGrip / axles : 1);
    const pedal = locked ? 0 : ctl.throttle * (ctl.gearDrive ?? 1), rearDrive = REAR_DRIVE[spec.drivetrain ?? 'rwd'];
    this.spin += (pedal - this.spin) * (1 - Math.exp(-time / DRIFT.spinLag));
    const away = this.turn - this.line, crossing = clamp((Math.abs(away) - SWING_FROM) / SWING_RANGE, 0, 1);
    this.across = crossing > 0 && (this.across || Math.abs(ctl.steer) > THROW_FROM && ctl.steer * vehicle.slipAngle < 0 && away * vehicle.slipAngle < 0);
    this.swing += ((this.across ? crossing : 0) - this.swing) * (1 - Math.exp(-time / SWING_LAG));
    // Rear tyres that gripped halfway across would become the hinge the nose swings around.
    const open = Math.max(this.swing, clamp((Math.abs(vehicle.slipAngle) - LOOSE_FROM - LOOSE_PACE * vehicle.speed / tempo) / LOOSE_RANGE, 0, 1));
    const powered = 1 - (1 - Math.min(1, this.spin)) ** DRIFT.early;
    this.loose += (open - this.loose) * (1 - Math.exp(-(open > this.loose ? LOOSE_RATE : SPIN_BITE + (ROLL_BITE - SPIN_BITE) * (1 - powered)) * time));
    // Workshop parts against the factory car: a drift tyre lets the tail out, a locked differential breaks it under power.
    const loosened = DRIFT.parts * clamp(1 - spec.driftGrip / (CONFIG.VEHICLES[vehicle.type]?.driftGrip || spec.driftGrip || 1), -0.6, 0.6);
    const lock = spec.drivetrain === 'fwd' ? 0 : DRIFT.parts * (spec.differentialLock ?? 0) * rearDrive;
    const grip = (1 + HELD_GRIP * (1 - this.loose) - DRIFT.power * differentialPowerSlip(lock) * this.loose * powered) * (1 - loosened);
    const follow = DRIFT.follow + (1 - DRIFT.follow) * LIFT_FOLLOW * (locked ? 0 : 1 - powered);
    this.steerWheel(follow, vehicle, time, ctl.steer, forward, side + half * this.turn, hold, THROW * (1 - DRIFT.tame * brisk));
    const thrust = Math.min(drive * rearDrive, rearHold) * (1 - SPIN_LOSS * this.loose * powered), frontDrive = drive * (1 - rearDrive);
    const sin = Math.sin(vehicle.steer), cos = Math.cos(vehicle.steer), step = time / TICKS;
    const surge = ctl.brake ? 0 : DRIFT.surge * engine.drive * force * pedal * Math.max(0, 1 - ground / DRIFT.top) * this.loose;
    // The pedal gives back what the slide costs; off it, a faster tempo still slows no harder than the line it came from.
    const spared = ctl.brake ? 0 : Math.max(pedal, 1 - force);
    const haul = clamp((this.pulled - HAUL_FROM) / (HAUL_FULL - HAUL_FROM), 0, 1);
    const drag = locked ? DRIFT.drag + (1 - DRIFT.drag) * haul : 1, inertia = locked ? DRIFT.inertia * (DRIFT.pivot + (1 - DRIFT.pivot) * Math.min(1, brisk * 2)) * (1 - DRIFT.long * clamp((wheelbase - LONG_FROM) / (LONG_TO - LONG_FROM), 0, 1)) : DRIFT.inertia * (1 + DRIFT.heft * brisk);
    const regained = away * vehicle.slipAngle > 0 ? DRIFT.regain * Math.min(1, Math.abs(vehicle.slipAngle) / REGAIN_BY) : 0;
    const glide = locked ? 0 : DRIFT.carry * this.swing * (1 - regained);
    let push = 0, path = 0;
    for (let i = 0; i < TICKS; i++) {
      const pacing = Math.max(1, Math.hypot(forward, side)), nose = side + half * this.turn, tail = side - half * this.turn;
      const frontSlip = Math.atan2(nose * cos - forward * sin, Math.max(1, forward * cos + nose * sin)), rearSlip = Math.atan2(tail, Math.max(1, forward));
      const build = 1 - Math.exp(-pacing * step / BUILD_UP), lean = 1 - Math.exp(-pacing * step / (BUILD_UP + DRIFT.lean * pacing)), rub = LOCKED_GRIP * rearHold / Math.max(1, Math.hypot(forward, tail));
      const gripping = (DRIFT.rear * Math.tanh(rearSlip / REAR_SOFT) + DRIFT.dig * Math.sin(rearSlip)) * grip;
      this.front += (-DRIFT.front * frontHold * Math.tanh(frontSlip / DRIFT.frontSoft) - this.front) * lean;
      this.rear += ((locked ? -rub * tail : -rearHold * gripping) - this.rear) * build;

      const turning = this.front * cos + frontDrive * sin;
      push = frontDrive * cos - this.front * sin * drag + (locked ? -rub * forward * drag : thrust) + along * forward / pacing;
      let pull = (turning + this.rear) * (1 - glide) + along * side / pacing + bank;
      const lost = -(push * forward + pull * side) / pacing - climb - DRIFT.bleed;
      if (lost > 0 && spared > 0) {
        const kept = lost * spared * (1 - DRIFT.scrub * Math.min(1, Math.abs(this.turn - path)));
        push += kept * forward / pacing;
        pull += kept * side / pacing;
      }
      push += surge * forward / pacing;
      pull += surge * side / pacing;
      if (!locked) {
        // Only the part across the line: the engine already accounts for the speed.
        const across = DRIFT.shove * this.loose * powered * Math.max(0, Math.sqrt(Math.max(0, rearHold ** 2 - this.rear ** 2)) - thrust) * side / (pacing * pacing);
        push += across * side;
        pull -= across * forward;
      }
      // Tyres that grip for a moment, or a wheel that straightens, must not hand over the whole engine at once.
      const felt = (push * forward + pull * side) / pacing, base = Math.max(this.gain, READY * drive);
      this.gain = felt > base ? base + (felt - base) * (1 - Math.exp(-step / DRIFT.ease)) : felt;
      push -= (felt - this.gain) * forward / pacing;
      pull -= (felt - this.gain) * side / pacing;
      const wanted = (pull * forward - push * side) / (pacing * pacing);
      const most = Math.min(LINE_TURN, pacing / LINE_RADIUS, DRIFT.bite * hold * force / pacing), calm = DRIFT.calm * (1 - CROSS_FREE * this.swing) + STOP_CALM * Math.max(0, 1 - Math.hypot(forward, side) / STOP_SPEED);
      path = clamp(wanted, -most, most);
      push += (wanted - path) * side;
      pull -= (wanted - path) * forward;

      const turn = this.turn + twist, before = forward;
      forward += (push + turn * side) * step;
      side += (pull - turn * before) * step;
      const slip = Math.atan2(-side, forward), over = slip - clamp(slip, -WALL, WALL);
      this.turn += ((turning - this.rear) / (half * inertia) - calm * (this.turn - path) - WALL_PULL * over) * step;
      this.turn = clamp(this.turn, -pacing / BODY_RADIUS, pacing / BODY_RADIUS);
    }
    const load = clamp(-(push + climb) * NOSE_LOAD * spec.hgt / wheelbase, -0.12, 0.12);
    this.nose += (load - this.nose) * (1 - Math.exp(-NOSE_RATE * time));

    this.line = path;
    const startAngle = vehicle.angle;
    vehicle.angle += (this.turn + twist) * time;
    const swinging = locked || Math.abs(this.turn - path) > CALM;
    this.turn *= tempo;
    forward *= tempo;
    side *= tempo;
    fx = Math.sin(vehicle.angle);
    fz = Math.cos(vehicle.angle);
    vehicle.speed = Math.hypot(forward, side);
    vehicle.lateral = side;
    vehicle.slipAngle = Math.atan2(-side, forward);
    vehicle.vel.set(fx * forward + fz * side, fz * forward - fx * side);
    vehicle.driftThrottle = this.spin;
    this.publish(vehicle, dt, swinging, forward);
    updateRoll(vehicle, path * tempo, false, dt);

    const x = vehicle.pos.x + vehicle.vel.x * dt, z = vehicle.pos.y + vehicle.vel.y * dt;
    if (adapter?.canMove && !adapter.canMove(x, z, vehicle.angle)) {
      vehicle.angle = startAngle;
      return 0;
    }
    vehicle.pos.set(x, z);
    return Math.abs(vehicle.speed) * dt;
  }

  /** Engine, brakes, air and slope from the shared model, without the drag it charges for a slide: here the tyres charge it. */
  private engine(vehicle: Vehicle, dt: number, ctl: VehicleControls, grade: number, offroad: number, surface: number, locked: boolean,
    brakeShare: number, adapter?: VehicleDriveAdapter): { along: number; drive: number } {
    const { drifting, steer, speed } = vehicle;
    vehicle.drifting = false;
    vehicle.steer = 0;
    this.longitudinal.brakeShare = brakeShare;
    this.longitudinal.step(vehicle, dt, locked ? { ...ctl, handbrake: false, throttle: 0 } : ctl, grade, offroad, surface, false, adapter?.random ?? Math.random, adapter?.road);
    vehicle.drifting = drifting;
    vehicle.steer = steer;
    if (drifting) vehicle.wheelspin = 0;
    const drive = vehicle.driveForce / vehicle.mass;
    return { drive, along: (vehicle.speed - speed) / dt - drive };
  }

  /** The wheel turns with the hands and, in a slide, partly by itself towards where the car travels, as caster does. */
  private steerWheel(follow: number, vehicle: Vehicle, dt: number, stick: number, forward: number, nose: number, hold: number, reachOut: number): void {
    const open = clamp(Math.abs(vehicle.slipAngle) / OPEN, 0, 1);
    const push = Math.abs(stick), hand = DRIFT.hand * push ** (1 + FINE) + reachOut * (Math.max(0, push - THROW_FROM) / (1 - THROW_FROM)) ** 2;
    const corner = Math.min(DRIFT.lock, Math.atan(hold * vehicle.wheelbase / Math.max(1, forward * forward)) + GRIP_SLIP);
    const target = follow * open * Math.atan2(nose, Math.max(1, forward)) + stick * corner * (1 - open) + Math.sign(stick) * hand * open;
    const reach = DRIFT.turnRate * dt;
    vehicle.steer += clamp(clamp(target, -DRIFT.lock, DRIFT.lock) - vehicle.steer, -reach, reach);
  }

  /** Publishes the slide to the rest of the game and ends it once the tyres hold again. */
  private publish(vehicle: Vehicle, dt: number, swinging: boolean, forward: number): void {
    const angle = Math.abs(vehicle.slipAngle);
    vehicle.drifting = angle < TURNED && angle > (vehicle.drifting ? SLIDE_OFF : SLIDE_ON);
    vehicle.driftSide = vehicle.drifting ? Math.sign(vehicle.slipAngle) : 0;
    vehicle.driftCarry = vehicle.drifting ? 1 : 0;
    this.steeringYawRate = this.turn;
    this.recoverGrip = CONFIG.GRIP_DRIFT * DRIFT.landing;
    this.settled = angle > SLIDE_OFF || swinging ? 0 : this.settled + dt;
    if (this.settled < SETTLE && vehicle.speed > CRAWL) return;
    this.driftRecoverT = CONFIG.DRIFT_GRIP_RECOVER;
    this.engaged = vehicle.drifting = false;
    vehicle.driftCarry = vehicle.driftSide = 0;
    vehicle.speed = forward;
  }
}
