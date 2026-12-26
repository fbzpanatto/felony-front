import { surfaceNormals } from './surface-normals';
import { bankCoverSteps } from './understory';
import { mountSerraMeadow } from './serra-clearing';
import { mountSlopeGrass } from './serra-slope';
import type { SerraOrigin } from './serra-spot';
import { inSerraPilot, mountSerraPilot } from './serra-pilot';
import { kilometerSigns } from './kilometer-signs';
import { ROAD_DEPTH } from '../../graphics/road-depth';
import { drain, pacer } from '../../city/street-pacer';
import { GUTTER } from '../../../models/gutter';
import { fanHeight, refineTerrain } from './terrain-detail';
import { roadView, landscapeView } from './road-view';
import { terrainCover } from '../../graphics/land-cover';
import { forestTerrain } from '../campos-town/forest-frame';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { pavementFinish } from './pavement-finish';
import { grassBank, illustrateGravel, openVerges, RALLY_LABEL } from './rally-gravel';
import { GuardBeam, serraBeam } from './guard-beam';
import { bridgeBarrier, kerb, kerbFace, sidewalk, streetHeight, walk, type EdgePaint, type StreetHeights, type StripCut, type WalkAccess } from './road-border';
import type { GuardPost } from './guard-post';
import { fafeLandscape, fafeMeadow, roadside, woodland } from './fafe-landscape';
import { highwayTrees, mountainTrees, rallyTrees, type MountainForest } from '../campos-town/mountain-forest';
import { ForestPlanting } from '../campos-town/forest-planting';
import { forestSector } from '../campos-town/forest-sector';
import { FlatPavement } from './flat-pavement';
import * as THREE from 'three';
import { bankSoilWeight, EDGE_INSET, LANE_WIDTH, RAIL_OFFSET, type RealRoad, type RoadSection, type roadChunks } from './real-road';
import { roadLandscapeSteps, type RoadRect } from './road-landscape';
const STEP = 4;
export { STEP as TERRAIN_STEP };
// The city exit arm overlaps the first metres of the lead at the same height: the highway asphalt must win.
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, ...ROAD_DEPTH });
export type EdgeSkip = (section: RoadSection, side: -1 | 1) => boolean;
export function surface(vertices: number[], indices: number[], colors: number[], materials = material) {
  return drain(surfaceSteps(vertices,indices,colors,materials));
}

function* surfaceSteps(vertices: number[], indices: number[], colors: number[], materials: THREE.MeshStandardMaterial) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  yield;
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  yield;
  geometry.setIndex(indices);
  yield;
  yield* surfaceNormals(geometry);
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.receiveShadow = true;
  return mesh;
}

