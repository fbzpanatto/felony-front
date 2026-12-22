import type { ForestAssets } from '../../places/campos-town/forest-assets';
import type * as THREE from 'three';
import { circuitPack } from './circuit-pack';
import { circuitMesh } from './circuit-mesh';
import { circuitRoute } from './circuit-track';

function build(materials: Record<string, THREE.Material>, forest?: ForestAssets) {
  const route = circuitRoute(circuitPack());
  const { mesh, pavement } = circuitMesh(route, materials, forest);
  const { corners, step } = route.pack.track;
  function cornerAt(x: number, z: number): string {
    const at = route.track.locate(x, z);
    if (!at) return '';
    const s = (at.index + at.frac) * step;
    return corners.find(c => s >= c.from && s <= c.to)?.name ?? '';
  }
  return { route, mesh, pavement, cornerAt };
}

export type CircuitStage = ReturnType<typeof build>;
let cached: CircuitStage | undefined;

// The venue is static: build once and reuse it for every attempt.
export function circuitStage(materials: Record<string, THREE.Material>, forest?: ForestAssets): CircuitStage {
  return cached ??= build(materials, forest);
}
