import * as T from 'three';
import { hash3, mulberry32 } from '../../../models/utils';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { fieldMap } from '../../graphics/land-cover';
import { FADE, FAR_BLADES, FIELD_RANGE, fieldEye, fieldShare, THIN_TO } from './field-share';
import { RAIL_OFFSET } from './real-road';
import { bladeInk } from './serra-blades';
import type { SlopeSite } from './serra-clumps';
import { paintBlades } from './serra-tussocks';

const { smoothstep, lerp } = T.MathUtils;

const CELL = 4;
const BLOCK = 32;
/** Tufts tried along each side of a cell. */
const TRIES = 8;
const SETBACK = RAIL_OFFSET + 1;
const REACH = 60;
/** The ground paint turns to bare earth from here up, and the hillside tufts take over. */
const SLOPE = [.2, .42] as const;

type Paint = [number, number, number];

function fields() {
  const { data, width } = fieldMap().image as unknown as { data: Uint8Array; width: number };
  return (u: number, v: number, out: Paint): Paint => {
    const x = (u - Math.floor(u)) * width, y = (v - Math.floor(v)) * width;
    const i = Math.floor(x) % width, j = Math.floor(y) % width, right = (i + 1) % width, below = ((j + 1) % width) * width;
    const a = (j * width + i) * 4, b = (j * width + right) * 4, c = (below + i) * 4, d = (below + right) * 4;
    for (let k = 0; k < 3; k++) {
      out[k] = lerp(lerp(data[a + k] / 255, data[b + k] / 255, x - i), lerp(data[c + k] / 255, data[d + k] / 255, x - i), y - j);
    }
    return out;
  };
}

const broad: Paint = [0, 0, 0], patch: Paint = [0, 0, 0], fine: Paint = [0, 0, 0];
const blend = (a: Paint, b: Paint, t: number): Paint => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** The paint `serraMeadow` gives the ground here, so each tuft grows out of its own patch of colour. */
export function meadowPaint(read: ReturnType<typeof fields>, x: number, y: number, z: number, steepness: number) {
  const [r, g, b] = read(x * .0076, z * .0076, broad), [tr, tg, tb] = read(-z * .043, x * .043, patch);
  const hx = x + .3 * z, hz = z - .42 * x;
  const u = .055 * hx + .023 * y + .006 * tr, v = .043 * hz - .012 * hx + .006 * tg;
  const [sr, sg, sb] = read(u, v, fine), wild = sg - .5 + .49 * (sb - .5);
  const tone = .54 * r + .25 * tr + .21 * sr + .085 * wild + .081 * (g - .5);
  const dry = smoothstep(g * .67 + tb * .33, .36, .77);
  const low = blend([.013, .091, .064], [.075, .168, .033], smoothstep(tone, .344, .402));
  const high = blend([.14, .281, .04], [.28, .425, .072], dry);
  const flat = blend(low, high, smoothstep(tone + .041 * dry, .481, .536));
  const wash = smoothstep(.89 * r + .11 * g, .19, .68) + .49 * (sr - .5) + .085 * wild + .14 * (tr - .5);
  let bank = blend([.019, .074, .05], [.068, .164, .063], smoothstep(wash, .03, .44));
  bank = blend(bank, [.113, .258, .061], smoothstep(wash, .32, .64));
  bank = blend(bank, [.207, .395, .088], smoothstep(wash, .61, .92));
  const grade = 1 - 1 / Math.sqrt(1 + steepness), gain = .81 + .33 * sr + .11 * wild;
  const paint = blend([flat[0] * gain, flat[1] * gain, flat[2] * gain], bank, .92 * smoothstep(grade, .005, .026));
  const litter = smoothstep(.46 * b + .3 * sg + .24 * tr + .09 * wild, .47, .58);
  return { paint, litter, tall: smoothstep(.55 * tg + .45 * g, .34, .66) };
}

export interface FieldBlock { x: number; z: number; bounds: T.Sphere; roots: Float32Array; looks: Uint8Array; soils: Uint8Array }

