import * as THREE from 'three';
import { VEHICLE_SPECS } from '../../models/constants';
import { wheelSlotsFor } from '../vehicles/factory/wheels';
import { getStylizedRigModule } from '../vehicles/stylized/registry';
import { circuitVehicles } from './circuit/circuit-vehicles';

/** Colours of the paint, its glow and the name label. */
export interface GhostLook { color: number; emissive: number; label: string; opacity: number }

/** Where a ghost stands: `steer` turns the front wheels, `grade` pitches the car up. */
export interface GhostPose { x: number; y: number; z: number; angle: number; steer: number; grade: number }

/** A translucent car with its driver's name. It fades out next to the player's car. */
export async function createGhostCar(carId: string, name: string, look: GhostLook) {
  const car = circuitVehicles.find(c => c.id === carId);
  if (!car) throw Error('Unknown ghost car');
  const module = getStylizedRigModule(car.id);
  if (!module) throw Error('Missing ghost rig');
  const spec = VEHICLE_SPECS[car.id];
  const material = new THREE.MeshPhongMaterial({
    color: look.color, emissive: look.emissive, transparent: true, depthWrite: false,
  });
  const rig = module.build({
    spec, slots: wheelSlotsFor(car.id, spec), bodyColor: car.livery ?? 0xeeeeee,
    lamps: { head: material, tail: material, blinker: material },
    sirens: { sirenR: material, sirenB: material },
  });
  await module.ready?.();
  const root = new THREE.Group();
  root.add(rig.root);
  rig.root.traverse(node => {
    node.castShadow = false;
    if (node instanceof THREE.Mesh) node.material = material;
    if (node instanceof THREE.Light || node instanceof THREE.Sprite) node.visible = false;
  });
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
    root,
    /** `near` is the car the ghost gets out of the way of, `camera` the view it must not block. */
    place({ x, y, z, angle, steer, grade }: GhostPose, near: { x: number; y: number }, camera?: THREE.Camera) {
      const eye = camera ? view.setFromMatrixPosition(root.matrixWorld).distanceTo(camera.position) : Infinity;
      const fade = Math.min(THREE.MathUtils.smoothstep(Math.hypot(x - near.x, z - near.y), .7, 4), THREE.MathUtils.smoothstep(eye, 2.5, 7));
      root.visible = fade > 0;
      root.position.set(x, y, z);
      if (!root.visible) return;
      material.opacity = fade * look.opacity;
      label.material.opacity = fade;
      root.rotation.set(-grade, angle, 0, 'YXZ');
      for (const pivot of rig.refs.frontWheelPivots) pivot.rotation.y = steer;
    },
    dispose() {
      root.removeFromParent();
      material.dispose();
      map.dispose();
      label.material.dispose();
    },
  };
}

export type GhostCar = Awaited<ReturnType<typeof createGhostCar>>;
