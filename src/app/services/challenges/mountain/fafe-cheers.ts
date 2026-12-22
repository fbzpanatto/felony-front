import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { civilians } from '../../game/anime-player/cast';
import { castMaterial } from '../../game/anime-player/cast-paint';
import { bindSceneInk } from '../../graphics/anime-light';
import { bindCharacter } from '../../graphics/anime-character';
import { enamel, Structure } from '../circuit/circuit-structure';

export type Gesture = 'pump' | 'left' | 'right' | 'clap' | 'alternate' | 'flag';
export interface Fan {
  x: number; y: number; z: number; yaw: number; id: number;
  gesture: Gesture; phase: number; cadence: number; leap: number; bank: boolean;
}

function distantCast(actor: T.Mesh) {
  const full = actor.geometry;
  const position = full.getAttribute('position'), uv = full.getAttribute('uv');
  const raised = full.morphAttributes.position![actor.morphTargetDictionary!['reach']];
  const features = new Float32Array(position.count * 5);
  for (let i = 0; i < position.count; i++) {
    features.set([uv.getX(i), uv.getY(i), raised.getX(i), raised.getY(i), raised.getZ(i)], i * 5);
  }
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(full.index!.array), position.array as Float32Array, 3, features, 5,
    [.04, .04, .2, .2, .2], null, 320 * 3, .04, ['Permissive']
  );
  const far = new T.BufferGeometry();
  for (const key of ['position', 'normal', 'uv']) far.setAttribute(key, full.getAttribute(key));
  far.morphAttributes = full.morphAttributes;
  far.morphTargetsRelative = full.morphTargetsRelative;
  far.setIndex(new T.BufferAttribute(indices, 1));
  return far;
}

