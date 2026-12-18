import { TIRE_COLOR } from './kaido/tire-texture';
import { TreadWheelBin } from './kaido/merged-wheel-tread';
import * as THREE from 'three';
import { SIDES } from './types';
import { PartBin, sideDisc } from './kit';

const C = {
  chrome: 0xb9c0c9,
  trimRing: 0x555b64,
  tire: 0x111215,
  rim: 0x2c3038,
  hub: 0x9ba3ad,
  lug: 0x08090b,
};

const wheelDetails = {
  full: { tire: 30, rim: 22, face: 32, trim: 24, trimTube: 4, ring: 22, hub: 16, cap: 12, hole: 10, bolt: 6 },
  truckNear: { tire: 24, rim: 18, face: 24, trim: 18, trimTube: 4, ring: 16, hub: 12, cap: 8, hole: 6, bolt: 4 },
  truckFar: { tire: 14, rim: 12, face: 16, trim: 14, trimTube: 3, ring: 0, hub: 10, cap: 6, hole: 4, bolt: 0 },
} as const;
const wheelGeometries = new Map<keyof typeof wheelDetails, THREE.BufferGeometry>();

export function getWheelGeometry(detail: keyof typeof wheelDetails = 'full'): THREE.BufferGeometry {
  const cached = wheelGeometries.get(detail);
  if (cached) return cached;
  const segments = wheelDetails[detail];
  const bin = detail === 'truckNear' ? new TreadWheelBin() : new PartBin();

  const profile = detail === 'truckFar' ? [
    [0.70, -0.50], [0.90, -0.50], [1.00, -0.38], [1.00, 0.38], [0.90, 0.50], [0.70, 0.50], [0.70, -0.50],
  ] : [
    [0.70, -0.50], [0.90, -0.50], [0.98, -0.46], [1.00, -0.38],
    [1.00, 0.38], [0.98, 0.46], [0.90, 0.50], [0.70, 0.50], [0.70, -0.50],
  ];
  const tire = new THREE.LatheGeometry(
    profile.map(([r, a]) => new THREE.Vector2(r, a)),
    segments.tire,
  ).rotateZ(-Math.PI / 2);
  bin.add(tire, detail === 'truckNear' ? TIRE_COLOR : C.tire);

  bin.add(new THREE.CylinderGeometry(0.63, 0.63, 0.86, segments.rim, 1, true).rotateZ(Math.PI / 2), C.rim);

  for (const side of SIDES) {
    bin.add(new THREE.CylinderGeometry(0.60, 0.52, 0.20, segments.rim, 1, true).rotateZ(Math.PI / 2).translate(side * 0.30, 0, 0), C.rim);
    bin.add(sideDisc(0.52, segments.face, side, 0.392, 0, 0), C.chrome);
    bin.add(new THREE.TorusGeometry(0.655, 0.022, segments.trimTube, segments.trim).rotateY(Math.PI / 2).translate(side * 0.435, 0, 0), C.trimRing);
    if (segments.ring) bin.add(new THREE.TorusGeometry(0.545, 0.014, 3, segments.ring).rotateY(Math.PI / 2).translate(side * 0.375, 0, 0), C.chrome);
    bin.add(sideDisc(0.20, segments.hub, side, 0.412, 0, 0), C.chrome);
    bin.add(sideDisc(0.095, segments.cap, side, 0.421, 0, 0), C.lug);
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      bin.add(sideDisc(0.048, segments.hole, side, 0.396, 0.44 * Math.cos(angle), 0.44 * Math.sin(angle)), C.lug);
      if (segments.bolt) bin.add(sideDisc(0.019, segments.bolt, side, 0.419, 0.15 * Math.cos(angle), 0.15 * Math.sin(angle)), C.hub);
    }
  }

  const geometry = bin.build();
  wheelGeometries.set(detail, geometry);
  return geometry;
}
