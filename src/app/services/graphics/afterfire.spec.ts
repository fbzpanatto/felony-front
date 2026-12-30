import { Group, Vector3 } from 'three';
import { popsExhaust, vehicleAudio } from '../../../../public/pvae/vehicle-audio.js';
import type { VehicleType } from '../../models/types';
import type { Vehicle } from '../../models/vehicle';
import { CAR_REARS } from '../vehicles/car-rears';
import { Afterfire } from './afterfire';

function car(type: VehicleType = 'bavarian') {
  const mesh = new Group(), body = new Group();
  mesh.add(body);
  return { type, mesh, body, vel: { x: 0, y: 0 }, roadY: 0 } as unknown as Vehicle;
}

const lit = (vehicle: Vehicle) => vehicle.body.children.filter(part => part.name === 'Fogo do escape' && part.visible).length;

describe('Afterfire', () => {
  let fire: Afterfire;

  beforeEach(() => {
    fire = new Afterfire();
    fire.level = 1;
  });

  function burn(vehicle: Vehicle, power: number): void {
    fire.update(vehicle, 1 / 60);
    fire.pop(power);
    fire.update(vehicle, 1 / 60);
  }

  it('leaves the real pipes of the car and burns out in a fifth of a second', () => {
    const vehicle = car();
    burn(vehicle, 1);
    expect(lit(vehicle)).toBe(CAR_REARS.bavarian.exhaust.tips.length);
    const [x, y, z] = CAR_REARS.bavarian.exhaust.tips[0];
    expect(vehicle.body.children[0].position.distanceTo(new Vector3(x, y, z))).toBeLessThan(1e-6);
    for (let i = 0; i < 13; i++) fire.update(vehicle, 1 / 60);
    expect(lit(vehicle)).toBe(0);
  });

  it('keeps a faint pop inside the pipe', () => {
    const vehicle = car();
    burn(vehicle, .1);
    expect(lit(vehicle)).toBe(0);
  });

  it('stays out with its slider at zero', () => {
    const vehicle = car();
    fire.level = 0;
    burn(vehicle, 1);
    expect(vehicle.body.children.length).toBe(0);
  });

  it('follows the driver to another car', () => {
    const first = car(), second = car('esprit');
    burn(first, 1);
    burn(second, 1);
    expect(first.body.children.length).toBe(0);
    expect(lit(second)).toBe(CAR_REARS.esprit.exhaust.tips.length);
  });

  it('has a pipe to leave from on every car whose sound pops', () => {
    const popping = (Object.keys(vehicleAudio) as VehicleType[]).filter(popsExhaust);
    expect(popping).toContain('apex');
    for (const quiet of ['sedan', 'taxi', 'bus'] as const) expect(popping).not.toContain(quiet);
    for (const type of popping) expect(CAR_REARS[type].exhaust.tips.length).withContext(type).toBeGreaterThan(0);
  });
});
