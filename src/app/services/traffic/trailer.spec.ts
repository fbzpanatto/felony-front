import { VehicleType } from '../../models/types';
import { vehicleContact } from './trailer-contact';
import { Vehicle } from '../../models/vehicle';
import { wrapAngle } from '../../models/utils';
import { SEMI_CAB_BOX, SEMI_FIFTH_Z, SEMI_KINGPIN_Z, SEMI_TRAILER_AXLE_Z, SEMI_TRAILER_CLEARANCE } from '../vehicles/stylized/semi/rig';
import { HITCH_LIMIT, attachTrailer, canCouple, followTrailer, stopAtHitchLimit, trailerCenter, uncoupleTrailer } from './trailer';

describe('semi trailer follow', () => {
  function tractor(): Vehicle {
    const t = new Vehicle('traffic', 'semi', 0xffffff);
    t.pos.set(0, 0);
    t.angle = 0;
    return t;
  }

  it('spawns straight behind the tractor', () => {
    const t = tractor();
    const tr = attachTrailer(t);
    const c = trailerCenter(0, 0, 0);
    expect(tr.isTrailer).toBeTrue();
    expect(tr.angle).toBeCloseTo(0, 6);
    expect(tr.pos.x).toBeCloseTo(c.x, 6);
    expect(tr.pos.y).toBeCloseTo(c.z, 6);
  });

  it('stays aligned on a straight run', () => {
    const t = tractor();
    const tr = attachTrailer(t);
    for (let i = 0; i < 200; i++) {
      t.pos.y += 0.2;
      followTrailer(t);
    }
    expect(tr.angle).toBeCloseTo(0, 6);
    expect(tr.pos.x).toBeCloseTo(0, 6);
  });

  it('lags in a turn, then realigns, never past the hitch limit', () => {
    const t = tractor();
    const tr = attachTrailer(t);
    const r = 12;
    let maxRel = 0;
    for (let i = 0; i <= 100; i++) {
      const a = (i / 100) * (Math.PI / 2);
      t.angle = a;
      t.pos.set(r - r * Math.cos(a), r * Math.sin(a));
      followTrailer(t);
      maxRel = Math.max(maxRel, Math.abs(wrapAngle(tr.angle - t.angle)));
    }
    expect(maxRel).toBeGreaterThan(0.2);
    expect(maxRel).toBeLessThanOrEqual(HITCH_LIMIT + 1e-9);
    for (let i = 0; i < 400; i++) {
      t.pos.x += 0.2;
      followTrailer(t);
    }
    expect(Math.abs(wrapAngle(tr.angle - t.angle))).toBeLessThan(0.01);
  });

  it('stops folding at the hitch limit when reversing and unfolds forward', () => {
    const t = tractor();
    const tr = attachTrailer(t);
    for (let i = 0; i < 400; i++) {
      t.speed = -2;
      t.angle += 0.02;
      t.pos.x -= Math.sin(t.angle) * 0.04;
      t.pos.y -= Math.cos(t.angle) * 0.04;
      followTrailer(t);
    }
    expect(Math.abs(wrapAngle(tr.angle - t.angle))).toBeLessThanOrEqual(HITCH_LIMIT + 1e-9);
    expect(t.speed).toBe(0);
    expect(t.vel.length()).toBe(0);
    const fx = t.pos.x + Math.sin(t.angle) * SEMI_FIFTH_Z;
    const fz = t.pos.y + Math.cos(t.angle) * SEMI_FIFTH_Z;
    expect(fx).toBeCloseTo(tr.pos.x + Math.sin(tr.angle) * SEMI_KINGPIN_Z, 6);
    expect(fz).toBeCloseTo(tr.pos.y + Math.cos(tr.angle) * SEMI_KINGPIN_Z, 6);
    const folded = Math.abs(wrapAngle(tr.angle - t.angle));
    t.speed = 2;
    t.pos.x += Math.sin(t.angle) * 3;
    t.pos.y += Math.cos(t.angle) * 3;
    followTrailer(t);
    expect(Math.abs(wrapAngle(tr.angle - t.angle))).toBeLessThan(folded);
  });

  it('couples only near the kingpin and with a similar heading', () => {
    const t = tractor();
    const tr = attachTrailer(t);
    uncoupleTrailer(t);
    const pinX = tr.pos.x + Math.sin(tr.angle) * SEMI_KINGPIN_Z;
    const pinZ = tr.pos.y + Math.cos(tr.angle) * SEMI_KINGPIN_Z;
    const place = (gap: number, turn: number): boolean => {
      t.angle = turn;
      t.pos.set(pinX + gap - Math.sin(turn) * SEMI_FIFTH_Z, pinZ - Math.cos(turn) * SEMI_FIFTH_Z);
      return canCouple(t, tr);
    };
    expect(tr.parked).toBeTrue();
    expect(place(0.79, 0)).toBeTrue();
    expect(place(0.81, 0)).toBeFalse();
    expect(place(0, 0.34)).toBeTrue();
    expect(place(0, 0.36)).toBeFalse();
  });

  it('stops a reversing bobtail with the fifth wheel COUPLE_DIST behind the kingpin', () => {
    const t = tractor();
    const tr = attachTrailer(t);
    uncoupleTrailer(t);
    const pinZ = tr.pos.y + Math.cos(tr.angle) * SEMI_KINGPIN_Z;
    t.angle = tr.angle;
    t.pos.set(tr.pos.x, pinZ + 3 - Math.cos(t.angle) * SEMI_FIFTH_Z);
    for (let i = 0; i < 200; i++) {
      t.speed = -5;
      t.pos.y -= 0.1;
      stopAtHitchLimit(t, tr);
      if (t.speed === 0) break;
    }
    expect(t.speed).toBe(0);
    expect(t.pos.y + Math.cos(t.angle) * SEMI_FIFTH_Z).toBeCloseTo(pinZ - 0.8, 6);
    expect(canCouple(t, tr)).toBeTrue();
  });

  describe('trailer collision box', () => {
    function parked(): { t: Vehicle; tr: Vehicle } {
      const t = tractor();
      const tr = attachTrailer(t);
      uncoupleTrailer(t);
      return { t, tr };
    }

    function collides(a: Vehicle, b: Vehicle): boolean {
      return !!vehicleContact(a, b)?.collide;
    }

    function onKingpin(t: Vehicle, tr: Vehicle, turn: number): void {
      t.angle = tr.angle + turn;
      const pinX = tr.pos.x + Math.sin(tr.angle) * SEMI_KINGPIN_Z;
      const pinZ = tr.pos.y + Math.cos(tr.angle) * SEMI_KINGPIN_Z;
      t.pos.set(pinX - Math.sin(t.angle) * SEMI_FIFTH_Z, pinZ - Math.cos(t.angle) * SEMI_FIFTH_Z);
    }

    it('lets a bobtail with the fifth wheel on the kingpin pass under the trailer', () => {
      const { t, tr } = parked();
      onKingpin(t, tr, 0);
      expect(collides(t, tr)).toBeFalse();
      onKingpin(t, tr, 0.3);
      expect(collides(t, tr)).toBeFalse();
    });

    it('keeps the coupling stop position clear of the trailer front', () => {
      const { t, tr } = parked();
      onKingpin(t, tr, 0);
      t.pos.x -= Math.sin(t.angle) * 0.8;
      t.pos.y -= Math.cos(t.angle) * 0.8;
      expect(collides(t, tr)).toBeFalse();
    });

    it('collides when the cab overlaps the trailer front', () => {
      const { t, tr } = parked();
      t.angle = tr.angle;
      t.pos.set(tr.pos.x, tr.pos.y + tr.halfLen - SEMI_CAB_BOX.z);
      expect(collides(t, tr)).toBeTrue();
    });

    it('keeps full boxes for a non-semi car against a trailer', () => {
      const { t, tr } = parked();
      const car = new Vehicle('traffic', 'sedan', 0xffffff);
      onKingpin(t, tr, 0);
      car.angle = tr.angle;
      car.pos.set(tr.pos.x, tr.pos.y + SEMI_KINGPIN_Z + car.halfLen - 0.5);
      expect(collides(car, tr)).toBeTrue();
    });

    it('crosses the attached rig from either side only with enough clearance', () => {
      const t = tractor();
      t.angle = 0.63;
      const tr = attachTrailer(t);
      const types: VehicleType[] = ['kansainx', 'countach', 'dmc', 'esprit', 'moto', 'apex', 'ronin', 'kaido', 'bavarian'];
      for (const type of types) {
        const car = new Vehicle('player', type, 0xffffff);
        car.angle = tr.angle + Math.PI / 2;
        for (const rise of [0, 0.04, 0.20, -0.18]) {
          car.roadY = rise;
          let blocked = false;
          for (let i = -60; i <= 60; i++) {
            car.pos.set(tr.pos.x + Math.cos(tr.angle) * i / 10, tr.pos.y - Math.sin(tr.angle) * i / 10);
            expect(collides(car, tr)).toBe(collides(tr, car));
            blocked ||= collides(car, tr) || collides(car, t);
          }
          expect(blocked).withContext(type + ' at ' + rise).toBe(car.spec.hgt + rise >= SEMI_TRAILER_CLEARANCE);
        }
      }
    });

    it('keeps the hitch at the tractor support height on uphill and downhill grades', () => {
      const t = tractor();
      t.roadY = 5;
      const tr = attachTrailer(t);
      for (const grade of [-0.1, 0.1]) {
        t.roadGrade = grade;
        followTrailer(t);
        expect(tr.roadY + tr.roadGrade * SEMI_KINGPIN_Z).toBeCloseTo(t.roadY + grade * SEMI_FIFTH_Z);
        const car = new Vehicle('player', 'countach', 0);
        car.pos.copy(tr.pos);
        car.roadGrade = grade;
        car.roadY = tr.roadY;
        expect(collides(car, tr)).toBeFalse();
        car.roadY += 0.10;
        expect(collides(car, tr)).toBeTrue();
      }
    });

    it('blocks the landing gear on both sides and the higher end of a pitched car', () => {
      const { tr } = parked();
      const car = new Vehicle('player', 'moto', 0xffffff);
      car.angle = Math.PI / 2;
      for (const side of [-1, 1]) {
        car.pos.set(tr.pos.x + side * 1.8, tr.pos.y + SEMI_KINGPIN_Z - 1.6);
        expect(collides(car, tr)).toBeTrue();
      }
      car.pos.copy(tr.pos);
      car.roadGrade = 0.18;
      expect(collides(car, tr)).toBeTrue();
      car.roadGrade = 0;
      expect(collides(car, tr)).toBeFalse();
    });

    it('lets a car lower than the deck pass under the trailer but not through the tandem', () => {
      const { tr } = parked();
      const low = new Vehicle('traffic', 'countach', 0xffffff);
      expect(low.spec.hgt).toBeLessThan(SEMI_TRAILER_CLEARANCE);
      low.angle = tr.angle + Math.PI / 2;
      low.pos.set(tr.pos.x, tr.pos.y);
      expect(collides(low, tr)).toBeFalse();
      low.pos.set(tr.pos.x + Math.sin(tr.angle) * SEMI_TRAILER_AXLE_Z, tr.pos.y + Math.cos(tr.angle) * SEMI_TRAILER_AXLE_Z);
      expect(collides(low, tr)).toBeTrue();
      const tall = new Vehicle('traffic', 'esprit', 0xffffff);
      expect(tall.spec.hgt).toBeGreaterThan(SEMI_TRAILER_CLEARANCE);
      tall.angle = low.angle;
      tall.pos.set(tr.pos.x, tr.pos.y);
      expect(collides(tall, tr)).toBeTrue();
    });
  });
});