export function* roadTerrain(road: Pick<RealRoad, 'heightAt' | 'sample' | 'terrainHeight'>, rect: RoadRect, grassMaterial: THREE.MeshStandardMaterial,
  tint?: (color: THREE.Color, x: number, z: number, distance: number, slope: number) => void,
  refine?: (x: number, z: number) => boolean) {
  const { ix, iz, sizeX, sizeZ } = rect;
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const countX = sizeX / STEP, countZ = sizeZ / STEP, color = new THREE.Color();
  let castsShadow = false;
  const exposure: number[] = [], earth: number[] = [];
  const pause = pacer();
  const width = countX + 3;
  const heights = new Float64Array(width * 3);
  const row = (j: number) => {
    const offset = ((j + 1) % 3) * width;
    const z = iz * sizeZ + j * STEP;
    for (let i = -1; i <= countX + 1; i++) heights[offset+i+1] = road.heightAt(ix * sizeX + i * STEP, z);
    return offset;
  };
  let above = row(-1), current = row(0), below = row(1);
  const grass = new THREE.Color(0x808956), moss = new THREE.Color(0x3c5942), stone = new THREE.Color(0xaa9783);
  for (let j = 0; j <= countZ; j++) for (let i = 0; i <= countX; i++) {
    if (!i && j) {
      above = current;
      current = below;
      below = row(j + 1);
    }
    if (!(i % 16) && pause()) yield;
    const x = ix * sizeX + i * STEP, z = iz * sizeZ + j * STEP;
    const near = road.sample(x, z);
    const y = road.terrainHeight(x, z, near);
    vertices.push(x, y, z);
    const slope = Math.hypot(heights[current+i+2] - heights[current+i],
      heights[below+i+1] - heights[above+i+1]) / (2 * STEP);
    color.copy(grass).lerp(moss, 0.45 + 0.24 * Math.cos(x / 46) + 0.22 * Math.sin(z / 57));
    color.lerp(stone, THREE.MathUtils.smoothstep(slope, 0.22, 0.68));
    const clearance = near.offset - near.radius;
    const rockFace = Math.max(0, near.cut) * THREE.MathUtils.smoothstep(clearance, 4, 9)
      * (1 - THREE.MathUtils.smoothstep(clearance, 13, 21));
    if (near.radius > 0 && rockFace > .2) castsShadow = true;
    exposure.push(rockFace);
    color.lerp(stone, rockFace);
    const fill = Math.max(0, y - heights[current+i+1]);
    earth.push(near.structure === 'road' ? bankSoilWeight(x, z, clearance, fill, near.radius === 0 && Number.isFinite(clearance)) : 0);
    tint?.(color, x, z, clearance, slope);
    color.multiplyScalar(0.94 + 0.06 * Math.cos(x / 23 + z / 48)).toArray(colors, colors.length);
    const k = j * (countX + 1) + i;
    if (!refine && i && j) indices.push(k-countX-2, k-1, k-countX-1, k-countX-1, k-1, k);
  }
  const fans = refine ? yield* refineTerrain(vertices, colors, exposure, earth, indices, countX+1, refine,
    (x,z) => road.terrainHeight(x,z)) : undefined;
  // Match the terrain triangles so plants sit on the visible ground even on steep cuts.
  function floor(x: number, z: number) {
    if (x < ix * sizeX || x > (ix + 1) * sizeX || z < iz * sizeZ || z > (iz + 1) * sizeZ) return road.terrainHeight(x, z);
    const u = (x - ix * sizeX) / STEP, v = (z - iz * sizeZ) / STEP;
    const i = Math.min(countX - 1, Math.floor(u)), j = Math.min(countZ - 1, Math.floor(v));
    const k = j * (countX + 1) + i, dx = u - i, dz = v - j;
    const fan = fans?.get(k);
    if (fan !== undefined) return fanHeight(fan, terrainIndex, position, x,z);
    const a = position.getY(k), b = position.getY(k+1);
    const c = position.getY(k+countX+1), d = position.getY(k+countX+2);
    return dx + dz <= 1 ? a + dx * (b - a) + dz * (c - a) : d + (1 - dx) * (c - d) + (1 - dz) * (b - d);
  }
  const mesh = yield* surfaceSteps(vertices, indices, colors, grassMaterial);
  yield;
  const terrainIndex = mesh.geometry.index!;
  const position = mesh.geometry.attributes['position'];
  const uv = new Float32Array(position.count * 2);
  for (let k = 0; k < position.count; k++) {
    uv[k*2] = vertices[k*3] / 10;
    uv[k*2+1] = vertices[k*3+2] / 10;
  }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  mesh.geometry.setAttribute('rockExposure', new THREE.Float32BufferAttribute(exposure, 1));
  mesh.geometry.setAttribute('soilExposure', new THREE.Float32BufferAttribute(earth, 1));
  mesh.castShadow = castsShadow;
  function shadeRoots(plants: ForestPlanting, animeOnly = false) {
    const tint = mesh.geometry.getAttribute('color');
    const shade = animeOnly ? new Float32Array(tint.count) : undefined;
    for (const {base, height, low} of plants.trees) {
      if (low) continue;
      const u = (base.x - ix * sizeX) / STEP, v = (base.z - iz * sizeZ) / STEP;
      const strength = Math.min(.72, height * .065);
      // Shared border vertices must agree even when only one tile owns the tree.
      for (let j = Math.floor(v); j <= v + 1; j++) for (let i = Math.floor(u); i <= u + 1; i++) {
        if (i <= 0 || j <= 0 || i >= countX || j >= countZ) continue;
        const k = j * (countX + 1) + i;
        const weight = Math.max(0, 1 - (u-i)**2 - (v-j)**2);
        const factor = 1 - strength * weight * weight;
        if (shade) shade[k] = 1 - (1 - shade[k]) * factor;
        else tint.setXYZ(k, tint.getX(k)*factor, tint.getY(k)*factor, tint.getZ(k)*factor);
      }
    }
    if (shade) mesh.geometry.setAttribute('groveShade', new THREE.BufferAttribute(shade, 1));
  }
  return { mesh, floor, shadeRoots };
}

