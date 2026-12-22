import { footbridge, overheadClearance } from './circuit-bridge';
import type { ForestAssets } from '../../places/campos-town/forest-assets';
import { circuitCity } from './circuit-city';
import { circuitTrees } from './circuit-trees';
import { grandstands } from './circuit-stands';
import { paddock } from './circuit-paddock';
import { eventMaterials } from './circuit-event';
import * as THREE from 'three';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { bindSceneInk } from '../../graphics/anime-light';
import { RoadSurfaceIndex } from '../../places/real-road/road-surface-index';
import { raceAsphalt } from './circuit-asphalt';
import { circuitGround, type CircuitGround } from './circuit-ground';
import { kerbProfile, STRIPE_LENGTH } from './circuit-kerbs';
import { CircuitStrip } from './circuit-strip';
import type { CircuitRoute, Strip } from './circuit-track';
import { circuitWalls } from './circuit-walls';

const LIFT = .012;
const CROSS = 6;

function rubberLine(strip: Strip, i: number): number {
  const n = strip.segments;
  const bend = (reach: number) => {
    const a = (i + n - reach) % n, b = (i + reach) % n;
    return Math.atan2(strip.nz[a] * strip.nx[b] - strip.nx[a] * strip.nz[b],
      strip.nx[a] * strip.nx[b] + strip.nz[a] * strip.nz[b]);
  };
  return Math.tanh(1.8 * bend(11) - .48 * bend(33)) * .24 * (strip.left[i] + strip.right[i]);
}

function deck(route: CircuitRoute, strip: Strip, ground: CircuitGround) {
  const { length, start } = route.pack.track;
  const pit = strip === route.pit;
  const sheet = new CircuitStrip(), race: number[] = [];
  let station = 0;
  for (let k = 0; k <= strip.segments; k++) {
    const i = k % strip.x.length, half = (strip.left[i] + strip.right[i]) / 2;
    if (!pit) station = length * k / strip.segments;
    else if (i) station += Math.hypot(strip.x[i] - strip.x[i - 1], strip.z[i] - strip.z[i - 1]);
    const path = pit ? 0 : rubberLine(strip, i);
    const border = pit ? 1 : 0;
    for (let j = -border; j <= CROSS + border; j++) {
      const col = THREE.MathUtils.clamp(j, 0, CROSS);
      const lateral = strip.left[i] - 2 * half * col / CROSS;
      const [x, z] = strip.point(i, lateral);
      let y = strip.height(i, lateral) + LIFT;
      if (pit) {
        const main = route.track.locate(x, z);
        if (main && main.outside < 2.5) {
          y = THREE.MathUtils.lerp(main.height - .024, y, THREE.MathUtils.smoothstep(main.outside, 0, 2.5));
        }
        if (j !== col) y = Math.min(y, ground.height(x, z)) - .09;
      }
      sheet.point(x, y, z, 0xffffff);
      race.push(half * (1 - 2 * j / CROSS), station, half, path);
    }
  }
  sheet.end(CROSS + (pit ? 3 : 1));
  const mesh = sheet.mesh(raceAsphalt(length, start, pit), pit ? 'Pit lane' : 'Interlagos');
  mesh.geometry.setAttribute('race', new THREE.Float32BufferAttribute(race, 4));
  return mesh;
}

function kerbMaterial() {
  const material = new THREE.MeshStandardMaterial({ roughness: .72, vertexColors: true });
  material.onBeforeCompile = shader => {
    bindSceneInk(shader);
    shader.vertexShader = 'varying vec2 vKerb;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vKerb = uv;');
    shader.fragmentShader = 'varying vec2 vKerb;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float stripe = mod(vKerb.x, 2.);
        float aa = clamp(fwidth(vKerb.x)*.55, .005, .48);
        float gold = 1.-smoothstep(.5-aa,.5+aa,abs(stripe-.5));
        float rib = 1.-smoothstep(.0,.045+aa,abs(fract(vKerb.x+.5)-.5));
        vec3 base = mix(vec3(.008,.405,.146),vec3(1.,.71,.018),gold);
        diffuseColor.rgb *= base * (1. - rib * .23 * (1.-aa)) + .072 * smoothstep(.76,.81,vKerb.y);
      `);
  };
  return material;
}

function edges(route: CircuitRoute, ground: CircuitGround) {
  const { track, kerbs } = route;
  const kerb = new CircuitStrip(), apron = new CircuitStrip();
  const n = track.segments;
  for (const side of ['left', 'right'] as const) {
    const sign = side === 'left' ? 1 : -1;
    const edge = track[side];
    const { width, lift, distance, apronWidth } = kerbs[side];
    apron.begin();
    for (let k = 0; k <= n; k++) {
      const i = k % n, j = (k + n - 1) % n;
      const y = track.height(i, sign * edge[i]);
      for (const f of [0, .8, 1]) {
        const [x, z] = track.point(i, sign * (edge[i] + apronWidth[i] * f));
        const outer = f === 1;
        const h = outer ? Math.min(y, ground.height(x, z)) - .075 : y + LIFT - .006;
        apron.point(x, h, z, outer ? 0x225d54 : 0x17a587);
      }
      if (!width[i]) continue;
      if (!width[j] || !k) kerb.begin();
      for (const [f, h] of kerbProfile) {
        const [x, z] = track.point(i, sign * (edge[i] + f * width[i]));
        kerb.point(x, y + LIFT + h * lift[i], z, f === 1 ? 0x9ca5ae : 0xffffff, distance[k] / STRIPE_LENGTH, f);
      }
      if (!width[track.next(i)] || k === n) kerb.end(kerbProfile.length, sign > 0);
    }
    apron.end(3, sign > 0);
  }
  const curb = kerb.mesh(kerbMaterial(), 'Striped kerbs');
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .93 });
  paint.onBeforeCompile = shader => bindSceneInk(shader);
  return { apron: apron.mesh(paint, 'Painted apron'), curb };
}

function surfaceIndex(mesh: THREE.Mesh) {
  const g = mesh.geometry;
  const surface = new RoadSurfaceIndex(g.getAttribute('position'), g.index!);
  for (const _ of surface.build(() => true)) { /* Build once with the cached stage. */ }
  return surface;
}

export function circuitPavement(route: CircuitRoute, ground: CircuitGround) {
  const { apron, curb } = edges(route, ground);
  const meshes = [deck(route, route.track, ground), deck(route, route.pit, ground), apron, curb];
  const [main, pit, verge, kerb] = meshes.map(surfaceIndex);
  const base = (x: number, z: number) => Math.max(main.localHeight(x, z), pit.localHeight(x, z),
    verge.localHeight(x, z), ground.height(x, z));
  const height = (x: number, z: number) => Math.max(base(x, z), kerb.localHeight(x, z));
  return { meshes, base, height };
}

export function circuitMesh(route: CircuitRoute, worldMaterials: Record<string, THREE.Material>, forest?: ForestAssets) {
  const group = new THREE.Group();
  group.userData[STATIC_SHADOW] = true;
  const ground = circuitGround(route, worldMaterials);
  const pavement = circuitPavement(route, ground);
  group.add(...ground.meshes, ...pavement.meshes, circuitWalls(route, ground));
  group.add(circuitCity(route, ground));
  const event = eventMaterials();
  const stands = grandstands(route, ground, event), pits = paddock(route, event);
  const bridge = footbridge(route, event);
  group.add(stands, pits, bridge);
  overheadClearance(group, [...stands.children, ...pits.children, bridge]);
  circuitTrees(group, route, ground, forest);
  return { mesh: group, pavement };
}
