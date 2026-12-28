import * as T from 'three';
import { hash3, mulberry32 } from '../../../models/utils';
import type { ForestPlanting } from '../campos-town/forest-planting';
import type { ReliefStage, RoadRelief } from './rally-relief';
import { groundNoise } from './rally-relief';
import type { RealRoad, RoadSection } from './real-road';
import type { RoadRect } from './road-landscape';
import { woodland } from './fafe-land';

export type FafeRoad = RealRoad & { tarmac?: (metres: number) => boolean; relief?: RoadRelief; stage?: ReliefStage & { pereira: number } };

const block = new T.BoxGeometry(), pebble = new T.IcosahedronGeometry(.5);
const granite = new T.MeshStandardMaterial({ roughness: 1 });
const stoneTones = [0x928579, 0xb6aa98], pebbleTones = [0xa58f73, 0x8b7a68, 0xc0ab8a], timber = [0x6d5238, 0x846648];
const WARNING = 74;

/** Boxes or pebbles of one tile, drawn as a single instanced mesh. */
export class StoneBatch {
  private readonly matrices: number[] = [];
  private readonly colors: number[] = [];
  private readonly transform = new T.Object3D();
  private readonly color = new T.Color();

  constructor(private readonly name: string, private readonly geometry: T.BufferGeometry = block) {}

  add(x: number, y: number, z: number, yaw: number, size: readonly [number, number, number], tone: number, tilt = 0) {
    const { transform, matrices, colors } = this;
    transform.position.set(x, y, z);
    transform.rotation.set(0, yaw, tilt);
    transform.scale.set(...size);
    transform.updateMatrix();
    transform.matrix.toArray(matrices, matrices.length);
    this.color.setHex(tone).toArray(colors, colors.length);
  }

  attach(group: T.Group) {
    if (!this.matrices.length) return;
    const mesh = new T.InstancedMesh(this.geometry, granite, this.matrices.length / 16);
    mesh.name = this.name;
    mesh.instanceMatrix.array.set(this.matrices);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(this.colors), 3);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}

/** One dry-stone length, three courses high. */
export function wallCourse(batch: StoneBatch, x: number, y: number, z: number, yaw: number, length: number, random: () => number) {
  for (let row = 0; row < 3; row++) {
    batch.add(x, y + row * .32, z, yaw, [length * 1.02, row ? .32 + random() * .05 : .64, .49 + random() * .2],
      stoneTones[random() < .5 ? 0 : 1]);
  }
}