const highway = pavementFinish(material);
const serraHighway = pavementFinish(material, true);
const rallyGravel = pavementFinish(material, true, true);
const asphalt = new THREE.Color(0x45494a), shoulder = new THREE.Color(0x82796b);
const gutterBank = new THREE.Color(0xa6a39c), channel = new THREE.Color(0x696660);
const white = new THREE.Color(0xe7e3d6), yellow = new THREE.Color(0xf1bf50), concrete = new THREE.Color(0x868783);

export const pavementTones = { asphalt, white, yellow };
const lamp = new THREE.Color(0xffc36e);

function trimStrip(values: number[], stride: number, from: number, to: number): void {
  if (from === 0 && to === 1) return;
  for (let i = values.length - 2 * stride; i < values.length - stride; i++) {
    const first = values[i], delta = values[i + stride] - first;
    values[i] = first + delta * from;
    values[i + stride] = first + delta * to;
  }
}

export function pavement(...args: Parameters<typeof pavementSteps>) {
  return drain(pavementSteps(...args));
}

export function serraPavement(...args: Parameters<typeof serraPavementSteps>) {
  return drain(serraPavementSteps(...args));
}

export function* serraPavementSteps(root: THREE.Group, road: Pick<RealRoad, 'sections'>, spans: readonly number[], skipEdge?: EdgeSkip) {
  const deck = yield* pavementSteps(road, spans, skipEdge);
  illustratePavement(root, deck);
  return deck;
}

export function illustratePavement(root: THREE.Object3D, deck: THREE.Mesh) {
  const original = deck.material;
  const beam = serraBeam(deck);
  onChunkView(root, (_, __, ___, ____, _____, ______, view) => {
    deck.material = view.anime ? serraHighway : original;
    beam?.(view.anime);
  });
}

function bandEdge(radius: number, n: number, divisions: number, bands: number) {
  const column = divisions === bands ? n : Math.round(n*divisions/bands);
  return (2*column/divisions - 1)*radius;
}

