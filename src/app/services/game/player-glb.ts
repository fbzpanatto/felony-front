import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CONFIG } from '../../models/constants';
import { bindCharacter } from '../graphics/anime-character';
import { vaultRig } from './vault-pose';
import type { PlayerPerson } from './player-model';
import { paintedAtlas } from './anime-player/paint';
import { runner } from './anime-player/runner';
import { patrolStance, relaxedStance } from './anime-player/stance';
import { castMaterial } from './anime-player/cast-paint';
import { acting, expressionShapes } from './anime-player/acting';
import { animatedEyes } from './anime-player/eyelids';
import { patrol } from './anime-player/cast';

type Character = 'urban-man' | 'police-officer';
const templates = new Map<Character, Promise<GLTF>>();

async function loadTemplate(character: Character): Promise<GLTF> {
  const loader = new GLTFLoader();
  if (character === 'police-officer') {
    const asset=await loader.loadAsync('assets/characters/anime-officer.glb');
    asset.scene.traverse(mesh=>{
      if (!(mesh instanceof THREE.SkinnedMesh)) return;
      for(const [name,i] of Object.entries(mesh.morphTargetDictionary!)) {
        mesh.geometry.morphAttributes.position![i].name=name;
      }
      expressionShapes(mesh.geometry,true);
      mesh.updateMorphTargets();
    });
    relaxedStance(asset.scene);
    return asset;
  }
  const [asset,map] = await Promise.all([
    loader.loadAsync('assets/characters/urban-man-rig.gltf'),
    paintedAtlas(),
  ]);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .88 });
  material.onBeforeCompile=animatedEyes;
  runner(asset.scene, material, true);
  relaxedStance(asset.scene);
  asset.scene.updateMatrixWorld(true);
  return asset;
}

export async function installPlayerGlb(person: PlayerPerson, character: Character = 'urban-man', variant=0): Promise<void> {
  let template = templates.get(character);
  if (!template) {
    template = loadTemplate(character)
      .catch((error: unknown) => { templates.delete(character); throw error; });
    templates.set(character, template);
  }
  const asset = await template;
  const model = clone(asset.scene);
  const index=variant%patrol.length;
  const meshes=model.getObjectsByProperty('isSkinnedMesh',true) as THREE.SkinnedMesh[];
  if(character==='police-officer') {
    patrolStance(model,index);
    for(const mesh of meshes) {
      mesh.material=castMaterial(index);
      if(index) mesh.morphTargetInfluences![mesh.morphTargetDictionary![patrol[index].name]]=1;
    }
  }
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const scale = (character === 'urban-man' ? 1.80 : patrol[index].height) / (bounds.max.y - bounds.min.y);
  model.scale.setScalar(scale);
  const baseY = -bounds.min.y * scale;
  const rig = person.userData;
  const mixer = new THREE.AnimationMixer(model);
  const action = (name: string) => {
    const clip = THREE.AnimationClip.findByName(asset.animations, name);
    if (!clip) throw new Error('Missing player animation: ' + name);
    return mixer.clipAction(clip).setEffectiveWeight(0).play();
  };
  const walk = action('walk');
  const run = action('run');
  if(character==='police-officer') {
    const phase=[.05,.57,.28,.84][index];
    walk.time=walk.getClip().duration*phase;
    run.time=run.getClip().duration*phase;
  }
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
  const motion=acting(model,meshes,variant*.6);
  rig.updateModel = (dt, speed, breath, strikeTime, vault) => {
    poseVault();
    motion.reset();
    if (strikeAction) {
      strikeAction.time = strikeTime ?? 0;
      const remaining = strikeAction.getClip().duration - strikeAction.time;
      strikeAction.setEffectiveWeight(THREE.MathUtils.smoothstep(Math.min(strikeAction.time, remaining), 0, 0.08));
    }
    const moving = THREE.MathUtils.smoothstep(speed, 0.04, 0.65) * (1 - (vault?.tuck ?? 0));
    const sprint = THREE.MathUtils.smoothstep(speed, CONFIG.FOOT_SPEED, CONFIG.FOOT_SPEED + 0.8);
    walk.setEffectiveWeight(moving * (1 - sprint));
    run.setEffectiveWeight(moving * sprint);
    model.position.y = baseY;
    walk.setEffectiveTimeScale(speed / walkSpeed);
    run.setEffectiveTimeScale(speed / runSpeed);
    mixer.update(dt);
    motion.advance(dt,moving,moving*sprint,breath,!!vault || strikeTime!==undefined);
    if (vault) poseVault(vault);
  };
  rig.updateModel(0, 0, 0);
}
