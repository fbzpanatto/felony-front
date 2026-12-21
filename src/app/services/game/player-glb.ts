import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CONFIG } from '../../models/constants';
import { bindCharacter } from '../graphics/anime-character';
import { vaultRig } from './vault-pose';
import type { PlayerPerson } from './player-model';
import { paintedAtlas } from './anime-player/paint';
import { runner } from './anime-player/runner';
import { relaxedStance } from './anime-player/stance';

type Character = 'urban-man' | 'police-officer';
const templates = new Map<Character, Promise<GLTF>>();

async function loadTemplate(character: Character): Promise<GLTF> {
  const loader = new GLTFLoader();
  if (character === 'police-officer') return loader.loadAsync('assets/characters/police-officer.glb');
  const asset = await loader.loadAsync('assets/characters/urban-man-rig.gltf');
  const map = paintedAtlas(512);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .88 });
  runner(asset.scene, material, true);
  relaxedStance(asset.scene);
  asset.scene.updateMatrixWorld(true);
  return asset;
}

export async function installPlayerGlb(person: PlayerPerson, character: Character = 'urban-man'): Promise<void> {
  let template = templates.get(character);
  if (!template) {
    template = loadTemplate(character)
      .catch((error: unknown) => { templates.delete(character); throw error; });
    templates.set(character, template);
  }
  const asset = await template;
  const model = clone(asset.scene);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const scale = (character === 'urban-man' ? 1.80 : 1.82) / (bounds.max.y - bounds.min.y);
  model.scale.setScalar(scale);
  const baseY = -bounds.min.y * scale;
  const rig = person.userData;
  if (character === 'police-officer') lowerOfficerArms(model);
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
      node.castShadow = false;
      node.receiveShadow = true;
    }
  });
  model.name = character;
  person.add(model);
  bindCharacter(person, model, character);
  const strikeAction = character === 'police-officer' ? action('baton-strike') : undefined;
  if (strikeAction) {
    strikeAction.setLoop(THREE.LoopOnce, 1);
    strikeAction.paused = true;
  }
  const poseVault = vaultRig(model,baseY);
  rig.updateModel = (dt, speed, breath, strikeTime, vault) => {
    poseVault();
    if (strikeAction) {
      strikeAction.time = strikeTime ?? 0;
      const remaining = strikeAction.getClip().duration - strikeAction.time;
      strikeAction.setEffectiveWeight(THREE.MathUtils.smoothstep(Math.min(strikeAction.time, remaining), 0, 0.08));
    }
    const moving = THREE.MathUtils.smoothstep(speed, 0.04, 0.65) * (1 - (vault?.tuck ?? 0));
    const sprint = THREE.MathUtils.smoothstep(speed, CONFIG.FOOT_SPEED, CONFIG.FOOT_SPEED + 0.8);
    walk.setEffectiveWeight(moving * (1 - sprint));
    run.setEffectiveWeight(moving * sprint);
    model.position.y = baseY + breath;
    walk.setEffectiveTimeScale(speed / walkSpeed);
    run.setEffectiveTimeScale(speed / runSpeed);
    mixer.update(dt);
    if (vault) poseVault(vault);
  };
  rig.updateModel(0, 0, 0);
}

function lowerOfficerArms(model: THREE.Object3D): void {
  for (const [side, angle] of [['Left', -0.27], ['Right', 0.27]] as const) {
    const arm = model.getObjectByName('mixamorig' + side + 'Arm');
    if (!arm?.parent) throw new Error('Missing player arm: ' + side);
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(
      arm.parent.getWorldQuaternion(new THREE.Quaternion()).invert()
    );
    arm.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
  }
}