export function* pavementSteps(road: Pick<RealRoad, 'sections'> & { vergeWidth?: number }, spans: readonly number[], skipEdge?: EdgeSkip,
  streets?: StreetHeights & {
    access?: WalkAccess;
    edgeLine?: (s: RoadSection, side: -1 | 1) => EdgePaint;
    parapet?: (x: number, z: number) => number;
    laneWidth: (section: RoadSection) => number;
    walkWidth: (section: RoadSection, side: -1 | 1) => number;
    stripe?: (section: RoadSection, offset: number) => boolean;
  }, gravel = false) {
  const beam = new GuardBeam();
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const finish: number[] | undefined = streets ? undefined : [];
  const uv: number[] | undefined = streets ? [] : undefined;
  const flat = streets ? new FlatPavement(vertices, colors, indices, uv) : undefined;
  function pair(s: RoadSection, left: number, right: number, color: THREE.Color, lift: number, top: number, laneScale: number) {
    const ax = s.p.x + s.tz * left, az = s.p.z - s.tx * left;
    const bx = s.p.x + s.tz * right, bz = s.p.z - s.tx * right;
    const ay = streetHeight(s,left,streets), by = streetHeight(s,right,streets);
    vertices.push(ax, ay + lift, az, bx, by + top, bz);
    color.toArray(colors, colors.length);
    color.toArray(colors, colors.length);
    const gutter = color === gutterBank || color === channel;
    if (uv && streets && color === asphalt) {
      // Negative V is reserved for wheel wear. Junction caps and clipped fills default to zero.
      const wear = laneScale ? -(s.trackWeight ?? 1) : 0;
      uv.push((left - s.divider) * laneScale, wear, (right - s.divider) * laneScale, wear);
    } else if (uv && gutter) {
      uv.push(s.meters, 9 + (Math.abs(left)-s.radius)/RAIL_OFFSET,
        s.meters, 9 + (Math.abs(right)-s.radius)/RAIL_OFFSET);
    } else if (uv) {
      // Each band spans one unit from the road towards the verge (bottom to top on the face).
      const band = color === shoulder ? 1 : color === kerbFace ? 3 : color === kerb ? 5 :
        color === walk || color.r < 0 ? 7 : 0;
      const flip = color === shoulder && left < 0;
      uv.push(s.meters, flip ? 2 : band, s.meters, flip ? 1 : band ? band + 1 : 0);
    }
    if (!finish) return;
    const paint = color === white || color === yellow;
    const layer = paint ? -2 : color === shoulder || gutter ? -1 : color === asphalt ? s.radius : 0;
    const verge = layer === -1;
    const a = verge ? (Math.abs(left) - s.radius) / RAIL_OFFSET : left;
    const b = verge ? (Math.abs(right) - s.radius) / RAIL_OFFSET : right;
    finish.push(left - s.divider, s.meters, paint ? -1 : a, layer,
      right - s.divider, s.meters, paint ? 1 : b, layer);
  }
  function paintPair(s: RoadSection, paint: EdgePaint, side: number) {
    const level = streets?.settled?.(s) ? undefined : streets?.level;
    for (const offset of [-.07 * side, .07 * side]) {
      const x = paint.x + paint.nx * offset, z = paint.z + paint.nz * offset;
      vertices.push(x, (level?.(x,z,s.p.y) ?? s.p.y) + .025, z);
      white.toArray(colors, colors.length);
    }
    uv!.push(s.meters, 0, s.meters, 0);
  }
  const pause = pacer();
  for (const [n, i] of spans.entries()) {
    if (pause()) yield;
    const a: RoadSection = road.sections[i], b: RoadSection = road.sections[i + 1];
    const laneWidth = streets?.laneWidth(a) ?? LANE_WIDTH;
    const laneScale = laneWidth > 0 ? 1 / laneWidth : 0;
    function strip(l0: number, r0: number, l1: number, r1: number, color: THREE.Color, lift = 0, top = lift, reverse = r0 < l0, endLift = lift, endTop = top,
                   endColor = color, cut?: StripCut) {
      const k = vertices.length / 3;
      pair(a, l0, r0, color, lift, top, laneScale);
      pair(b, l1, r1, endColor, endLift, endTop, laneScale);
      if (cut) {
        trimStrip(vertices, 6, cut.from, cut.to);
        trimStrip(colors, 6, cut.from, cut.to);
        if (uv) trimStrip(uv, 4, cut.from, cut.to);
        if (cut.wall) {
          const first = cut.close === 'start';
          const edge = k + (first ? 0 : 2);
          const bottom = THREE.MathUtils.lerp(a.p.y, b.p.y, first ? cut.from : cut.to) - 1.1;
          const start = vertices.length / 3;
          for (const y of [undefined, bottom]) for (let n = edge*3; n < (edge+2)*3; n += 3) {
            vertices.push(vertices[n], y ?? vertices[n+1], vertices[n+2]);
            uv?.push(0,0);
            cut.wall.toArray(colors, colors.length);
          }
          if (reverse === first) indices.push(start,start+2,start+1,start+1,start+2,start+3);
          else indices.push(start,start+1,start+2,start+1,start+3,start+2);
        }
      }
      if (flat && color === asphalt && vertices[k*3+1] === vertices[k*3+4] && vertices[k*3+1] === vertices[k*3+7] && vertices[k*3+1] === vertices[k*3+10]) {
        flat.add(k, k + 2, k + 1);
        flat.add(k + 1, k + 2, k + 3);
        return;
      }
      if (reverse) indices.push(k, k+1, k+2, k+1, k+3, k+2);
      else if (color === asphalt && l0 === r0) indices.push(k+1,k+2,k+3);
      else if (color === asphalt && l1 === r1) indices.push(k,k+2,k+1);
      else indices.push(k, k+2, k+1, k+1, k+2, k+3);
    }
    function verge(side: -1 | 1) {
      if (streets && skipEdge?.(a,side)) return;
      const x = side*a.radius, z = side*b.radius, edge = side*(road.vergeWidth ?? RAIL_OFFSET);
      if (gravel) grassBank(a, b, edge, strip, shoulder);
      if (!((a.gutters ?? 0) & (side < 0 ? 1 : 2))) {
        if (side < 0) strip(x+edge,x,z+edge,z,shoulder);
        else strip(x,x+edge,z,z+edge,shoulder);
        return;
      }
      const ramp = side*GUTTER.ramp, y = -GUTTER.depth;
      strip(x,x+ramp,z,z+ramp,gutterBank,0,y);
      strip(x+ramp,x+edge-ramp,z+ramp,z+edge-ramp,channel,y);
      strip(x+edge-ramp,x+edge,z+edge-ramp,z+edge,gutterBank,y,0);
    }
    verge(-1);
    // Adjacent spans must share the same edge vertices through lane tapers.
    const start = streets?.level ? a.pavementBands ?? 6 : 1;
    const end = streets?.level ? b.pavementBands ?? 6 : 1;
    const bands = Math.max(start,end);
    for (let n = 0; n < bands; n++) {
      strip(bandEdge(a.radius,n,start,bands), bandEdge(a.radius,n+1,start,bands),
        bandEdge(b.radius,n,end,bands), bandEdge(b.radius,n+1,end,bands), asphalt);
    }
    verge(1);
    for (const side of [-1, 1] as const) {
      if (streets && skipEdge?.(a, side)) continue;
      if (streets?.edgeLine) {
        const k = vertices.length / 3;
        paintPair(a, streets.edgeLine(a,side), side);
        paintPair(b, streets.edgeLine(b,side), side);
        indices.push(k, k+2, k+1, k+1, k+2, k+3);
      } else if (!gravel) {
        const p = side * (a.radius - EDGE_INSET), q = side * (b.radius - EDGE_INSET);
        strip(p - .07, p + .07, q - .07, q + .07, white, .025);
      }
      if (!streets && skipEdge?.(a, side)) continue;
      const outerA = side * (a.radius + RAIL_OFFSET), outerB = side * (b.radius + RAIL_OFFSET);
      if (a.layout.structure === 'tunnel') {
        strip(outerA, outerA, outerB, outerB, concrete, side > 0 ? 0 : 4.7, side > 0 ? 4.7 : 0);
        if (Math.floor(a.meters / 12) !== Math.floor(b.meters / 12)) {
          strip(side * (a.radius - 0.15), outerA, side * (b.radius - 0.15), outerB, lamp, 4.65);
        }
        continue;
      }
      if (a.layout.structure === 'bridge' && !streets?.parapet) {
        bridgeBarrier(a,b,side,strip);
      } else if (streets) {
        const runs = (step: -1 | 1) => spans[n + step] === i + step && !skipEdge?.(road.sections[i + step], side);
        sidewalk(a,b,side,strip,streets.walkWidth,streets.parapet,streets.access,
          streets.lines ? [...runs(-1) ? [] : ['start' as const], ...runs(1) ? [] : ['end' as const]] : undefined);
      } else {
        beam.add(a,b,side);
        strip(outerA, outerA, outerB, outerB, shoulder, side > 0 ? 0 : -1, side > 0 ? -1 : 0);
      }
    }
    for (let lane = 1; lane < (gravel ? 1 : a.layout.lanes); lane++) {
      const opposing = lane === a.layout.travelLanes;
      if (streets && !opposing && Math.floor(a.meters / 4) % 2) continue;
      const p = a.divider + (lane - a.layout.travelLanes) * laneWidth;
      const q = b.divider + (lane - a.layout.travelLanes) * laneWidth;
      // A disappearing lane must stop before its stripe crosses the solid edge line.
      const clearance = EDGE_INSET + 0.07 + (opposing ? 0.18 : 0.07);
      if (Math.abs(p) + clearance > a.radius || Math.abs(q) + clearance > b.radius) continue;
      if (streets?.stripe && !streets.stripe(a, p)) continue;
      if (opposing) {
        strip(p - 0.18, p - 0.06, q - 0.18, q - 0.06, yellow, 0.025);
        strip(p + 0.06, p + 0.18, q + 0.06, q + 0.18, yellow, 0.025);
        continue;
      }
      if (!finish) {
        strip(p - 0.07, p + 0.07, q - 0.07, q + 0.07, white, 0.025);
        continue;
      }
      const length = b.meters - a.meters;
      for (let start = Math.floor(a.meters / 12) * 12; start < b.meters; start += 12) {
        if (start + 4 <= a.meters || length <= 0) continue;
        strip(p - 0.07, p + 0.07, q - 0.07, q + 0.07, white, 0.025);
        const from = Math.max(0, (start - a.meters) / length);
        const to = Math.min(1, (start + 4 - a.meters) / length);
        trimStrip(vertices, 6, from, to);
        trimStrip(finish, 8, from, to);
      }
    }
  }
  yield;
  if (flat) yield* flat.finishSteps();
  const deck = yield* surfaceSteps(vertices, indices, colors, streets ? material : highway);
  yield;
  if (uv) deck.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (finish) deck.geometry.setAttribute('pavement', new THREE.Float32BufferAttribute(finish, 4));
  beam.attach(deck);
  return deck;
}

