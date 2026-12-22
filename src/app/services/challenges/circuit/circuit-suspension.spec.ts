import * as THREE from 'three';
import { Vehicle } from '../../../models/vehicle';
import { wheelSlotsFor } from '../../vehicles/factory/wheels';
import { getStylizedRigModule } from '../../vehicles/stylized/registry';
import { circuitGround } from './circuit-ground';
import { circuitPavement } from './circuit-mesh';
import { loadCircuit } from './circuit-pack';
import { CircuitSuspension } from './circuit-suspension';
import { circuitRoute, type CircuitRoute } from './circuit-track';

describe('Interlagos wheel contact', () => {
  const lamp = new THREE.MeshStandardMaterial();
  let route: CircuitRoute, pavement: ReturnType<typeof circuitPavement>;

  beforeAll(async () => {
    route = circuitRoute(await loadCircuit());
    const ground = circuitGround(route, { pilotGrass: lamp });
    pavement = circuitPavement(route, ground);
    for (const mesh of ground.meshes) mesh.geometry.dispose();
  });

  afterAll(() => {
    for (const mesh of pavement.meshes) mesh.geometry.dispose();
    lamp.dispose();
  });

  async function mount(type: 'bavarian' | 'superbike' = 'bavarian') {
    const car = new Vehicle('player', type, 0xeeeeee);
    const mod = getStylizedRigModule(type)!;
    const rig = mod.build({
      spec: car.spec, slots: wheelSlotsFor(type, car.spec), bodyColor: car.color,
      lamps: { head: lamp, tail: lamp, blinker: lamp },
    });
    await mod.ready?.();
    car.mesh = new THREE.Group();
    car.body = rig.root;
    car.mesh.add(car.body);
    car.wheels = rig.refs.wheels;
    car.frontWheelPivots = rig.refs.frontWheelPivots;
    car.rigSuspension();
    const suspension = new CircuitSuspension(car, pavement);
    const contact = route.createContact(car);
    const nodes = car.wheelsRoot?.children ?? [];
    const rest = nodes.map(node => node.position.y);
    function place(index: number, lateral = 0, angle = 0) {
      const { track } = route;
      car.pos.set(...track.point(index, lateral));
      car.angle = Math.atan2(-track.nz[index], track.nx[index]) + angle;
      route.support(car);
    }
    function sync() {
      contact.step(1 / 60);
      car.syncMesh(lamp, lamp, 1 / 60);
      suspension.update();
    }
    function contacts() {
      return nodes.map((node, i) => {
        const p = node.position.clone();
        p.y -= rest[i];
        const travel = p.y;
        p.applyQuaternion(car.mesh.quaternion).add(car.mesh.position);
        const road = pavement.height(p.x, p.z);
        return { travel, gap: p.y - road, kerb: road - pavement.base(p.x, p.z) };
      });
    }
    return { car, place, sync, contacts };
  }

  it('fits all four wheels to the Senna S and the climb past Junção without changing replay data', async () => {
    const { car, place, sync, contacts } = await mount();
    const { camber, y, step } = route.pack.track;
    car.suspension!.longitudinal = -4;
    car.suspension!.lateral = 3;
    for (const i of [179, 1845]) {
      for (const sign of [1, -1]) {
        place(i, 0, sign > 0 ? 0 : Math.PI);
        const { roadY, roadGrade } = car;
        sync();
        expect(car.mesh.rotation.z).toBeCloseTo(sign * Math.atan(camber[i]), 2);
        expect(car.mesh.rotation.x).toBeCloseTo(-sign * Math.atan((y[i + 1] - y[i - 1]) / (2 * step)), 2);
        expect(car.pitch).toBeGreaterThan(0);
        expect(car.roll).toBeGreaterThan(0);
        expect(car.chassisPivot!.rotation.x).toBeCloseTo(car.pitch, 6);
        expect(car.chassisPivot!.rotation.z).toBeCloseTo(car.roll, 2);
        expect(contacts().length).toBe(4);
        for (const wheel of contacts()) expect(Math.abs(wheel.gap)).toBeLessThan(.004);
        expect([car.roadY, car.roadGrade]).toEqual([roadY, roadGrade]);
      }
    }
  });

  it('follows the raised stripes on both sides of the track', () => {
    for (const side of ['left', 'right'] as const) {
      const i = side === 'left' ? 190 : 242;
      const sign = side === 'left' ? 1 : -1;
      const edge = route.track[side][i];
      const p = route.track.point(i, sign * (edge + route.kerbs[side].width[i] * .82));
      expect(pavement.height(...p)).toBeCloseTo(route.track.height(i, sign * edge) + .012 + .055, 3);
    }
  });

  it('keeps the tyres planted through a full lap and the start seam', async () => {
    const { place, sync, contacts } = await mount();
    let maxGap = 0;
    for (let i = 0; i <= route.track.segments; i++) {
      place(i % route.track.segments);
      sync();
      for (const wheel of contacts()) maxGap = Math.max(maxGap, Math.abs(wheel.gap));
    }
    expect(maxGap).toBeLessThan(.01);
  });

  it('lifts the front and rear tyres separately, then settles the sprung body', async () => {
    const { car, place, sync, contacts } = await mount();
    const chassis = car.chassisPivot!;
    const rest = chassis.position.y;
    place(190);
    sync();
    for (const angle of [.36, -.21]) {
      place(190, route.track.left[190] - .68, angle);
      sync();
      const wheels = contacts();
      expect(wheels.filter(w => w.kerb > .035).length).toBe(1);
      wheels.forEach((w, index) => {
        const hub = car.wheelContacts[index];
        if (hub.x > 0 && hub.z * angle > 0) {
          expect(w.kerb).toBeGreaterThan(.05);
          expect(w.travel).toBeGreaterThan(.05);
        } else {
          expect(w.kerb).toBe(0);
          expect(Math.abs(w.gap)).toBeLessThan(.004);
        }
        expect(w.gap).toBeGreaterThan(-.003);
      });
      expect(chassis.position.y).toBeGreaterThan(rest);
      expect(chassis.position.y).toBeLessThan(rest + .02);
    }
    place(190, route.track.left[190] - .27, .14);
    for (let i = 0; i < 24; i++) sync();
    expect(contacts().filter(w => w.travel > .05).length).toBe(2);
    expect(chassis.rotation.z).toBeGreaterThan(.02);
    expect(chassis.position.y - rest).toBeGreaterThan(.025);
    place(190);
    for (let i = 0; i < 24; i++) sync();
    expect(chassis.position.y).toBeCloseTo(rest, 2);
    expect(chassis.rotation.z).toBeCloseTo(0, 2);
  });

  it('keeps Superbike lean relative to the bank', async () => {
    const { car, place, sync } = await mount('superbike');
    place(179);
    car.roll = -.35;
    sync();
    expect(car.mesh.rotation.z).toBeCloseTo(Math.atan(route.pack.track.camber[179]), 2);
    expect(car.body.rotation.z).toBe(car.roll);
  });
});
