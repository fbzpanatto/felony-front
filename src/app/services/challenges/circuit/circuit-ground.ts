import * as THREE from 'three';
import { roadGroundMaterial } from '../../places/real-road/road-mesh';
import { Ground, surfaceAt, type Grid } from './circuit-pack';
import { circuitOrigin, type CircuitRoute } from './circuit-track';

const PAVED: Partial<Record<Ground, number>> = {
  [Ground.Asphalt]: 0x717885, [Ground.Paved]: 0xa8afae, [Ground.Runoff]: 0x19b8a0, [Ground.Paint]: 0x13b06e,
  [Ground.Water]: 0x398fa9,
};

const grassLight = new THREE.Color(0xa7c652), grassDeep = new THREE.Color(0x4da16b), stone = new THREE.Color(0xa29482);

function geometry(positions: number[], indices: number[], attributes: Record<string, [number[], number]>) {
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  for (const [name, [values, size]] of Object.entries(attributes)) out.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  out.setIndex(indices);
  out.computeVertexNormals();
  return out;
}

/** Ground under and beside the asphalt sinks below it, so the LiDAR bumps never poke through the track. */
function groundY(route: CircuitRoute, x: number, z: number): number {
  const road = route.surfaceSample(x, z);
  const clearance = road.offset - road.radius;
  const sink = THREE.MathUtils.lerp(.28, .055, THREE.MathUtils.smoothstep(clearance, 0, 3.8));
  let y = road.height - sink;
  if (clearance > 6) return y;
  // A terrain triangle can straddle both decks when the pit runs beside the straight.
  for (const strip of [route.track, route.pit]) {
    const near = strip.locate(x, z);
    if (!near || near.outside >= 6) continue;
    y = Math.min(y, near.height - .27 + .095 * Math.max(0, near.outside));
  }
  return y;
}

function grassSheet(route: CircuitRoute, grid: Grid, stride: number, materials: Record<string, THREE.Material>, sink?: (x: number, z: number) => boolean) {
  const cols = Math.floor((grid.cols - 1) / stride) + 1, rows = Math.floor((grid.rows - 1) / stride) + 1;
  const positions: number[] = [], uv: number[] = [], colors: number[] = [], rock: number[] = [], soil: number[] = [], indices: number[] = [];
  const color = new THREE.Color();
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const lx = grid.x + (i * stride + .5) * grid.cell, lz = grid.z + (j * stride + .5) * grid.cell;
    const x = circuitOrigin.x + lx, z = circuitOrigin.z + lz;
    const y = sink?.(lx, lz) ? route.terrain(x, z) - 3 : groundY(route, x, z);
    positions.push(x, y, z);
    uv.push(x / 10, z / 10);
    const ground = surfaceAt(route.pack, lx, lz);
    color.copy(grassLight).lerp(grassDeep, .45 + .24 * Math.cos(x / 46) + .22 * Math.sin(z / 57));
    if (ground === Ground.Tree) color.lerp(grassDeep, .5);
    color.toArray(colors, colors.length);
    rock.push(0);
    soil.push(ground === Ground.Soil ? 1 : 0);
  }
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i;
    indices.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
  }
  const g = geometry(positions, indices, { uv: [uv, 2], color: [colors, 3], rockExposure: [rock, 1], soilExposure: [soil, 1] });
  const normal = g.getAttribute('normal');
  for (let k = 0; k < normal.count; k++) {
    const slope = Math.sqrt(1 - normal.getY(k) ** 2) / Math.max(.2, normal.getY(k));
    color.fromArray(colors, k * 3).lerp(stone, THREE.MathUtils.smoothstep(slope, .35, .9)).toArray(colors, k * 3);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(g, roadGroundMaterial(materials));
  mesh.receiveShadow = true;
  return mesh;
}

function surfaceTexture(route: CircuitRoute): THREE.DataTexture {
  const { cols, rows, classes } = route.pack.surface;
  const data = new Uint8Array(cols * rows * 4);
  for (let k = 0; k < classes.length; k++) {
    const hex = PAVED[classes[k] as Ground];
    if (hex === undefined) continue;
    data.set([hex >> 16 & 255, hex >> 8 & 255, hex & 255, 255], k * 4);
  }
  const texture = new THREE.DataTexture(data, cols, rows);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function venueSurface(route: CircuitRoute, sheet: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>) {
  const { surface } = route.pack;
  const map = surfaceTexture(route);
  const bounds = new THREE.Vector4(circuitOrigin.x + surface.x, circuitOrigin.z + surface.z,
    surface.cols * surface.cell, surface.rows * surface.cell);
  const base = sheet.material;
  const material = base.clone();
  material.customProgramCacheKey = () => 'interlagos-ground';
  material.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    shader.uniforms['surfaceMap'] = { value: map };
    shader.uniforms['surfaceBounds'] = { value: bounds };
    shader.fragmentShader = 'uniform sampler2D surfaceMap; uniform vec4 surfaceBounds;\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        vec4 surface = texture2D(surfaceMap, (vGround.xz - surfaceBounds.xy) / surfaceBounds.zw);
        vec3 pigment = surface.rgb / max(.01, surface.a);
        float coverage = smoothstep(.32,.69,surface.a);
        vec3 raceGrass = diffuseColor.rgb * vec3(1.06,1.38,1.04);
        diffuseColor.rgb = mix(raceGrass, pigment, coverage);
      `);
  };
  sheet.material = material;
}

export function circuitGround(route: CircuitRoute, materials: Record<string, THREE.Material>) {
  const { venue, area } = route.pack.terrain;
  const inside = (lx: number, lz: number) => lx > venue.x + venue.cell && lx < venue.x + (venue.cols - 1) * venue.cell
    && lz > venue.z + venue.cell && lz < venue.z + (venue.rows - 1) * venue.cell;
  const stride = 2, spacing = stride * venue.cell;
  const sheet = grassSheet(route, venue, stride, materials);
  venueSurface(route, sheet);
  const positions = sheet.geometry.getAttribute('position');
  const cols = Math.floor((venue.cols - 1) / stride) + 1;
  function height(x: number, z: number): number {
    const u = (x - positions.getX(0)) / spacing, v = (z - positions.getZ(0)) / spacing;
    const i = Math.floor(u), j = Math.floor(v), k = j * cols + i;
    if (i < 0 || i >= cols - 1 || j < 0 || k + cols + 1 >= positions.count) return route.terrain(x, z);
    const a = u - i, b = v - j;
    if (a + b < 1) return positions.getY(k) * (1 - a - b) + positions.getY(k + 1) * a + positions.getY(k + cols) * b;
    return positions.getY(k + cols + 1) * (a + b - 1) + positions.getY(k + 1) * (1 - b) + positions.getY(k + cols) * (1 - a);
  }
  return { meshes: [grassSheet(route, area, 1, materials, inside), sheet], height };
}

export type CircuitGround = ReturnType<typeof circuitGround>;