const mountainMaterials = new WeakMap<Record<string, THREE.Material>, THREE.MeshStandardMaterial>();
const bankMaterials = new WeakMap<Record<string, THREE.Material>, THREE.MeshStandardMaterial>();
const groundMaterials = new WeakMap<Record<string, THREE.Material>, THREE.MeshStandardMaterial>();

export function roadGroundMaterial(materials: Record<string, THREE.Material>, mountain = false, trial = false): THREE.MeshStandardMaterial {
  const cache = mountain && trial ? bankMaterials : mountain ? mountainMaterials : groundMaterials;
  const cached = cache.get(materials);
  if (cached) return cached;
  const grassMaterial = material.clone();
  grassMaterial.map = (materials['pilotGrass'] as THREE.MeshStandardMaterial).map;
  terrainCover(grassMaterial);
  if (mountain) {
    grassMaterial.defines = { ...grassMaterial.defines, CAMPOS_BANKS: 1 };
    if (trial) grassMaterial.defines['BANK_TRIAL'] = 1;
  }
  cache.set(materials, grassMaterial);
  return grassMaterial;
}

const plate = new THREE.PlaneGeometry(1.05, 1.34);
const pole = new THREE.BoxGeometry(0.1, 3.65, 0.1);
const metal = new THREE.MeshStandardMaterial({ color: 0x93989a, roughness: 0.75 });
const signs = new Map<string, THREE.MeshBasicMaterial>();

