import * as THREE from 'three';
import { TreadWheelBin } from './kaido/merged-wheel-tread';
import { TIRE_COLOR } from './kaido/tire-texture';

function lathe(points: [number, number][], segments = 24): THREE.LatheGeometry {
  return new THREE.LatheGeometry(points.map(([r, x]) => new THREE.Vector2(r, x)), segments).rotateZ(-Math.PI / 2);
}

export function chevetteWheel(r: number, side: number): THREE.BufferGeometry {
  const bin = new TreadWheelBin();
  bin.add(lathe([
    [r, -0.46], [0.87, -0.5], [0.97, -0.42], [1, -0.31], [1, 0.31],
    [0.97, 0.42], [0.87, 0.5], [r, 0.46], [r, -0.46],
  ], 32), TIRE_COLOR);
  bin.add(lathe([[r, 0.43], [r, 0.26], [0, 0.26]]), 0x25262a);
  bin.add(lathe([[r, 0.43], [r * 0.97, 0.48], [r * 0.92, 0.48], [r * 0.87, 0.39]]), 0xdfe1e3);

  const plate = new THREE.Shape();
  plate.absarc(0, 0, r * 0.89, 0, Math.PI * 2, false);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const slot = new THREE.Path();
    slot.absellipse(r * 0.69 * Math.cos(angle), r * 0.69 * Math.sin(angle),
      r * 0.054, r * 0.13, 0, 2 * Math.PI, true, angle);
    plate.holes.push(slot);
  }
  bin.add(new THREE.ShapeGeometry(plate, 6).rotateY(Math.PI / 2).translate(0.39, 0, 0), 0xbac0c5);
  bin.add(lathe([[r * 0.43, 0.39], [r * 0.39, 0.43]]), 0x64696e);
  bin.add(lathe([[r * 0.39, 0.43], [r * 0.36, 0.48], [r * 0.29, 0.5], [0, 0.51]]), 0xe0e2e4);
  const wheel = bin.build();
  return side < 0 ? wheel.rotateY(Math.PI) : wheel;
}
