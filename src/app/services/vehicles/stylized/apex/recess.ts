import * as THREE from 'three';

const panels = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

export function prepareApexRecess(body: THREE.BufferGeometry): void {
  if (!body.index || panels.has(body)) return;
  const positions = Array.from(body.getAttribute('position').array);
  const normals = Array.from(body.getAttribute('normal').array);
  const uvs = Array.from(body.getAttribute('uv').array);
  const shell: number[] = [];
  const lights: number[] = [];
  const midpoints = new Map<number, number>();
  const edge: number[] = [];
  function distance(i: number): number {
    const x = Math.abs(positions[3 * i]) * 1000;
    const y = positions[3 * i + 1] * 1000 - 185;
    return Math.hypot(Math.max(0, x + 0.42 * y - 236), y - 0.9 * Math.cos(x * 0.014)) - 21.5;
  }

  function midpoint(a: number, b: number): number {
    const key = Math.min(a, b) * 65536 + Math.max(a, b);
    const found = midpoints.get(key);
    if (found !== undefined) return found;
    const i = positions.length / 3;
    for (const data of [positions, normals, uvs]) {
      const size = data === uvs ? 2 : 3;
      for (let j = 0; j < size; j++) data.push((data[a * size + j] + data[b * size + j]) / 2);
    }
    edge[i] = distance(i);
    midpoints.set(key, i);
    return i;
  }

  function span(a: number, b: number): number {
    if (edge[a] < -5.2 && edge[b] < -5.2) return 0;
    const dx = Math.abs(positions[3 * a] - positions[3 * b]) * 1000;
    const dy = Math.abs(positions[3 * a + 1] - positions[3 * b + 1]) * 1000;
    const corner = Math.max(Math.abs(positions[3 * a]), Math.abs(positions[3 * b])) > 0.224;
    const length = Math.max(dy, dx * (corner ? 1 : 0.12));
    return Math.min(edge[a], edge[b]) > 1.5 * length + 2 ? 0 : length;
  }

  function refine(a: number, b: number, c: number): void {
    const ab = span(a, b), bc = span(b, c), ca = span(c, a);
    const longest = Math.max(ab, bc, ca);
    if (longest <= 4.5) {
      shell.push(a, b, c);
      if (Math.min(edge[a], edge[b], edge[c]) < 1) lights.push(a, b, c);
      return;
    }
    if (bc === longest) [a, b, c] = [b, c, a];
    else if (ca === longest) [a, b, c] = [c, a, b];
    const m = midpoint(a, b);
    refine(a, m, c);
    refine(m, b, c);
  }

  const index = body.index.array;
  const count = positions.length / 3;
  for (let i = 0; i < count; i++) edge[i] = distance(i);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    const minY = Math.min(positions[3 * a + 1], positions[3 * b + 1], positions[3 * c + 1]);
    const maxY = Math.max(positions[3 * a + 1], positions[3 * b + 1], positions[3 * c + 1]);
    const rear = Math.min(positions[3 * a + 2], positions[3 * b + 2], positions[3 * c + 2]) < -0.395;
    if (rear && minY < 0.211 && maxY > 0.159) {
      refine(a, b, c);
      continue;
    }
    shell.push(a, b, c);
    if (rear && minY < 0.101 && maxY > 0.083) lights.push(a, b, c);
  }

  for (let i = 0; i < edge.length; i++) {
    if (positions[3 * i + 2] > -0.395 || edge[i] > 2.3) continue;
    const inset = THREE.MathUtils.smoothstep(-edge[i], 0, 5.2);
    const lip = THREE.MathUtils.smoothstep(2.3 - Math.abs(edge[i]), 0, 2.3);
    positions[3 * i + 2] += 0.0055 * inset - 0.0009 * lip;
  }
  body.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  body.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  body.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  body.setIndex(shell);
  const panel = new THREE.BufferGeometry();
  panel.setAttribute('position', body.getAttribute('position'));
  panel.setAttribute('normal', body.getAttribute('normal'));
  panel.setIndex(lights);
  panels.set(body, panel);
}

export function apexPanel(body: THREE.BufferGeometry): THREE.BufferGeometry | undefined {
  return panels.get(body);
}
