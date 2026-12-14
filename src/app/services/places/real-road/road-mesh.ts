import { FlatPavement } from './flat-pavement';
import * as THREE from 'three';
import { bankSoilWeight, EDGE_INSET, LANE_WIDTH, RAIL_OFFSET, type RealRoad, type RoadSection, type roadChunks } from './real-road';
import { roadLandscape, type RoadRect } from './road-landscape';

const STEP = 4;
// The city exit arm overlaps the first metres of the lead at the same height: the highway asphalt must win.
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });

export type EdgeSkip = (section: RoadSection, side: -1 | 1) => boolean;

export function surface(vertices: number[], indices: number[], colors: number[], materials = material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, materials);
  mesh.receiveShadow = true;
  return mesh;
}

const TERRAIN_ROWS_PER_STEP = 6;

export function* roadTerrain(road: Pick<RealRoad, 'heightAt' | 'sample' | 'terrainHeight'>, rect: RoadRect, grassMaterial: THREE.MeshStandardMaterial) {
  const { ix, iz, sizeX, sizeZ } = rect;
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const countX = sizeX / STEP, countZ = sizeZ / STEP, color = new THREE.Color();
  const elevations: number[] = [], exposure: number[] = [], earth: number[] = [];
  const grass = new THREE.Color(0x808956), moss = new THREE.Color(0x3c5942), stone = new THREE.Color(0xaa9783);
  for (let j = 0; j <= countZ; j++) for (let i = 0; i <= countX; i++) {
    if (!i && j && j % TERRAIN_ROWS_PER_STEP === 0) yield;
    const x = ix * sizeX + i * STEP, z = iz * sizeZ + j * STEP;
    const near = road.sample(x, z);
    const y = road.terrainHeight(x, z, near);
    vertices.push(x, y, z);
    elevations.push(y);
    const slope = Math.hypot(road.heightAt(x + STEP, z) - road.heightAt(x - STEP, z),
      road.heightAt(x, z + STEP) - road.heightAt(x, z - STEP)) / (2 * STEP);
    color.copy(grass).lerp(moss, 0.45 + 0.24 * Math.cos(x / 46) + 0.22 * Math.sin(z / 57));
    color.lerp(stone, THREE.MathUtils.smoothstep(slope, 0.22, 0.68));
    const clearance = near.offset - near.radius;
    const rockFace = Math.max(0, near.cut) * THREE.MathUtils.smoothstep(clearance, 4, 9)
      * (1 - THREE.MathUtils.smoothstep(clearance, 13, 21));
    exposure.push(rockFace);
    color.lerp(stone, rockFace);
    const fill = Math.max(0, y - road.heightAt(x, z));
    earth.push(near.structure === 'road' ? bankSoilWeight(x, z, clearance, fill) : 0);
    color.multiplyScalar(0.94 + 0.06 * Math.cos(x / 23 + z / 48)).toArray(colors, colors.length);
    const k = j * (countX + 1) + i;
    if (i && j) indices.push(k-countX-2, k-1, k-countX-1, k-countX-1, k-1, k);
  }
  // Match the terrain triangles so plants sit on the visible ground even on steep cuts.
  function floor(x: number, z: number) {
    if (x < ix * sizeX || x > (ix + 1) * sizeX || z < iz * sizeZ || z > (iz + 1) * sizeZ) return road.terrainHeight(x, z);
    const u = (x - ix * sizeX) / STEP, v = (z - iz * sizeZ) / STEP;
    const i = Math.min(countX - 1, Math.floor(u)), j = Math.min(countZ - 1, Math.floor(v));
    const k = j * (countX + 1) + i, dx = u - i, dz = v - j;
    const a = elevations[k], b = elevations[k + 1], c = elevations[k + countX + 1], d = elevations[k + countX + 2];
    return dx + dz <= 1 ? a + dx * (b - a) + dz * (c - a) : d + (1 - dx) * (c - d) + (1 - dz) * (b - d);
  }
  const mesh = surface(vertices, indices, colors, grassMaterial);
  const uv = [];
  for (let k = 0; k < vertices.length; k += 3) uv.push(vertices[k] / 10, vertices[k + 2] / 10);
  mesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  mesh.geometry.setAttribute('rockExposure', new THREE.Float32BufferAttribute(exposure, 1));
  mesh.geometry.setAttribute('soilExposure', new THREE.Float32BufferAttribute(earth, 1));
  mesh.castShadow = exposure.some(value => value > 0.2);
  return { mesh, floor };
}

