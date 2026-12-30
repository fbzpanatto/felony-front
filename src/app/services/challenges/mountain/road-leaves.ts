import * as T from 'three';
import { hash2 } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import { foliageShadow, foliageVertex, vegetationShadow, vegetationUniforms } from '../../graphics/vegetation-light';
import { RAIL_OFFSET, type RealRoad } from '../../places/real-road/real-road';
import { ROAD_DEPTH } from '../../graphics/road-depth';
import { leafHeap } from '../../places/real-road/leaf-litter';
import type { LeafSpots } from '../../places/real-road/leaf-spots';
import { blades, heading, leafFragment, leafVertex, type Shed } from './leaf-blades';

const { smoothstep, lerp, clamp } = T.MathUtils;

/** Metres of road that carry leaves at once, and how many of them lie behind the car. */
const SPAN = 180;
const BEHIND = 35;
/** The leaves are stored in metres from an anchor that jumps along with the car, so only the moving ones are sent again. */
const ANCHOR_REACH = 200;
const LIFT = .035;
const DRAG = 6;

const enum State { Rest, Fly, Settle }

export interface Leaf {
  slot: number;
  state: State;
  hidden: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number; pitch: number; roll: number;
  ground: number;
  /** How firmly it lies, and how well it flies. Both run from 0 to 1. */
  cling: number; loft: number;
  /** Under the body, so left out of the drawing. */
  covered: boolean;
}

/** The air a moving car drags along: as wide as the car lies across its travel, so a slide sweeps far more road. */
interface Wake {
  x: number; y: number; z: number;
  speed: number;
  ux: number; uz: number;
  halfLength: number; halfWidth: number;
  slide: number;
}

