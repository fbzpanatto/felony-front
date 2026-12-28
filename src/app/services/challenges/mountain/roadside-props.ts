import * as T from 'three';
import { sceneInk } from '../../graphics/anime-light';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { EDGE_INSET, RAIL_OFFSET, type RoadSection } from '../../places/real-road/real-road';
import { enamel, Structure, type XYZ } from '../circuit/circuit-structure';
import type { MountainRoute } from './campos-route';
import type { DriftTrack } from './mountain-tracks';

interface Spot { x: number; y: number; z: number; yaw: number }

const LAMP_SPACING = 34;
const LAMP_GAP = .75;
const steel = enamel();
steel.side = T.FrontSide;

/** A spot past the rail on one side, or nothing when another leg of the road runs there. */
function besideRail(route: MountainRoute, s: RoadSection, side: number, gap: number): Spot | undefined {
  const d = side * (s.radius + RAIL_OFFSET + gap);
  const x = s.p.x + s.tz * d, z = s.p.z - s.tx * d;
  const near = route.sample(x, z);
  if (near.offset - near.radius < RAIL_OFFSET + gap * .8) return;
  return { x, y: s.p.y, z, yaw: Math.atan2(-side * s.tz, side * s.tx) };
}

function spread(geometry: T.BufferGeometry, material: T.Material, spots: readonly Spot[], name: string) {
  const mesh = new T.InstancedMesh(geometry, material, spots.length), pose = new T.Object3D();
  spots.forEach((spot, i) => {
    pose.position.set(spot.x, spot.y, spot.z);
    pose.rotation.y = spot.yaw;
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
  });
  mesh.name = name;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Signed turn of the road over the next stretch, in radians. */
function turnAt(sections: readonly RoadSection[], i: number, reach: number) {
  const a = sections[Math.max(0, i - reach)], b = sections[Math.min(sections.length - 1, i + reach)];
  return Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz);
}

let lampGeometry: T.BufferGeometry | undefined;

// Local +Z reaches over the road from the pole.
function lampPost() {
  const post = new Structure(), green = 0x2f6b4c, shade = 0x1f4b39;
  const ring = (y: number, r: number): XYZ[] => [[r,y,r], [-r,y,r], [-r,y,-r], [r,y,-r]];
  const base = ring(-6, .12), top = ring(7.9, .07);
  for (let i = 0; i < 4; i++) post.face(base[(i+1)%4], base[i], top[i], top[(i+1)%4], i % 2 ? shade : green);
  post.box(0, .25, 0, .42, .5, .42, 0x8f948f);
  post.box(0, 8.06, 1.05, .09, .09, 2.2, green, .3);
  post.box(0, 8.22, 2.3, .24, .1, .62, 0xd8ded6);
  post.face([-.09,8.15,2.05], [.09,8.15,2.05], [.09,8.15,2.55], [-.09,8.15,2.55], 0xfff0c8);
  return post.mesh(steel, 'lamp').geometry;
}

