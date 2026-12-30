import { feelDefaults, speedFeel } from '../game/speed-feel';
import { SpeedSense } from './speed-sense';

describe('Speed sense', () => {
  const DT = 1 / 60;
  beforeEach(() => speedFeel.set(feelDefaults()));

  /** Drives along +z and returns the sense after the last speed. */
  function drive(speeds: readonly number[], dt = DT): SpeedSense {
    const sense = new SpeedSense();
    let z = 0;
    for (const speed of speeds) sense.update(dt, 0, 0, z += speed * dt, 0, speed, 0, false);
    return sense;
  }

  it('reads throttle and brakes without calling them a blow', () => {
    const launch = drive(Array.from({ length: 60 }, (_, i) => 5 + 8 * i * DT));
    expect(launch.ahead).toBeCloseTo(8, 0);
    expect(launch.daze).toBe(0);
    const brake = drive(Array.from({ length: 60 }, (_, i) => 40 - 14 * i * DT));
    expect(brake.ahead).toBeCloseTo(-14, 0);
    expect(brake.daze).toBe(0);
  });

  it('feels a crash, points against the travel and clears with time', () => {
    const sense = drive([30, 30, 30, 16]);
    expect(sense.blow).toBeGreaterThan(10);
    expect(sense.blowZ).toBeLessThan(0);
    expect(sense.daze).toBeGreaterThan(.7);
    const wall = sense.daze;
    for (let i = 0, z = 100; i < 200; i++) sense.update(DT, 0, 0, z += 16 * DT, 0, 16, 0, false);
    expect(wall).toBeGreaterThan(0);
    expect(sense.daze).toBe(0);
  });

  it('ignores a car that was placed somewhere else', () => {
    const sense = drive([40, 40, 40]);
    sense.update(DT, 900, 0, 0, 0, 0, 0, false);
    expect(sense.daze).toBe(0);
    expect(sense.blow).toBe(0);
  });

  it('starts and tops out at the speeds of the panel', () => {
    expect(drive([79 / 3.6]).pace).toBe(0);
    expect(drive([140 / 3.6]).pace).toBeCloseTo(.5);
    expect(drive([200 / 3.6]).pace).toBeCloseTo(1);
  });
});
