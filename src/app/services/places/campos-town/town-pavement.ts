import { forkMarkings } from './town-fork';
import * as THREE from 'three';
import { pavement, surface } from '../real-road/road-mesh';
import { RAIL_OFFSET } from '../real-road/real-road';
import type { TownRoad } from './town-road';

const post = new THREE.BoxGeometry(.2, 2.48, .2);
const steel = new THREE.MeshStandardMaterial({ color: 0x736e62, roughness: 1 });
const asphalt = new THREE.Color(0x45494a);

export function townPavement(group: THREE.Group, road: TownRoad) {
  if (!road.spans.length) return;
  const deck = pavement(road, road.spans, road.skipEdge, road);
  deck.castShadow = true;
  group.add(deck);
  const fork = forkMarkings(road.forks);
  if (fork) group.add(fork);
  const vertices: number[] = [], indices: number[] = [], colors: number[] = [];
  for (const { p, radius } of road.caps.values()) {
    // The disk fills gaps under the approaches. Keep it below their pavement.
    const y = p.y - 0.045;
    const base = vertices.length / 3;
    vertices.push(p.x, y, p.z);
    asphalt.toArray(colors, colors.length);
    for (let i = 0; i < 32; i++) {
      const angle = Math.PI * i / 16;
      vertices.push(p.x + radius * Math.cos(angle), y, p.z + radius * Math.sin(angle));
      asphalt.toArray(colors, colors.length);
      indices.push(base, base + 1 + (i + 1) % 32, base + 1 + i);
    }
  }
  if (indices.length) group.add(surface(vertices, indices, colors));
  const posts = new THREE.InstancedMesh(post, steel, road.spans.length * 2);
  const matrix = new THREE.Matrix4();
  let count = 0;
  for (const i of road.spans) {
    const a = road.sections[i], b = road.sections[i + 1];
    if (Math.floor(a.meters / 4) === Math.floor(b.meters / 4)) continue;
    for (const side of [-1, 1] as const) {
      if (road.skipEdge(a, side)) continue;
      const offset = side * (a.radius + RAIL_OFFSET + .14);
      matrix.makeRotationY(Math.atan2(a.tx, a.tz));
      matrix.setPosition(a.p.x + a.tz * offset, a.p.y - .46, a.p.z - a.tx * offset);
      posts.setMatrixAt(count++, matrix);
    }
  }
  posts.count = count;
  posts.receiveShadow = true;
  group.add(posts);
}
