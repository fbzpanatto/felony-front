import { supportsBodyKits } from '../../models/body-kit';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Vehicle } from '../../models/vehicle';

/** Below one shadow texel (~7 cm on high), so the outline the shadow map can resolve is unchanged. */
const PROXY_ERROR_M = 0.03;
const WHEEL_SEGMENTS = 20;

/** Shadow-only meshes carry this name: hidden in every pass except the shadow map (see ShadowCache). */
export const SHADOW_PROXY = 'shadow_proxy';

const proxyGeos = new Map<string, Promise<THREE.BufferGeometry | null>>();
const wheelGeos = new Map<string, THREE.BufferGeometry>();
const matBack = new THREE.MeshBasicMaterial({ side: THREE.FrontSide, shadowSide: THREE.BackSide });
const matDouble = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });

interface ProxyState {
  body: THREE.Mesh | null;
  wheels: THREE.Mesh[];
  sources: WeakSet<THREE.Mesh>;
  build: number;
}

const vehicleProxies = new WeakMap<THREE.Object3D, ProxyState>();

export function shadowProxyId(root: THREE.Object3D): number {
  return vehicleProxies.get(root)?.body?.id ?? -1;
}

export function setShadowProxiesVisible(root: THREE.Object3D, visible: boolean): void {
  const state = vehicleProxies.get(root);
  if (!state) return;
  if (state.body) state.body.visible = visible;
  for (const wheel of state.wheels) wheel.visible = visible;
}

function shadowOnly(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = false;
  m.visible = false;
  m.matrixAutoUpdate = false;
  m.name = SHADOW_PROXY;
  return m;
}

function excluded(v: Vehicle): Set<THREE.Object3D> {
  const out = new Set<THREE.Object3D>();
  for (const o of [v.headLamp, v.tailLamp, v.reverseLamp, v.blinkerL, v.blinkerR, v.sirenR, v.sirenB, v.beam]) o?.traverse(c => out.add(c));
  return out;
}

function visibleUnder(o: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (!p.visible) return false;
  return true;
}

function relative(o: THREE.Object3D, root: THREE.Object3D): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) {
    p.updateMatrix();
    m.premultiply(p.matrix);
  }
  return m;
}

function keyOf(parts: { mesh: THREE.Mesh; m: THREE.Matrix4 }[]): string {
  return parts.map(({ mesh, m }) => mesh.geometry.uuid + ':' + m.elements.map(e => Math.round(e * 1000)).join(',')).sort().join('|');
}

