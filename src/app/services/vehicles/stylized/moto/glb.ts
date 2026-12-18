import { VEHICLE_PAINTS } from '../../../../models/vehicle-paints';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PAINT_FINISH } from '../finish';
import { atlasMaterial, GlbConfig, islandsOf, registerRepaint } from '../kaido/glb';
import { attachTextureLamps, buildTextureLamps, loadLampMask, type TextureLamps } from '../kaido/glb-texture-lamps';
import { paintAtlas } from '../kaido/glb-paint-atlas';
import { proceduralWheel, WHEEL_MATERIALS } from '../kaido/glb-wheel';
import { makeMesh } from '../kit';
import { StylizedRig, StylizedRigContext, StylizedRigModule } from '../types';
import { motoLayout, steerPivot } from './layout';

const URL = 'assets/cars/moto/model.glb';
export const MOTO_GLB = {
  url: URL, lenses: false, baseColor: 0xeca812,
  variants: VEHICLE_PAINTS.moto,
  factoryPaint: VEHICLE_PAINTS.moto[0],
  shaderPaint: true,
  paintMap: 'assets/cars/moto/paint-mask.png',
} satisfies GlbConfig;
export const MOTO_EXHAUST_NAME = 'exhaustOutlet';
const PARTS = ['moto_body', 'moto_steer', 'moto_front', 'moto_rear'] as const;
type Part = (typeof PARTS)[number];

interface MotoTemplate {
  meshes: Record<Part, THREE.Mesh>;
  head: TextureLamps;
  tail: TextureLamps;
  frontHub: THREE.Vector3;
  rearHub: THREE.Vector3;
}

const NO_LAMP = new THREE.BufferGeometry();
// Sport bike rim over tire radius: a 17" rim fills more of the wheel than a car's.
const MOTO_RIM_RATIO = 0.72;
const sizes = new Map<Part, { r: number; half: number }>();
let template: Promise<MotoTemplate> | null = null;

function hubOf(mesh: THREE.Mesh): THREE.Vector3 {
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox!.getCenter(new THREE.Vector3());
}

function loadTemplate(): Promise<MotoTemplate> {
  return (template ??= Promise.all([
    new GLTFLoader().loadAsync(URL),
    loadLampMask('assets/cars/moto/head-lamp-mask.png'),
    loadLampMask('assets/cars/moto/tail-lamp-mask.png'),
    new THREE.TextureLoader().loadAsync(MOTO_GLB.paintMap),
  ]).then(([gltf, headMask, tailMask, mask]) => {
    gltf.scene.updateMatrixWorld(true);
    const meshes = {} as Record<Part, THREE.Mesh>;
    for (const name of PARTS) {
      const mesh = gltf.scene.getObjectByName(name);
      if (!(mesh instanceof THREE.Mesh)) throw new Error(`moto glb: missing ${name}`);
      mesh.geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      if (mesh.material instanceof THREE.MeshStandardMaterial) {
        Object.assign(mesh.material, PAINT_FINISH);
        if (mesh.material.roughnessMap) mesh.material.roughness = 1;
        if (mesh.material.metalnessMap) mesh.material.metalness = 1;
      }
      meshes[name] = mesh;
    }
    for (const material of new Set([meshes.moto_body.material, meshes.moto_steer.material])) {
      if (material instanceof THREE.MeshStandardMaterial && material.map) material.map = paintAtlas(material.map, mask);
    }
    const head = buildTextureLamps(meshes.moto_steer.geometry, null, {}, { head: headMask });
    const tail = buildTextureLamps(meshes.moto_body.geometry, null, {}, { tail: tailMask });
    return { meshes, head, tail, frontHub: hubOf(meshes.moto_front), rearHub: hubOf(meshes.moto_rear) };
  }));
}

export async function preloadMotoGlb(): Promise<void> {
  await loadTemplate();
}

// Tire, rim and hub are one island. Walking rings inward, the rubber keeps the tire width and the rim narrows it, so rubber
// ends at the last ring still TIRE_WIDTH_KEEP of the widest ring so far (the hub is wider). Its outer radius and width size
// the procedural wheel that replaces the whole Tripo wheel.
const TIRE_WIDTH_KEEP = 0.75;

