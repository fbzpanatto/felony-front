import { vehicleAudio, hasProceduralAudio } from '../../../../public/pvae/vehicle-audio.js';
import { VEHICLE_SPECS } from '../../models/constants';
import { CHARGER_TRANSMISSION, KAIDO_TRANSMISSION, MUSCLE_TRANSMISSION, PICKUP_TRANSMISSION, RONIN_TRANSMISSION, supportsProceduralEngine } from './procedural-engine';
import { VirtualTransmission } from './virtual-transmission';

describe('VirtualTransmission', () => {
  const dt = 1 / 30;

  for (const vehicle of Object.keys(vehicleAudio).filter(hasProceduralAudio)) {
    const profile = vehicleAudio[vehicle].transmission;
    it(`briefly blips the ${vehicle} engine on a coasting downshift`, () => {
      const transmission = new VirtualTransmission(profile);
      const speed = profile.downshiftRpm * profile.gearRedlineSpeedsMps[1] / profile.redlineRpm;
      const secondGearSpeed = profile.gearRedlineSpeedsMps[0] * profile.upshiftRpm[0] / profile.redlineRpm;
      transmission.update(secondGearSpeed + 0.2, 0, 0, false, dt);
      expect(transmission.gear).toBe(1);
      expect(transmission.load).toBe(0);
      transmission.update(speed - 0.1, 0, 0, false, dt);
      expect(transmission.gear).toBe(0);
      const peak = transmission.load;
      expect(peak).toBeGreaterThan(0);
      transmission.update(speed - 0.1, 0, 0, false, dt);
      expect(transmission.load).toBeLessThan(peak);
      transmission.update(speed - 0.1, 0, 0, false, profile.shiftSeconds);
      expect(transmission.load).toBe(0);
    });

    it(`holds the gear on lift and kicks down under power with ratios ${profile.gearRedlineSpeedsMps.join('/')}`, () => {
      const transmission = new VirtualTransmission(profile);
      const fullShift = profile.upshiftRpm[1] / profile.redlineRpm;
      const nextToLast = profile.gearRedlineSpeedsMps.length - 2;
      const shiftSpeed = profile.gearRedlineSpeedsMps[nextToLast] * fullShift;
      const resumeSpeed = shiftSpeed * 0.8;
      for (let speed = 0; speed <= shiftSpeed + 1; speed += 0.1) {
        transmission.update(speed, 1, 1, false, dt);
      }
      for (let speed = shiftSpeed + 1; speed >= resumeSpeed; speed -= 0.1) {
        transmission.update(speed, 0, 0, false, dt);
      }
      expect(transmission.gear).toBe(nextToLast + 1);
      const coastingRpm = transmission.rpm;
      for (let frame = 0; frame < 30; frame++) transmission.update(resumeSpeed, 1, 1, false, dt);
      expect(transmission.gear).toBeLessThan(nextToLast + 1);
      expect(transmission.rpm).toBeGreaterThan(coastingRpm);
      expect(transmission.rpm).toBeLessThan(profile.upshiftRpm[1]);
      const resumedGear = transmission.gear;
      for (let frame = 0; frame < 30; frame++) transmission.update(resumeSpeed, 0, 0, false, dt);
      expect(transmission.gear).toBe(resumedGear);
    });

    it(`raises RPM with speed from idle in the ${vehicle} engine`, () => {
      const transmission = new VirtualTransmission(profile);
      transmission.update(0, 1, 1, false, dt);
      expect(transmission.rpm).toBe(profile.idleRpm);
      const firstShiftSpeed = profile.gearRedlineSpeedsMps[0] * profile.upshiftRpm[1] / profile.redlineRpm;
      for (const fraction of [0.01, 0.1, 0.25, 0.5, 0.75, 0.95]) {
        const speed = fraction * firstShiftSpeed;
        const previous = transmission.rpm;
        transmission.update(speed, 1, 1, false, dt);
        expect(transmission.gear).toBe(0);
        expect(transmission.rpm).toBeGreaterThan(previous);
      }
    });

    it(`reaches every ${vehicle} gear at stock and tuned road speeds and engages reverse`, () => {
      expect(supportsProceduralEngine(vehicle)).toBeTrue();
      for (const scale of [1, 1.2]) {
        const transmission = new VirtualTransmission(profile);
        const gears = new Set<number | null>();
        for (let speed = 0; speed <= VEHICLE_SPECS[vehicle].maxSpeed; speed += 0.25) {
          transmission.update(speed * scale, 1, 1, false, dt, scale);
          gears.add(transmission.gear);
        }
        expect([...gears]).toEqual(profile.gearRedlineSpeedsMps.map((_, gear) => gear));
        transmission.update(-profile.reverseRedlineSpeedMps, 0, 1, true, dt, scale);
        expect(transmission.gear).toBe(-1);
        expect(transmission.rpm).toBe(profile.redlineRpm);
      }
    });
  }

  it('shifts the Ronin through six gears at stock road speeds', () => {
    expect(supportsProceduralEngine('ronin')).toBeTrue();
    const transmission = new VirtualTransmission(RONIN_TRANSMISSION);
    const shifts: number[] = [];
    for (let speed = 0; speed <= 48; speed += 0.25) {
      const previousGear = transmission.gear;
      const previousRpm = transmission.rpm;
      transmission.update(speed, 1, 1, false, dt);
      if (previousGear !== null && previousGear !== transmission.gear) {
        expect(transmission.rpm).toBeLessThan(previousRpm);
        shifts.push(Math.round(speed * 3.6));
      }
    }
    expect(shifts).toEqual([51, 79, 106, 134, 161]);
    transmission.update(-15, 0, 1, true, dt);
    expect(transmission.gear).toBe(-1);
    expect(transmission.rpm).toBe(RONIN_TRANSMISSION.redlineRpm);
  });

  it('holds first gear in the Muscle until about 53 km/h at full throttle', () => {
    const transmission = new VirtualTransmission(MUSCLE_TRANSMISSION);
    transmission.update(53 / 3.6, 1, 1, false, dt);
    expect(transmission.gear).toBe(0);
    transmission.update(54 / 3.6, 1, 1, false, dt);
    expect(transmission.gear).toBe(1);
  });

  it('makes the Muscle eligible with seven quick-shifting virtual ratios', () => {
    expect(supportsProceduralEngine('muscle')).toBeTrue();
    const transmission = new VirtualTransmission(MUSCLE_TRANSMISSION);
    transmission.update(0, 0, 0, false, dt);
    expect(transmission.rpm).toBe(775);
    const upshifts: number[] = [];
    for (let step = 0; step <= 170; step++) {
      const gear = transmission.gear ?? 0;
      const rpm = transmission.rpm;
      transmission.update(step * 0.3, 1, 1, false, dt);
      if (transmission.gear === gear + 1) {
        upshifts.push(transmission.gear);
        expect(rpm - transmission.rpm).toBeGreaterThan(1000);
        expect(transmission.load).toBeCloseTo(0.54);
      }
    }
    expect(upshifts).toEqual([1, 2, 3, 4, 5, 6]);
    expect(transmission.load).toBe(1);
  });

  it('gives the pickup five upshifts and load cuts within its road speed range', () => {
    const transmission = new VirtualTransmission(PICKUP_TRANSMISSION);
    transmission.update(0, 0, 0, false, dt);
    expect(transmission.rpm).toBe(725);
    const upshifts: number[] = [];
    for (let step = 0; step <= 135; step++) {
      const previousGear = transmission.gear ?? 0;
      const previousRpm = transmission.rpm;
      transmission.update(step * 0.25, 1, 1, false, dt);
      if (transmission.gear === previousGear + 1) {
        if (previousGear === 0) expect(step * 0.25).toBeGreaterThan(10.5);
        upshifts.push(transmission.gear);
        expect(previousRpm - transmission.rpm).toBeGreaterThan(1000);
        expect(transmission.load).toBeCloseTo(0.44);
      }
    }
    expect(upshifts).toEqual([1, 2, 3, 4, 5]);
    expect(transmission.load).toBe(1);
    expect(transmission.rpm).toBeLessThan(5400);
    transmission.update(-12, 0, 0.9, true, dt);
    expect(transmission.gear).toBe(-1);
    expect(transmission.rpm).toBe(PICKUP_TRANSMISSION.redlineRpm);
  });

  it('scales shift speeds with the effective top speed and still gains RPM above the stock top speed', () => {
    const stock = new VirtualTransmission(PICKUP_TRANSMISSION);
    const taller = new VirtualTransmission(PICKUP_TRANSMISSION);
    const shorter = new VirtualTransmission(PICKUP_TRANSMISSION);
    for (const transmission of [stock, taller, shorter]) transmission.update(0, 1, 1, false, dt);

    stock.update(11, 1, 1, false, dt);
    taller.update(11, 1, 1, false, dt, 1.3);
    shorter.update(10.2, 1, 1, false, dt, 0.95);
    expect(stock.gear).toBe(1);
    expect(taller.gear).toBe(0);
    expect(shorter.gear).toBe(1);

    taller.update(11 * 1.3, 1, 1, false, dt, 1.3);
    expect(taller.gear).toBe(stock.gear);
    expect(taller.rpm).toBeCloseTo(stock.rpm);
    expect(taller.load).toBeCloseTo(stock.load);

    const cruising = new VirtualTransmission(PICKUP_TRANSMISSION);
    cruising.update(40, 1, 1, false, dt, 1.3);
    expect(cruising.gear).toBe(5);
    const cruisingRpm = cruising.rpm;
    cruising.update(44.2, 1, 1, false, dt, 1.3);
    expect(cruising.gear).toBe(5);
    expect(cruising.rpm).toBeGreaterThan(cruisingRpm);
    expect(cruising.rpm).toBeLessThan(PICKUP_TRANSMISSION.redlineRpm);
  });

  it('uses all six Kaido ratios at full throttle before its gameplay top speed', () => {
    const transmission = new VirtualTransmission(KAIDO_TRANSMISSION);
    const gears: number[] = [];
    for (let step = 0; step <= 150; step++) {
      const previousGear = transmission.gear;
      const previousRpm = transmission.rpm;
      transmission.update(step * 0.3, 1, 1, false, dt);
      if (transmission.gear !== previousGear && transmission.gear !== null) {
        gears.push(transmission.gear);
        if (previousGear !== null) {
          expect(previousRpm - transmission.rpm).toBeGreaterThan(1000);
          expect(transmission.load).toBeCloseTo(0.36);
        }
      }
    }
    expect(gears).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('drops RPM and briefly cuts load on both upshifts in a full-throttle pull', () => {
    const transmission = new VirtualTransmission(CHARGER_TRANSMISSION);
    const changes: { gear: number; rpmBefore: number; rpmAfter: number; load: number }[] = [];
    transmission.update(0, 1, 1, false, dt);
    for (let step = 1; step <= 100; step++) {
      const gear = transmission.gear;
      const rpmBefore = transmission.rpm;
      transmission.update(step * 0.35, 1, 1, false, dt);
      if (transmission.gear !== gear) {
        changes.push({ gear: transmission.gear!, rpmBefore, rpmAfter: transmission.rpm, load: transmission.load });
      }
    }

    expect(changes.map(change => change.gear)).toEqual([1, 2]);
    for (const change of changes) {
      expect(change.rpmBefore - change.rpmAfter).toBeGreaterThan(1500);
      expect(change.load).toBeCloseTo(0.42);
    }
    expect(transmission.load).toBe(1);
  });

  it('upshifts earlier at light throttle and holds gear near the boundary', () => {
    const transmission = new VirtualTransmission(CHARGER_TRANSMISSION);
    transmission.update(10, 0.15, 0.2, false, dt);
    transmission.update(12, 0.15, 0.2, false, dt);
    expect(transmission.gear).toBe(1);
    for (let frame = 0; frame < 30; frame++) {
      transmission.update(frame % 2 === 0 ? 11.2 : 12, 0.15, 0.2, false, dt);
      expect(transmission.gear).toBe(1);
    }
    expect(transmission.load).toBe(0.2);
  });

  it('seeds the gear quietly when already moving and downshifts while slowing', () => {
    const transmission = new VirtualTransmission(CHARGER_TRANSMISSION);
    transmission.update(35, 0.2, 0.2, false, dt);
    expect(transmission.gear).toBe(2);
    expect(transmission.load).toBe(0.2);
    transmission.update(15, 0, 0, false, dt);
    expect(transmission.gear).toBe(1);
    for (let step = 0; step < 10; step++) transmission.update(0, 0, 0, false, dt);
    expect(transmission.gear).toBe(0);
    expect(transmission.rpm).toBe(CHARGER_TRANSMISSION.idleRpm);
  });

  it('uses a single bounded reverse ratio and resets the forward shift envelope', () => {
    const transmission = new VirtualTransmission(CHARGER_TRANSMISSION);
    transmission.update(0, 1, 1, false, dt);
    transmission.update(16, 1, 1, false, dt);
    expect(transmission.load).toBeLessThan(1);
    transmission.update(0, 0, 0.7, true, dt);
    expect(transmission.gear).toBe(-1);
    expect(transmission.load).toBe(0.7);
    transmission.update(-20, 0, 0.7, true, dt);
    expect(transmission.gear).toBe(-1);
    expect(transmission.rpm).toBe(CHARGER_TRANSMISSION.redlineRpm);
    transmission.update(0, 0, 0, false, dt);
    expect(transmission.gear).toBe(0);
    expect(transmission.rpm).toBe(CHARGER_TRANSMISSION.idleRpm);
  });
});
