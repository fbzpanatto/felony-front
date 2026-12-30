import * as THREE from 'three';
import { CasterWheels } from './caster-wheels';
import type { VehicleType } from './types';
import { Vehicle } from './vehicle';

describe('loose rear wheels', () => {
  const build = (type: VehicleType) => {
    const car = new Vehicle('player', type, 0xffffff), root = new THREE.Group();
    car.wheels = [1.2, 1.2, -1.7, -1.7].map((z, i) => {
      const wheel = new THREE.Mesh(), front = z > 0, holder = front ? new THREE.Group() : wheel;
      holder.position.set(i % 2 ? -.76 : .76, .36, z);
      if (front) car.frontWheelPivots.push(holder.add(wheel) as THREE.Group);
      root.add(holder);
      return wheel;
    });
    return car;
  };
  /** Travels along `course` while the nose points along `angle`. */
  const travel = (car: Vehicle, casters: CasterWheels, course: number, seconds: number, speed = 20) => {
    car.vel.set(Math.sin(course) * speed, Math.cos(course) * speed);
    const seen: number[] = [];
    for (let t = 0; t < seconds; t += 1 / 60) {
      casters.follow(car, .36, 1 / 60);
      seen.push(car.wheels[2].rotation.y);
    }
    return seen;
  };

  it('point where the car travels, after swinging past it like a shopping cart', () => {
    const car = build('mach6'), casters = new CasterWheels();
    car.angle = .9;
    travel(car, casters, .9, 1);
    expect(car.wheels[2].rotation.y).toBeCloseTo(0, 5);
    const swing = travel(car, casters, .9 + .6, 3);
    expect(swing[0]).toBeLessThan(.1);
    expect(Math.max(...swing)).toBeGreaterThan(.75);
    for (const wheel of car.wheels.slice(2)) expect(wheel.rotation.y).toBeCloseTo(.6, 1);
    for (const wheel of car.wheels.slice(0, 2)) expect(wheel.rotation.y).toBe(0);
  });

  it('turn right round when the car backs up', () => {
    const car = build('mach6'), casters = new CasterWheels();
    travel(car, casters, 0, 1);
    travel(car, casters, Math.PI - .02, 6);
    expect(Math.abs(Math.cos(car.wheels[2].rotation.y) + 1)).toBeLessThan(.02);
  });

  it('stay put once the car stops', () => {
    const car = build('mach6'), casters = new CasterWheels();
    travel(car, casters, 1, .1);
    travel(car, casters, 0, 1, 0);
    const [first, ...rest] = travel(car, casters, 0, 1, 0);
    expect(rest[rest.length - 1]).toBeCloseTo(first, 2);
  });

  it('are only drawn: the car itself never changes, and other cars keep theirs fixed', () => {
    const car = build('mach6'), casters = new CasterWheels();
    car.vel.set(9, 14);
    const state = () => JSON.stringify(Object.entries(car).filter(([, v]) => typeof v !== 'object' || v === car.vel));
    const before = state();
    casters.follow(car, .36, 1 / 60);
    expect(state()).toBe(before);

    const other = build('bavarian'), loose = build('mach6');
    for (const it of [other, loose]) {
      it.mesh = new THREE.Group();
      it.vel.set(9, 14);
      it.syncMesh(new THREE.MeshStandardMaterial(), new THREE.MeshBasicMaterial(), 1 / 60);
    }
    expect(other.wheels[2].rotation.y).toBe(0);
    expect(loose.wheels[2].rotation.y).not.toBe(0);
  });
});
