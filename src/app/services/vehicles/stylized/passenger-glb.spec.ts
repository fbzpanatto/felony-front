import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { FIXED_COLORS } from '../factory/vehicle-mix';
import { wheelSlotsFor } from '../factory/wheels';
import { repaintRig } from './kaido/glb';
import { getStylizedRigModule } from './registry';

const bodies = [
  ['sedan', 2.2506, 1.4095, 5.0323],
  ['taxi', 2.2506, 1.4095, 5.0323],
  ['kanjo', 2.2034, 1.3062, 4.6000],
  ['apex', 2.0610, 1.1482, 4.5912],
  ['powerrage', 2.1595, 1.4420, 4.5780],
  ['ttrs', 2.0922, 1.3262, 4.5003],
  ['ttrscup', 2.241, 1.3291, 4.6891],
  ['chevette', 2.1502, 1.3411, 4.3005],
  ['bavarian', 2.2407, 1.2767, 4.8844],
  ['esprit', 2.0472, 1.2083, 4.6006],
] as const;

describe('Passenger GLB rigs', () => {
  for (const [type, width, height, length] of bodies) {
    it(`preserves the ${type} body, shared assets and independent steering`, async () => {
      const module = getStylizedRigModule(type)!;
      const spec = CONFIG.VEHICLES[type];
      const slots = wheelSlotsFor(type, spec);
      const lamps = {
        head: new THREE.MeshStandardMaterial(),
        tail: new THREE.MeshStandardMaterial(),
        blinker: new THREE.MeshStandardMaterial(),
      };
      const build = () => module.build({ spec, slots, lamps, bodyColor: FIXED_COLORS[type]?.[0] ?? 0xcccccc });
      const a = build();
      const b = build();
      await module.ready!();
      const body = a.root.getObjectByName('body') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      const other = b.root.getObjectByName('body') as typeof body;
      expect(body).not.toBe(other);
      expect(body.geometry).toBe(other.geometry);
      expect(body.material).toBe(other.material);
      const image = body.material.map!.image as ImageBitmap;
      expect([image.width, image.height]).toEqual([1024, 1024]);
      a.root.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(body, true).getSize(new THREE.Vector3());
      expect(size.x).toBeCloseTo(width, 3);
      expect(size.y).toBeCloseTo(height, 3);
      expect(size.z).toBeCloseTo(length, 3);
      expect(a.refs.wheels.length).toBe(4);
      expect(a.refs.frontWheelPivots.length).toBe(2);
      slots.forEach((slot, i) => {
        const wheel = a.refs.wheels[i];
        expect(wheel.geometry.getAttribute('position').count).toBeGreaterThan(0);
        expect(wheel.geometry).toBe(b.refs.wheels[i].geometry);
        expect(wheel.getWorldPosition(new THREE.Vector3()).z).toBeCloseTo(slot.z, 4);
        expect(a.refs.frontWheelPivots.some(pivot => pivot === wheel.parent)).toBe(slot.front);
      });
      a.refs.frontWheelPivots[0].rotation.y = 0.3;
      expect(b.refs.frontWheelPivots[0].rotation.y).toBe(0);
      if (type === 'chevette') {
        expect(repaintRig(a.root, 0xff0000)).toBeFalse();
        expect(a.root.getObjectByName('glb_glass')).toBeInstanceOf(THREE.Mesh);
        for (const role of ['blinkL', 'blinkR', 'reverse']) {
          expect(a.root.getObjectByName('glb_lamp_' + role)).toBeInstanceOf(THREE.Mesh);
        }
      }
      if (type === 'powerrage') {
        const glass = a.root.getObjectByName('glb_glass') as typeof body;
        expect(glass.material.color.b).toBeGreaterThan(glass.material.color.r);
        for (const wheel of a.refs.wheels) {
          const colors = wheel.geometry.getAttribute('color');
          const rim = wheel.geometry.groups[1];
          expect(colors.getZ(rim.start)).toBeGreaterThan(colors.getX(rim.start));
          expect(colors.getX(rim.start + rim.count - 1)).toBe(1);
        }
      }
      if (type === 'taxi') {
        expect(a.root.getObjectByName('taxi_sign')).toBeInstanceOf(THREE.Mesh);
        expect(a.root.getObjectByName('glb_glass')).toBeInstanceOf(THREE.Mesh);
        expect(slots).toEqual(wheelSlotsFor('sedan', CONFIG.VEHICLES.sedan));
      }
      Object.values(lamps).forEach(material => material.dispose());
    });
  }
});
