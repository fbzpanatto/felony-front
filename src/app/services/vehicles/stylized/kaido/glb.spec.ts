import * as THREE from 'three';
import { DELTA_GLB } from '../delta-glb';
import { getStylizedRigModule } from '../registry';
import { loadTemplate, paintMask, RONIN_GLB, roundTire, variantMaterial } from './glb';

describe('GLB car surfaces', () => {
  it('keeps the Delta rear pane continuous under the wing and clear of the pillars', async () => {
    await getStylizedRigModule('delta')!.ready!();
    const { scene } = await loadTemplate(DELTA_GLB);
    const glass = scene.getObjectByName('glb_glass') as THREE.Mesh;
    const body = scene.getObjectByName('body') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(body.material.map!.anisotropy).toBeGreaterThan(1);
    expect((body.material.map!.image as ImageData).width).toBe(1024);
    expect((body.material.roughnessMap!.image as ImageBitmap).width).toBe(1024);
    expect(body.material.customProgramCacheKey()).toBe('glbPaint');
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
