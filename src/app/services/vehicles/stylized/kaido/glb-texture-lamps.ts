import * as THREE from 'three';
import { animeCoat } from '../../../graphics/anime-coat';

type Role = 'head' | 'tail' | 'reverse' | 'blinkL' | 'blinkR';
export type LampMaps<T> = Partial<Record<Role, T>>;
type Kind = 'white' | 'red' | 'amber';
// Optional 5th entry: the lens colour lit inside this sphere when it differs from the role's (a red side marker used as a blinker).
export type Zone = readonly [number, number, number, number] | readonly [number, number, number, number, Kind];
// Spheres [x, y, z, r] in model units; a role with zones takes every triangle near them and lights only its colour inside them
// (red paint, white stripes, small indicators that centroid sampling misses). `reverse` exists only through zones.
export type LampZones = Partial<Record<Role, readonly Zone[]>>;

interface LampPart {
  geometry: THREE.BufferGeometry;
  mask: THREE.Texture;
  aperture?: true;
}

export interface TextureLamps {
  source: THREE.BufferGeometry;
  parts: Partial<Record<Role, LampPart>>;
}

export interface LampDrivers {
  head?: THREE.Mesh;
  tail?: THREE.Mesh;
  reverse?: THREE.Object3D;
  blinkL?: THREE.Object3D;
  blinkR?: THREE.Object3D;
}

const textureLampRigs = new WeakMap<THREE.Object3D, {
  drivers: LampDrivers;
  overlays: { role: Role; mesh: THREE.Mesh }[];
  distant: boolean;
}>();

const MASK_SIZE = 1024;
const END_ZONE = 0.25;
const ROLE_KIND: Record<Role, Kind> = { head: 'white', tail: 'red', reverse: 'red', blinkL: 'amber', blinkR: 'amber' };
const GLOW: Record<Role, number> = { head: 0xfff1d6, tail: 0xff2626, reverse: 0xffffff, blinkL: 0xff8a00, blinkR: 0xff8a00 };
const APERTURE_GRID = 256;

export async function loadLampMask(url: string, maxSize = Infinity, gain = 1): Promise<THREE.DataTexture> {
  const { image } = await new THREE.TextureLoader().loadAsync(url);
  const canvas = document.createElement('canvas');
  const source = image as HTMLImageElement;
  const scale = Math.min(1, maxSize / Math.max(source.width, source.height));
  const width = Math.round(source.width * scale);
  const height = Math.round(source.height * scale);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  const pixels = new Uint8Array(width * height);
  for (let i = 0; i < pixels.length; i++) pixels[i] = Math.min(255, data[i * 4] * gain);
  const mask = new THREE.DataTexture(pixels, width, height, THREE.RedFormat);
  mask.minFilter = THREE.LinearMipmapLinearFilter;
  mask.magFilter = THREE.LinearFilter;
  mask.generateMipmaps = true;
  mask.needsUpdate = true;
  return mask;
}

function apertureCoverage(mask: THREE.DataTexture): (u0: number, v0: number, u1: number, v1: number) => boolean {
  const { width, height, data } = mask.image;
  if (!data) throw new Error('GLB lamp mask has no pixels');
  const size = APERTURE_GRID;
  const stride = size + 1;
  const sums = new Uint32Array(stride * stride);
  for (let y = 0; y < size; y++) {
    const top = Math.floor(y * height / size), bottom = Math.ceil((y + 1) * height / size);
    let row = 0;
    for (let x = 0; x < size; x++) {
      const left = Math.floor(x * width / size), right = Math.ceil((x + 1) * width / size);
      let occupied = 0;
      for (let v = top; v < bottom && !occupied; v++) {
        for (let u = left; u < right && !occupied; u++) occupied = data[v * width + u];
      }
      row += occupied > 0 ? 1 : 0;
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + row;
    }
  }
  // A lens can cross a large triangle whose centroid lies outside its light zone.
  const clamp = (cell: number): number => Math.min(size, Math.max(0, cell));
  return (u0, v0, u1, v1) => {
    const left = clamp(Math.floor(u0 * size) - 1), right = clamp(Math.ceil(u1 * size) + 1);
    const top = clamp(Math.floor(v0 * size) - 1), bottom = clamp(Math.ceil(v1 * size) + 1);
    return sums[bottom * stride + right] + sums[top * stride + left] > sums[top * stride + right] + sums[bottom * stride + left];
  };
}