function rubberInner(r: number[], x: number[], rOut: number): number {
  const rings = new Map<number, number>();
  r.forEach((ri, i) => {
    const key = Math.round((ri / rOut) * 100);
    rings.set(key, Math.max(rings.get(key) ?? 0, x[i]));
  });
  let widest = 0;
  let inner = 1;
  for (const key of [...rings.keys()].sort((a, b) => b - a)) {
    const width = rings.get(key)!;
    if (width < widest * TIRE_WIDTH_KEEP) break;
    widest = Math.max(widest, width);
    inner = key / 100;
  }
  return inner * rOut;
}

function tireSize(src: THREE.BufferGeometry): { r: number; half: number } {
  const triIsland = islandsOf(src);
  const counts = new Map<number, number>();
  for (const id of triIsland) counts.set(id, (counts.get(id) ?? 0) + 1);
  const tireId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const index = src.getIndex()!;
  const pos = src.getAttribute('position');
  const radius = (i: number): number => Math.hypot(pos.getY(i), pos.getZ(i));
  const tireVerts = new Set<number>();
  for (let t = 0; t < triIsland.length; t++) {
    if (triIsland[t] === tireId) for (let k = 0; k < 3; k++) tireVerts.add(index.getX(t * 3 + k));
  }
  const ids = [...tireVerts];
  const r = Math.max(...ids.map(radius));
  const rIn = rubberInner(ids.map(radius), ids.map(i => Math.abs(pos.getX(i))), r);
  return { r, half: Math.max(...ids.filter(i => radius(i) >= rIn * 0.99).map(i => Math.abs(pos.getX(i)))) };
}

function wheelSize(t: MotoTemplate, part: 'moto_front' | 'moto_rear'): { r: number; half: number } {
  let size = sizes.get(part);
  if (!size) {
    const hub = part === 'moto_front' ? t.frontHub : t.rearHub;
    sizes.set(part, (size = tireSize(t.meshes[part].geometry.clone().translate(-hub.x, -hub.y, -hub.z))));
  }
  return size;
}

function rootSpace(root: THREE.Object3D, o: THREE.Object3D): THREE.Matrix4 {
  return root.matrixWorld.clone().invert().multiply(o.matrixWorld);
}

function paint(src: THREE.Material | THREE.Material[], hex: number): THREE.Material | THREE.Material[] {
  if (!(src instanceof THREE.MeshStandardMaterial) || !src.map) return src;
  return atlasMaterial(src, src.map, MOTO_GLB, MOTO_GLB.variants.some(color => color === hex) ? hex : MOTO_GLB.factoryPaint);
}

function skinPart(t: MotoTemplate, part: Part, local: THREE.Matrix4, hex: number): THREE.Mesh {
  const src = t.meshes[part];
  const mesh = new THREE.Mesh(src.geometry, paint(src.material, hex));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.applyMatrix4(local);
  return mesh;
}

function dressWheel(wheel: THREE.Mesh, t: MotoTemplate, part: 'moto_front' | 'moto_rear', hubInRoot: THREE.Vector3, root: THREE.Object3D, scale: number): void {
  const { r, half } = wheelSize(t, part);
  wheel.geometry = proceduralWheel('five', 0, 1, MOTO_RIM_RATIO);
  wheel.material = WHEEL_MATERIALS as THREE.Material[];
  wheel.scale.set(2 * half * scale, r * scale, r * scale);
  wheel.position.copy(hubInRoot.applyMatrix4(rootSpace(root, wheel.parent!).invert()));
}

