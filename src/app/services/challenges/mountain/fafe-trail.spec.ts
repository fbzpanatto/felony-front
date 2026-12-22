import { Group, InstancedMesh, PerspectiveCamera } from 'three';
import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import { CircuitSpray } from '../circuit/circuit-spray';
import { mountainRoute, type MountainRoute } from './campos-route';
import { FafeTrail } from './fafe-trail';
import { loadTrack } from './mountain-tracks';

describe('Fafe tyre contact', () => {
  const dt = CONFIG.FIXED_DT, spray = new CircuitSpray('rally');
  const particles = (name: string) => (spray.group.getObjectByName(name) as InstancedMesh).count;
  let route: MountainRoute;
  beforeAll(async () => {
    await loadTrack('fafe');
    route = mountainRoute('fafe', 'down');
  });
  afterEach(() => spray.reset());

  function drive(type: 'delta' | 'escort') {
    const car = new Vehicle('player', type, 0xffffff);
    car.wheelsRoot = new Group();
    for (const x of [-1,1]) for (const z of [-1,1]) {
      const hub = new Group();
      hub.position.set(x,.35,z);
      car.wheelsRoot.add(hub);
    }
    car.chassisPivot = new Group();
    const rally = route.createRallyContact!(car);
    const trail = new FafeTrail(car, rally.forces, spray);
    let tick = 0;
    function at(meters: number, offset = 0, yaw = 0, speed = 24) {
      const s = route.sections.find(s => s.meters >= meters)!;
      car.pos.set(s.p.x + s.tz * offset, s.p.z - s.tx * offset);
      car.angle = Math.atan2(s.tx, s.tz) + yaw;
      car.speed = speed;
      car.vel.set(speed * Math.sin(car.angle), speed * Math.cos(car.angle));
      return s.radius;
    }
    function advance(ticks = 1, airborne = false) {
      for (let i = 0; i < ticks; i++) {
        rally.step(dt, ++tick, airborne);
        trail.step(car, dt, 1, airborne);
      }
      trail.draw(car,dt,true);
    }
    return { car, trail, at, advance, rally };
  }

  for (const type of ['delta','escort'] as const) {
    it('emits continuously on straight gravel, cuts contact in flight and resumes on landing for ' + type, () => {
      const { trail, car, at, advance, rally } = drive(type);
      trail.tyres.forEach((t,i) => expect(t.wheel).toBe(rally.forces.wheels[i]));
      at(10708);
      const emit = spyOn(spray, 'emit').and.callThrough();
      advance(30);
      expect(emit.calls.count()).toBeGreaterThan(40);
      expect(trail.tyres.every(w => w.active && w.soil && w.intensity > 0)).toBeTrue();
      expect(particles('Dust')).toBeGreaterThan(0);
      expect(particles('Earth chips')).toBeGreaterThan(0);
      expect(particles('Cut grass')).toBe(0);
      expect(car.wheelsRoot!.children.some(hub => hub.position.y !== .35)).toBeTrue();
      expect(car.chassisPivot!.position.y).not.toBe(0);
      const camera = new PerspectiveCamera();
      trail.vibrate(camera);
      expect(Math.abs(camera.position.y)).toBeGreaterThan(0);
      expect(Math.abs(camera.position.y)).toBeLessThanOrEqual(.04);
      emit.calls.reset();
      advance(1,true);
      expect(trail.tyres.every(w => !w.active && !w.bounce && !w.intensity)).toBeTrue();
      expect(car.wheelsRoot!.children.every(hub => hub.position.y === .35)).toBeTrue();
      expect(trail.heave).toBe(0);
      expect(particles('Dust')).toBeGreaterThan(0);
      advance(100,true);
      expect(emit).not.toHaveBeenCalled();
      expect(spray.group.visible).toBeFalse();
      advance();
      expect(emit).toHaveBeenCalledTimes(4);
      at(10708,0,0,0);
      advance(90);
      expect(spray.group.visible).toBeFalse();
      expect(trail.tyres.every(w => !w.intensity)).toBeTrue();
    });

    it('switches each axle independently on grass and keeps both tarmac crossings quiet for ' + type, () => {
      const { trail, at, advance } = drive(type);
      for (const [a,b] of [route.stage!.vila, route.stage!.confurco]) {
        at((a+b)/2);
        advance(5);
        expect(trail.tyres.every(w => !w.active && !w.intensity)).toBeTrue();
        expect(spray.group.visible).toBeFalse();
      }
      const m = (route.stage!.vila[0] + route.stage!.vila[1]) / 2;
      const radius = at(m);
      at(m, radius - .97, .27);
      advance();
      const active = trail.tyres.filter(w => w.active);
      expect(active.length).toBe(1);
      expect(active[0].wheel.front).toBeTrue();
      expect(active[0].side).toBe(1);
      expect(active[0].soil).toBeFalse();
      expect(particles('Cut grass')).toBeGreaterThan(0);
      expect(particles('Earth chips')).toBe(0);
      expect(trail.roll).toBeGreaterThan(0);
      at(m,radius-.63);
      advance(3);
      expect(trail.tyres.filter(w => w.active).length).toBe(2);
      const gravelRadius = at(10708);
      at(10708,gravelRadius-.63);
      advance(5);
      expect(trail.tyres.every(w => w.active && w.soil === (w.side < 0))).toBeTrue();
      expect(particles('Earth chips')).toBeGreaterThan(0);
      expect(particles('Cut grass')).toBeGreaterThan(0);
    });
  }
});