/** Grass of the flat ground beside a road, in blocks whose tufts run from the last to fade to the first. */
export function* fieldBlocks({ road, rect, floor, allowed, origin }: SlopeSite): Generator<void, FieldBlock[]> {
  const blocks: FieldBlock[] = [], read = fields();
  const ox = origin?.x ?? 0, oy = origin?.y ?? 0, oz = origin?.z ?? 0;
  const minX = rect.ix * rect.sizeX, minZ = rect.iz * rect.sizeZ;
  const endX = minX + rect.sizeX, endZ = minZ + rect.sizeZ;
  const bounds = new T.Box3(), point = new T.Vector3();
  const room = (BLOCK / CELL * TRIES) ** 2, ranks = new Float64Array(room);
  const roots = new Float32Array(room * 4), looks = new Uint8Array(room * 4), soils = new Uint8Array(room * 4);
  let work = 0;
  for (let j = minZ; j < endZ; j += BLOCK) for (let i = minX; i < endX; i += BLOCK) {
    let count = 0;
    bounds.makeEmpty();
    for (let z = j; z < Math.min(j + BLOCK, endZ); z += CELL) for (let x = i; x < Math.min(i + BLOCK, endX); x += CELL) {
      if (++work % 24 === 0) yield;
      const cx = x + CELL / 2, cz = z + CELL / 2;
      const site = road.sample(cx, cz), gap = site.offset - site.radius;
      if (site.structure !== 'road' || !(gap <= REACH) || gap < SETBACK - 2.9 || site.cut > .72 && gap < 17) continue;
      const dx = (floor(x + CELL, cz) - floor(x, cz)) / CELL, dz = (floor(cx, z + CELL) - floor(cx, z)) / CELL;
      const steepness = dx * dx + dz * dz;
      const most = FADE * fieldShare(Math.max(0, gap - 3)) * (1 - smoothstep(steepness, ...SLOPE));
      if (!(most > .02)) continue;
      if (allowed && ![[cx, cz], [x, z], [x + CELL, z], [x, z + CELL], [x + CELL, z + CELL]].every(([a, b]) => allowed(a, b, gap))) continue;
      const random = mulberry32(hash3(x - ox, z - oz, 9173) * 4294967296);
      for (let n = 0; n < TRIES * TRIES; n++) {
        const rank = random(), warmth = random(), turn = random(), grown = random();
        const rx = x + (n % TRIES + random()) * CELL / TRIES, rz = z + (Math.floor(n / TRIES) + random()) * CELL / TRIES;
        if (rank >= most) continue;
        if (gap < SETBACK + 4) {
          const near = road.sample(rx, rz);
          if (near.structure !== 'road' || near.offset - near.radius < SETBACK) continue;
        }
        const y = floor(rx, rz);
        if (!Number.isFinite(y)) continue;
        const { paint, litter, tall } = meadowPaint(read, rx - ox, y - oy, rz - oz, steepness);
        const size = (.17 + .15 * grown) * (1 + 1.1 * tall * (.45 + .55 * warmth));
        const at = 4 * count;
        ranks[count++] = rank;
        roots[at] = rx - i; roots[at + 1] = y - .02; roots[at + 2] = rz - j; roots[at + 3] = size;
        looks[at] = Math.round(255 * turn); looks[at + 1] = Math.round(255 * warmth);
        looks[at + 2] = Math.round(255 * rank); looks[at + 3] = Math.round(255 * litter);
        for (let k = 0; k < 3; k++) soils[at + k] = Math.round(255 * Math.sqrt(Math.min(1, paint[k])));
        bounds.expandByPoint(point.set(rx, y, rz));
      }
    }
    if (!count) continue;
    const order = Array.from({ length: count }, (_, k) => k).sort((a, b) => ranks[a] - ranks[b]);
    const block: FieldBlock = {
      x: i, z: j, bounds: bounds.expandByScalar(1).getBoundingSphere(new T.Sphere()),
      roots: new Float32Array(count * 4), looks: new Uint8Array(count * 4), soils: new Uint8Array(count * 4),
    };
    order.forEach((from, to) => {
      for (let k = 0; k < 4; k++) {
        block.roots[to * 4 + k] = roots[from * 4 + k];
        block.looks[to * 4 + k] = looks[from * 4 + k];
        block.soils[to * 4 + k] = soils[from * 4 + k];
      }
    });
    blocks.push(block);
    yield;
  }
  return blocks;
}

const blades = paintBlades(new T.BufferGeometry(), 'field');
const perBlade = 9;
export const FIELD_GRASS = 'Serra · Campo vivo';
const eye = new T.Vector3(), sphere = new T.Sphere();

export function* mountFieldGrass(tile: T.Group, root: T.Group, site: SlopeSite): Generator<void, void> {
  const blocks = yield* fieldBlocks(site);
  if (!blocks.length) return;
  const meshes = blocks.map(({ x, z, roots, looks, soils }) => {
    const geometry = new T.InstancedBufferGeometry();
    geometry.index = blades.index;
    for (const name of ['position', 'pigment', 'edge']) geometry.setAttribute(name, blades.getAttribute(name));
    geometry.setAttribute('seat', new T.InstancedBufferAttribute(roots, 4));
    geometry.setAttribute('look', new T.InstancedBufferAttribute(looks, 4, true));
    geometry.setAttribute('soil', new T.InstancedBufferAttribute(soils, 4, true));
    const mesh = new T.Mesh(geometry, bladeInk('field'));
    mesh.name = FIELD_GRASS;
    mesh.position.set(x, 0, z);
    mesh.receiveShadow = true;
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;
    mesh.visible = false;
    tile.add(mesh);
    return mesh;
  });
  onChunkView(root, (camera, frustum, offset, focus, _, __, view) => {
    eye.setFromMatrixPosition(camera.matrixWorld);
    const above = !(camera instanceof T.PerspectiveCamera);
    if (above && focus) eye.copy(focus).add(offset);
    fieldEye.value.copy(eye);
    blocks.forEach(({ bounds, roots }, k) => {
      const mesh = meshes[k];
      mesh.visible = false;
      if (!view.anime) return;
      sphere.copy(bounds).translate(offset);
      const near = Math.max(0, sphere.distanceToPoint(eye));
      if (near >= FIELD_RANGE || !T.Frustum.prototype.intersectsSphere.call(frustum, sphere)) return;
      // From above a tuft is a few pixels wide, so half of them with fewer blades already cover the ground.
      const count = Math.ceil(roots.length / 4 * Math.min(above ? .5 : 1, FADE * fieldShare(near)));
      mesh.geometry.instanceCount = count;
      mesh.geometry.setDrawRange(0, near < THIN_TO && !above ? Infinity : FAR_BLADES * perBlade);
      mesh.visible = count > 0;
    });
  });
}