// The GLB body is fitted on the kit's wheelbase; its fork rides the kit steering pivot and its wheels replace the kit wheels.
function dress(rig: StylizedRig, t: MotoTemplate, hex: number): { mesh: THREE.Mesh; part: Part }[] {
  const { root, refs } = rig;
  const [front, rear] = refs.wheels;
  const pivot = refs.frontWheelPivots[0];
  root.updateMatrixWorld(true);
  const kitFront = new THREE.Vector3().setFromMatrixPosition(rootSpace(root, front));
  const kitRear = new THREE.Vector3().setFromMatrixPosition(rootSpace(root, rear));
  const scale = (kitFront.z - kitRear.z) / (t.frontHub.z - t.rearHub.z);
  const place = new THREE.Matrix4().makeTranslation(0, 0, kitRear.z - t.rearHub.z * scale).multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  const body = skinPart(t, 'moto_body', place, hex);
  body.name = 'body';
  root.add(body);
  // The opening and muffler axis are measured in the installed GLB's coordinates.
  const exhaust = new THREE.Object3D();
  exhaust.name = MOTO_EXHAUST_NAME;
  exhaust.position.set(0.090, 0.455, -0.383).applyMatrix4(place);
  exhaust.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0.21, 0.52, -1).normalize());
  exhaust.scale.set(0.45, 0.45, 0.70);
  root.add(exhaust);
  const steer = skinPart(t, 'moto_steer', rootSpace(root, pivot).invert().multiply(place), hex);
  steer.name = 'moto_steer';
  pivot.add(steer);
  const drivers = { head: refs.headLamp, tail: refs.tailLamp };
  attachTextureLamps(root, steer, t.head, drivers);
  attachTextureLamps(root, body, t.tail, drivers);
  dressWheel(front, t, 'moto_front', t.frontHub.clone().applyMatrix4(place), root, scale);
  dressWheel(rear, t, 'moto_rear', t.rearHub.clone().applyMatrix4(place), root, scale);
  return [{ mesh: body, part: 'moto_body' }, { mesh: steer, part: 'moto_steer' }];
}

export function motoGlbModule(base: StylizedRigModule): StylizedRigModule {
  return {
    ...base,
    ready: preloadMotoGlb,
    build(ctx) {
      const rig = base.build(ctx);
      let hex = ctx.bodyColor;
      let painted: { mesh: THREE.Mesh; part: Part }[] = [];
      let template: MotoTemplate | null = null;
      void loadTemplate().then(t => {
        template = t;
        painted = dress(rig, t, hex);
      });
      registerRepaint(rig.root, next => {
        hex = next;
        for (const p of painted) p.mesh.material = paint(template!.meshes[p.part].material, next);
      });
      return rig;
    },
  };
}

// Bare kit for the GLB bike: rear wheel on the root, front wheel on the raked steering axis, empty lamps and blinkers.
export const MOTO_KIT: StylizedRigModule = {
  types: ['moto'],
  hideOriginalBlinkers: true,
  build(ctx: StylizedRigContext): StylizedRig {
    const l = motoLayout(ctx.spec, ctx.slots);
    const root = new THREE.Group();
    const [px, py, pz] = steerPivot(l);
    const axis = new THREE.Group();
    axis.position.set(px, py, pz);
    axis.rotation.x = -l.rake;
    const pivot = new THREE.Group();
    axis.add(pivot);
    const counter = new THREE.Group();
    counter.position.set(0, l.rF - py, l.zF - pz).applyAxisAngle(new THREE.Vector3(1, 0, 0), l.rake);
    counter.rotation.x = l.rake;
    pivot.add(counter);
    const front = makeMesh(NO_LAMP, WHEEL_MATERIALS as THREE.Material[], true, false);
    front.scale.set(l.wF, l.rF, l.rF);
    counter.add(front);
    const rear = makeMesh(NO_LAMP, WHEEL_MATERIALS as THREE.Material[], true, false);
    rear.scale.set(l.wR, l.rR, l.rR);
    rear.position.set(0, l.rR, l.zR);
    const headLamp = makeMesh(NO_LAMP, ctx.lamps.head, false, false);
    const tailLamp = makeMesh(NO_LAMP, ctx.lamps.tail, false, false);
    tailLamp.visible = false;
    const reverseLamp = new THREE.Object3D();
    reverseLamp.visible = false;
    const blinkerL = new THREE.Group();
    const blinkerR = new THREE.Group();
    blinkerL.visible = blinkerR.visible = false;
    root.add(axis, rear, headLamp, tailLamp, reverseLamp, blinkerL, blinkerR);
    return { root, bodyMesh: headLamp, refs: { wheels: [front, rear], frontWheelPivots: [pivot], headLamp, tailLamp, reverseLamp, blinkerL, blinkerR }, baseColor: ctx.bodyColor };
  },
  disposeAssets: () => undefined,
};
