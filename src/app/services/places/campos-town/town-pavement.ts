import { townAsphalt } from './town-asphalt';
import type { TownAccess } from './town-access';
import { roadView } from '../real-road/road-view';
import { forkMarkings } from './town-fork';
import * as THREE from 'three';
import { pavement, pavementTones, surface } from '../real-road/road-mesh';
import type { TownDeck } from './town-deck';
import type { RoadSection } from '../real-road/real-road';
import type { TownRoad } from './town-road';

const { asphalt } = pavementTones;

export function townPavement(group: THREE.Group, road: TownRoad, support: TownDeck, summit: RoadSection, access?: TownAccess, paving?: THREE.MeshStandardMaterial) {
  if (!road.spans.length) return;
  // A sloped approach can cover part of the paint on the adjacent return.
  function paintLift(s: RoadSection, offset: number) {
    const y = support.height(s.p.x + s.tz*offset, s.p.z - s.tx*offset, 0);
    return .025 + THREE.MathUtils.clamp(y - s.p.y, 0, .12);
  }
  const deck = pavement(road, road.spans, road.skipEdge, { ...road, paintLift, access });
  deck.material = townAsphalt(deck.material, summit, paving);
  deck.castShadow = true;
  group.add(deck);
  roadView(group, deck);
  const fork = forkMarkings(road.forks);
  if (fork) {
    fork.material = deck.material;
    roadView(group, fork);
    group.add(fork);
  }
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
  if (indices.length) group.add(surface(vertices, indices, colors, deck.material));
}
