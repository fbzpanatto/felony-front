import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { FIXED_COLORS } from '../factory/vehicle-mix';
import { wheelSlotsFor } from '../factory/wheels';
import { repaintRig } from './kaido/glb';
import { getStylizedRigModule } from './registry';

const fittedBodies = [
  ['escort', 2.0808, 1.5127, 4.6951],
  ['kaido', 2.1812, 1.3140, 4.9000],
  ['ronin', 2.1220, 1.2809, 4.7999],
  ['pickup', 2.3875, 1.6196, 5.3468],
  ['kanjo', 2.0817, 1.3062, 4.6000],
  ['muscle', 2.2747, 1.3613, 5.3500],
  ['hatch', 2.0403, 1.4342, 4.5000],
  ['interceptor-c5', 2.3202, 1.2456, 4.7213],
  ['charger69', 2.3956, 1.2697, 4.9983],
  ['apex', 2.0610, 1.1857, 4.5800],
  ['esprit', 2.0472, 1.2083, 4.6006],
  ['powerrage', 2.1595, 1.4420, 4.5780],
  ['dmc', 2.0391, 1.5706, 4.5000],
  ['van', 2.2783, 1.9427, 5.2028],
  ['sedan', 2.2000, 1.3073, 4.9495],
  ['taxi', 2.2000, 1.3073, 4.9495],
  ['tofu86', 2.0193, 1.2486, 4.4800],
] as const;

function archGaps(body: THREE.Mesh, hub: THREE.Vector3, radius: number): number[] {
  const positions = body.geometry.getAttribute('position');
  // The DMC keeps unused tire vertices in the body buffer after the wheels are split.
  const index = body.geometry.index;
  const point = new THREE.Vector3();
  const gaps = [Infinity, Infinity, Infinity];
  for (let i = 0; i < (index?.count ?? positions.count); i++) {
    point.fromBufferAttribute(positions, index ? index.getX(i) : i).applyMatrix4(body.matrixWorld).sub(hub);
    if (point.x * Math.sign(hub.x) < 0.06 || point.y < 0) continue;
    const angle = THREE.MathUtils.radToDeg(Math.atan2(point.z, point.y));
    const sector = Math.round(angle / 60);
    if (Math.abs(angle - sector * 60) > 13) continue;
    const gap = Math.hypot(point.y, point.z) - radius;
    gaps[sector + 1] = Math.min(gaps[sector + 1], gap);
  }
  return gaps;
}

const bodies = [
  ...fittedBodies,
  ['ttrs', 2.0922, 1.3262, 4.5003],
  ['ttrscup', 2.241, 1.3291, 4.6891],
  ['chevette', 2.1502, 1.2453, 4.6005],
  ['bavarian', 2.1408, 1.3770, 4.8000],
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
        if (fittedBodies.some(([id]) => id === type)) {
          const hub = wheel.getWorldPosition(new THREE.Vector3());
          const gaps = archGaps(body, hub, slot.r);
          expect(Math.min(...gaps)).withContext(`wheel ${i} clearance`).toBeGreaterThan(0.005);
          expect(Math.max(...gaps)).withContext(`wheel ${i} clearance`).toBeLessThan(0.07);
          expect(Math.max(...gaps) - Math.min(...gaps)).withContext(`wheel ${i} arch`).toBeLessThan(0.035);
        }
        expect(a.refs.frontWheelPivots.some(pivot => pivot === wheel.parent)).toBe(slot.front);
      });
      a.refs.frontWheelPivots[0].rotation.y = 0.3;
      expect(b.refs.frontWheelPivots[0].rotation.y).toBe(0);
      if (type === 'bavarian') {
        const bounds = new THREE.Box3().setFromObject(a.root, true).getSize(new THREE.Vector3());
        expect(bounds.y).toBeCloseTo(spec.hgt, 2);
        for (const slot of slots) {
          const origin = new THREE.Vector3(slot.x + Math.sign(slot.x) * 0.12, slot.y, slot.z);
          for (const angle of [-Math.PI / 3, 0, Math.PI / 3]) {
            const direction = new THREE.Vector3(0, Math.cos(angle), Math.sin(angle));
            const [arch] = new THREE.Raycaster(origin, direction).intersectObject(body, false);
            expect(arch.distance - slot.r).toBeGreaterThan(0.01);
            expect(arch.distance - slot.r).toBeLessThan(0.05);
          }
        }
      }
      if (type === 'chevette') {
        const bounds = new THREE.Box3().setFromObject(a.root, true).getSize(new THREE.Vector3());
        expect(bounds.y).toBeCloseTo(spec.hgt, 2);
        expect(bounds.z).toBeCloseTo(spec.len, 2);
        for (const wheel of a.refs.wheels) {
          const tire = new THREE.Box3().setFromObject(wheel, true).getSize(new THREE.Vector3());
          expect(tire.y).toBeCloseTo(0.68, 3);
        }
        expect(repaintRig(a.root, 0xff0000)).toBeFalse();
        expect(a.root.getObjectByName('glb_glass')).toBeInstanceOf(THREE.Mesh);
        for (const role of ['blinkL', 'blinkR', 'reverse']) {
          expect(a.root.getObjectByName('glb_lamp_' + role)).toBeInstanceOf(THREE.Mesh);
        }
      }
      if (type === 'pickup') {
        const pane = a.root.getObjectByName('glb_glass') as THREE.Mesh;
        const vertices = pane.geometry.getAttribute('position');
        const point = new THREE.Vector3();
        const upperEdge: number[] = [];
        for (let i = 0; i < vertices.count; i++) {
          point.fromBufferAttribute(vertices, i).applyMatrix4(pane.matrixWorld);
          if (point.z < -0.5 && Math.abs(point.x) < 0.55 && point.y > 1.58) upperEdge.push(point.y);
        }
        expect(upperEdge.length).toBeGreaterThan(4);
        expect(Math.max(...upperEdge) - Math.min(...upperEdge)).toBeLessThan(0.015);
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