function kilometerSign(section: RoadSection, km: number, label: string) {
  const id = label + '|' + km;
  let face = signs.get(id);
  if (!face) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#184561';
    ctx.fillRect(0, 0, 128, 160);
    ctx.strokeStyle = ctx.fillStyle = '#f2f2e6';
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, 118, 150);
    ctx.textAlign = 'center';
    ctx.font = 'bold 25px sans-serif';
    ctx.fillText(label, 64, 40);
    ctx.fillRect(12, 51, 104, 2);
    ctx.font = '26px sans-serif';
    ctx.fillText('km', 64, 85);
    ctx.font = 'bold 56px sans-serif';
    ctx.fillText(String(km), 64, 139);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    face = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
    signs.set(id, face);
  }
  const group = new THREE.Group(), board = new THREE.Mesh(plate, face), post = new THREE.Mesh(pole, metal);
  board.position.set(0, 1.75, 0.07);
  post.position.y = 0.32;
  group.add(post, board);
  const side = section.radius + 2;
  group.position.set(section.p.x - section.tz * side, section.p.y, section.p.z + section.tx * side);
  group.rotation.y = Math.atan2(section.tx, section.tz) + Math.PI;
  return group;
}

export function disposeRoadTile(tile: THREE.Group): void {
  tile.traverse((part: THREE.Object3D) => {
    if (part instanceof THREE.InstancedMesh) part.dispose();
    else if (part instanceof THREE.Mesh && (part.parent === tile || part.castShadow || part.geometry.hasAttribute('color'))) part.geometry.dispose();
  });
}

