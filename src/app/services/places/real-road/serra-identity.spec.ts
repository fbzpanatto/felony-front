import '../../challenges/mountain/campos-fixture';
import * as THREE from 'three';
import { camposStage, HORIZON_RING } from '../../challenges/mountain/campos-scene';
import { REACH } from '../../challenges/mountain/far-view';
import type { SerraDirection } from '../../challenges/mountain/campos-data';
import { FIELD_GRASS } from './serra-field';

const EXPECTED: Record<string, string> = {
  'down-false': '3908915d',
  'up-false': '1744287b',
  'down-true': '15392445',
  'up-true': '05c99d9d',
};

class Fnv {
  private state = 0x811c9dc5;
  bytes(view: ArrayBufferView): void {
    const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    for (let i = 0; i < bytes.length; i++) this.state = Math.imul(this.state ^ bytes[i], 0x01000193) >>> 0;
  }
  numbers(values: readonly number[]): void {
    this.bytes(new Float64Array(values));
  }
  get hex(): string {
    return this.state.toString(16).padStart(8, '0');
  }
}

function fingerprint(direction: SerraDirection, short: boolean): string {
  const materials: Record<string, THREE.Material> = {};
  for (const name of ['pilotGrass', 'pilotBark', 'pilotLeaf0', 'pilotLeaf1', 'pilotLeaf2', 'pilotLeaf3']) {
    materials[name] = new THREE.MeshStandardMaterial();
  }
  const stage = camposStage(direction, short, materials), route = stage.route, hash = new Fnv();
  for (const s of route.sections) hash.numbers([s.p.x, s.p.y, s.p.z, s.leftCut, s.rightCut, s.tx, s.tz, s.radius, s.divider, s.meters]);
  hash.numbers(route.points.flat());
  hash.numbers(route.heights);
  hash.numbers([route.course.length, ...route.course.gateWidths!]);
  const [x, z] = route.points[2];
  stage.update(x, z);
  // The horizon ring depends on the optional far pack and is covered by mountain-horizon.spec.ts.
  // The wider scenery only adds tiles around the nine that these fingerprints were taken from.
  const side = 2 * REACH + 1, inner = (k: number) => Math.abs(k - REACH) <= 1;
  const tiles = stage.mesh.children.filter(part => part.name !== HORIZON_RING);
  expect(tiles.length).toBe(side * side);
  const core = tiles.filter((_, k) => inner(Math.floor(k / side)) && inner(k % side));
  const { position, rotation } = stage.mesh;
  hash.numbers([position.x, position.y, position.z, rotation.x, rotation.y, rotation.z]);
  for (const tile of core) tile.traverse(part => {
    // The living grass came later and has its own spec.
    if (part.name === FIELD_GRASS) return;
    hash.numbers([part.position.x, part.position.y, part.position.z, part.rotation.x, part.rotation.y, part.rotation.z]);
    if (!(part instanceof THREE.Mesh)) return;
    const geometry = part.geometry as THREE.BufferGeometry;
    for (const name of Object.keys(geometry.attributes).sort()) if (name !== 'farSlope') hash.bytes(geometry.attributes[name].array);
    if (geometry.index) hash.bytes(geometry.index.array);
    if (part instanceof THREE.InstancedMesh) {
      hash.bytes(part.instanceMatrix.array);
      if (part.instanceColor) hash.bytes(part.instanceColor.array);
    }
  });
  return hash.hex;
}

describe('Serra identity', () => {
  for (const direction of ['down', 'up'] as const) for (const short of [false, true]) {
    const key = `${direction}-${short}`;
    it(`keeps the ${key} stage byte-identical`, () => {
      const actual = fingerprint(direction, short);
      expect(actual).toBe(EXPECTED[key]);
    });
  }
});
