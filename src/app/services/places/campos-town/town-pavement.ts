import { townAsphalt, type AsphaltAnchor } from './town-asphalt';
import type { WalkAccess } from '../real-road/road-border';
import { roadView } from '../real-road/road-view';
import { forkMarkings } from './town-fork';
import * as THREE from 'three';
import { pavementSteps, pavementTones, surface } from '../real-road/road-mesh';
import type { TownDeck } from './town-deck';
import type { TownRoad } from './town-road';

const { asphalt } = pavementTones;

export function* townPavement(group: THREE.Group, road: TownRoad, support: TownDeck, summit: AsphaltAnchor, access?: WalkAccess, paving?: THREE.MeshStandardMaterial) {
  if (!road.spans.length) return [];
  const meshes = yield* townPavementMeshes(road,support,access);
  const material = townAsphalt(meshes[0].material, summit, paving);
  meshes[0].castShadow = true;
  for (const mesh of meshes) {
    mesh.material = material;
    group.add(mesh);
    roadView(group,mesh);
  }
  return meshes;
}

// The junction disc spans the widest arm but stops at the kerb, where a wide arm ends square.
function clipped(road: TownRoad, p: { x: number; z: number }, cx: number, cz: number, reach: number): number {
  if (road.paved(p.x + cx*reach, p.z + cz*reach)) return reach;
  let inside = 0, outside = reach;
  for (let k = 0; k < 8; k++) {
    const mid = (inside + outside) / 2;
    if (road.paved(p.x + cx*mid, p.z + cz*mid)) inside = mid; else outside = mid;
  }
  return inside;
}

export function* townPavementMeshes(road: TownRoad, support: TownDeck, access?: WalkAccess) {
  const meshes = [yield* pavementSteps(road, road.spans, road.skipEdge, { ...road, access })];
  yield;
  const fork = forkMarkings(road.forks, road.level);
  if (fork) meshes.push(fork);
  const vertices: number[] = [...road.paving?.vertices ?? []], indices: number[] = [...road.paving?.indices ?? []], colors: number[] = [];
  for (let k = 0; k < vertices.length; k += 3) asphalt.toArray(colors, k);
  for (const { p, radius } of road.caps.values()) {
    const base = vertices.length / 3;
    vertices.push(p.x, road.level(p.x,p.z,p.y), p.z);
    asphalt.toArray(colors, colors.length);
    const rings = Math.ceil(radius / 1.25);
    for (let ring = 1; ring <= rings; ring++) {
      const start = vertices.length / 3;
      for (let i = 0; i < 32; i++) {
        const angle = Math.PI * i / 16;
        const reach = clipped(road, p, Math.cos(angle), Math.sin(angle), radius * ring/rings);
        const x = p.x + reach * Math.cos(angle);
        const z = p.z + reach * Math.sin(angle);
        vertices.push(x,road.level(x,z,p.y),z);
        asphalt.toArray(colors, colors.length);
        const a = start+i, b = start+(i+1)%32;
        if (ring === 1) indices.push(base,b,a);
        else indices.push(a-32,b,a,a-32,b-32,b);
      }
    }
  }
  if (indices.length) {
    const open = surface(vertices, indices, colors);
    if (road.paving) (open.geometry.getAttribute('normal').array as Float32Array).set(road.paving.normals);
    meshes.push(open);
  }
  for (const mesh of meshes) yield* support.addSurface(mesh.geometry, asphalt);
  return meshes;
}