export function* roadTileSteps(road: RealRoad, rect: RoadRect, key: string, chunks: ReturnType<typeof roadChunks>,
  materials: Record<string, THREE.Material>, label: string, skipEdge?: EdgeSkip, forest?: MountainForest, post?: GuardPost,
  origin: SerraOrigin | undefined = forest?.origin): Generator<void, THREE.Group, void> {
  const tile = new THREE.Group();
  const rally = label === RALLY_LABEL, mountain = rally || label === 'SP-123' || label === 'Rota 33' || label === 'SC-390';
  const illustrated = mountain || label === 'SP-070';
  const ground = yield* roadTerrain(road, rect, roadGroundMaterial(materials, mountain), rally ? roadside : undefined);
  yield;
  const local = chunks.spans.get(key);
  const plants = forest && new ForestPlanting(forest.assets.groundCover, forest.highway, rally);
  const trees = plants && (forest?.highway ? highwayTrees(plants) : rally ? rallyTrees(plants) : mountainTrees(plants, forest?.origin));
  skipEdge ??= rally ? openVerges : undefined;
  const root = forest?.root ?? tile;
  const landscape = yield* roadLandscapeSteps(road, rect, ground.floor, local ?? [], materials, skipEdge,
    rally ? woodland : undefined, trees, undefined, plants, post ?? forest?.assets.guardPost, illustrated ? root : undefined);
  if (rally) fafeLandscape(landscape, road, rect, ground.floor, plants);
  roadView(root, ground.mesh);
  landscapeView(root, landscape);
  if (illustrated && !rally && local?.length && forest) {
    yield;
    (yield* bankCoverSteps(road, local, ground.floor)).attach(root, forest.assets, mountain ? true : 'anime-only');
    yield;
  }
  if (forest) yield* forestTerrain(forest.root ?? tile, ground.mesh, forest.assets);
  if (plants && illustrated) ground.shadeRoots(plants, !mountain);
  if (plants && forest) forestSector(root, landscape, plants, forest.assets, 1, forest.highway, illustrated);
  tile.add(ground.mesh, landscape);
  if (illustrated) {
    if (label === 'SP-123' && inSerraPilot(rect, origin)) yield* mountSerraPilot(root, tile, rect, road, local, ground, STEP, origin);
    else if (rally) fafeMeadow(root, ground.mesh);
    else mountSerraMeadow(root, ground.mesh, origin);
    yield* mountSlopeGrass(root, { road, rect, floor: ground.floor, origin });
  }
  yield;
  if (local) {
    const pavedRoad = yield* pavementSteps(road, local, skipEdge, undefined, rally);
    if (rally) illustrateGravel(root, pavedRoad, rallyGravel, road);
    else if (illustrated) illustratePavement(root, pavedRoad);
    pavedRoad.castShadow = true;
    roadView(root, pavedRoad);
    tile.add(pavedRoad);
  }
  for (const { section, km } of rally ? [] : kilometerSigns(chunks).get(key) ?? []) tile.add(kilometerSign(section, km, label));
  return tile;
}

export function roadTile(road: RealRoad, rect: RoadRect, key: string, chunks: ReturnType<typeof roadChunks>,
  materials: Record<string, THREE.Material>, label: string, forest?: MountainForest, origin?: SerraOrigin): THREE.Group {
  const steps = roadTileSteps(road, rect, key, chunks, materials, label, undefined, forest, undefined, origin);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