const vertexShader = `
  attribute vec4 at;
  attribute vec4 pose;
  uniform float size, first;
  uniform vec3 car;
  ${foliageVertex}
  ${leafVertex}
  void main() {
    vec3 c = cos(pose.xyz), s = sin(pose.xyz);
    mat3 tumble = mat3(c.x, 0., -s.x, 0., 1., 0., s.x, 0., c.x)
      * mat3(1., 0., 0., 0., c.y, s.y, 0., -s.y, c.y)
      * mat3(c.z, s.z, 0., -s.z, c.z, 0., 0., 0., 1.);
    float near = smoothstep(.5, 1.7, -(modelViewMatrix * vec4(at.xyz, 1.)).z);
    // Far leaves grow slowly out of the litter painted on the shoulder.
    float margin = pose.w - first;
    near *= clamp(margin / 9., 0., 1.) * smoothstep(0., 60., ${SPAN}. - margin);
    vec4 mvPosition = modelViewMatrix * vec4(at.xyz + tumble * position * size * at.w * near, 1.);
    dress(at.xyz - car, tumble * normal);
    ${foliageShadow}
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = `
  ${vegetationShadow}
  ${leafFragment}
  void main() {
    gl_FragColor = vec4(leafPaint(vegetationSun()), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function wakeOf(car: Vehicle, wake: Wake): void {
  const { len, wid } = car.spec, speed = car.vel.length();
  wake.x = car.pos.x;
  wake.y = car.roadY;
  wake.z = car.pos.y;
  wake.speed = speed;
  if (speed < 1) return;
  wake.ux = car.vel.x / speed;
  wake.uz = car.vel.y / speed;
  const along = Math.abs(wake.ux * heading.value.x + wake.uz * heading.value.y);
  wake.slide = Math.sqrt(Math.max(0, 1 - along * along));
  wake.halfLength = .5 * (len * along + wid * wake.slide);
  wake.halfWidth = .5 * (wid * along + len * wake.slide);
}

/** Fallen leaves heaped along the rails, with a few strays on the asphalt, that a passing car lifts, drags along and drops somewhere else. */
export function roadLeaves(shed: Shed, road: RealRoad) {
  const { fallen: count, size } = shed, { sections } = road;
  const geometry = blades(count, shed);
  const at = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(T.DynamicDrawUsage);
  const pose = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('at', at);
  geometry.setAttribute('pose', pose);
  const place = new T.Vector3(), first = { value: 0 };
  const root = new T.Mesh(geometry, new T.ShaderMaterial({
    name: 'Serra · Folhas na pista', vertexShader, fragmentShader, lights: true,
    uniforms: { ...vegetationUniforms(), heading, first, car: { value: place }, size: { value: size } },
    transparent: true, depthWrite: false, side: T.DoubleSide, ...ROAD_DEPTH,
  }));
  root.name = 'Folhas na pista';
  root.frustumCulled = false;
  root.receiveShadow = true;
  root.renderOrder = 1;

  const leaves = Array.from({ length: count }, (_, i): Leaf => ({
    slot: NaN, state: State.Rest, hidden: true, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, ground: 0,
    cling: hash2(i, 71), loft: hash2(i, 139), covered: false,
  }));
  const places = at.array, turns = pose.array;
  const wake: Wake = { x: 0, y: 0, z: 0, speed: 0, ux: 0, uz: 1, halfLength: 0, halfWidth: 0, slide: 0 };
  let driver: Vehicle | undefined, spots: LeafSpots | undefined, along = 0, time = 0, frame = 0;

  function groundAt(x: number, z: number): number {
    const near = road.surfaceSample(x, z);
    return near.offset <= near.radius + RAIL_OFFSET ? near.height : road.terrainHeight(x, z, near);
  }

  /** Each stretch always gets the same leaves. Traffic sweeps the lanes, so nearly all of them lie in heaps by the rails. */
  function scatter(leaf: Leaf, i: number, slot: number): void {
    const dice = (n: number) => hash2(i * 11 + n, slot * 17 + n);
    const side = dice(1) < .5 ? -1 : 1;
    const even = (i / count + slot) * SPAN;
    const kind = dice(2), far = dice(3), heaped = kind < .92;
    let s = even;
    if (heaped) for (let n = 7; n < 13; n += 2) {
      s = even + (spots ? 44 : 16) * (dice(n) - .5);
      if (leafHeap(side, s) * (spots?.at(side, s) ?? 1) > dice(n + 1)) break;
    }
    const spot = spots?.at(side, s) ?? 1, rich = spots ? smoothstep(spot, .55, .95) : 0;
    leaf.slot = slot;
    leaf.state = State.Rest;
    leaf.hidden = s < sections[0].meters || s > sections[sections.length - 1].meters || dice(14) > spot;
    if (leaf.hidden) return;
    let low = 0, high = sections.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (sections[middle].meters > s) high = middle;
      else low = middle;
    }
    const a = sections[low], b = sections[high], t = (s - a.meters) / (b.meters - a.meters);
    const radius = lerp(a.radius, b.radius, t), heap = leafHeap(side, s) * spot, spread = far ** 1.8;
    const reach = side * (heaped ? radius + RAIL_OFFSET - .06 - (.4 + 1.1 * heap + 1.3 * rich * dice(15)) * spread : kind < .95 ? .5 * far : radius * far);
    leaf.x = lerp(a.p.x, b.p.x, t) + a.tz * reach;
    leaf.z = lerp(a.p.z, b.p.z, t) - a.tx * reach;
    leaf.ground = groundAt(leaf.x, leaf.z);
    leaf.y = leaf.ground + LIFT + (heaped ? .07 * heap * (1 - spread) * dice(13) : 0);
    leaf.vx = leaf.vy = leaf.vz = 0;
    leaf.yaw = 6.283 * dice(4);
    leaf.pitch = .3 * (dice(5) - .5);
    leaf.roll = .3 * (dice(6) - .5);
  }

  function blow(leaf: Leaf, i: number, dt: number): void {
    const dx = leaf.x - wake.x, dz = leaf.z - wake.z, gap = dx * dx + dz * dz;
    if (leaf.state === State.Rest && gap > 64) return;
    let gale = 0, spread = 0;
    if (wake.speed > 1 && gap < 900 && Math.abs(leaf.y - wake.y) < 3.5) {
      const ahead = dx * wake.ux + dz * wake.uz, across = dx * wake.uz - dz * wake.ux;
      const behind = Math.max(0, -ahead - wake.halfLength);
      const width = wake.halfWidth + .5 + (.16 + .3 * wake.slide) * behind;
      spread = clamp(across / width, -1, 1);
      gale = wake.speed * (1 - smoothstep(ahead, wake.halfLength - .4, wake.halfLength + .9))
        * Math.exp(-behind / (2.5 + .2 * wake.speed)) * (1 - smoothstep(Math.abs(across) / width, .55, 1.3));
    }
    if (leaf.state !== State.Fly) {
      if (gale > 1.2 + 6 * leaf.cling ** 3) leaf.state = State.Fly;
      else if (leaf.state === State.Rest) return;
    }
    const blend = 1 - Math.exp(-DRAG * dt);
    if (leaf.state === State.Settle) {
      const pitch = Math.round(leaf.pitch / Math.PI) * Math.PI - leaf.pitch, roll = Math.round(leaf.roll / Math.PI) * Math.PI - leaf.roll;
      leaf.pitch += 2 * blend * pitch;
      leaf.roll += 2 * blend * roll;
      if (Math.abs(pitch) + Math.abs(roll) < .12) leaf.state = State.Rest;
      return;
    }
    const sweep = 1 + .9 * wake.slide, eddy = .13 * gale + .5;
    const out = .2 * spread * gale * sweep;
    const rise = gale * (.13 + .24 * leaf.loft) * sweep * (1 - smoothstep(leaf.y - leaf.ground, 1.2, 3.6));
    leaf.vx += blend * (.42 * gale * wake.ux + out * wake.uz + eddy * Math.sin(time * 7.3 + i) - leaf.vx);
    leaf.vz += blend * (.42 * gale * wake.uz - out * wake.ux + eddy * Math.cos(time * 6.1 + i * 1.7) - leaf.vz);
    leaf.vy += blend * (rise - 1.1 - .8 * leaf.loft - leaf.vy);
    leaf.x += leaf.vx * dt;
    leaf.y += leaf.vy * dt;
    leaf.z += leaf.vz * dt;
    const spin = dt * (1.5 + .7 * Math.sqrt(leaf.vx ** 2 + leaf.vy ** 2 + leaf.vz ** 2));
    leaf.yaw += spin * (leaf.loft - .5);
    leaf.pitch += spin * (.5 + leaf.cling);
    leaf.roll += spin * (.3 + leaf.loft);
    // Reading the road is the dearest step here: high leaves take turns, a landing one always looks.
    if ((i + frame) % 5 === 0 || leaf.y <= leaf.ground + LIFT) leaf.ground = groundAt(leaf.x, leaf.z);
    if (leaf.y > leaf.ground + LIFT) return;
    leaf.y = leaf.ground + LIFT;
    if (gale < 1) leaf.state = State.Settle;
  }

  /** A leaf under the floor would show inside the cabin. */
  function insideCar(leaf: Leaf, car: Vehicle): boolean {
    const dx = leaf.x - wake.x, dz = leaf.z - wake.z, { x: fx, y: fz } = heading.value;
    return leaf.y - wake.y < car.spec.hgt && Math.abs(dx * fx + dz * fz) < car.halfLen && Math.abs(dx * fz - dz * fx) < .5 * car.spec.wid;
  }

  function advance(dt: number, car: Vehicle, laid?: LeafSpots): void {
    time += dt;
    frame++;
    if (car !== driver || laid !== spots) {
      driver = car;
      spots = laid;
      for (const leaf of leaves) leaf.slot = NaN;
    }
    const near = road.surfaceSample(car.pos.x, car.pos.y);
    if (Number.isFinite(near.offset)) along = near.along;
    wakeOf(car, wake);
    first.value = along - BEHIND;
    place.set(wake.x, wake.y, wake.z).sub(root.position);
    const moved = place.lengthSq() > ANCHOR_REACH ** 2;
    if (moved) {
      root.position.set(wake.x, wake.y, wake.z);
      place.setScalar(0);
    }
    let from = count, to = -1;
    for (let i = 0; i < count; i++) {
      const leaf = leaves[i], slot = Math.ceil(first.value / SPAN - i / count), fresh = slot !== leaf.slot;
      if (fresh) scatter(leaf, i, slot);
      if (!fresh && !moved && leaf.state === State.Rest && !leaf.covered
        && (leaf.hidden || (leaf.x - wake.x) ** 2 + (leaf.z - wake.z) ** 2 > 64)) continue;
      if (!leaf.hidden && dt > 0) blow(leaf, i, dt);
      leaf.covered = !leaf.hidden && insideCar(leaf, car);
      const k = i * 4;
      places[k] = leaf.x - root.position.x;
      places[k + 1] = leaf.y - root.position.y;
      places[k + 2] = leaf.z - root.position.z;
      places[k + 3] = leaf.hidden || leaf.covered ? 0 : .75 + .5 * leaf.loft;
      turns[k] = leaf.yaw;
      turns[k + 1] = leaf.pitch;
      turns[k + 2] = leaf.roll;
      turns[k + 3] = (i / count + slot) * SPAN;
      from = Math.min(from, i);
      to = i;
    }
    if (to < 0) return;
    for (const attribute of [at, pose]) {
      attribute.addUpdateRange(from * 4, (to - from + 1) * 4);
      attribute.needsUpdate = true;
    }
  }
  return { root, advance, along: () => along, leaves: leaves as readonly Readonly<Leaf>[] };
}
