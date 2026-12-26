import { pacer } from '../../city/street-pacer';
import * as THREE from 'three';
import { RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import type { TownPack } from '../campos-town/town-pack';
import type { TownRoad } from '../campos-town/town-road';
import { inLanes } from './tunnel-cuttings';

const FASCIA_M = 1.4;
const PIER_SPACING_M = 28;
const PIER_HALF_M = .7;
const PIER_MIN_M = 3;

let concrete: THREE.MeshStandardMaterial | undefined;

function quad(out: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
  out.push(a.x,a.y,a.z, b.x,b.y,b.z, c.x,c.y,c.z, a.x,a.y,a.z, c.x,c.y,c.z, d.x,d.y,d.z);
}

function edge(s: RoadSection, road: TownRoad, side: -1 | 1, drop: number) {
  const reach = side * (s.radius + RAIL_OFFSET + road.walkWidth(s, side));
  return new THREE.Vector3(s.p.x + s.tz * reach, s.p.y + .2 - drop, s.p.z - s.tx * reach);
}

/** Fascia under both deck edges and piers down to the terrain, so a viaduct reads as a structure from the street.
 *  A pier never stands in the lanes of a road passing below. */
export function* deckStructure(road: TownRoad, floor: (x: number, z: number) => number, below: readonly TownPack[] = []): Generator<void, THREE.Mesh | null, void> {
  const pause = pacer();
  const out: number[] = [];
  let run = 0;
  for (const k of road.spans) {
    if (pause()) yield;
    const a = road.sections[k], b = road.sections[k+1];
    for (const side of [-1, 1] as const) {
      // An edge inside another deck's pavement would hang its fascia through that deck's lanes.
      if (road.skipEdge(a, side)) continue;
      const [ta, tb, la, lb] = [edge(a,road,side,0), edge(b,road,side,0), edge(a,road,side,FASCIA_M), edge(b,road,side,FASCIA_M)];
      if (side > 0) quad(out, ta, la, lb, tb);
      else quad(out, ta, tb, lb, la);
    }
    if (!road.skipEdge(a, 1)) continue;
    const length = Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z);
    for (let at = PIER_SPACING_M - run; at < length; at += PIER_SPACING_M) {
      const t = at / length, x = a.p.x + (b.p.x - a.p.x) * t, z = a.p.z + (b.p.z - a.p.z) * t;
      const top = a.p.y + (b.p.y - a.p.y) * t - FASCIA_M, base = floor(x, z) - .5;
      if (top - base < PIER_MIN_M || inLanes(below, x, z, base, top)) continue;
      const c = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v]) => [x + u * PIER_HALF_M, z + v * PIER_HALF_M]);
      for (let i = 0; i < 4; i++) {
        const [px, pz] = c[i], [qx, qz] = c[(i+1) % 4];
        quad(out, new THREE.Vector3(px,top,pz), new THREE.Vector3(px,base,pz), new THREE.Vector3(qx,base,qz), new THREE.Vector3(qx,top,qz));
      }
    }
    run = (run + length) % PIER_SPACING_M;
  }
  return out.length ? concreteMesh(out) : null;
}

function concreteMesh(out: number[]): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geometry.computeVertexNormals();
  concrete ??= new THREE.MeshStandardMaterial({ color: 0x8f8b84, roughness: .92, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, concrete);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
