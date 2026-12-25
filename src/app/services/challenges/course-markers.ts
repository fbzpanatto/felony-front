import * as THREE from 'three';
import { Course, segment } from './course';
import { sectorGates } from './sectors';

const box = new THREE.BoxGeometry(1, 1, 1);
const paint = new THREE.MeshStandardMaterial({ color: 0x31d4a0, roughness: 0.92 });
const sectorPaint = new THREE.MeshStandardMaterial({ color: 0xffba26, roughness: 0.92 });

export function courseMarkers(course: Course, interval = 1): THREE.Group {
  const root = new THREE.Group();
  const sectors = sectorGates(course.gates.length);
  let gate: THREE.Group, material: THREE.Material;
  function strip(x: number, z: number, w: number, l: number, y: number, yaw: number, h = 0.03) {
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.scale.set(w, h, l);
    gate.add(mesh);
  }
  for (let i = 0; i < course.gates.length; i++) {
    const sector = sectors.includes(i);
    if (!sector && (i % interval || sectors.some(end => Math.abs(end - i) < interval / 2))) continue;
    material = sector ? sectorPaint : paint;
    gate = new THREE.Group();
    gate.userData['gate'] = i;
    root.add(gate);
    const { b, sin, cos } = segment(course, i);
    const yaw = Math.atan2(sin, cos);
    const width = course.gateWidths[i];
    for (const dir of [-1, 1]) {
      strip(b[0] + dir * width * cos, b[1] - dir * width * sin, 0.4, 0.45, 1, yaw, 2);
    }
    strip(b[0], b[1], width * 2, 0.3, 0.04, yaw);
  }
  return root;
}