/** Banks of gorse, heather and boulders, broken walls, fences and loose stones along the rally road. */
export function fafeRoadside(group: T.Group, road: FafeRoad, spans: readonly number[],
  floor: (x: number, z: number) => number, plants: ForestPlanting) {
  const stage = road.stage, last = road.sections.length - 1;
  if (!stage) return;
  const zones = [0, stage.vila[1], stage.pereira, ...stage.confurco, stage.jump, road.sections[last].meters];
  const boards = [stage.jump, stage.pereira, stage.confurco[0], stage.vila[0]].map(m => m - WARNING);
  const stones = new StoneBatch('Fafe · Pedras soltas', pebble), fences = new StoneBatch('Fafe · Cercas e muros da estrada');
  const at = (s: RoadSection, d: number) => ({ x: s.p.x + s.tz * d, z: s.p.z - s.tx * d });
  const free = (x: number, z: number, gap: number) => road.sample(x, z).offset > gap;

  function boundary(a: RoadSection, b: RoadSection, side: number, edge: number, random: () => number) {
    const line = groundNoise(a.meters / 85, side * 17), gap = groundNoise(a.meters / 9, side * 23);
    if (Math.abs(line) < .16 || gap > .52) return;
    const d = side * (edge + 4.1 + .5 * groundNoise(a.meters / 30, side * 5)), p = at(a, d), q = at(b, d);
    const x = (p.x + q.x) / 2, z = (p.z + q.z) / 2, dx = q.x - p.x, dz = q.z - p.z, length = Math.hypot(dx, dz);
    if (length < .4 || !free(x, z, edge + 3.2) || woodland(x, z)) return;
    const yaw = Math.atan2(-dz, dx), y = floor(x, z);
    if (line > 0) return wallCourse(fences, x, y - .16, z, yaw, length, random);
    if (Math.floor(a.meters / 2.6) !== Math.floor(b.meters / 2.6)) {
      fences.add(p.x, floor(p.x, p.z) + .45, p.z, yaw, [.13, 1.5, .13], timber[0], (random() - .5) * .12);
    }
    const start = floor(p.x, p.z), rise = floor(q.x, q.z) - start, tilt = Math.atan2(rise, length);
    for (const h of [.5, .95]) fences.add(x, start + rise / 2 + h, z, yaw, [Math.hypot(length, rise) + .05, .09, .06], timber[1], tilt);
  }

  for (const i of spans) {
    const a = road.sections[i], b = road.sections[i + 1], m = a.meters;
    if (b.meters <= m) continue;
    const before = road.sections[Math.max(0, i - 7)], after = road.sections[Math.min(last, i + 7)];
    const turn = before.tz * after.tx - before.tx * after.tz, edge = a.radius + road.vergeWidth;
    const crowd = zones.some(zone => Math.abs(m - zone) < 75);
    for (const side of [-1, 1]) {
      const random = mulberry32(hash3(i, side, 641) * 4294967296);
      const inside = turn * side > .12;
      if (!road.tarmac?.(m)) for (let n = 0; n < 3; n++) {
        const scatter = random(), d = side * (a.radius - .35 + 2.5 * scatter * scatter), size = .07 + .17 * random() ** 2;
        const { x, z } = at(a, d), tone = pebbleTones[Math.floor(random() * 3)];
        if (random() < .45 + .5 * groundNoise(m / 11, side * 3)) {
          stones.add(x, a.p.y + (road.relief?.(m, d) ?? 0) + size * .12, z, random() * 6.3, [size * 1.3, size * .8, size], tone);
        }
      }
      if (crowd || boards.some(board => Math.abs(m - board) < 9)) continue;
      boundary(a, b, side, edge, random);
      const thicket = groundNoise(m / 15, side * 11) + .35 * groundNoise(m / 4, side * 31);
      if (random() > .3 + .55 * thicket) continue;
      const members = 1 + Math.floor(random() * (thicket > .2 ? 3 : 2));
      for (let n = 0; n < members; n++) {
        const d = side * (edge + 1.3 + 5.5 * random() ** 1.4), p = at(a, d);
        const x = p.x + (random() - .5) * 1.8, z = p.z + (random() - .5) * 1.8;
        const near = road.sample(x, z).offset;
        if (near < edge + 1.1) continue;
        // Low growth on the inside keeps the exit of the bend in sight.
        const size = inside ? .28 + random() * .22 : Math.min(1.25, .36 + random() * .5 + .07 * (near - edge));
        if (random() < .2) plants.granite(x, floor(x, z), z, inside ? .9 : 1.1 + random() * 1.7, random() * 6.3);
        else plants.low(x, floor(x, z), z, size, random() * 6.3);
      }
    }
  }
  stones.attach(group);
  fences.attach(group);
}

/** Copses of pine and oak that break up the open moor, clear of the overhead view of the road. */
export function fafeCopses(road: FafeRoad, rect: RoadRect, floor: (x: number, z: number) => number, plants: ForestPlanting) {
  const { ix, iz, sizeX, sizeZ } = rect, random = mulberry32(hash3(ix, iz, 877) * 4294967296);
  for (let n = 0; n < 9; n++) {
    const cx = (ix + .06 + .88 * random()) * sizeX, cz = (iz + .06 + .88 * random()) * sizeZ;
    const pine = random() < .55, members = 3 + Math.floor(random() * 6);
    for (let k = 0; k < members; k++) {
      const angle = random() * 6.3, away = 1.5 + 8 * Math.sqrt(random()), height = (pine ? 6.5 : 4.4) + 3.6 * random();
      const x = cx + Math.cos(angle) * away, z = cz + Math.sin(angle) * away;
      if (Math.floor(x / sizeX) !== ix || Math.floor(z / sizeZ) !== iz || woodland(x, z)) continue;
      const near = road.sample(x, z);
      const clearing = road.stage && Math.abs(near.along - road.stage.jump) < 130 ? 45 : 13 + height;
      if (near.offset < clearing) continue;
      const y = floor(x, z);
      plants.treeAt(pine ? 1 : 2, x, y - .1, z, random() * 6.3, height);
      if (random() < .6) plants.low(x + 2.4 * Math.cos(angle), floor(x + 2.4 * Math.cos(angle), z + 2.4 * Math.sin(angle)), z + 2.4 * Math.sin(angle), .5 + .5 * random(), angle);
    }
  }
}
