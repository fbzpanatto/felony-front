import * as THREE from 'three';
import { Faces, cached, merged } from './geometry';

export function onionDome(): THREE.BufferGeometry {
  return cached('onion-dome', () => {
    const profile = [
      [0.28, 0], [0.32, 0.12], [0.48, 0.35], [0.5, 0.5], [0.4, 0.68], [0.22, 0.83], [0.08, 0.94], [0, 1],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const dome = new THREE.LatheGeometry(profile, 12);
    const index = dome.getIndex()!;
    const positions = dome.getAttribute('position');
    const triangles: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      if (Number(positions.getY(a) === 1) + Number(positions.getY(b) === 1) + Number(positions.getY(c) === 1) < 2) {
        triangles.push(a, b, c);
      }
    }
    return dome.setIndex(triangles);
  });
}

export function sweptHipRoof(): THREE.BufferGeometry {
  return cached('swept-hip-roof', () => {
    const f = new Faces();
    const at = (turn: number, t: number, s: number): readonly [number, number, number] => {
      const x = (0.5 - t * 0.25) * s;
      const z = 0.5 * (1 - t);
      const y = Math.pow(t, 1.4) + 0.12 * Math.pow(1 - t, 3) * Math.pow(Math.abs(s), 3);
      if (turn === 0) return [x, y, z];
      if (turn === 2) return [-x, y, -z];
      const sideZ = 0.5 * (1 - t) * s;
      return turn === 1 ? [0.5 - t * 0.25, y, -sideZ] : [-0.5 + t * 0.25, y, sideZ];
    };
    for (let side = 0; side < 4; side++) for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
      const a = row / 4, b = (row + 1) / 4, lo = -1 + col / 2, hi = lo + 0.5;
      const face = [at(side, a, lo), at(side, a, hi), at(side, b, hi)];
      if (b < 1 || side % 2 === 0) face.push(at(side, b, lo));
      f.poly(face);
    }
    return f.build();
  });
}

export function timberPanel(cols: number, rows: number): THREE.BufferGeometry {
  return cached(`timber-${cols}-${rows}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const beam = (length: number, thickness: number): THREE.BufferGeometry => {
      const f = new Faces();
      const x = length / 2, y = thickness / 2;
      f.poly([[-x, -y, 0.07], [x, -y, 0.07], [x, y, 0.07], [-x, y, 0.07]]);
      f.poly([[-x, y, 0.07], [x, y, 0.07], [x, y, 0], [-x, y, 0]]);
      f.poly([[-x, -y, 0], [x, -y, 0], [x, -y, 0.07], [-x, -y, 0.07]]);
      return f.build();
    };
    for (let c = 0; c <= cols; c++) parts.push(beam(1, 0.045 / cols).rotateZ(Math.PI / 2).translate(-0.5 + c / cols, 0.5, 0));
    for (let r = 0; r <= rows; r++) parts.push(beam(1, 0.05 / rows).translate(0, r / rows, 0));
    for (let c = 1; c < cols; c++) for (let r = 0; r < rows; r++) {
      const x = -0.5 + c / cols;
      const dx = 0.18 / cols, dy = 0.42 / rows;
      for (const side of [-1, 1]) parts.push(beam(Math.hypot(dx, dy), 0.018 / rows)
        .rotateZ(Math.atan2(-dy, side * dx)).translate(x + side * dx / 2, r / rows + dy / 2, 0));
    }
    return merged(parts);
  });
}
