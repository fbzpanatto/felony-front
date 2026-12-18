import { TIRE_COLOR } from './kaido/tire-texture';
import * as THREE from 'three';
import { TreadWheelBin, treadMaterial } from './kaido/merged-wheel-tread';

export const VENTED_FIVE_MATERIAL = treadMaterial(new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.62, metalness: 0.12, envMapIntensity: 0.25,
}));

function lathe(profile: [number, number][]): THREE.LatheGeometry {
  return new THREE.LatheGeometry(profile.map(([r, x]) => new THREE.Vector2(r, x)), 32).rotateZ(-Math.PI / 2);
}

function bevel(points: THREE.Vector2[], center: THREE.Vector2, ri: number): THREE.BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const p of points) {
    const z = 0.42 + (0.89 - p.length() / ri) * 0.09;
    const inner = p.clone().lerp(center, 0.14);
    const i = vertices.length / 3;
    vertices.push(p.x, p.y, z, inner.x, inner.y, z - 0.035);
    if (i) indices.push(i - 2, i - 1, i, i, i - 1, i + 1);
  }
  const lip = new THREE.BufferGeometry();
  lip.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  lip.setIndex(indices);
  lip.computeVertexNormals();
  return lip.rotateY(Math.PI / 2);
}

export function ventedFiveWheel(ri: number, side: number): THREE.BufferGeometry {
  const bin = new TreadWheelBin();
  bin.add(lathe([
    [ri, -0.46], [0.87, -0.5], [0.97, -0.42], [1, -0.31], [1, 0.31],
    [0.97, 0.42], [0.87, 0.5], [ri, 0.46], [ri, -0.46],
  ]), TIRE_COLOR);
  bin.add(lathe([[ri, 0.43], [ri, 0.30], [0.001, 0.30]]), 0x303137);
  bin.add(lathe([[ri, 0.43], [ri * 0.97, 0.48], [ri * 0.90, 0.48], [ri * 0.86, 0.42]]), 0xe6e7e9);
  const plate = new THREE.Shape();
  plate.absarc(0, 0, ri * 0.89, 0, Math.PI * 2, false);
  const opening = new THREE.Path();
  opening.moveTo(0.52, 0);
  opening.quadraticCurveTo(0.52, 0.08, 0.72, 0.30);
  opening.quadraticCurveTo(0.85, 0.40, 0.86, 0);
  opening.quadraticCurveTo(0.85, -0.40, 0.72, -0.30);
  opening.quadraticCurveTo(0.52, -0.08, 0.52, 0);
  const origin = new THREE.Vector2();
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5 - Math.PI / 2;
    const points = opening.getPoints(4).map(p => p.multiplyScalar(ri).rotateAround(origin, angle));
    plate.holes.push(new THREE.Path(points));
    const center = new THREE.Vector2(ri * 0.71, 0).rotateAround(origin, angle);
    bin.add(bevel(points, center, ri), 0xd9dade);
  }
  const face = new THREE.ShapeGeometry(plate, 12);
  const pos = face.getAttribute('position');
  const normals = face.getAttribute('normal');
  const normal = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i)) / ri;
    pos.setZ(i, 0.42 + (0.89 - r) * 0.09);
    normal.set(pos.getX(i) * 0.21, pos.getY(i) * 0.21, 1).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  bin.add(face.rotateY(Math.PI / 2), 0xdfe1e4);
  bin.add(lathe([[ri * 0.26, 0.44], [ri * 0.26, 0.475], [ri * 0.23, 0.48]]), 0x838589);
  bin.add(lathe([[ri * 0.23, 0.48], [0.001, 0.49]]), 0xd0d2d5);
  const wheel = bin.build();
  return side < 0 ? wheel.rotateY(Math.PI) : wheel;
}
