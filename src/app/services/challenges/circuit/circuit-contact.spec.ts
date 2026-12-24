import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import { DriftRun } from '../drift-run';
import { TyreContact } from '../tyre-contact';
import { STRIPE_LENGTH } from './circuit-kerbs';
import { loadCircuit } from './circuit-pack';
import { circuitRoute, type CircuitRoute } from './circuit-track';

const dt = CONFIG.FIXED_DT;
const coast = { throttle: 0, brake: 0, handbrake: false, steer: 0 };

function moving(speed: number) {
  const car = new Vehicle('player', 'bavarian', 0xffffff);
  car.pos.set(0, 0);
  car.angle = 0;
  car.speed = speed;
  car.vel.set(0, speed);
  return car;
}

describe('Interlagos tyre forces', () => {
  let route: CircuitRoute;
  beforeAll(async () => { route = circuitRoute(await loadCircuit()); });

  it('pulls downhill at the Senna S and after Junção in either heading, without a mesh', () => {
    const { track } = route;
    for (const i of [179, 1845]) {
      for (const direction of [1, -1]) {
        const run = new DriftRun(route, 'bavarian', CONFIG.VEHICLES.bavarian, { linearity: 0, saturation: 100 });
        const { car } = run;
        car.pos.set(...track.point(i));
        car.angle = Math.atan2(-track.nz[i], track.nx[i]) + (direction < 0 ? Math.PI : 0);
        car.speed = 25;
        car.vel.set(Math.sin(car.angle) * 25, Math.cos(car.angle) * 25);
        route.support(car);
        run.tick('A');
        expect(direction * run.contact!.lateral).toBeGreaterThan(1.2);
        expect(direction * car.lateral).toBeGreaterThan(.019);
        expect(Math.sign(run.contact!.grade * direction)).toBe(i === 179 ? -1 : 1);
        expect(run.contact!.drag).toBe(0);
        expect(run.contact!.heave).toBe(0);
      }
    }
  });

  it('increases the turn limit with favourable bank and lowers it with adverse bank', () => {
    function turn(bank: number) {
      const car = moving(32);
      const road = new TyreContact(car, x => ({ height: bank * x, rise: 0, stripe: -1 }));
      car.steer = .2;
      for (let i = 0; i < 5; i++) {
        road.step(dt);
        car.step(dt, { ...coast, steer: 1 }, true, road.grade, { road });
      }
      return car.angle;
    }
    expect(turn(-.14)).toBeGreaterThan(turn(0));
    expect(turn(.14)).toBeLessThan(turn(0));
  });

  it('separates front and rear loads, mirrors the yaw impulse and actually slows the vehicle', () => {
    const flat = moving(25);
    flat.step(dt, coast, true);
    for (const side of [1, -1]) {
      for (const axle of [1, -1]) {
        const car = moving(25);
        const road = new TyreContact(car, (x, z) => {
          const rise = x * side > 0 && z * axle > 0 ? .055 : 0;
          return { height: rise, rise, stripe: rise ? 1 : -1 };
        });
        road.step(dt);
        car.step(dt, coast, true, road.grade, { road });
        expect(road.wheels.filter(w => w.hit > 0).length).toBe(1);
        expect(road.pitch * axle).toBeLessThan(0);
        expect(road.roll * side).toBeGreaterThan(0);
        expect(road.lateral).toBe(0);
        expect((road.rearGrip - road.frontGrip) * axle).toBeGreaterThan(.1);
        expect(road.driveGrip).toBe(road.rearGrip);
        expect(car.angle * side).toBeGreaterThan(0);
        expect(car.speed).toBeLessThan(flat.speed);
      }
    }
  });

  it('reduces braking and rear wheel drive traction on the painted surface', () => {
    function run(brake: number, onKerb: boolean) {
      const car = moving(20);
      const road = new TyreContact(car, x => {
        const rise = onKerb && x > 0 ? .055 : 0;
        return { height: rise, rise, stripe: rise ? 1 : -1 };
      });
      for (let i = 0; i < 60; i++) road.step(dt);
      car.step(dt, { ...coast, throttle: 1 - brake, brake }, true, road.grade, { road });
      return car.speed;
    }
    expect(run(0, true)).toBeLessThan(run(0, false));
    expect(run(1, true)).toBeGreaterThan(run(1, false));
  });

  it('hits each joint at the wheel, doubles cadence with speed and settles when stopped', () => {
    const cross = (speed: number) => {
      const car = moving(speed);
      const road = new TyreContact(car, (x, z) => {
        const rise = x > 0 && z > 2 ? .055 : 0;
        return { height: rise, rise, stripe: rise ? (z - 2) / STRIPE_LENGTH : -1 };
      });
      const first: number[] = [], last: number[] = [];
      for (let i = 0; i < 60; i++) {
        car.pos.y += speed * dt;
        road.step(dt);
        for (const w of road.wheels) if (w.hit) (w.front ? first : last).push(i);
      }
      expect(last[0]).toBeGreaterThan(first[0]);
      expect(Math.abs((last[0] - first[0]) * speed * dt - 2 * Math.abs(road.wheels[0].z))).toBeLessThan(speed * dt);
      car.vel.set(0, 0);
      car.speed = 0;
      for (let i = 0; i < 60; i++) road.step(dt);
      expect(road.heave).toBeCloseTo(0, 5);
      expect(road.drag).toBe(0);
      expect(road.wheels.every(w => w.hit === 0)).toBeTrue();
      return first.length;
    };
    expect(cross(26.4)).toBe(2 * cross(13.2));
  });

  it('follows the actual yellow and green joints, then releases grip loss on asphalt', () => {
    const car = moving(24);
    const road = route.createContact(car);
    const { track } = route;
    let hits = 0;
    for (let tick = 0; tick < 60; tick++) {
      const i = 185 + Math.floor(tick / 5);
      const fraction = tick % 5 / 5;
      const [x, z] = track.point(i, track.left[i] - .25);
      const [nx, nz] = track.point(i + 1, track.left[i + 1] - .25);
      car.pos.set(x + fraction * (nx - x), z + fraction * (nz - z));
      car.angle = Math.atan2(-track.nz[i], track.nx[i]);
      route.support(car);
      road.step(dt);
      for (const w of road.wheels) {
        if (w.hit > .2 && w.front) hits++;
        if (w.x < 0) expect(w.hit).toBe(0);
      }
    }
    expect(hits).toBeGreaterThan(12);
    expect(hits).toBeLessThan(24);
    car.pos.set(...track.point(197));
    route.support(car);
    for (let tick = 0; tick < 60; tick++) road.step(dt);
    expect(road.heave).toBeCloseTo(0, 5);
    expect(road.frontGrip).toBeCloseTo(1, 4);
    expect(road.rearGrip).toBeCloseTo(1, 4);
  });
});
