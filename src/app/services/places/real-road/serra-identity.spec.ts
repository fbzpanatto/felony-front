import '../../challenges/mountain/campos-fixture';
import * as THREE from 'three';
import { camposStage } from '../../challenges/mountain/campos-scene';
import type { SerraDirection } from '../../challenges/mountain/campos-data';

const EXPECTED: Record<string, string> = {
  'down-false': 'fafd140d',
  'up-false': '399c6fd3',
  'down-true': 'b3a2eec2',
  'up-true': 'd6646e87',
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
  stage.mesh.traverse(part => {
    hash.numbers([part.position.x, part.position.y, part.position.z, part.rotation.x, part.rotation.y, part.rotation.z]);
    if (!(part instanceof THREE.Mesh)) return;
    const geometry = part.geometry as THREE.BufferGeometry;
    for (const name of Object.keys(geometry.attributes).sort()) hash.bytes(geometry.attributes[name].array);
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