/** The halo quads face the camera; the pools lie on the pavement. */
function glow(kind: 'halo' | 'pool') {
  return new T.ShaderMaterial({
    name: 'Rastro · Luz dos postes', transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    uniforms: { inkNight: sceneInk.inkNight },
    vertexShader: `
      ${kind === 'pool' ? 'attribute float paved;' : 'const float paved = 1.;'}
      varying vec2 spot;
      varying float shine;
      void main() {
        shine = paved;
        spot = uv * 2. - 1.;
        vec4 eye = modelViewMatrix * vec4(position,1.);
        ${kind === 'halo' ? 'eye.xy += spot * (.6 + .009 * length(eye.xyz));' : ''}
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      uniform float inkNight;
      varying vec2 spot;
      varying float shine;
      void main() {
        float fall = max(0.,1. - length(spot));
        float light = ${kind === 'halo' ? '.8 * fall * fall * fall + 1.4 * smoothstep(.8,.86,fall)' : '.34 * fall * fall * (3. - 2. * fall)'};
        gl_FragColor = vec4(vec3(1.,.62,.24) * light * inkNight * smoothstep(.2,1.,shine),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

let glows: Record<'halo' | 'pool', T.ShaderMaterial> | undefined;

function sheet(positions: number[], uvs: number[], index: number[], material: T.Material) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return new T.Mesh(geometry, material);
}

/** Pools follow the slope and the bank of the road, and end where the pavement does. */
function lampGlow(route: MountainRoute, spots: readonly Spot[]): T.Mesh[] {
  const COLS = 8, ROWS = 6, halo = { p: [] as number[], uv: [] as number[], i: [] as number[] };
  const pool = { p: [] as number[], uv: [] as number[], i: [] as number[] }, paved: number[] = [];
  const grid = (into: typeof pool, cols: number, rows: number) => {
    const first = into.p.length / 3 - (cols + 1) * (rows + 1);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = first + r * (cols + 1) + c, b = a + cols + 1;
      into.i.push(a, a + 1, b, a + 1, b + 1, b);
    }
  };
  for (const spot of spots) {
    const ox = Math.sin(spot.yaw), oz = Math.cos(spot.yaw);
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      halo.p.push(spot.x + ox * 2.3, spot.y + 8.05, spot.z + oz * 2.3);
      halo.uv.push(u, v);
    }
    grid(halo, 1, 1);
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
      const u = c / COLS, v = r / ROWS, along = 19 * (u - .5), across = 10.6 * v + RAIL_OFFSET + LAMP_GAP + EDGE_INSET;
      const x = spot.x + ox * across + oz * along, z = spot.z + oz * across - ox * along;
      const near = route.sample(x, z), flat = Math.abs(near.height - spot.y) < 2.5;
      pool.p.push(x, (flat ? near.height : spot.y) + .06, z);
      pool.uv.push(u, v);
      paved.push(flat ? 1 - T.MathUtils.smoothstep(near.offset, near.radius - .2, near.radius + 1) : 0);
    }
    grid(pool, COLS, ROWS);
  }
  glows ??= { halo: glow('halo'), pool: glow('pool') };
  const pools = sheet(pool.p, pool.uv, pool.i, glows.pool);
  pools.geometry.setAttribute('paved', new T.Float32BufferAttribute(paved, 1));
  return [sheet(halo.p, halo.uv, halo.i, glows.halo), pools];
}

/** The lit switchbacks: green poles with sodium light along the whole descent. */
function lampLine(route: MountainRoute): T.Group {
  const spots: Spot[] = [], { sections } = route;
  let next = 20;
  for (let i = 2; i < sections.length - 2; i++) {
    const s = sections[i];
    if (s.meters < next) continue;
    // Outside of the bend first, so the arm never crosses the racing line of a hairpin.
    const outside = turnAt(sections, i, 4) > 0 ? 1 : -1;
    const spot = besideRail(route, s, outside, LAMP_GAP) ?? besideRail(route, s, -outside, LAMP_GAP);
    if (!spot) continue;
    spots.push(spot);
    next = s.meters + LAMP_SPACING;
  }
  const root = new T.Group(), lights = lampGlow(route, spots);
  for (const light of lights) light.renderOrder = 6;
  root.add(spread(lampGeometry ??= lampPost(), steel, spots, 'Rastro · Postes'), ...lights);
  onChunkView(root, () => { for (const light of lights) light.visible = sceneInk.inkNight.value > .02; });
  return root;
}

let mirrorGeometry: T.BufferGeometry | undefined;

function mirrorPost() {
  const post = new Structure(), orange = 0xf0611c, rim = 0xc9450f;
  post.box(0, .5, -.1, .12, 6, .12, orange);
  const n = 12, y = 2.95;
  const at = (i: number, r: number, z: number): XYZ => [r * Math.cos(i * 2 * Math.PI / n), y + r * Math.sin(i * 2 * Math.PI / n), z];
  for (let i = 0; i < n; i++) {
    post.face(at(i,.56,.02), at(i+1,.56,.02), at(i+1,.47,.1), at(i,.47,.1), orange);
    post.face(at(i+1,.56,.02), at(i,.56,.02), at(i,.3,-.1), at(i+1,.3,-.1), rim);
    post.face(at(i,.47,.09), at(i+1,.47,.09), [0,y,.17], [0,y,.17], i < n / 2 ? 0xdcefff : 0x8fa9b8);
  }
  post.box(0, 1.95, .02, .56, .24, .04, 0xffffff);
  return post.mesh(steel, 'mirror').geometry;
}

/** Orange convex mirrors on the outside of the tight bends. */
function bendMirrors(route: MountainRoute): T.Object3D | undefined {
  const spots: Spot[] = [], { sections } = route;
  let next = 0;
  for (let i = 6; i < sections.length - 6; i++) {
    const s = sections[i], turn = turnAt(sections, i, 6);
    if (s.meters < next || Math.abs(turn) < .85) continue;
    if (Math.abs(turnAt(sections, i + 1, 6)) > Math.abs(turn)) continue;
    const spot = besideRail(route, s, turn > 0 ? 1 : -1, .6);
    if (!spot) continue;
    spots.push(spot);
    next = s.meters + 60;
  }
  return spots.length ? spread(mirrorGeometry ??= mirrorPost(), steel, spots, 'Haruna · Espelhos') : undefined;
}

export function roadsideProps(track: DriftTrack, route: MountainRoute): T.Object3D | undefined {
  if (track === 'haruna') return bendMirrors(route);
  if (track === 'rastro') return lampLine(route);
  return undefined;
}
