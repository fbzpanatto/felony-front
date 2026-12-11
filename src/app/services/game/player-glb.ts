import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CONFIG } from '../../models/constants';
import type { PlayerPerson } from './player-model';

let template: Promise<GLTF> | undefined;

export async function installPlayerGlb(person: PlayerPerson): Promise<void> {
  template ??= new GLTFLoader().loadAsync('assets/characters/urban-man.glb')
    .catch((error: unknown) => { template = undefined; throw error; });
  const asset = await template;
  const model = clone(asset.scene);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const scale = 1.82 / (bounds.max.y - bounds.min.y);
  model.scale.setScalar(scale);
  const baseY = -bounds.min.y * scale;
  const rig = person.userData;
  for (const [side, angle] of [['Left', -0.27], ['Right', 0.27]] as const) {
    const arm = model.getObjectByName('mixamorig' + side + 'Arm');
    if (!arm?.parent) throw new Error('Missing player arm: ' + side);
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(
      arm.parent.getWorldQuaternion(new THREE.Quaternion()).invert()
    );
    arm.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
  }
  const mixer = new THREE.AnimationMixer(model);
  const action = (name: string) => {
    const clip = THREE.AnimationClip.findByName(asset.animations, name);
    if (!clip) throw new Error('Missing player animation: ' + name);
    return mixer.clipAction(clip).setEffectiveWeight(0).play();
  };
  const walk = action('walk');
  const run = action('run');
  // Forward travel in the source clips, before the in-place export.
  const walkSpeed = 1.491 * scale / walk.getClip().duration;
  const runSpeed = 2.89 * scale / run.getClip().duration;
  model.traverse(node => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  rig.leftLegGroup.visible = rig.rightLegGroup.visible = rig.bodyGroup.visible = false;
  model.name = 'urban-man';
  person.add(model);
  rig.updateModel = (dt, speed, breath) => {
    const moving = THREE.MathUtils.smoothstep(speed, 0.04, 0.65);
    const sprint = THREE.MathUtils.smoothstep(speed, CONFIG.FOOT_SPEED, CONFIG.FOOT_SPEED + 0.8);
    walk.setEffectiveWeight(moving * (1 - sprint));
    run.setEffectiveWeight(moving * sprint);
    model.position.y = baseY + breath;
    walk.setEffectiveTimeScale(speed / walkSpeed);
    run.setEffectiveTimeScale(speed / runSpeed);
    mixer.update(dt);
  };
  rig.updateModel(0, 0, 0);
}