function portugal() {
  const flag = new Structure();
  flag.box(0, .43, 0, .024, 1.12, .024, 0xfff3ce);
  flag.face([0,.54,0],[.25,.52,.06],[.25,.93,.06],[0,.96,0],0x008552);
  flag.face([.25,.52,.06],[.65,.57,-.02],[.65,.98,-.02],[.25,.93,.06],0xe82338);
  for (const z of [.035, .07]) {
    flag.face([.16,.73,z],[.25,.64,z],[.34,.73,z],[.25,.82,z],0xffcc24);
  }
  const cloth = enamel();
  cloth.onBeforeCompile = shader => {
    bindSceneInk(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      reflectedLight.indirectDiffuse += diffuseColor.rgb * .21 * (1. - inkNight);
    `);
  };
  return flag.mesh(cloth, 'Portugal');
}

async function loadCast() {
  const [{ scene }] = await Promise.all([
    new GLTFLoader().loadAsync('/assets/characters/anime-cheers.glb'), MeshoptSimplifier.ready,
  ]);
  const actor = scene.children[0] as T.Mesh;
  return { actor, far: distantCast(actor), flag: portugal() };
}

let asset: ReturnType<typeof loadCast> | undefined;
export function loadCheers() {
  return asset ??= loadCast().catch(error => {
    asset = undefined;
    throw error;
  });
}

function instances(geometry: T.BufferGeometry, material: T.Material, size: number, name: string) {
  const mesh = new T.InstancedMesh(geometry, material, size);
  mesh.name = name;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
}

function pose(actor: T.Mesh, fan: Fan, beat: number, energy: number) {
  const weights = actor.morphTargetInfluences!, key = actor.morphTargetDictionary!;
  weights.fill(0);
  if (fan.id) weights[fan.id-1] = 1;
  let a: number, b: number, t = beat;
  switch (fan.gesture) {
    case 'pump':
      t = beat * (1.1 + .9 * energy);
      a = key[t < 1 ? 'gather' : 'pump'];
      b = key[t < 1 ? 'pump' : 'reach'];
      if (t >= 1) t--;
      break;
    case 'clap':
      a = key['clapOpen']; b = key['clapShut'];
      t = T.MathUtils.smoothstep(beat, .05, .88);
      break;
    case 'alternate':
      a = key[beat < .5 ? 'lead' : 'reply']; b = key['reach'];
      t = 1 - Math.abs(2 * beat - 1);
      break;
    case 'right':
      a = key['rightIn']; b = key['rightOut'];
      break;
    default:
      a = key['leftIn']; b = key['leftOut'];
  }
  weights[a] = 1 - t;
  weights[b] = t;
}

export class CheerBatches {
  readonly near: T.InstancedMesh;
  readonly far: T.InstancedMesh;
  readonly flags: T.InstancedMesh;
  readonly meshes: T.InstancedMesh[];
  private readonly actor: T.Mesh;
  private nearRangeSq = 0;
  private readonly matrix = new T.Matrix4();
  private readonly pole = new T.Matrix4();
  private readonly scale = new T.Vector3();
  private readonly palm = new T.Vector3();
  private readonly rotation = new T.Euler(0, 0, 0, 'YXZ');

  constructor({ actor, far, flag }: Awaited<ReturnType<typeof loadCheers>>) {
    this.actor = actor.clone();
    this.near = instances(actor.geometry, castMaterial(), 512, 'Fafe · Público');
    this.far = instances(far, castMaterial(), 1024, 'Fafe · Público distante');
    this.flags = instances(flag.geometry, flag.material, 192, 'Fafe · Bandeiras');
    for (const mesh of [this.near, this.far]) {
      mesh.setMorphAt(0, this.actor);
      bindCharacter(mesh, mesh, 'passengers');
    }
    this.meshes = [this.near, this.far, this.flags];
  }

  begin(x: number, y: number, z: number, overhead: boolean) {
    this.nearRangeSq = overhead ? 0 : 18 ** 2;
    for (const mesh of this.meshes) {
      mesh.position.set(x, y, z);
      mesh.count = 0;
    }
  }

  add(fan: Fan, distanceSq: number, energy: number, reaction: number, dt: number) {
    const mesh = distanceSq < this.nearRangeSq && this.near.count < this.near.instanceMatrix.count ? this.near : this.far;
    if (mesh.count === mesh.instanceMatrix.count) return;
    energy = T.MathUtils.lerp(energy, 1, reaction);
    const origin = mesh.position;
    const x = fan.x - origin.x, z = fan.z - origin.z;
    const angle = Math.atan2(-x,-z) - fan.yaw;
    const yaw = fan.yaw + T.MathUtils.clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -.95, .95);
    fan.phase = (fan.phase + dt * fan.cadence * (.68 + energy * .53 + reaction * .24)) % (Math.PI * 2);
    const beat = .5 + .5 * Math.sin(fan.phase);
    const pulse = Math.max(0, 1 - ((fan.phase - Math.PI / 2) / 1.18) ** 2);
    const hop = fan.leap * pulse * energy * energy * (1 + reaction * .42);
    pose(this.actor, fan, beat, energy);
    const height = civilians[fan.id].height;
    this.scale.set(height, height * (1 - .026 * energy * (1 - beat)), height);
    this.matrix.makeRotationY(yaw).scale(this.scale).setPosition(x, fan.y - origin.y + hop, z);
    mesh.setMatrixAt(mesh.count, this.matrix);
    mesh.setMorphAt(mesh.count++, this.actor);
    if (fan.gesture !== 'flag' || this.flags.count === this.flags.instanceMatrix.count) return;
    this.actor.getVertexPosition(this.actor.userData['grip'], this.palm).applyMatrix4(this.matrix);
    this.rotation.set(.12, fan.yaw + 1.4 + .3 * beat, .32 - .66 * beat);
    this.pole.makeRotationFromEuler(this.rotation).setPosition(this.palm);
    this.flags.setMatrixAt(this.flags.count++, this.pole);
  }

  finish() {
    for (const mesh of this.meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.morphTexture) mesh.morphTexture.needsUpdate = true;
    }
  }
}
