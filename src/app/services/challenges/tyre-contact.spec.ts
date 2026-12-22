import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { terrainGrip } from '../../models/vehicle-longitudinal';
import { TyreContact } from './tyre-contact';
import { Ground } from './tyre-grip';

const dt = CONFIG.FIXED_DT;
const scale = CONFIG.OFFROAD_GRAVEL;

function drive(finish: (x: number, z: number) => Ground) {
  const car = new Vehicle('player', 'delta', 0xffffff);
  car.angle = 0;
  car.pos.set(0, 0);
  car.speed = 20;
  car.vel.set(0, car.speed);
  const contact = new TyreContact(car, (x, z) => ({
    height: 10 + z / 10, finish: finish(x, z),
  }), { slope: false });
  const step = (z: number) => {
    car.pos.y = z;
    contact.step(dt, scale);
  };
  return { contact, step };
}

describe('Shared tyre contact', () => {
  it('keeps compacted rally gravel distinct from loose soil', () => {
    const gravel = drive(() => Ground.Gravel);
    const soil = drive(() => Ground.Soil);
    for (let i = 0; i <= 12; i++) {
      gravel.step(i / 3);
      soil.step(i / 3);
    }
    expect(gravel.contact.gravel).toBe(1);
    expect(gravel.contact.wheels.every(w => w.surfaceGrip === 1)).toBeTrue();
    const support = gravel.contact.wheels.reduce((sum, w) => sum + w.wheel.gripScale, 0);
    expect(gravel.contact.driveGrip).toBeCloseTo(support / 4, 8);
    expect(gravel.contact.drag).toBe(0);
    expect(gravel.contact.wheels.every(w => w.residue.soil === 0)).toBeTrue();
    expect(soil.contact.gravel).toBe(0);
    expect(soil.contact.driveGrip).toBeLessThan(.5);
    expect(soil.contact.wheels.every(w => w.residue.soil === 1)).toBeTrue();
  });

  it('applies the gravel grip factor once and only to the axle crossing the boundary', () => {
    for (const sign of [-1, 1]) {
      const { contact, step } = drive((_, z) => sign * z > 0 ? Ground.Gravel : Ground.Asphalt);
      step(0);
      expect(contact.gravel).toBe(.5);
      const mean = terrainGrip(scale * contact.gravel);
      expect(mean * contact.frontGrip).toBeCloseTo(sign > 0 ? terrainGrip(scale) : 1, 8);
      expect(mean * contact.rearGrip).toBeCloseTo(sign < 0 ? terrainGrip(scale) : 1, 8);
    }
  });

  it('uses the side of the road under each wheel for asymmetric drag', () => {
    for (const sign of [-1, 1]) {
      const { contact, step } = drive(x => sign * x > 0 ? Ground.Gravel : Ground.Asphalt);
      step(0);
      expect(contact.gravel).toBe(.5);
      expect(contact.yawRate * sign).toBeGreaterThan(0);
    }
  });

  it('ignores air travel for pickup and cleaning while keeping ground height for effects', () => {
    let ground = Ground.Grass;
    const { contact, step } = drive(() => ground);
    step(0);
    step(.6);
    const wheel = contact.wheels[0];
    expect(wheel.point.height).toBeCloseTo(10 + wheel.point.z / 10);
    expect(contact.grade).toBe(0);
    contact.lift();
    expect(Number.isNaN(wheel.point.x)).toBeTrue();
    ground = Ground.Asphalt;
    step(3);
    expect(wheel.residue.grass).toBeCloseTo(.2);
    step(4.2);
    expect(wheel.residue.grass).toBeCloseTo(.1);
    contact.lift();
    ground = Ground.Soil;
    step(6);
    expect(wheel.residue.soil).toBe(0);
  });
});
