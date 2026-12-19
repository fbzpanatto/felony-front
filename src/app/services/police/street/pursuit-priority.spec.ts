import { Vehicle } from '../../../models/vehicle';
import { StreetCop } from './street-cop';
import { StreetTeam } from './street-team';
import { canTakeOver, delayed, reservedShift, yieldsTo } from './pursuit-priority';

function unit(slot: number): StreetCop {
  const sc = new StreetCop();
  sc.car = new Vehicle('police', 'interceptor', 0);
  sc.car.pos.set(0, -10 - slot * 11);
  sc.slot = slot;
  sc.car.angle = 0;
  sc.car.speed = 18;
  sc.car.onPlaceRoad = true;
  sc.mode = 'chase';
  sc.seenAge = 0;
  return sc;
}

describe('pursuit right of way', () => {
  it('protects a committed pass before formation rank and breaks a tie consistently', () => {
    const a = unit(0), b = unit(1);
    a.support = 1;
    expect(yieldsTo(b,a,5)).toBeTrue();
    b.passing = true;
    b.passSince = 1;
    expect(yieldsTo(b,a,5)).toBeFalse();
    a.passing = true;
    a.passSince = 2;
    expect(yieldsTo(a,b,-5)).toBeTrue();
    a.passSince = 1;
    expect(yieldsTo(a,b,0)).toBeFalse();
    expect(yieldsTo(b,a,0)).toBeTrue();
    a.pitArmed = true;
    expect(yieldsTo(b,a,5)).toBeTrue();
  });

  it('shares the gap when arrivals are separated and releases it after a crash', () => {
    const a = unit(0), b = unit(1);
    a.passing = true;
    a.aimX = 3;
    a.aimZ = 2;
    expect(reservedShift(b,a,11,18,1,0)).toBe(0);
    expect(reservedShift(b,a,11,10,1,0)).toBeGreaterThan(2);
    a.car.stun = 0.5;
    expect(reservedShift(b,a,11,10,1,0)).toBe(0);
  });

  it('selects only a closing follower on the same level without an active tactic', () => {
    const a = unit(0), b = unit(1);
    expect(canTakeOver(b,a)).toBeFalse();
    a.car.speed = 6;
    expect(canTakeOver(b,a)).toBeTrue();
    b.car.roadY = 8;
    expect(canTakeOver(b,a)).toBeFalse();
    b.car.roadY = 0;
    b.car.angle = Math.PI;
    expect(canTakeOver(b,a)).toBeFalse();
    b.car.angle = 0;
    b.boxing = true;
    expect(canTakeOver(b,a)).toBeFalse();
  });

  it('promotes a moving follower on impact, keeping the old leader behind after recovery', () => {
    const team = new StreetTeam();
    const player = new Vehicle('player','sedan',0);
    player.angle = 0;
    player.speed = 18;
    player.onPlaceRoad = true;
    const ctx = {player,heat:5,time:1,playerBaseTop:40};
    const cars = [0,1,2,3,4].map(unit);
    const lead = cars[0]!, next = cars[1]!;
    team.update(cars,ctx,1/60,false);
    expect(cars.map(c=>c.support)).toEqual([1,2,3,4,5]);
    lead.car.speed = 9;
    lead.car.softContact(1);
    expect(delayed(lead)).toBeFalse();
    lead.car.softContact(14);
    team.update(cars,ctx,1/60,false);
    expect(cars.map(c=>c.support)).toEqual([0,1,2,3,4]);
    lead.car.traumaTimer = 0;
    lead.car.pos.y = -45;
    team.update(cars,ctx,0.3,false);
    expect(next.support).toBe(1);
    expect(lead.support).toBeGreaterThan(1);
    next.queueRecovery = true;
    team.update(cars,ctx,1/60,false);
    expect(cars[2]!.support).toBe(1);
    team.update(cars,ctx,1/60,true);
    expect(cars.every(c=>!c.support)).toBeTrue();
  });
});