const asphalt = new THREE.Color(0x45494a), shoulder = new THREE.Color(0x82796b);
const white = new THREE.Color(0xe7e3d6), yellow = new THREE.Color(0xf1bf50), concrete = new THREE.Color(0x868783);

const rail = new THREE.Color(0xb0aaa0), lamp = new THREE.Color(0xffc36e);

export function pavement(road: Pick<RealRoad, 'sections'>, spans: readonly number[], skipEdge?: EdgeSkip,
  streets?: { laneWidth: (section: RoadSection) => number }) {
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const flat = streets ? new FlatPavement(vertices, colors, indices) : undefined;
  function pair(s: RoadSection, left: number, right: number, color: THREE.Color, lift: number, top = lift) {
    vertices.push(s.p.x + s.tz * left, s.p.y + lift, s.p.z - s.tx * left,
      s.p.x + s.tz * right, s.p.y + top, s.p.z - s.tx * right);
    color.toArray(colors, colors.length);
    color.toArray(colors, colors.length);
  }
  for (const i of spans) {
    const a = road.sections[i], b = road.sections[i + 1];
    function strip(l0: number, r0: number, l1: number, r1: number, color: THREE.Color, lift = 0, top = lift) {
      const k = vertices.length / 3;
      pair(a, l0, r0, color, lift, top);
      pair(b, l1, r1, color, lift, top);
      if (flat && color === asphalt && Math.fround(a.p.y) === Math.fround(b.p.y)) {
        flat.add(k, k + 2, k + 1);
        flat.add(k + 1, k + 2, k + 3);
        return;
      }
      if (r0 < l0) indices.push(k, k+1, k+2, k+1, k+3, k+2);
      else indices.push(k, k+2, k+1, k+1, k+2, k+3);
    }
    if (!streets || !skipEdge?.(a, -1)) strip(-a.radius - 0.7, -a.radius, -b.radius - 0.7, -b.radius, shoulder);
    strip(-a.radius, a.radius, -b.radius, b.radius, asphalt);
    if (!streets || !skipEdge?.(a, 1)) strip(a.radius, a.radius + 0.7, b.radius, b.radius + 0.7, shoulder);
    for (const side of [-1, 1] as const) {
      if (streets && skipEdge?.(a, side)) continue;
      const p = side * (a.radius - EDGE_INSET), q = side * (b.radius - EDGE_INSET);
      strip(p - 0.07, p + 0.07, q - 0.07, q + 0.07, white, 0.025);
      if (!streets && skipEdge?.(a, side)) continue;
      const outerA = side * (a.radius + RAIL_OFFSET), outerB = side * (b.radius + RAIL_OFFSET);
      if (a.layout.structure === 'tunnel') {
        strip(outerA, outerA, outerB, outerB, concrete, side > 0 ? 0 : 4.7, side > 0 ? 4.7 : 0);
        if (Math.floor(a.meters / 12) !== Math.floor(b.meters / 12)) {
          strip(side * (a.radius - 0.15), outerA, side * (b.radius - 0.15), outerB, lamp, 4.65);
        }
        continue;
      }
      const backA = outerA + side * 0.28, backB = outerB + side * 0.28;
      const low = side > 0 ? 0.52 : 0.98, high = side > 0 ? 0.98 : 0.52;
      strip(outerA, outerA, outerB, outerB, rail, low, high);
      strip(backA, backA, backB, backB, rail, high, low);
      strip(outerA, backA, outerB, backB, rail, 0.98);
      if (a.layout.structure === 'bridge') {
        strip(outerA, backA, outerB, backB, concrete);
        strip(backA, backA, backB, backB, concrete, side > 0 ? 0 : -0.85, side > 0 ? -0.85 : 0);
      } else {
        strip(outerA, outerA, outerB, outerB, shoulder, side > 0 ? 0 : -1, side > 0 ? -1 : 0);
      }
    }
    for (let lane = 1; lane < a.layout.lanes; lane++) {
      const opposing = lane === a.layout.travelLanes;
      if (!opposing && Math.floor(a.meters / 4) % 2) continue;
      const laneWidth = streets?.laneWidth(a) ?? LANE_WIDTH;
      const p = a.divider + (lane - a.layout.travelLanes) * laneWidth;
      const q = b.divider + (lane - a.layout.travelLanes) * laneWidth;
      // A disappearing lane must stop before its stripe crosses the solid edge line.
      const clearance = EDGE_INSET + 0.07 + (opposing ? 0.18 : 0.07);
      if (Math.abs(p) + clearance > a.radius || Math.abs(q) + clearance > b.radius) continue;
      if (opposing) {
        strip(p - 0.18, p - 0.06, q - 0.18, q - 0.06, yellow, 0.025);
        strip(p + 0.06, p + 0.18, q + 0.06, q + 0.18, yellow, 0.025);
      } else strip(p - 0.07, p + 0.07, q - 0.07, q + 0.07, white, 0.025);
    }
  }
  flat?.finish();
  return surface(vertices, indices, colors);
}

