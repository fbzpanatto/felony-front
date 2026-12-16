import { townAsphalt } from './town-asphalt';
import type { TownAccess } from './town-access';
import { roadView } from '../real-road/road-view';
import { forkMarkings } from './town-fork';
import * as THREE from 'three';
import { pavementSteps, pavementTones, surface } from '../real-road/road-mesh';
import type { TownDeck } from './town-deck';
import type { RoadSection } from '../real-road/real-road';
import type { TownRoad } from './town-road';

const { asphalt } = pavementTones;

export function* townPavement(group: THREE.Group, road: TownRoad, support: TownDeck, summit: RoadSection, access?: TownAccess, paving?: THREE.MeshStandardMaterial) {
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

export function* townPavementMeshes(road: TownRoad, support: TownDeck, access?: TownAccess) {
  const meshes = [yield* pavementSteps(road, road.spans, road.skipEdge, { ...road, access })];
  yield;
  const fork = forkMarkings(road.forks, road.level);
  if (fork) meshes.push(fork);
  const vertices: number[] = [], indices: number[] = [], colors: number[] = [];
  for (const { p, radius } of road.caps.values()) {
    const base = vertices.length / 3;
    vertices.push(p.x, road.level(p.x,p.z), p.z);
    asphalt.toArray(colors, colors.length);
    const rings = Math.ceil(radius / 1.25);
    for (let ring = 1; ring <= rings; ring++) {
      const start = vertices.length / 3;
      for (let i = 0; i < 32; i++) {
        const angle = Math.PI * i / 16;
        const x = p.x + radius * ring/rings * Math.cos(angle);
        const z = p.z + radius * ring/rings * Math.sin(angle);
        vertices.push(x,road.level(x,z),z);
        asphalt.toArray(colors, colors.length);
        const a = start+i, b = start+(i+1)%32;
        if (ring === 1) indices.push(base,b,a);
        else indices.push(a-32,b,a,a-32,b-32,b);
      }
    }
  }
  if (indices.length) meshes.push(surface(vertices, indices, colors));
  for (const mesh of meshes) yield* support.addSurface(mesh.geometry, asphalt);
  return meshes;
}
