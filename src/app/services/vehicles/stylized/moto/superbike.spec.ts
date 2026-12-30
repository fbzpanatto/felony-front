import * as THREE from 'three';
import { CONFIG } from '../../../../models/constants';
import { SUPERBIKE_RACE_PAINTS, VEHICLE_PAINTS } from '../../../../models/vehicle-paints';
import { buildPrewarmTargets, fixedCarPaint } from '../../factory/vehicle-mix';
import { wheelSlotsFor } from '../../factory/wheels';
import { repaintRig } from '../kaido/glb';
import { getStylizedRigModule } from '../registry';
import { CAR_REARS } from '../../car-rears';
import { MOTO_EXHAUST_NAME } from './glb';

describe('Superbike', () => {
  it('prewarms each Superbike color once', () => {
    const colors = buildPrewarmTargets().filter(t => t.type === 'superbike').map(t => t.color);
    expect(colors).toEqual([...VEHICLE_PAINTS.superbike]);
    expect(fixedCarPaint('superbike')).toBeUndefined();
  });

  it('shares the atlas while keeping paint and steering independent between bikes', async () => {
    const build = (type: 'moto' | 'superbike') => {
      const spec = CONFIG.VEHICLES[type];
      const lamp = new THREE.MeshStandardMaterial();
      return getStylizedRigModule(type)!.build({
        spec, slots: wheelSlotsFor(type, spec), bodyColor: VEHICLE_PAINTS[type][0],
        lamps: { head: lamp, tail: lamp, blinker: lamp },
      });
    };
    const stock = build('moto');
    const a = build('superbike');
    const b = build('superbike');
    await Promise.all((['moto', 'superbike'] as const).map(type => getStylizedRigModule(type)!.ready!()));
    const body = a.root.getObjectByName('body') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    const other = b.root.getObjectByName('body') as typeof body;
    expect(body.geometry).toBe(other.geometry);
    expect(body.material).toBe(other.material);
    expect(body.geometry).not.toBe((stock.root.getObjectByName('body') as THREE.Mesh).geometry);
    for (const map of [body.material.map, body.material.roughnessMap, body.material.clearcoatMap]) {
      const image = map!.image as ImageBitmap;
      expect([image.width, image.height]).toEqual([1024, 1024]);
    }
    const fork = a.root.getObjectByName('moto_steer') as typeof body;
    const factory = body.material;
    const paints = new Set<THREE.Material>();
    expect(factory.map).toBeInstanceOf(THREE.DataTexture);
    for (const color of VEHICLE_PAINTS.superbike) {
      expect(repaintRig(a.root, color)).toBeTrue();
      paints.add(body.material);
      expect(fork.material).toBe(body.material);
      expect(body.material.map).toBe(factory.map);
      expect(body.material.roughnessMap).toBe(factory.roughnessMap);
      expect(other.material).toBe(factory);
    }
    expect(paints.size).toBe(9);
    const raceMaterials = new Set<THREE.Material>();
    for (const color of SUPERBIKE_RACE_PAINTS) {
      repaintRig(b.root, color);
      expect(paints.has(other.material)).toBeTrue();
      expect(other.material.customProgramCacheKey()).toBe('superbikeRace');
      raceMaterials.add(other.material);
    }
    expect(raceMaterials.size).toBe(5);
    expect(repaintRig(a.root, VEHICLE_PAINTS.superbike[0])).toBeTrue();
    expect(body.material).toBe(factory);
    const outlet = a.root.getObjectByName(MOTO_EXHAUST_NAME)!;
    expect(outlet.parent).toBe(a.root);
    outlet.position.toArray().forEach((at, axis) => expect(CAR_REARS.superbike.exhaust.tips[0][axis]).toBeCloseTo(at, 2));
    const [front, rear] = a.refs.wheels;
    expect(front.scale.x).toBeLessThan(rear.scale.x);
    for (const wheel of [front, rear]) {
      expect(Math.abs(new THREE.Box3().setFromObject(wheel, true).min.y)).toBeLessThan(.01);
    }
    const pivot = a.refs.frontWheelPivots[0];
    expect(pivot.getObjectByName('moto_steer')).toBeDefined();
    expect(pivot.getObjectById(front.id)).toBe(front);
    expect(rear.parent).toBe(a.root);
    pivot.rotation.y = 0.34;
    expect(b.refs.frontWheelPivots[0].rotation.y).toBe(0);
    expect(body.parent).toBe(a.root);
  });
});
