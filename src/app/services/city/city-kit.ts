import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AssetsService } from '../assets.service';

export const CITY_KIT: boolean = typeof localStorage === 'undefined' || localStorage.getItem('citykit') !== '0';

export type KitPiece = 'cornice' | 'ac' | 'bollard' | 'planter';

export interface KitPart {
  readonly key: string;
  readonly geo: THREE.BufferGeometry;
}

export const KIT_CHUNK_TRIS = 12000;

export class KitBudget {
  private used = 0;

  get tris(): number {
    return this.used;
  }

  take(tris: number): boolean {
    if (this.used + tris > KIT_CHUNK_TRIS) return false;
    this.used += tris;
    return true;
  }
}

const KIT_DIR = 'assets/city-kit/';
const KIT_FILES: Readonly<Record<KitPiece, string>> = {
  cornice: 'Cornice_Brick_Center.gltf',
  ac: 'Prop_ACUnit.gltf',
  bollard: 'Prop_Bollard.gltf',
  planter: 'Prop_Planter_Single.gltf',
};
const KIT_PIECES = Object.keys(KIT_FILES) as KitPiece[];
const KEY_BY_MATERIAL: Readonly<Record<string, string>> = {
  MI_RedBrick: 'brick',
  MI_Trim_MetalConcrete: 'concrete',
  MI_Ornaments: 'metal',
  MI_Dirt: 'dark',
};
const FALLBACK_KEY = 'concrete';
const LOAD_TIMEOUT_MS = 10000;
const NO_PARTS: readonly KitPart[] = [];

const cache = new Map<KitPiece, readonly KitPart[]>();
let loading: Promise<void> | null = null;
let settled = false;
let ready = false;
let warned = false;

export function cityKitSettled(): boolean {
  return settled;
}

export function cityKitPieces(piece: KitPiece): readonly KitPart[] {
  if (!CITY_KIT || !ready) return NO_PARTS;
  return cache.get(piece) ?? NO_PARTS;
}

export function kitTriangles(parts: readonly KitPart[]): number {
  let tris = 0;
  for (const part of parts) tris += (part.geo.index ? part.geo.index.count : part.geo.getAttribute('position').count) / 3;
  return tris;
}

export function kitTake(budget: KitBudget, parts: readonly KitPart[], copies: number = 1): boolean {
  if (parts.length === 0 || copies <= 0) return false;
  return budget.take(kitTriangles(parts) * copies);
}

function primitiveGeometry(mesh: THREE.Mesh): THREE.BufferGeometry | null {
  const src = mesh.geometry;
  const pos = src.getAttribute('position');
  if (!pos) return null;
  const nor = src.getAttribute('normal');
  const uv = src.getAttribute('uv');
  const color = src.getAttribute('color');
  const count = pos.count;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const v = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).toArray(positions, i * 3);
    if (nor) v.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize().toArray(normals, i * 3);
    if (uv) {
      uvs[i * 2] = uv.getX(i);
      uvs[i * 2 + 1] = uv.getY(i);
    }
  }
  const indices: number[] = [];
  if (src.index) for (let i = 0; i < src.index.count; i++) indices.push(src.index.getX(i));
  else for (let i = 0; i < count; i++) indices.push(i);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (color) {
    const rgb = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rgb.set([color.getX(i), color.getY(i), color.getZ(i)], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  }
  geo.setIndex(count > 65535 ? new THREE.Uint32BufferAttribute(indices, 1) : new THREE.Uint16BufferAttribute(indices, 1));
  return geo;
}

export function extractKitParts(root: THREE.Object3D, keys: Readonly<Record<string, string>> = KEY_BY_MATERIAL): KitPart[] {
  root.updateMatrixWorld(true);
  const byKey = new Map<string, THREE.BufferGeometry[]>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = primitiveGeometry(mesh);
    if (!geo) return;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const key = keys[material?.name ?? ''] ?? FALLBACK_KEY;
    if (key === '') return;
    const list = byKey.get(key);
    if (list) list.push(geo);
    else byKey.set(key, [geo]);
  });
  const parts: KitPart[] = [];
  for (const [key, list] of byKey) {
    const merged = list.length === 1 ? list[0] : mergeGeometries(list);
    if (merged) parts.push({ key, geo: merged });
  }
  return parts;
}

function warnOnce(reason: unknown): void {
  if (warned) return;
  warned = true;
  console.warn('[city-kit] unavailable, building the city without kit pieces', reason);
}

async function loadAll(assets: AssetsService): Promise<Map<KitPiece, readonly KitPart[]>> {
  const out = new Map<KitPiece, readonly KitPart[]>();
  await Promise.all(KIT_PIECES.map(async (piece) => {
    const gltf = await assets.loadModel(KIT_DIR + KIT_FILES[piece]);
    const parts = extractKitParts(gltf.scene);
    if (parts.length === 0) throw new Error(`empty kit piece ${piece}`);
    out.set(piece, parts);
  }));
  return out;
}

function timeoutAfter(ms: number): { promise: Promise<never>; cancel: () => void } {
  let id: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_, reject) => {
    id = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return { promise, cancel: () => clearTimeout(id) };
}

async function run(assets: AssetsService): Promise<void> {
  const timer = timeoutAfter(LOAD_TIMEOUT_MS);
  try {
    const loaded = await Promise.race([loadAll(assets), timer.promise]);
    for (const [piece, parts] of loaded) cache.set(piece, parts);
    ready = true;
  } catch (reason) {
    warnOnce(reason);
  } finally {
    timer.cancel();
    settled = true;
  }
}

export function loadCityKit(assets: AssetsService): Promise<void> {
  if (!CITY_KIT) {
    settled = true;
    return Promise.resolve();
  }
  if (!loading) loading = run(assets);
  return loading;
}

export function resetCityKitForTests(): void {
  cache.clear();
  loading = null;
  settled = false;
  ready = false;
  warned = false;
}
