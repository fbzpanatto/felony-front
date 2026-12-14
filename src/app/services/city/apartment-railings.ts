import { withDistanceModel } from './building-lod';
import * as THREE from 'three';
import { BALCONY_DEPTH, FLOOR_H, Faces, block, cached, merged } from './building-kit';

export function apartmentRailings(cols: number, rows: number, continuous: boolean, density: number = 5): THREE.BufferGeometry {
  const full = cached(`apartment-rails-${cols}-${rows}-${continuous}-${density}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const bars = new Faces();
    const height = FLOOR_H * rows;
    const upright = (x: number, y: number, z: number): void => {
      const x0 = x - 0.025 / (3.6 * cols), x1 = x + 0.025 / (3.6 * cols);
      const y0 = y, y1 = y + 1.02 / height;
      const z0 = z - 0.025, z1 = z + 0.025;
      bars.poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
      bars.poly([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
      bars.poly([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
      bars.poly([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
    };
    const section = (u: number, y: number, width: number, depth: number, divisions: number): void => {
      const front = depth - 0.05;
      for (const level of [0.12, 1.02]) {
        parts.push(block(u, y + level / height, front, width, 0.05 / height, 0.06));
        for (const sign of [-1, 1]) parts.push(block(u + sign * (width / 2 - 0.025 / (3.6 * cols)), y + level / height, front / 2, 0.05 / (3.6 * cols), 0.05 / height, front));
      }
      for (let i = 0; i <= divisions; i++) {
        const x = u + (i / divisions - 0.5) * (width - 0.05 / (3.6 * cols));
        upright(x, y, front);
      }
      for (const sign of [-1, 1]) for (const fraction of density === 1 ? [0.03 / front] : [0.03 / front, 1 / 3, 2 / 3]) upright(u + sign * (width / 2 - 0.025 / (3.6 * cols)), y, front * fraction);
    };
    for (let r = 1; r <= rows; r++) {
      const y = (r - 1) / rows + (r === 1 ? 0.14 : 0.07) / height;
      if (continuous) section(0, y, 1, BALCONY_DEPTH, cols * density);
      else for (let c = 0; c < cols; c++) {
        if ((c + r) % 2 === 1 && cols > 2) continue;
        section(-0.5 + (c + 0.5) / cols, y, 0.7 / cols, 0.9, density === 1 ? 1 : 4);
      }
    }
    parts.push(bars.build());
    return merged(parts);
  });
  return density <= 1 ? full : withDistanceModel(full, () => apartmentRailings(cols, rows, continuous, 1), true);
}
