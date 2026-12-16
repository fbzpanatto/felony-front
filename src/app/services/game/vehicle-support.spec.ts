import { Vehicle } from '../../models/vehicle';
import type { VehicleType } from '../../models/types';
import { CAPTURE_S, pilotViaduct, viaductAim, type ViaductSupport } from '../../models/viaduct';
import { rideStreetDeck, setStreetDeck, streetDeckY, underDeck, updateVehicleSupport, viaductSurfaceY } from './vehicle-support';

const CREST_M = 0.8;
const RUN_M = 17;
const SPAN_M = 2 * RUN_M;
const STEP_M = 0.05;
const CONTACT_TOLERANCE_M = 0.015;
const TYPES: readonly VehicleType[] = ['sedan', 'bus'];

const rise = (x: number): number => (x < 0 || x > SPAN_M ? 0 : CREST_M * (1 - Math.cos(Math.PI * x / RUN_M)) / 2);

describe('rideStreetDeck on a cosine ramp', () => {
  beforeEach(() => setStreetDeck((x, _z, out) => {
    if (x < 0 || x > SPAN_M) return false;
    out.y = rise(x);
    out.dy = CREST_M * Math.PI * Math.sin(Math.PI * x / RUN_M) / (2 * RUN_M);
    out.tx = 1;
    out.tz = 0;
    return true;
  }));
  afterEach(() => setStreetDeck(null));

  for (const type of TYPES) {
    for (const dir of [1, -1]) {
      it(`keeps every axle of a ${type} on the deck over the ramp feet and the crest, heading ${dir > 0 ? 'forward' : 'back'}`, () => {
        const car = new Vehicle('player', type, 0);
        const half = car.wheelbase / 2;
        car.angle = dir * Math.PI / 2;
        let worst = 0;
        for (let x = -half - 1; x <= SPAN_M + half + 1; x += STEP_M) {
          car.pos.set(x, 0);
          rideStreetDeck(car);
          const pitch = Math.sin(Math.atan(car.roadGrade));
          for (const end of [-1, 1]) {
            const wheel = car.roadY + pitch * end * half;
            worst = Math.max(worst, Math.abs(wheel - rise(x + dir * end * half)));
          }
          if (x + dir * half > 0.5 && x + dir * half < SPAN_M - 0.5) expect(car.roadY).withContext(`${type} at ${x.toFixed(2)}`).toBeGreaterThan(0);
        }
        expect(worst).toBeLessThan(CONTACT_TOLERANCE_M);
      });
    }
  }

  it('reports the deck height for a walker and 0 off the deck', () => {
    expect(streetDeckY(RUN_M / 2, 0)).toBeCloseTo(CREST_M / 2, 9);
    expect(streetDeckY(-1, 0)).toBe(0);
  });
});

describe('pilot viaduct continuity', () => {
  const via = pilotViaduct();
  const at = { x: 0, y: 0, z: 0 };
  const sample = {} as ViaductSupport;
  function place(car: Vehicle, s: number) {
    viaductAim(via,s,0,0,at,at,sample);
    car.pos.set(at.x,at.z);
    car.angle = Math.atan2(sample.tx,sample.tz);
  }

  it('enters at the ramp, follows the previous station and releases beyond the exit', () => {
    const car = new Vehicle('player','sedan',0);
    place(car,CAPTURE_S-2);
    updateVehicleSupport(car);
    expect(car.roadSegS).toBe(-1);
    for (let s = CAPTURE_S+2; s < via.length; s += 2) {
      place(car,s);
      updateVehicleSupport(car);
      expect(Math.abs(car.roadSegS-s)).toBeLessThan(.25);
      expect(viaductSurfaceY(car,at.x,at.z)).toBeCloseTo(car.roadY,5);
    }
    place(car,via.length);
    car.pos.x += 10*sample.tx;
    car.pos.y += 10*sample.tz;
    updateVehicleSupport(car);
    expect(car.roadSegS).toBe(-1);
    expect(car.roadY).toBe(0);
  });

  it('keeps the ground at the same coordinates and reverses pitch only on the deck', () => {
    const car = new Vehicle('player','sedan',0);
    place(car,via.length/2);
    updateVehicleSupport(car);
    expect(underDeck(at.x,at.z,0)).toBeTrue();
    expect(car.roadSegS).toBe(-1);
    expect(car.roadY).toBe(0);
    const s = via.walkStart + via.spec.rampLen/2;
    place(car,s);
    car.roadSegS = s;
    updateVehicleSupport(car);
    const { roadGrade, roadY } = car;
    expect(roadGrade).toBeGreaterThan(0);
    car.angle += Math.PI;
    updateVehicleSupport(car);
    expect(car.roadGrade).toBeCloseTo(-roadGrade,6);
    expect(car.roadY).toBeCloseTo(roadY,6);
  });
});