function kindOf(r: number, g: number, b: number): Kind | null {
  if (Math.min(r, g, b) > 150 && Math.max(r, g, b) - Math.min(r, g, b) < 40) return 'white';
  // Amber first: a deep amber (214, 98, 8) also passes the red test (r > 2g).
  if (r > 150 && g > r * 0.35 && g < r * 0.8 && b < r * 0.35) return 'amber';
  if (r > 120 && r > g * 2 && r > b * 2) return 'red';
  return null;
}

function texelKind(pixels: ImageData, u: number, v: number): Kind | null {
  const x = Math.min(pixels.width - 1, Math.max(0, Math.floor(u * pixels.width)));
  const y = Math.min(pixels.height - 1, Math.max(0, Math.floor(v * pixels.height)));
  const i = (y * pixels.width + x) * 4;
  return kindOf(pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]);
}

function roleOf(kind: Kind, x: number, z: number, front: number, rear: number): Role | null {
  if (kind === 'amber') return x > 0 ? 'blinkL' : 'blinkR';
  if (kind === 'white' && z > front) return 'head';
  if (kind === 'red' && z < rear) return 'tail';
  return null;
}

function maskFor(geo: THREE.BufferGeometry, tris: number[], index: THREE.BufferAttribute, pixels: ImageData, rules: readonly { kind: Kind; zone: Uint8ClampedArray | null }[]): THREE.CanvasTexture {
  const uv = geo.getAttribute('uv');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = MASK_SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  for (const t of tris) {
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const i = index.getX(t * 3 + k);
      ctx.lineTo(uv.getX(i) * MASK_SIZE, uv.getY(i) * MASK_SIZE);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  const img = ctx.getImageData(0, 0, MASK_SIZE, MASK_SIZE);
  for (let y = 0; y < MASK_SIZE; y++) {
    for (let x = 0; x < MASK_SIZE; x++) {
      const p = (y * MASK_SIZE + x) * 4;
      if (!img.data[p + 3]) continue;
      const kind = texelKind(pixels, (x + 0.5) / MASK_SIZE, (y + 0.5) / MASK_SIZE);
      const on = rules.some(r => r.kind === kind && (!r.zone || r.zone[p + 3])) ? 255 : 0;
      img.data[p] = img.data[p + 1] = img.data[p + 2] = on;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Per texel, not per triangle: Tripo's lamp triangles reach well past the painted lens.
export function zoneMask(geo: THREE.BufferGeometry, zones: readonly Zone[], size: number): Uint8ClampedArray {
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  const index = geo.getIndex()!;
  const mask = new Uint8ClampedArray(size * size * 4);
  const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const c = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let t = 0; t < index.count / 3; t++) {
    const ids = [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)];
    ids.forEach((id, k) => corner[k].fromBufferAttribute(pos, id));
    c.copy(corner[0]).add(corner[1]).add(corner[2]).divideScalar(3);
    if (!inZones(zones, c, 3)) continue;
    const [ax, ay, bx, by, cx, cy] = ids.flatMap(id => [uv.getX(id) * size, uv.getY(id) * size]);
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy)) - 1); y <= Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)) + 1); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx)) - 1); x <= Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)) + 1); x++) {
        const w0 = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / den;
        const w1 = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / den;
        const w2 = 1 - w0 - w1;
        if (Math.min(w0, w1, w2) < -0.05) continue;
        p.copy(corner[0]).multiplyScalar(w0).addScaledVector(corner[1], w1).addScaledVector(corner[2], w2);
        if (inZones(zones, p, 1)) mask[(y * size + x) * 4 + 3] = 255;
      }
    }
  }
  return mask;
}

function inZones(zones: readonly Zone[], q: THREE.Vector3, grow: number): boolean {
  return zones.some(([x, y, z, r]) => Math.hypot(q.x - x, q.y - y, q.z - z) < r * grow);
}

