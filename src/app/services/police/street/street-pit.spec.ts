import { CONFIG } from '../../../models/constants';
import { escalationFor } from '../../../models/escalation';
import { Vehicle } from '../../../models/vehicle';
import { PIT_MIN_HEAT, PIT_TEAM_CD_S, PIT_WINDUP_S, StreetPit, type PitCop } from './street-pit';

const DT = 1 / 60;
const fx = { sparks: (): void => undefined, addShake: (): void => undefined };

function cop(): PitCop {
  const car = new Vehicle('police', 'interceptor', 0);
  return { car, pitCd: 0, pitRoll: 0, pitWind: 0, pitArmed: false, warnT: 0, warnHorn: false };
}

function rearQuarter(player: Vehicle, unit: PitCop, speed = 30): void {
  player.pos.set(0, 0);
  player.angle = 0;
  player.speed = speed;
  player.vel.set(0, speed);
  unit.car.pos.set(1.2, -(player.halfLen + unit.car.halfLen) + 0.5);
  unit.car.angle = 0;
  unit.car.speed = speed + 2;
  unit.car.vel.set(0, speed + 2);
}

function run(pit: StreetPit, unit: PitCop, player: Vehicle, heat: number, seconds: number): void {
  const esc = escalationFor(1);
  for (let t = 0; t < seconds; t += DT) {
    pit.tick(DT, player);
    pit.step(unit, DT, player, heat, esc);
    if (unit.warnT > 0) unit.warnT -= DT;
  }
}

describe('street PIT', () => {
  it('aborts the windup on a bend or puncture', () => {
    for (const bend of [true, false]) {
      const pit = new StreetPit(fx, () => 0);
      const player = new Vehicle('player', 'sedan', 0), unit = cop();
      rearQuarter(player, unit);
      pit.step(unit, DT, player, 5, escalationFor(1));
      if (bend) player.steer = 0.4;
      else player.flatTires = 1;
      run(pit, unit, player, 5, 1);
      expect(unit.pitArmed).toBeFalse();
      expect(pit.pinT).toBe(0);
    }
  });

  it('never tries below its heat', () => {
    const pit = new StreetPit(fx, () => 0);
    const player = new Vehicle('player', 'sedan', 0), unit = cop();
    rearQuarter(player, unit);
    run(pit, unit, player, PIT_MIN_HEAT - 1, 3);
    expect(unit.pitArmed).toBeFalse();
    expect(pit.pinT).toBe(0);
  });

  it('telegraphs with lights and horn before the hit lands', () => {
    const pit = new StreetPit(fx, () => 0);
    const player = new Vehicle('player', 'sedan', 0), unit = cop();
    rearQuarter(player, unit);
    pit.step(unit, DT, player, 5, escalationFor(1));
    expect(unit.pitArmed).toBeTrue();
    expect(unit.warnHorn).toBeTrue();
    expect(unit.warnT).toBeGreaterThanOrEqual(PIT_WINDUP_S);
    expect(player.angle).toBe(0);
    run(pit, unit, player, 5, PIT_WINDUP_S - 0.1);
    expect(pit.pinT).toBe(0);
    run(pit, unit, player, 5, 0.2);
    expect(pit.pinT).toBeGreaterThan(0);
  });

  it('calls the hit off when the player leaves the window during the warning', () => {
    const pit = new StreetPit(fx, () => 0);
    const player = new Vehicle('player', 'sedan', 0), unit = cop();
    rearQuarter(player, unit);
    pit.step(unit, DT, player, 5, escalationFor(1));
    player.pos.set(0, 30);
    run(pit, unit, player, 5, PIT_WINDUP_S + 0.2);
    expect(unit.pitArmed).toBeFalse();
    expect(pit.pinT).toBe(0);
  });

  it('aims for the rear quarter and drops the approach during drift', () => {
    const pit = new StreetPit(fx, () => 0);
    const player = new Vehicle('player', 'sedan', 0), unit = cop();
    rearQuarter(player, unit);
    unit.car.pos.set(0, -15);
    const aim = { x: 0, z: 0 };
    expect(pit.approach(unit, player, 3, aim, 1)).toBeGreaterThan(player.speed);
    expect(aim.x).toBeGreaterThan((player.spec.wid + unit.car.spec.wid) / 2);
    player.drifting = true;
    expect(pit.approach(unit, player, 3, aim, 1)).toBeUndefined();
  });

  it('can warn from the side but cannot land a hit across a clear gap', () => {
    const pit = new StreetPit(fx, () => 0);
    const player = new Vehicle('player', 'sedan', 0), unit = cop();
    rearQuarter(player, unit);
    unit.car.pos.x = (player.spec.wid + unit.car.spec.wid) / 2 + 0.8;
    pit.step(unit, DT, player, 5, escalationFor(1));
    expect(unit.pitArmed).toBeTrue();
    run(pit, unit, player, 5, PIT_WINDUP_S + 0.1);
    expect(pit.pinT).toBe(0);
  });

  it('lets no second unit chain a PIT before the team cooldown', () => {
    const pit = new StreetPit(fx, () => 0);
    const player = new Vehicle('player', 'sedan', 0), first = cop(), second = cop();
    rearQuarter(player, first);
    run(pit, first, player, 5, PIT_WINDUP_S + 0.1);
    expect(pit.pinT).toBeGreaterThan(0);
    rearQuarter(player, second);
    run(pit, second, player, 5, PIT_TEAM_CD_S - 0.5);
    expect(second.pitArmed).toBeFalse();
    expect(second.warnHorn).toBeFalse();
  });

  it('cannot spin a vehicle twice the interceptor mass', () => {
    const pit = new StreetPit(fx, () => 0);
    const unit = cop();
    const bus = new Vehicle('player', 'bus', 0);
    expect(bus.mass).toBeGreaterThanOrEqual(unit.car.mass * CONFIG.COP_PIT_MASS_MAX);
    rearQuarter(bus, unit);
    run(pit, unit, bus, 5, 2);
    expect(unit.pitArmed).toBeFalse();
  });
});
