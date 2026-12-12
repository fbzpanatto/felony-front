import * as THREE from 'three';
import { BUS_GLB_LENGTH_RATIO, BUS_GLB_WIDTH_RATIO } from '../../../../models/constants';
import { mergeAll, sideShape } from '../kit';
import type { Pt, StylizedRigSpec } from '../types';

export function busFleetPanels(spec: StylizedRigSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const shift = side > 0 ? 0 : -0.0045;
    const panels: readonly [number, number, number | null, number, number][] = side > 0
      ? [[-0.455, -0.18, -0.270, 1, 0.88], [-0.18, 0.16, null, 0.88, 0.08], [0.16, 0.412, 0.249, 0.08, 0]]
      : [[-0.344, -0.071, -0.270, 0, 0.46], [0.043, 0.315, 0.249, 0.46, 1.1]];
    for (const [lo, hi, axle, u0, u1] of panels) {
      const radius = 0.071;
      const bottom = 0.037;
      const top = 0.171;
      const hub = 0.072;
      const edge: Pt[] = [[lo, top], [hi, top]];
      if (axle === null) {
        edge.push([hi, bottom], [lo, bottom]);
      } else {
        const archStart = Math.acos(Math.min(1, (hi - axle) / radius));
        const archEnd = Math.acos(Math.max(-1, (lo - axle) / radius));
        if (hi >= axle + radius) edge.push([hi, bottom], [axle + radius, bottom]);
        for (let i = 0; i <= 24; i++) {
          const angle = archStart + (archEnd - archStart) * i / 24;
          edge.push([axle + radius * Math.cos(angle), hub + 0.078 * Math.sin(angle)]);
        }
        if (lo <= axle - radius) edge.push([axle - radius, bottom], [lo, bottom]);
      }
      const face = sideShape(edge, side > 0 ? 0.1526 : -0.1495, side);
      const pos = face.getAttribute('position');
      const uv = face.getAttribute('uv');
      for (let i = 0; i < pos.count; i++) {
        const z = pos.getZ(i);
        const u = u0 + (u1 - u0) * (z - lo) / (hi - lo);
        uv.setXY(i, u, (pos.getY(i) - bottom) / (top - bottom));
        pos.setZ(i, z + shift);
      }
      parts.push(face.scale(spec.wid * BUS_GLB_WIDTH_RATIO / 0.36492, spec.hgt / 0.35418, spec.len * BUS_GLB_LENGTH_RATIO));
    }
  }
  return mergeAll(parts);
}

export function busDestinationPanel(spec: StylizedRigSpec): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.222, 0.024, 12, 1);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    pos.setXYZ(i, x + 0.002, y + 0.297, 0.4563 - 0.26 * y - 0.97 * x * x);
  }
  return geo.scale(spec.wid * BUS_GLB_WIDTH_RATIO / 0.36492, spec.hgt / 0.35418, spec.len * BUS_GLB_LENGTH_RATIO);
}