function merged(parts: { mesh: THREE.Mesh; m: THREE.Matrix4 }[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const v = new THREE.Vector3();
  for (const { mesh, m } of parts) {
    const g = mesh.geometry;
    const p = g.attributes['position'];
    const idx = g.index;
    const count = idx ? idx.count : p.count;
    const flip = m.determinant() < 0;
    for (let i = 0; i + 2 < count; i += 3) {
      const tri = [i, i + 1, i + 2].map(k => (idx ? idx.getX(k) : k));
      if (flip) tri.reverse();
      for (const k of tri) {
        v.fromBufferAttribute(p, k).applyMatrix4(m);
        pos.push(v.x, v.y, v.z);
      }
    }
  }
  const soup = new THREE.BufferGeometry();
  soup.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return mergeVertices(soup, 1e-4);
}

async function simplified(parts: { mesh: THREE.Mesh; m: THREE.Matrix4 }[]): Promise<THREE.BufferGeometry | null> {
  await MeshoptSimplifier.ready;
  const welded = merged(parts);
  if (!welded.index || welded.index.count < 3) return null;
  const positions = welded.attributes['position'].array as Float32Array;
  const indices = new Uint32Array(welded.index.array);
  const [out] = MeshoptSimplifier.simplify(indices, positions, 3, 0, PROXY_ERROR_M, ['ErrorAbsolute']);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', welded.attributes['position']);
  geo.setIndex(new THREE.BufferAttribute(out, 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

function wheelGeometry(wheel: THREE.Mesh): THREE.BufferGeometry | null {
  const g = wheel.geometry;
  if (!g.attributes['position'] || g.attributes['position'].count === 0) return null;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!;
  const size = b.getSize(new THREE.Vector3());
  if (size.x <= 0 || size.y <= 0 || size.z <= 0) return null;
  const axis = size.x <= size.y && size.x <= size.z ? 'x' : size.y <= size.z ? 'y' : 'z';
  const width = size[axis];
  const radius = Math.max(...(['x', 'y', 'z'] as const).filter(a => a !== axis).map(a => size[a])) / 2;
  const c = b.getCenter(new THREE.Vector3());
  const key = `${axis}:${[width, radius, c.x, c.y, c.z].map(n => Math.round(n * 1000)).join(',')}`;
  let geo = wheelGeos.get(key);
  if (geo) return geo;
  geo = new THREE.CylinderGeometry(radius, radius, width, WHEEL_SEGMENTS, 1);
  if (axis === 'x') geo.rotateZ(Math.PI / 2);
  if (axis === 'z') geo.rotateX(Math.PI / 2);
  geo.translate(c.x, c.y, c.z);
  wheelGeos.set(key, geo);
  return geo;
}

function rebuild(v: Vehicle, st: ProxyState): void {
  const body = v.body;
  const skip = excluded(v);
  for (const o of skip) if (o instanceof THREE.Mesh) o.castShadow = false;
  body.updateMatrixWorld(true);
  const parts: { mesh: THREE.Mesh; m: THREE.Matrix4 }[] = [];
  let allFront = true;
  body.traverse(o => {
    if (!(o instanceof THREE.Mesh) || o.name === SHADOW_PROXY || skip.has(o)) return;
    if (o instanceof THREE.InstancedMesh || o instanceof THREE.SkinnedMesh) return;
    if (!o.castShadow && !st.sources.has(o)) return;
    if (!visibleUnder(o, body) || !o.geometry.attributes['position']) return;
    parts.push({ mesh: o, m: relative(o, body) });
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some(m => m.side !== THREE.FrontSide)) allFront = false;
  });
  if (!parts.length) return;

  const key = (allFront ? 'F' : 'D') + keyOf(parts);
  let pending = proxyGeos.get(key);
  if (!pending) {
    pending = simplified(parts);
    proxyGeos.set(key, pending);
  }
  const build = ++st.build;
  void pending.then(geo => {
    if (!geo || build !== st.build) return;
    st.body?.removeFromParent();
    const proxy = shadowOnly(geo, allFront ? matBack : matDouble);
    body.add(proxy);
    proxy.updateMatrix();
    st.body = proxy;
    for (const { mesh } of parts) {
      mesh.castShadow = false;
      mesh.userData['shadowSource'] = true;
      st.sources.add(mesh);
    }
  });

  for (const p of st.wheels) {
    p.removeFromParent();
  }
  st.wheels = [];
  for (const wheel of v.wheels) {
    const geo = wheelGeometry(wheel);
    if (!geo) continue;
    const proxy = shadowOnly(geo, matBack);
    wheel.add(proxy);
    proxy.updateMatrix();
    wheel.castShadow = false;
    st.wheels.push(proxy);
  }
}

/**
 * Replaces a vehicle's shadow casters with one simplified hull (body) and one cylinder per wheel.
 * The visible meshes are untouched; GLB skins that attach later trigger a rebuild.
 */
export function attachShadowProxy(v: Vehicle): void {
  if (!MeshoptSimplifier.supported || vehicleProxies.has(v.mesh)) return;
  const st: ProxyState = { body: null, wheels: [], sources: new WeakSet(), build: 0 };
  vehicleProxies.set(v.mesh, st);
  let queued = false;
  const schedule = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      rebuild(v, st);
    });
  };
  v.body.traverse(o => {
    if (o instanceof THREE.Group || o === v.body) o.addEventListener('childadded', e => {
      if ((e.child as THREE.Object3D).name !== SHADOW_PROXY) schedule();
    });
  });
  if (supportsBodyKits(v.type)) v.body.addEventListener('childremoved', event => {
    if (event.child.name.startsWith(v.type + '-kit-')) schedule();
  });
  schedule();
}
