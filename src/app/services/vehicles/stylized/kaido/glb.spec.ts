import * as THREE from 'three';
import { SPECIAL_PAINTS } from '../../../../models/vehicle-paints';
import { CONFIG } from '../../../../models/constants';
import { attachPlayerGlass } from '../../../../models/player-glass';
import { wheelSlotsFor } from '../../factory/wheels';
import { DELTA_GLB } from '../delta-glb';
import { getStylizedRigModule } from '../registry';
import { loadTemplate, paintMask, RONIN_GLB, roundTire, variantMaterial } from './glb';

describe('GLB car surfaces', () => {
  async function build(type: 'ronin' | 'delta' | 'kansainx' | 'gol' | 'chevette') {
    const spec = CONFIG.VEHICLES[type];
    const slots = wheelSlotsFor(type, spec);
    const module = getStylizedRigModule(type)!;
    const lamps = { head: new THREE.MeshBasicMaterial(), tail: new THREE.MeshBasicMaterial(), blinker: new THREE.MeshBasicMaterial() };
    const rig = module.build({ spec, slots, lamps, bodyColor: type === 'delta' ? SPECIAL_PAINTS.delta : 0xcccccc });
    await module.ready!();
    return { rig, slots };
  }

  for (const [type, samples] of [
    ['kansainx', [[0.012, 0.071], [-0.025, 0.07], [-0.011, -0.184], [0.023, -0.183]]],
    ['gol', [[-0.128, 0.083], [0.128, 0.083]]],
    ['chevette', [[-0.068, -0.341], [0.068, -0.341]]],
    ['delta', [[-0.178, 0.195]]],
  ] as const) {
    it(`keeps the ${type} glass continuous along the window seals`, async () => {
      const { rig } = await build(type);
      const body = rig.root.getObjectByName('body') as THREE.Mesh;
      const detach = attachPlayerGlass(body);
      const pane = rig.root.getObjectByName('glb_glass') as THREE.Mesh;
      const local = new THREE.Mesh(pane.geometry, pane.material);
      for (const [x, z] of samples) {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 0.5, z), new THREE.Vector3(0, -1, 0));
        expect(ray.intersectObject(local, false).length).withContext(`${x}, ${z}`).toBeGreaterThan(0);
      }
      detach?.();
    });
  }

  it('covers the Gol fog lens once across the previously open and overlapping triangles', async () => {
    const { rig } = await build('gol');
    for (const name of ['body', 'glb_lamp_head']) {
      const mesh = rig.root.getObjectByName(name) as THREE.Mesh;
      const lens = new THREE.Mesh(mesh.geometry);
      for (const [x, y] of [[0.164, 0.113], [0.1766, 0.1254]]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 0.51), new THREE.Vector3(0, 0, -1), 0, 0.03);
        expect(ray.intersectObject(lens, false).length).withContext(name).toBe(1);
      }
    }
  });

  it('mounts the registered Ronin GLB on the live rig', async () => {
    const { rig } = await build('ronin');
    const { scene } = await loadTemplate(RONIN_GLB);
    const body = rig.root.getObjectByName('body') as THREE.Mesh;
    expect(body).toBeInstanceOf(THREE.Mesh);
    expect(body.geometry).toBe((scene.getObjectByName('body') as THREE.Mesh).geometry);
    expect(body.visible).toBeTrue();
  });

  it('fits the white rally wheels to the Delta axles', async () => {
    const { rig, slots } = await build('delta');
    const { wheels, frontWheelPivots } = rig.refs;
    expect(DELTA_GLB.rim).toBe('rally');
    expect(wheels.length).toBe(4);
    expect(frontWheelPivots.length).toBe(2);
    slots.forEach((slot, i) => {
      const wheel = wheels[i];
      expect(wheel.material).toBe(DELTA_GLB.rimMaterials!);
      expect((wheel.material as THREE.MeshStandardMaterial[])[1].color.getHex()).toBe(0xf6f5f0);
      expect(wheel.geometry.groups.length).toBe(3);
      expect(wheel.getWorldPosition(new THREE.Vector3()).z).toBeCloseTo(slot.z, 4);
      expect(frontWheelPivots.some(pivot => pivot === wheel.parent)).toBe(slot.front);
    });
  });

  it('keeps the Delta rear pane continuous under the wing and clear of the pillars', async () => {
    const { rig } = await build('delta');
    const { scene } = await loadTemplate(DELTA_GLB);
    const glass = scene.getObjectByName('glb_glass') as THREE.Mesh;
    const body = rig.root.getObjectByName('body') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(body.material.map!.anisotropy).toBeGreaterThan(1);
    const livery = body.material.map!.image as HTMLImageElement;
    expect(livery.src).toMatch(/assets\/cars\/delta\/livery\.jpg$/);
    expect([livery.width, livery.height]).toEqual([1024, 1024]);
    expect((body.material.roughnessMap!.image as ImageBitmap).width).toBe(1024);
    expect(glass.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    scene.updateMatrixWorld(true);
    const throughRear = (x: number, y: number): boolean => {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, y, -0.6), new THREE.Vector3(0, 0, 1), 0, 0.3);
      return ray.intersectObject(glass, false).length > 0;
    };
    for (const y of [0.27, 0.30, 0.34]) {
      for (const x of [-0.1, 0, 0.1]) expect(throughRear(x, y)).withContext(`${x}, ${y}`).toBeTrue();
      expect(throughRear(0.195, y)).toBeFalse();
    }
  });
});

describe('GLB repaint mask', () => {
  it('selects the Ronin orange without selecting a red tail lamp', () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fa6106';
    ctx.fillRect(0, 0, 1, 2);
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(1, 0, 1, 2);
    const material = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(canvas) });
    const mask = paintMask(material, { ...RONIN_GLB, variantSize: 2 });
    expect(Array.from((mask as THREE.DataTexture).image.data!)).toEqual([255, 0, 255, 0]);
  });

  it('shifts weak blue pigment at a panel edge while preserving distant blue-grey trim', () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 4;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#616575';
    ctx.fillRect(0, 0, 4, 4);
    ctx.fillStyle = '#2a4a9a';
    ctx.fillRect(0, 0, 1, 1);
    const material = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(canvas) });
    const variant = variantMaterial(material, { url: '', lenses: false, paint: true, baseColor: 0x2a4a9a, variantSize: 4 }, 0xc02a2a);
    const painted = (variant.map!.image as HTMLCanvasElement).getContext('2d')!;
    const edge = painted.getImageData(1, 0, 1, 1).data;
    expect(edge[0]).toBeGreaterThan(edge[2]);
    expect([...painted.getImageData(3, 3, 1, 1).data]).toEqual([97, 101, 117, 255]);
  });
});

describe('roundTire', () => {
  it('squares a tilted oval tire onto a round one spinning about X', () => {
    const geo = new THREE.CylinderGeometry(1, 1, 0.4, 32, 2).rotateZ(Math.PI / 2).scale(1, 1.06, 0.97).rotateY(0.04);
    roundTire(geo, 1);
    const pos = geo.getAttribute('position');
    const radii: number[] = [];
    const sides: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getY(i), pos.getZ(i));
      if (r > 0.5) radii.push(r);
      if (Math.abs(pos.getX(i)) > 0.1) sides.push(Math.abs(pos.getX(i)));
    }
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(0.01);
    expect(Math.max(...sides) - Math.min(...sides)).toBeLessThan(0.01);
  });
});
