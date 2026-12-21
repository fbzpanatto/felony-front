import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Scene, ShaderMaterial } from 'three';
import { warmDamage } from '../../models/paint-scuffs';
import type { Vehicle } from '../../models/vehicle';
import { PlayerReflections } from '../graphics/player-reflections';

function sampleGeometry(source: BufferGeometry, body: boolean): BufferGeometry {
  const geometry = new BufferGeometry();
  const empty = (attr: { itemSize: number }) => new Float32BufferAttribute(new Float32Array(3 * attr.itemSize), attr.itemSize);
  for (const [name, attr] of Object.entries(source.attributes)) geometry.setAttribute(name, empty(attr));
  if (body) geometry.setAttribute('restPoint', geometry.attributes['position']);
  // Morph targets select a separate shader even when all weights are zero.
  for (const name of ['position', 'normal', 'color'] as const) {
    const targets = source.morphAttributes[name];
    if (targets?.length) geometry.morphAttributes[name] = targets.map(empty);
  }
  geometry.morphTargetsRelative = source.morphTargetsRelative;
  return geometry;
}

export class DamagePrewarm {
  private readonly samples = new Group();
  private readonly reflections = new PlayerReflections();
  private readonly types = new Set<Vehicle['type']>();

  prepare(car: Vehicle, sky: ShaderMaterial, anime: boolean): void {
    if (this.types.has(car.type)) return;
    warmDamage(car, () => {
      this.types.add(car.type);
      try {
        this.reflections.apply(car.body, sky, undefined, anime ? 'driver' : undefined);
        for (const name of ['body', 'glb_glass']) {
          const part = car.body.getObjectByName(name);
          if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) continue;
          const material = part.material.clone();
          material.customProgramCacheKey = part.material.customProgramCacheKey;
          material.onBeforeCompile = part.material.onBeforeCompile;
          const geometry = sampleGeometry(part.geometry, name === 'body');
          const sample = new Mesh(geometry, material);
          sample.frustumCulled = false;
          this.samples.add(sample);
        }
      } finally {
        this.reflections.restore();
      }
    });
  }

  // Zero-area triangles use the real scene lights and output pass without drawing visible pixels.
  render(scene: Scene, draw: () => void): void {
    scene.add(this.samples);
    try {
      draw();
    } finally {
      this.samples.removeFromParent();
    }
  }

  dispose(): void {
    for (const sample of this.samples.children) {
      if (!(sample instanceof Mesh)) continue;
      sample.geometry.dispose();
      sample.material.dispose();
    }
    this.samples.clear();
    this.types.clear();
    this.reflections.dispose();
  }
}
