import { type InstancedMesh, Matrix4 } from 'three';
import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import { TyreContact } from '../tyre-contact';
import { Ground } from '../tyre-grip';
import { CircuitSpray } from './circuit-spray';
import { CircuitTrail } from './circuit-trail';

const dt = CONFIG.FIXED_DT;

describe('Interlagos wheel effects', () => {
  const spray = new CircuitSpray();
  afterEach(() => spray.reset());

  function drive(type: 'bavarian' | 'superbike', material: (x: number, z: number) => Ground) {
    const car = new Vehicle('player', type, 0xffffff);
    car.pos.set(0, 0);
    car.angle = 0;
    car.speed = 23;
    car.vel.set(0, 23);
    const height = (x: number, z: number) => 1200 + .09 * x - .08 * z;
    const surfaceSample = (x: number, z: number) => ({
      height: height(x, z), finish: material(x, z), rise: 0, stripe: -1, radius: 7,
      grade: -.08, offset: Math.abs(x), along: z, onTrack: false,
    });
    const contact = new TyreContact(car, surfaceSample);
    const trail = new CircuitTrail(contact, spray, { height });
    function step(ticks: number) {
      for (let i = 0; i < ticks; i++) {
        contact.step(dt);
        trail.step(car, dt, 1);
      }
      spray.draw();
    }
    return { car, trail, step, height, contact };
  }

  it('uses the physical tyre samples without querying the terrain again', () => {
    const sample = jasmine.createSpy('sample').and.returnValue(Ground.Grass);
    const { contact, step, trail } = drive('bavarian',sample);
    step(1);
    expect(sample).toHaveBeenCalledTimes(contact.wheels.length);
    trail.tyres.forEach((t,i) => expect(t.wheel).toBe(contact.wheels[i]));
  });

  it('starts on the individual front contact before the rear and follows the bank', () => {
    const { car, trail, step, height } = drive('bavarian', (x, z) => x > 0 && z > 0 ? Ground.Grass : Ground.Asphalt);
    const emit = spyOn(spray, 'emit').and.callThrough();
    step(1);
    expect(emit).toHaveBeenCalledTimes(1);
    const [x, y, z] = emit.calls.first().args;
    expect(x).toBeGreaterThan(0);
    expect(z).toBeGreaterThan(0);
    expect(y).toBe(height(x, z));
    expect(trail.tyres.filter(w => w.intensity > 0).length).toBe(1);
    expect(trail.pitch).toBeLessThan(0);
    expect(trail.roll).toBeGreaterThan(0);
    car.pos.y = 3;
    step(4);
    expect(trail.tyres.filter(w => w.intensity > 0).length).toBe(2);
    expect(trail.tyres.filter(w => w.side < 0).every(w => !w.intensity)).toBeTrue();
    expect(spray.group.visible).toBeTrue();
    emit.calls.reset();
    car.vel.set(0, 0);
    car.speed = 0;
    step(90);
    expect(emit).not.toHaveBeenCalled();
    expect(spray.group.visible).toBeFalse();
    expect(trail.heave).toBeCloseTo(0, 5);
    expect(trail.tyres.every(w => !w.intensity)).toBeTrue();
  });

  it('emits both dirt chips and dust, then clears the trail on tarmac', () => {
    const { car, trail, step } = drive('superbike', (_x, z) => z < 6 ? Ground.Soil : Ground.Asphalt);
    step(45);
    expect(trail.tyres.length).toBe(2);
    expect(trail.tyres.every(w => w.soil && w.intensity > 0)).toBeTrue();
    const matrix = new Matrix4();
    for (const child of spray.group.children) {
      const mesh = child as InstancedMesh;
      expect(mesh.castShadow).toBeFalse();
      if (mesh.name === 'Cut grass') {
        expect(mesh.count).toBe(0);
        continue;
      }
      expect(mesh.count).toBeGreaterThan(0);
      mesh.getMatrixAt(0, matrix);
      expect(matrix.elements[13]).toBeGreaterThan(1199);
    }
    car.pos.y = 10;
    step(90);
    expect(trail.tyres.every(w => w.intensity === 0)).toBeTrue();
    expect(spray.group.visible).toBeFalse();
  });

  it('keeps asphalt, painted runoff and kerbs free of loose material', () => {
    for (const ground of [Ground.Asphalt, Ground.Paint, Ground.Runoff, Ground.Paved, Ground.Kerb]) {
      const { trail, step } = drive('bavarian', () => ground);
      step(10);
      expect(spray.group.visible).toBeFalse();
      expect(trail.heave).toBe(0);
      expect(trail.tyres.every(t => !t.intensity)).toBeTrue();
    }
  });
});
