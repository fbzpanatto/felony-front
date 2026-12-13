import * as THREE from 'three';
import { archHeadPanel, containerGeo, copingGeo, onionDome, panePanel, ringGeo, shutterGeo, shutterPanel, siloGeo, sweptHipRoof, WALL_T } from './building-kit';

describe('building surface geometry', () => {
  it('preserves the room roll and vertical gradient on a single outward pane', () => {
    const panel = panePanel('std', 2, 2, 1, 1, 0)!;
    expect(panel.getIndex()!.count).toBe(3 * 6);
    const uv = panel.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBe(uv.getX(i - i % 4));
      expect(uv.getY(i)).toBe(i % 4 < 2 ? 2 : 3);
      expect(panel.getAttribute('position').getZ(i)).toBeCloseTo(-WALL_T + 0.03, 6);
      expect(panel.getAttribute('normal').getZ(i)).toBe(1);
    }
    expect(panePanel('std', 2, 2, 1, 0)).toBeNull();
  });

  it('keeps the parapet hollow with outward winding and no internal caps', () => {
    const ring = ringGeo(0.1, 0.15);
    const cap = copingGeo([-0.5, 0.45, -0.45, 0.5], [-0.4, 0.4, -0.35, 0.35], 0.4);
    for (const [geo, triangles, volume] of [[ring, 32, 1 - 0.8 * 0.7], [cap, 44, 0.95 ** 2 * 0.4 + 0.6 - 0.8 * 0.7]] as const) {
      const index = geo.getIndex()!;
      const point = (i: number) => new THREE.Vector3().fromBufferAttribute(geo.getAttribute('position'), index.getX(i));
      let signedVolume = 0;
      expect(index.count).toBe(triangles * 3);
      for (let i = 0; i < index.count; i += 3) signedVolume += point(i).dot(point(i + 1).cross(point(i + 2))) / 6;
      expect(signedVolume).toBeCloseTo(volume, 6);
    }
  });

  it('keeps roof tips and industrial details free of collapsed triangles', () => {
    for (const [geo, budget] of [[sweptHipRoof(), 120], [onionDome(), 156], [siloGeo(), 48], [containerGeo(), 84]] as const) {
      const index = geo.getIndex()!;
      const point = (i: number) => new THREE.Vector3().fromBufferAttribute(geo.getAttribute('position'), index.getX(i));
      expect(index.count).toBe(budget * 3);
      for (let i = 0; i < index.count; i += 3) {
        expect(new THREE.Triangle(point(i), point(i + 1), point(i + 2)).getArea()).toBeGreaterThan(1e-10);
      }
    }
  });

  it('omits collapsed faces at the arch crown and hidden shutter backs', () => {
    for (const steps of [4, 6]) {
      const arch = archHeadPanel('arched', 1, 1, -1, steps);
      const index = arch.getIndex()!;
      const point = (i: number) => new THREE.Vector3().fromBufferAttribute(arch.getAttribute('position'), index.getX(i));
      expect(index.count).toBe((4 * steps - 2) * 3);
      for (let i = 0; i < index.count; i += 3) {
        expect(new THREE.Triangle(point(i), point(i + 1), point(i + 2)).getArea()).toBeGreaterThan(0);
      }
    }
    expect(shutterGeo().getIndex()!.count).toBe(84 * 3);
    expect(shutterPanel('tall', 1, 1).getIndex()!.count).toBe(84 * 3);
  });
});
