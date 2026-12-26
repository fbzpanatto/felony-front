import * as THREE from 'three';
import { VEHICLE_SPECS } from '../../models/constants';
import { SUPERBIKE_RACE_PAINTS } from '../../models/vehicle-paints';
import { BIKE_LEAN_LIMIT } from '../../models/vehicle-suspension';
import { wheelSlotsFor } from '../vehicles/factory/wheels';
import { RaceRider } from '../vehicles/stylized/moto/race-rider';
import { riderSuitReady } from '../vehicles/stylized/moto/rider-suit';
import { getStylizedRigModule } from '../vehicles/stylized/registry';
import type { StylizedLampMaterials } from '../vehicles/stylized/types';
import { circuitVehicles } from './circuit/circuit-vehicles';

/** Colours of the paint, its glow and the name label. */
export interface GhostLook { color: number; emissive: number; label: string; opacity: number }
/** A rival in its own paint, with the lamps every vehicle shares. */
export interface RivalLook { label: string; lamps: StylizedLampMaterials }

/** Where a ghost stands: `steer` turns the front wheels, `grade` pitches the car up.
 *  `speed`, `side` (the pull of the bend in g) and `dt` move the rider of a motorcycle. */
export interface GhostPose { x: number; y: number; z: number; angle: number; steer: number; grade: number; speed?: number; side?: number; dt?: number }

/** What covers the parts of a ghost. `near` is the distance in metres where it is gone and where it is whole,
 *  `length` how much a metre along the car counts against one across it. */
interface Skin {
  lamps: StylizedLampMaterials;
  near: readonly [number, number];
  length: number;
  over(part: THREE.Mesh): THREE.Material | THREE.Material[];
  show(fade: number): void;
  dispose(): void;
}

function glow({ color, emissive, opacity }: GhostLook): Skin {
  const material = new THREE.MeshPhongMaterial({ color, emissive, transparent: true, depthWrite: false });
  return {
    lamps: { head: material, tail: material, blinker: material },
    near: [.7, 4],
    length: 1,
    over: () => material,
    show: fade => { material.opacity = fade * opacity; },
    dispose: () => material.dispose(),
  };
}

/** Every car of a type shares its materials, the player's included: each rival fades copies. */
function paint(lamps: StylizedLampMaterials): Skin {
  const copies = new Map<THREE.Material, THREE.Material>();
  const own = (part: THREE.Material) => {
    let copy = copies.get(part);
    if (copy) return copy;
    copy = part.clone();
    copy.onBeforeCompile = part.onBeforeCompile;
    copy.customProgramCacheKey = part.customProgramCacheKey;
    // Dithered: a fading car still sorts and gets its outline like a solid one.
    copy.alphaHash = !part.transparent;
    copies.set(part, copy);
    return copy;
  };
  return {
    lamps,
    near: [.5, 2.4],
    length: .45,
    over: ({ material }) => Array.isArray(material) ? material.map(own) : own(material),
    show(fade) {
      for (const [part, copy] of copies) {
        copy.opacity = part.opacity * fade;
        if (!(part instanceof THREE.MeshStandardMaterial && copy instanceof THREE.MeshStandardMaterial)) continue;
        copy.emissive.copy(part.emissive);
        copy.emissiveIntensity = part.emissiveIntensity;
      }
    },
    dispose() { for (const copy of copies.values()) copy.dispose(); },
  };
}

/** A car nobody can touch, with its driver's name. It fades out next to the player's car. */
export async function createGhostCar(carId: string, name: string, look: GhostLook | RivalLook) {
  const car = circuitVehicles.find(c => c.id === carId);
  if (!car) throw Error('Unknown ghost car');
  const module = getStylizedRigModule(car.id);
  if (!module) throw Error('Missing ghost rig');
  const spec = VEHICLE_SPECS[car.id];
  const own = 'lamps' in look, skin = own ? paint(look.lamps) : glow(look), { lamps } = skin;
  const ridden = own && car.id === 'superbike', bodyColor = ridden ? SUPERBIKE_RACE_PAINTS[0] : car.livery ?? 0xeeeeee;
  const rig = module.build({
    spec, slots: wheelSlotsFor(car.id, spec), bodyColor,
    lamps, sirens: { sirenR: lamps.blinker, sirenB: lamps.blinker },
  });
  const { refs } = rig, wheel = spec.cls === 'bike' ? .31 : .38;
  await module.ready?.();
  if (ridden) await riderSuitReady();
  const rider = ridden ? new RaceRider(rig.root, refs.frontWheelPivots[0], bodyColor) : undefined;
  const root = new THREE.Group();
  root.add(rig.root);
  rig.root.traverse(node => {
    node.castShadow = false;
    if (node instanceof THREE.Mesh) node.material = skin.over(node);
    if (node instanceof THREE.Light || node instanceof THREE.Sprite) node.visible = false;
  });
  if (own) for (const lamp of [refs.reverseLamp, refs.blinkerL, refs.blinkerR]) if (lamp) lamp.visible = false;
  let roll = 0;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 36px sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 7;
  ctx.strokeText(name, 256, 46, 492);
  ctx.fillStyle = look.label;
  ctx.fillText(name, 256, 46, 492);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false, fog: false }));
  label.position.y = spec.hgt + .65;
  label.center.set(.5, -.25);
  const view = new THREE.Vector3();
  label.onBeforeRender = (renderer, _scene, camera) => {
    const depth = camera instanceof THREE.PerspectiveCamera
      ? -view.setFromMatrixPosition(label.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z : 1;
    const height = 56 * depth / (camera.projectionMatrix.elements[5] * Math.max(1, renderer.domElement.clientHeight));
    label.scale.set(8 * height, height, 1);
    label.updateWorldMatrix(false, false);
  };
  root.add(label);
  return {
    mesh: root, spec,
    /** `near` is the car the ghost gets out of the way of, `camera` the view it must not block. */
    place({ x, y, z, angle, steer, grade, speed = 0, side = 0, dt = 0 }: GhostPose, near: { x: number; y: number }, camera?: THREE.Camera) {
      const eye = camera ? view.setFromMatrixPosition(root.matrixWorld).distanceTo(camera.position) : Infinity;
      const dx = x - near.x, dz = z - near.y, sin = Math.sin(angle), cos = Math.cos(angle);
      const gap = Math.hypot(dx * cos - dz * sin, (dx * sin + dz * cos) * skin.length);
      const fade = Math.min(THREE.MathUtils.smoothstep(gap, ...skin.near), THREE.MathUtils.smoothstep(eye, 2.5, 7));
      root.visible = fade > 0;
      roll += ((x - root.position.x) * sin + (z - root.position.z) * cos) / wheel;
      root.position.set(x, y, z);
      if (!root.visible) return;
      skin.show(fade);
      label.material.opacity = fade;
      root.rotation.set(-grade, angle, 0, 'YXZ');
      for (const pivot of refs.frontWheelPivots) pivot.rotation.y = steer;
      if (!own) return;
      rider?.update(-side / .82 * BIKE_LEAN_LIMIT, speed, false, dt);
      for (const part of refs.wheels) part.rotation.x = roll;
      refs.headLamp.visible = refs.tailLamp.visible = (lamps.tail as THREE.MeshStandardMaterial).emissiveIntensity > 0;
    },
    dispose() {
      root.removeFromParent();
      rider?.dispose();
      skin.dispose();
      map.dispose();
      label.material.dispose();
    },
  };
}

export type GhostCar = Awaited<ReturnType<typeof createGhostCar>>;