const groundMaterials = new WeakMap<Record<string, THREE.Material>, THREE.MeshStandardMaterial>();

export function roadGroundMaterial(materials: Record<string, THREE.Material>): THREE.MeshStandardMaterial {
  const cached = groundMaterials.get(materials);
  if (cached) return cached;
  const grassMaterial = material.clone();
  grassMaterial.map = (materials['pilotGrass'] as THREE.MeshStandardMaterial).map;
  grassMaterial.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float rockExposure; attribute float soilExposure; varying float vEarth; varying float vRock; varying vec3 vGround;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vEarth = soilExposure; vRock = rockExposure; vGround = position;');
    shader.fragmentShader = 'varying float vEarth; varying float vRock; varying vec3 vGround;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `vec4 baseColor = diffuseColor;
        #include <map_fragment>
        #ifdef USE_MAP
          vec3 grain = texture2D(map, vMapUv * 2.7 + vec2(0.37, 0.19)).rgb;
          float grit = clamp(dot(grain, vec3(0.3, 0.55, 0.15)) * 3.2, 0.0, 1.0);
          float patches = 0.16 * sin(vGround.x * 0.91 + sin(vGround.z * 0.72)) + 0.27 * (grit - 0.5);
          float soil = smoothstep(0.08, 0.95, vEarth + patches);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.105, 0.073, 0.045), vec3(0.29, 0.21, 0.135), grit), soil * smoothstep(0.0, 0.2, vEarth));
        #endif
        float layer = sin(vGround.y * 3.6 + vGround.x * 0.19 + 0.6 * sin(vGround.z * 0.8));
        vec3 stone = vec3(0.37, 0.34, 0.31) * (0.91 + 0.09 * layer);
        diffuseColor.rgb = mix(diffuseColor.rgb, baseColor.rgb * stone, vRock);`);
  };
  // The city grass texture already contains its base colour.
  grassMaterial.color.setRGB(2, 2.2, 1.9);
  groundMaterials.set(materials, grassMaterial);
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
  materials: Record<string, THREE.Material>, label: string, skipEdge?: EdgeSkip): Generator<void, THREE.Group, void> {
  const tile = new THREE.Group();
  const ground = yield* roadTerrain(road, rect, roadGroundMaterial(materials));
  yield;
  const local = chunks.spans.get(key);
  tile.add(ground.mesh, roadLandscape(road, rect, ground.floor, local ?? [], materials, skipEdge));
  yield;
  if (local) {
    const pavedRoad = pavement(road, local, skipEdge);
    pavedRoad.castShadow = true;
    tile.add(pavedRoad);
  }
  for (const { section, km } of chunks.signs.get(key) ?? []) tile.add(kilometerSign(section, km, label));
  return tile;
}

export function roadTile(road: RealRoad, rect: RoadRect, key: string, chunks: ReturnType<typeof roadChunks>,
  materials: Record<string, THREE.Material>, label: string): THREE.Group {
  const steps = roadTileSteps(road, rect, key, chunks, materials, label);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