export function buildTextureLamps(geo: THREE.BufferGeometry, pixels: ImageData | null, zones: LampZones = {}, masks: LampMaps<THREE.DataTexture> = {}, rearPanelZ?: number, mapZones: LampZones = {}): TextureLamps {
  const index = geo.getIndex()!;
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const front = max.z - (max.z - min.z) * END_ZONE;
  const rear = min.z + (max.z - min.z) * END_ZONE;
  const tris: Record<Role, number[]> = { head: [], tail: [], reverse: [], blinkL: [], blinkR: [] };
  const c = new THREE.Vector3();
  const panelFace = new THREE.Triangle();
  const faceNormal = new THREE.Vector3();
  const lensCenter = new THREE.Vector3();
  const nearest = new THREE.Vector3();
  const zoned = (Object.keys(zones) as Role[]).filter(role => !masks[role]);
  const apertures = (Object.keys(masks) as Role[]).map(role => ({ role, covers: apertureCoverage(masks[role]!) }));
  for (let t = 0; t < index.count / 3; t++) {
    const ids = [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)];
    const u = ids.map(i => uv.getX(i)), v = ids.map(i => uv.getY(i));
    const cu = (u[0] + u[1] + u[2]) / 3;
    const cv = (v[0] + v[1] + v[2]) / 3;
    const x = (pos.getX(ids[0]) + pos.getX(ids[1]) + pos.getX(ids[2])) / 3;
    const z = (pos.getZ(ids[0]) + pos.getZ(ids[1]) + pos.getZ(ids[2])) / 3;
    c.set(x, (pos.getY(ids[0]) + pos.getY(ids[1]) + pos.getY(ids[2])) / 3, z);
    if (apertures.length) {
      const u0 = Math.min(...u), v0 = Math.min(...v), u1 = Math.max(...u), v1 = Math.max(...v);
      const onRearPanel = rearPanelZ === undefined || (z <= rearPanelZ &&
        panelFace.setFromAttributeAndIndices(pos, ids[0], ids[1], ids[2]).getNormal(faceNormal).z < -0.65);
      for (const { role, covers } of apertures) {
        if (role !== 'head' && !onRearPanel) continue;
        if (!covers(u0, v0, u1, v1)) continue;
        // Packed UV islands can share lamp texels with distant body panels.
        const bounds = mapZones[role];
        if (!bounds || inZones(bounds, c, 1)) tris[role].push(t);
      }
    }
    if (!pixels) continue;
    for (const role of zoned) {
      const lenses = zones[role]!;
      if (!inZones(lenses, c, 3)) continue;
      panelFace.setFromAttributeAndIndices(pos, ids[0], ids[1], ids[2]);
      for (const [cx, cy, cz, radius] of lenses) {
        lensCenter.set(cx, cy, cz);
        panelFace.closestPointToPoint(lensCenter, nearest);
        if (nearest.distanceToSquared(lensCenter) > radius * radius) continue;
        tris[role].push(t);
        break;
      }
    }
    const kinds = new Set([texelKind(pixels, cu, cv), ...u.map((s, i) => texelKind(pixels, (s + cu) / 2, (v[i] + cv) / 2))]);
    for (const kind of kinds) {
      const role = kind && roleOf(kind, x, z, front, rear);
      if (role && !zones[role] && !masks[role]) tris[role].push(t);
    }
  }
  const parts: TextureLamps['parts'] = {};
  for (const role of Object.keys(tris) as Role[]) {
    if (!tris[role].length) continue;
    const part = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const attr = geo.getAttribute(name);
      if (attr) part.setAttribute(name, attr);
    }
    part.setIndex(tris[role].flatMap(t => [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)]));
    const baked = masks[role];
    if (baked) {
      parts[role] = { geometry: part, mask: baked, aperture: true };
      continue;
    }
    if (!pixels) continue;
    const zone = zones[role];
    const kinds = new Set(zone?.map(z => z[4] ?? ROLE_KIND[role]) ?? [ROLE_KIND[role]]);
    const rules = [...kinds].map(kind => ({ kind, zone: zone ? zoneMask(geo, zone.filter(z => (z[4] ?? ROLE_KIND[role]) === kind), MASK_SIZE) : null }));
    parts[role] = { geometry: part, mask: maskFor(geo, tris[role], index, pixels, rules) };
  }
  return { source: geo, parts };
}

function intensity(role: Role, d: LampDrivers): number {
  if (role === 'head') return (d.head?.material as THREE.MeshStandardMaterial | undefined)?.emissiveIntensity ?? 0;
  if (role === 'tail') {
    if (!d.tail?.visible) return 0;
    return d.tail.material instanceof THREE.MeshBasicMaterial ? 3 : 1.5;
  }
  if (role === 'reverse') return d.reverse?.visible ? 2.5 : 0;
  return (role === 'blinkL' ? d.blinkL : d.blinkR)?.visible ? 3 : 0;
}

export function lampOverlay(root: THREE.Object3D, role: 'head' | 'tail'): THREE.Mesh | undefined {
  const rig = textureLampRigs.get(root);
  if (!rig) return undefined;
  for (const overlay of rig.overlays) {
    if (overlay.role === role) return overlay.mesh;
  }
  return undefined;
}

