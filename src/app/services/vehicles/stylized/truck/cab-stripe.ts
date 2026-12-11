import * as THREE from 'three';
import { mergeAll, sideShape } from '../kit';
import { Pt, StylizedWheelSlot } from '../types';

export function cabStripeGeometry(slots: readonly StylizedWheelSlot[]): THREE.BufferGeometry {
  const axle = slots.find(slot => slot.front)!.z;
  const rear = axle - 0.034;
  const front = axle + 0.984;
  const bottom = 1.735;
  const top = 1.93;
  const outline: Pt[] = [[rear, bottom], [front, bottom], [front, top], [rear, top]];
  return mergeAll(([1, -1] as const).map(side => {
    const geo = sideShape(outline, 0, side);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const u = (pos.getZ(i) - rear) / (front - rear);
      const v = (pos.getY(i) - bottom) / (top - bottom);
      pos.setX(i, side * (1.203 - 0.024 * u + 0.008 * v));
      uv.setXY(i, side > 0 ? 1 - u : u, v);
    }
    return geo;
  }));
}
