import * as THREE from 'three';
import { block, cached, merged } from './building-kit';

/** Procedural study of bench-01.glb: four seat slats, three back slats,
 * three iron frames, rolled arm fronts and a brass dedication plate.
 * Floor origin, +Z faces the sitter; fits the existing 1.8 x 0.6 m obstacle. */
export function benchGeometry(): readonly { key: string; geo: THREE.BufferGeometry }[] {
  // Compress depth to keep the leaning back and rolled arms inside the existing collision.
  return [
    { key: 'wood', geo: cached('bench-slats', () => wood().scale(1, 1, 0.88)) },
    { key: 'dark', geo: cached('bench-frame', () => iron().scale(1, 1, 0.88)) },
    { key: 'sand', geo: cached('bench-plaque', () => plaque().scale(1, 1, 0.88)) },
  ];
}

function wood(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) parts.push(block(0, 0.46, -0.21 + i * 0.14, 1.8, 0.045, 0.12));
  for (let i = 0; i < 3; i++) {
    parts.push(new THREE.BoxGeometry(1.8, 0.13, 0.045)
      .rotateX(-0.14).translate(0, 0.58 + i * 0.16, -0.225 - i * 0.023));
  }
  return merged(parts);
}

function beam(a: readonly number[], b: readonly number[], width: number, depth: number): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const direction = to.clone().sub(from);
  const g = new THREE.BoxGeometry(width, direction.length(), depth);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
  return g.translate(...from.add(to).multiplyScalar(0.5).toArray());
}

function iron(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-0.72, 0, 0.72]) {
    for (const s of [-1, 1]) {
      parts.push(block(x, 0.025, s * 0.23, 0.17, 0.05, 0.14));
      parts.push(beam([x, 0.05, s * 0.23], [x, 0.41, s * 0.18], 0.065, 0.065));
    }
    parts.push(block(x, 0.415, 0, 0.065, 0.055, 0.47));
    parts.push(beam([x, 0.4, -0.24], [x, 0.96, -0.31], 0.055, 0.05));
    // Visible fixings on the front of the outer back slats.
    for (const i of [0, 2]) parts.push(block(x, 0.58 + i * 0.16, -0.195 - i * 0.023, 0.025, 0.025, 0.014));
  }
  for (const x of [-0.77, 0.77]) {
    parts.push(beam([x, 0.7, -0.23], [x, 0.67, 0.18], 0.055, 0.055));
    // Three facets describe the rolled front without a high-resolution tube.
    const curl = [[0.67, 0.18], [0.64, 0.235], [0.58, 0.25], [0.54, 0.21]];
    for (let i = 1; i < curl.length; i++) parts.push(beam(
      [x, curl[i - 1][0], curl[i - 1][1]], [x, curl[i][0], curl[i][1]], 0.055, 0.045));
    parts.push(beam([x, 0.44, 0.19], [x, 0.62, 0.18], 0.045, 0.045));
    parts.push(block(x, 0.23, 0, 0.035, 0.035, 0.38));
    // Small iron loop beneath each end frame, simplified to six sides.
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, b = (i + 1) * Math.PI / 3;
      parts.push(beam([x, 0.22 + 0.065 * Math.cos(a), 0.065 * Math.sin(a)],
        [x, 0.22 + 0.065 * Math.cos(b), 0.065 * Math.sin(b)], 0.024, 0.024));
    }
  }
  // Two dark marks suggest the plate inscription without tiny text or textures.
  parts.push(block(0, 0.916, -0.233, 0.15, 0.009, 0.009));
  parts.push(block(0, 0.89, -0.23, 0.12, 0.009, 0.009));
  return merged(parts);
}

function plaque(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(0.24, 0.075, 0.012).rotateX(-0.14).translate(0, 0.9, -0.246);
}
