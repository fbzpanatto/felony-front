import * as THREE from 'three';
import { hash2 } from '../../models/utils';
import { block, cached, merged } from './building-kit';

export function reedGeo(): THREE.BufferGeometry {
  return cached('reeds', () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 16; i++) {
      const a = hash2(i, 5) * Math.PI * 2, r = Math.sqrt(hash2(i + 9, 2));
      const h = 0.7 + 0.5 * hash2(i, 13);
      parts.push(new THREE.ConeGeometry(0.1, h, 3, 1, true).translate(Math.cos(a) * r, h / 2, Math.sin(a) * r));
    }
    return merged(parts);
  });
}

export function lilyGeo(): THREE.BufferGeometry {
  return cached('lilies', () => merged(Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.39996, r = i === 0 ? 0 : 0.32 * Math.sqrt(i + 1);
    return new THREE.CircleGeometry(0.14 + 0.1 * hash2(i, 3), 7)
      .rotateX(-Math.PI / 2).translate(Math.cos(a) * r, 0, Math.sin(a) * r);
  })));
}

export function bedRows(n: number, plants: boolean): THREE.BufferGeometry {
  return cached(`beds-${n}-${plants ? 1 : 0}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 1.5;
      if (!plants) parts.push(block(x, 0.14, 0, 1.05, 0.28, 3.4));
      else for (let j = 0; j < 5; j++) parts.push(new THREE.IcosahedronGeometry(0.22 + 0.08 * hash2(i, j), 0).scale(1.4, 0.8, 1).translate(x, 0.36, -1.3 + j * 0.65));
    }
    return merged(parts);
  });
}

export function parterreGeo(): THREE.BufferGeometry {
  return cached('parterre', () => {
    const strip = (x: number, z: number, w: number, h: number, d: number, ends?: 'x' | 'z') => {
      const g = block(x, h / 2, z, w, h, d);
      // BoxGeometry face pairs are X, Y, Z. Omit buried bottoms and abutting ends.
      const pair = ends === 'x' ? 0 : ends === 'z' ? 2 : -1;
      g.setIndex(Array.from(g.index!.array).filter((_, i) => Math.floor(i / 6) !== 3 && Math.floor(i / 12) !== pair));
      g.clearGroups();
      return g;
    };
    return merged([
      strip(0, 0.48, 1, 1, 0.04), strip(0, -0.48, 1, 1, 0.04),
      strip(0.48, 0, 0.04, 1, 0.92, 'z'), strip(-0.48, 0, 0.04, 1, 0.92, 'z'),
      strip(0, 0, 0.03, 0.6, 0.92, 'z'),
      strip(-0.2375, 0, 0.445, 0.6, 0.03, 'x'), strip(0.2375, 0, 0.445, 0.6, 0.03, 'x'),
    ]);
  });
}
