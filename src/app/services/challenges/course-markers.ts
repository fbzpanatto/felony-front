import * as THREE from 'three';
import { Course, GATE_WIDTH, segment, STOP_HALF, STOP_WIDTH } from './course';

const box = new THREE.BoxGeometry(1, 1, 1);
const cone = new THREE.ConeGeometry(0.32, 0.9, 8);
const stopPaint = new THREE.MeshBasicMaterial({ color: 0xffc400, toneMapped: false });
const colors = [0x31d4a0, 0xff8944]
  .map(color => new THREE.MeshStandardMaterial({ color, roughness: 0.92 }));

export function courseMarkers(course: Course, interval = 1): THREE.Group {
  const root = new THREE.Group();
  let gate: THREE.Group;
  let paint: THREE.Material;
  function strip(x: number, z: number, w: number, l: number, y: number, yaw = 0, h = 0.03) {
    const mesh = new THREE.Mesh(box, paint);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    mesh.scale.set(w, h, l);
    gate.add(mesh);
  }
  for (let i = 0; i < course.gates.length; i++) {
    if (i % interval && i !== course.gates.length - 1) continue;
    gate = new THREE.Group();
    gate.userData['gate'] = i;
    root.add(gate);
    const { b, sin, cos } = segment(course, i);
    const yaw = Math.atan2(sin, cos);
    const stop = course.stop && i === course.gates.length - 1;
    paint = stop ? stopPaint : colors[0];
    const width = stop ? STOP_WIDTH : course.cones.has(i) ? 1.8 : course.gateWidths?.[i] ?? course.gateWidth ?? GATE_WIDTH;
    for (const dir of [-1, 1]) {
      strip(b[0] + dir * width * cos, b[1] - dir * width * sin, stop ? 0.45 : 0.4,
        stop ? 2 * STOP_HALF : 0.45, stop ? 0.04 : 1, yaw, stop ? 0.03 : 2);
    }
    if (stop) {
      for (const dir of [-1, 1]) strip(b[0] + dir * STOP_HALF * sin, b[1] + dir * STOP_HALF * cos, width * 2, 0.45, 0.04, yaw);
      for (let j = -4; j <= 4; j += 2) strip(b[0] + j * sin, b[1] + j * cos, 2 * width, 0.6, 0.03, yaw);
    } else strip(b[0], b[1], width * 2, 0.3, 0.04, yaw);
    const point = course.cones.get(i);
    if (point) {
      const mesh = new THREE.Mesh(cone, colors[1]);
      mesh.position.set(point[0], 0.45, point[1]);
      gate.add(mesh);
    }
  }
  return root;
}
