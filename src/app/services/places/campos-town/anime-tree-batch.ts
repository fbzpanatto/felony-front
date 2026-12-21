import * as T from 'three';
import { serraInk } from '../real-road/serra-ink';
import type { Plant } from './lod-batch';
import { TREE_HEIGHT, townTreeModels } from './anime-trees';

export const TREE_BUDGET = 40000;

export class AnimeTreeBatch {
  private readonly meshes: T.InstancedMesh[];
  private readonly matrix = new T.Matrix4();
  private readonly scale = new T.Vector3();
  readonly costs: number[][];

  constructor(parent: T.Group) {
    const models = townTreeModels();
    const [near, mid, pine, broad] = models.map(g => g.index!.count / 3);
    this.costs = [[near, mid, 2], [pine, pine, 2], [broad, broad, 2]];
    this.meshes = models.map((geometry, i) => {
      const capacity = Math.ceil(TREE_BUDGET / (geometry.index!.count / 3 - 2));
      const mesh = new T.InstancedMesh(geometry, serraInk(), capacity);
      mesh.receiveShadow = true;
      mesh.name = ['Araucária', 'Araucária média', 'Pinheiro', 'Copa larga'][i];
      mesh.visible = mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      parent.add(mesh);
      return mesh;
    });
  }

  add(plant: Plant): void {
    const species = plant.model;
    const mesh = this.meshes[species === 0 ? plant.level : species + 1];
    const height = plant.size / TREE_HEIGHT;
    const width = height * (plant.girth ?? 1);
    this.matrix.makeRotationY(plant.yaw).scale(this.scale.set(width, height, width)).setPosition(plant.origin);
    this.matrix.elements[3] = plant.coverage ?? 1;
    mesh.setColorAt(mesh.count, plant.tone);
    mesh.setMatrixAt(mesh.count++, this.matrix);
  }

  begin(): void {
    for (const mesh of this.meshes) {
      mesh.count = 0;
      mesh.visible = false;
    }
  }

  finish(): void {
    for (const mesh of this.meshes) {
      if (!mesh.count) continue;
      mesh.visible = true;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
    }
  }
}
