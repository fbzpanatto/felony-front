import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { wheelSlotsFor } from './factory/wheels';
import { prepareTrafficLod, supportsTrafficLod, updateTrafficLod } from './traffic-lod';
import { buildStylizedTruckRig } from './stylized-truck-car';
import { getWheelGeometry } from './stylized/heavy-wheel';
import { preloadTruckCab } from './stylized/truck/glb';
import { WHEEL_MATERIALS } from './stylized/kaido/glb-wheel';
import { getStylizedRigModule } from './stylized/registry';
import { smoothWheelMaterial } from './stylized/kaido/merged-wheel-tread';
import { TIRE_TEXTURE } from './stylized/kaido/tire-texture';
import { buildSemiRig, buildSemiTrailerRig } from './stylized/semi/rig';

describe('traffic LOD', () => {
  for (const type of ['gol', 'chevette', 'dmc'] as const) {
    it(`shares the ${type} tread and restores it after switching to simplified wheels`, async () => {
      const module = getStylizedRigModule(type)!;
      const spec = CONFIG.VEHICLES[type];
      const lamp = new THREE.MeshStandardMaterial();
      const build = () => module.build({
        spec, slots: wheelSlotsFor(type, spec), bodyColor: 0xffffff,
        lamps: { head: lamp, tail: lamp, blinker: lamp },
        sirens: { sirenR: lamp, sirenB: lamp },
      });
      const rig = build();
      const second = build();
      await module.ready!();
      const car = new Vehicle('traffic', type, 0xffffff);
      car.mesh = rig.root;
      car.wheels = rig.refs.wheels;
      const wheel = car.wheels[0];
      const material = wheel.material as THREE.Material;
      const original = smoothWheelMaterial(material);
      expect(original).toBeDefined();
      expect(Array.isArray(material)).toBeFalse();
      expect(second.refs.wheels[0].material).toBe(material);
      expect(second.refs.wheels[0].geometry).toBe(wheel.geometry);
      expect(wheel.geometry.groups.length).toBe(0);
      expect(wheel.geometry.hasAttribute('uv')).toBeTrue();
      expect((material as THREE.MeshStandardMaterial).map).toBe(TIRE_TEXTURE);
      const near = wheel.geometry;
      await prepareTrafficLod(car);
      updateTrafficLod(car, 43 ** 2);
      expect(wheel.material).toBe(original!);
      expect(wheel.geometry.index!.count).toBeLessThan(near.index?.count ?? near.getAttribute('position').count);
      updateTrafficLod(car, 35 ** 2);
      expect(wheel.material).toBe(material);
      expect(wheel.geometry).toBe(near);
    });
  }

  it('shares reduced geometry, preserves material groups and restores the near rig', async () => {
    const chassis = new THREE.SphereGeometry(1, 48, 24);
    const tire = new THREE.CylinderGeometry(1, 1, 0.5, 48).toNonIndexed();
    tire.deleteAttribute('uv');
    tire.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(tire.attributes['position'].count * 3).fill(0.6), 3));
    const makeCar = () => {
      const car = new Vehicle('traffic', 'van', 0xffffff);
      car.mesh = new THREE.Group();
      car.body = new THREE.Group();
      const body = new THREE.Mesh(chassis);
      body.name = 'body';
      car.body.add(body);
      car.wheels = [new THREE.Mesh(tire)];
      car.body.add(...car.wheels);
      car.mesh.add(car.body);
      return { car, body };
    };
    const a = makeCar();
    const b = makeCar();
    await Promise.all([prepareTrafficLod(a.car), prepareTrafficLod(b.car)]);

    updateTrafficLod(a.car, 40 ** 2);
    expect(a.body.geometry).toBe(chassis);
    updateTrafficLod(a.car, 43 ** 2);
    updateTrafficLod(b.car, 43 ** 2);
    const far = a.body.geometry;
    expect(far.index!.count).toBeLessThan(chassis.index!.count);
    expect(b.body.geometry).toBe(far);
    expect(a.car.wheels[0].geometry.index!.count).toBeLessThan(tire.attributes['position'].count);
    expect(a.car.wheels[0].geometry.hasAttribute('color')).toBeTrue();
    expect(a.car.wheels[0].geometry.groups.map(group => group.materialIndex)).toEqual(tire.groups.map(group => group.materialIndex));
    updateTrafficLod(a.car, 40 ** 2);
    expect(a.body.geometry).toBe(far);
    updateTrafficLod(a.car, 35 ** 2);
    expect(a.body.geometry).toBe(chassis);
    expect(a.car.wheels[0].geometry).toBe(tire);

    a.car.role = 'player';
    updateTrafficLod(a.car, 60 ** 2);
    expect(a.body.geometry).toBe(chassis);
  });

  it('limits preparation to the selected traffic types', () => {
    expect((['sedan', 'van', 'hatch', 'pickup', 'taxi', 'shogun', 'dmc', 'semi', 'truck'] as const).map(supportsTrafficLod))
      .toEqual([true, true, true, true, true, true, true, true, true]);
  });

  it('simplifies only the wheels of the selected traffic vehicles', async () => {
    const chassis = new THREE.SphereGeometry(1, 48, 24);
    const tire = new THREE.TorusGeometry(0.75, 0.25, 16, 48);
    for (const type of [
      'shogun', 'dmc', 'kaido', 'apex', 'powerrage', 'ttrs', 'ttrscup', 'muscle', 'bus', 'gol', 'chevette', 'tofu86', 'moto', 'superbike',
      'charger69', 'esprit', 'bavarian', 'escort', 'kanjo', 'delta',
      'fuoco', 'ronin', 'countach', 'kansainx',
    ] as const) {
      expect(supportsTrafficLod(type)).toBeTrue();
      const car = new Vehicle('traffic', type, 0xffffff);
      car.mesh = new THREE.Group();
      car.body = new THREE.Group();
      const body = new THREE.Mesh(chassis);
      body.name = 'body';
      car.body.add(body);
      const wheel = new THREE.Mesh(tire);
      car.wheels = [wheel];
      car.mesh.add(car.body, wheel);

      await prepareTrafficLod(car);
      updateTrafficLod(car, 43 ** 2);
      expect(body.geometry).toBe(chassis);
      expect(wheel.geometry.index!.count).toBeLessThan(tire.index!.count);
      updateTrafficLod(car, 35 ** 2);
      expect(wheel.geometry).toBe(tire);
    }
  });

  it('shares reduced wheels across the tractor and trailer and restores them near the player', async () => {
    await preloadTruckCab();
    const lamp = new THREE.MeshBasicMaterial();
    const lamps = { head: lamp, tail: lamp, blinker: lamp };
    const cab = buildSemiRig(lamps, 0xffffff);
    const cargo = buildSemiTrailerRig(lamps);
    const tractor = new Vehicle('traffic', 'semi', 0xffffff);
    const trailer = new Vehicle('traffic', 'semi', 0xffffff);
    tractor.mesh = cab.root;
    tractor.wheels = cab.refs.wheels;
    trailer.mesh = cargo.root;
    trailer.wheels = cargo.wheels;
    trailer.tractor = tractor;
    const trailerMaterial = trailer.wheels[0].material as THREE.Material;
    expect(smoothWheelMaterial(trailerMaterial)).toBeDefined();
    expect((trailerMaterial as THREE.MeshStandardMaterial).map).toBe(TIRE_TEXTURE);
    expect(trailer.wheels.every(w => w.material === trailerMaterial)).toBeTrue();
    const trailerNear = trailer.wheels[0].geometry;
    expect(trailerNear.groups.length).toBe(0);
    expect(trailerNear.hasAttribute('uv')).toBeTrue();
    const far = getWheelGeometry('truckFar');
    expect(cab.root.getObjectByName('tractor_chassis')).toBeDefined();
    expect(cargo.root.getObjectByName('tractor_chassis')).toBeUndefined();
    expect(far.attributes['position'].count).toBeLessThan(trailerNear.attributes['position'].count / 2);
    expect(far.hasAttribute('color')).toBeTrue();

    for (const vehicle of [tractor, trailer]) {
      const near = vehicle.wheels.map(wheel => wheel.geometry);
      const materials = vehicle.wheels.map(wheel => wheel.material);
      await prepareTrafficLod(vehicle);
      updateTrafficLod(vehicle, 43 ** 2);
      expect(vehicle.wheels.every(wheel => wheel.geometry === far)).toBeTrue();
      updateTrafficLod(vehicle, 35 ** 2);
      expect(vehicle.wheels.every((wheel, i) => wheel.geometry === near[i] && wheel.material === materials[i])).toBeTrue();
    }
    tractor.role = 'player';
    updateTrafficLod(trailer, 60 ** 2);
    expect(trailer.wheels.every(wheel => wheel.geometry === trailerNear)).toBeTrue();
  });

  it('swaps only the six box-truck wheels and restores them as a player vehicle', async () => {
    await preloadTruckCab();
    const lamp = new THREE.MeshBasicMaterial();
    const spec = CONFIG.VEHICLES.truck;
    const rig = buildStylizedTruckRig(spec, wheelSlotsFor('truck', spec), { head: lamp, tail: lamp, blinker: lamp });
    const truck = new Vehicle('traffic', 'truck', 0xffffff);
    truck.mesh = rig.root;
    truck.wheels = rig.wheels;
    const body = rig.bodyMesh.geometry;
    expect(truck.wheels.length).toBe(6);
    const near = truck.wheels.map(wheel => wheel.geometry);
    expect(truck.wheels.every(wheel => wheel.material === WHEEL_MATERIALS)).toBeTrue();
    expect(rig.root.getObjectByName('glb_glass')).toBeDefined();
    expect(rig.root.getObjectByName('tractor_chassis')).toBeUndefined();
    await prepareTrafficLod(truck);
    updateTrafficLod(truck, 43 ** 2);
    expect(rig.bodyMesh.geometry).toBe(body);
    expect(truck.wheels.every(wheel => wheel.geometry === getWheelGeometry('truckFar'))).toBeTrue();
    updateTrafficLod(truck, 40 ** 2);
    expect(truck.wheels[0].geometry).toBe(getWheelGeometry('truckFar'));
    truck.role = 'player';
    updateTrafficLod(truck, 60 ** 2);
    expect(truck.wheels.every((wheel, i) => wheel.geometry === near[i] && wheel.material === WHEEL_MATERIALS)).toBeTrue();
  });
});
