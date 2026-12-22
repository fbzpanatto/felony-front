import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { bindCharacter } from '../../graphics/anime-character';
import { castMaterial } from '../../game/anime-player/cast-paint';

let asset: Promise<GLTF> | undefined;
export function loadPassengers() {
  return asset ??= new GLTFLoader().loadAsync('/assets/characters/anime-passengers.glb').catch(error => {
    asset = undefined;
    throw error;
  });
}

export class PassengerBatch {
  readonly mesh: T.InstancedMesh;
  private readonly actors: T.Mesh[];
  private readonly matrix = new T.Matrix4();
  private readonly wait;
  private readonly board;
  private readonly step;
  private readonly threshold;
  private readonly period: number;
  private readonly stride: number;
  private count = 0;

  constructor({ scene, animations }: GLTF, capacity = 6) {
    this.actors = scene.children.filter((node): node is T.Mesh => node instanceof T.Mesh);
    const [first] = this.actors;
    this.mesh = new T.InstancedMesh(first.geometry, castMaterial(), capacity);
    this.mesh.name = 'Campos · passageiros';
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.boundingSphere = new T.Sphere(new T.Vector3(), 24);
    const clips = (name: string) => T.AnimationClip.findByName(animations, name)!;
    const tracks = (name: string) => this.actors.map(actor => {
      const track = clips(name).tracks.find(t => t.name === actor.name + '.morphTargetInfluences')!;
      return track.InterpolantFactoryMethodLinear();
    });
    this.wait = tracks('wait');
    this.board = tracks('board');
    this.step = tracks('step');
    this.threshold = clips('step').tracks.find(t => t.name === 'Threshold.position')!.InterpolantFactoryMethodLinear();
    this.period = clips('wait').duration;
    this.stride = clips('board').duration;
    this.mesh.setMorphAt(0, first);
    this.mesh.visible = false;
    bindCharacter(this.mesh, this.mesh, 'passengers');
  }

  begin(x: number, y: number, z: number): void {
    this.count = 0;
    this.mesh.position.set(x, y, z);
  }

  add(id: number, x: number, y: number, z: number, yaw: number, time: number, distance = 0, step = -1, motion?: number): void {
    const actor = this.actors[id];
    const shift = step < 0 ? motion ?? T.MathUtils.smoothstep(distance,0,.24) : 1;
    const rest = shift < 1 ? this.wait[id].evaluate((time + id * 1.37) % this.period) : undefined;
    const pose = step >= 0 ? this.step[id].evaluate(step)
      : shift > 0 ? this.board[id].evaluate((distance / (actor.scale.y * 0.7455) % 1) * this.stride)
      : rest!;
    if (step >= 0) {
      const offset = this.threshold.evaluate(step);
      x += Math.sin(yaw) * offset[2];
      z += Math.cos(yaw) * offset[2];
      y += offset[1];
    }
    const origin = this.mesh.position;
    this.matrix.makeRotationY(yaw).scale(actor.scale).setPosition(x - origin.x, y - origin.y, z - origin.z);
    this.mesh.setMatrixAt(this.count, this.matrix);
    const weights = actor.morphTargetInfluences!;
    for (let k = 0; k < weights.length; k++) {
      weights[k] = rest && shift>0 ? T.MathUtils.lerp(rest[k],pose[k],shift) : pose[k];
    }
    this.mesh.setMorphAt(this.count++, actor);
  }

  finish(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.morphTexture!.needsUpdate = true;
  }
}