export function updateTextureLampVisibility(root: THREE.Object3D, distant: boolean): void {
  const rig = textureLampRigs.get(root);
  if (!rig || (!distant && !rig.distant)) return;
  rig.distant = distant;
  for (const { role, mesh } of rig.overlays) mesh.visible = !distant || intensity(role, rig.drivers) > 0;
}

export function attachTextureLamps(root: THREE.Object3D, skin: THREE.Object3D, lamps: TextureLamps, drivers: LampDrivers, distantLamp?: 'head' | 'rearBlink'): void {
  let body: THREE.Mesh | null = null;
  skin.traverse(o => {
    if (o instanceof THREE.Mesh && o.geometry === lamps.source) body = o;
  });
  if (!body) return;
  const bodyMesh: THREE.Mesh = body;
  const overlays: { role: Role; mesh: THREE.Mesh }[] = [];
  for (const role of Object.keys(lamps.parts) as Role[]) {
    const part = lamps.parts[role]!;
    const blending = part.aperture ? THREE.NormalBlending : THREE.AdditiveBlending;
    // A measured aperture covers texture flecks while lit. Inactive roles stay transparent on shared lenses.
    const mat = new THREE.MeshBasicMaterial({
      map: part.aperture ? null : part.mask,
      alphaMap: part.aperture ? part.mask : null,
      blending, blendSrc: THREE.SrcAlphaFactor,
      blendDst: part.aperture ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      color: 0x000000, transparent: true, depthWrite: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const distant = distantLamp === 'head' && role === 'head' ? 'head'
      : distantLamp === 'rearBlink' && (role === 'blinkL' || role === 'blinkR') ? 'rearBlink' : undefined;
    if (part.aperture) {
      mat.customProgramCacheKey = () => `glb-aperture-${distant === 'rearBlink' ? role : distant ?? 'standard'}`;
      mat.onBeforeCompile = shader => {
        let coverage = 'diffuseColor.a *= texture2D(alphaMap, vAlphaMapUv).r;';
        if (distant) {
          const varying = 'varying vec3 vLampPosition;';
          shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${varying}`)
            .replace('#include <project_vertex>', '#include <project_vertex>\nvLampPosition = vec3(position.xz, -mvPosition.z);');
          shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${varying}`);
          // A subpixel lens can fall between pixel centers even when the rig keeps it lit.
          coverage = `
            float center = texture2D(alphaMap, vAlphaMapUv).r;
            vec2 dx = dFdx(vAlphaMapUv), dy = dFdy(vAlphaMapUv);
            float distant = smoothstep(24.0, 42.0, vLampPosition.z);
            ${distant === 'rearBlink' ? `distant *= (1.0 - step(0.0, vLampPosition.y)) * step(0.0, ${role === 'blinkL' ? '' : '-'}vLampPosition.x);` : ''}
            if (distant > 0.0 && diffuseColor.a > 0.0) {
              vec2 a = 0.55 * (dx + dy), b = 0.55 * (dx - dy);
              float nearby = max(
                max(textureGrad(alphaMap, vAlphaMapUv + a, dx, dy).r, textureGrad(alphaMap, vAlphaMapUv - a, dx, dy).r),
                max(textureGrad(alphaMap, vAlphaMapUv + b, dx, dy).r, textureGrad(alphaMap, vAlphaMapUv - b, dx, dy).r)
              );
              float footprint = max(center, nearby);
              center = mix(center, ${distant === 'rearBlink' ? 'sqrt(footprint) * 1.35' : 'footprint * 1.4'}, distant);
              diffuseColor.rgb *= 1.0 + 0.5 * distant;
            }
            diffuseColor.a *= min(center, 1.0);`;
        }
        shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', coverage);
      };
    }
    const glow = new THREE.Color(GLOW[role]);
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.name = `glb_lamp_${role}`;
    mesh.onBeforeRender = () => {
      // Anime stores paint and glass tags in destination alpha.
      mat.blending = animeCoat.value ? THREE.CustomBlending : blending;
      const power = intensity(role, drivers);
      mat.color.copy(glow).multiplyScalar(power);
      if (part.aperture) mat.opacity = Math.min(1, power);
    };
    bodyMesh.add(mesh);
    overlays.push({ role, mesh });
  }
  const existing = textureLampRigs.get(root);
  if (existing?.drivers === drivers) existing.overlays.push(...overlays);
  else textureLampRigs.set(root, { drivers, overlays, distant: false });
}
