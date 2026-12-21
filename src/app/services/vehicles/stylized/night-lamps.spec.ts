import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { applyNight, createBaseMaterials } from '../factory/vehicle-materials';
import { wheelSlotsFor } from '../factory/wheels';
import { updateTextureLampVisibility } from './kaido/glb-texture-lamps';
import { getStylizedRigModule } from './registry';

describe('Night lamps', () => {
  for (const type of [
    'moto', 'superbike', 'chevette', 'shogun', 'kansainx', 'van', 'esprit',
    'gol', 'delta', 'ronin', 'powerrage', 'ttrs', 'ttrscup',
    'charger69', 'hatch', 'pickup', 'interceptor', 'swat', 'escort',
  ] as const) {
    it(`switches both ${type} lenses with daylight and allows daytime braking`, async () => {
      const module = getStylizedRigModule(type)!;
      const spec = CONFIG.VEHICLES[type];
      const { lampMatHead: head, lampMatTail: tail, lampMatBlinker: blinker, lampMatBrake } = createBaseMaterials();
      const { root, refs } = module.build({
        spec, slots: wheelSlotsFor(type, spec), lamps: { head, tail, blinker }, bodyColor: 0x225588,
      });
      await module.ready!();
      const front = root.getObjectByName('glb_lamp_head') as THREE.Mesh;
      const rear = root.getObjectByName('glb_lamp_tail') as THREE.Mesh;
      for (const mesh of [front, rear]) {
        expect(mesh.geometry.getIndex()!.count).toBeGreaterThan(0);
        const material = mesh.material as THREE.MeshBasicMaterial;
        const image = (material.alphaMap ?? material.map)!.image as ImageData;
        expect([image.width, image.height]).toEqual([1024, 1024]);
      }
      if (['ttrs', 'ttrscup', 'charger69', 'hatch', 'pickup', 'van', 'interceptor', 'swat'].includes(type)) {
        for (const [role, side] of [['blinkL', 1], ['blinkR', -1]] as const) {
          const indicator = root.getObjectByName('glb_lamp_' + role) as THREE.Mesh;
          expect((indicator.material as THREE.MeshBasicMaterial).alphaMap).toBeTruthy();
          const geometry = indicator.geometry;
          const positions = geometry.getAttribute('position');
          const indices = geometry.getIndex()!;
          const vertices = Array.from(indices.array, i => positions.getX(i) * side);
          expect(Math.min(...vertices)).toBeGreaterThan(0);
          const depths = Array.from(indices.array, i => positions.getZ(i));
          expect(Math.min(...depths)).toBeLessThan(0);
          expect(Math.max(...depths)).toBeGreaterThan(0);
        }
      }
      if (type === 'superbike') {
        expect(front.parent).toBe(root.getObjectByName('body')!);
        expect(rear.parent).toBe(front.parent);
      }
      if (type === 'moto') {
        const pivot = refs.frontWheelPivots[0];
        expect(pivot.getObjectById(front.id)).toBe(front);
        expect(pivot.getObjectById(rear.id)).toBeUndefined();
      }
      for (const night of [true, false]) {
        applyNight(head, tail, night);
        refs.tailLamp.visible = night;
        updateTextureLampVisibility(root, true);
        expect(front.visible).toBe(night);
        expect(rear.visible).toBe(night);
      }
      refs.tailLamp.material = lampMatBrake;
      refs.tailLamp.visible = true;
      updateTextureLampVisibility(root, true);
      expect(front.visible).toBeFalse();
      expect(rear.visible).toBeTrue();
    });
  }
});
