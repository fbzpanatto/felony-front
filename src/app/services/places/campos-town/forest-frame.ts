import { keepsVisibleDetail, MountainCamera } from '../../graphics/mountain-camera';
import * as T from 'three';
import { afterChunkViews, onChunkView } from '../../graphics/chunk-view-cull';
import type { ForestAssets } from './forest-assets';
import type { Tree } from './forest-planting';
import { treeBatch, type Plant } from './lod-batch';
import { facingTriangles } from './lod-facing';
import { terrainBlocks, type TerrainBlocks } from './lod-terrain';
import { transitionPlanner } from './lod-transition';

const frames = new WeakMap<T.Scene, ForestFrame>();
const bySize = (a: Plant, b: Plant) => a.distance / a.size - b.distance / b.size;

export function forestFrame(scene: T.Scene, assets: ForestAssets) {
  let frame = frames.get(scene);
  if (!frame && assets.levels) {
    frame = new ForestFrame(scene, assets, assets.levels);
    frames.set(scene, frame);
  }
  return frame;
}

export function forestStats(scene: T.Scene) {
  return frames.get(scene)?.stats;
}

export function forestTerrain(root: T.Group, mesh: T.Mesh, assets?: ForestAssets | null, creditTrees = true) {
  if (!assets?.levels) return;
  const blocks = { ...terrainBlocks(mesh), creditTrees };
  onChunkView(root, (_, __, ___, ____, _____, scene) => forestFrame(scene, assets)?.terrain.add(blocks));
}

type FrameBlocks = TerrainBlocks & { creditTrees: boolean };

class ForestFrame {
  readonly parent = new T.Group();
  readonly terrain = new Set<FrameBlocks>();
  private readonly previous = new Set<FrameBlocks>();
  private readonly plants: Plant[] = [];
  private readonly floor: Plant[] = [];
  private readonly solid: Plant[] = [];
  private readonly plan = transitionPlanner();
  private readonly costs: number[][];
  private readonly facing: ReturnType<typeof facingTriangles>;
  private readonly draw: ReturnType<typeof treeBatch>;
  private readonly offset = new T.Vector3();
  private readonly delta = new T.Vector3();
  private readonly shadow = new T.Frustum();
  private readonly projection = new T.Matrix4();
  private readonly matrix = new T.Matrix4();
  private ground?: T.InstancedMesh;
  allowance = 0;
  private budget = 0;
  private highwayOnly = true;
  stats?: {
    levels: number[]; total: number; ground: number; saved: number; remaining: number;
    bands: number[][]; transition: ReturnType<ReturnType<typeof transitionPlanner>>['stats'];
  };

  constructor(private scene: T.Scene, private assets: ForestAssets, models: T.BufferGeometry[][]) {
    this.parent.name = 'SP-123 / Campos forest';
    this.draw = treeBatch(assets, this.parent, models);
    this.facing = facingTriangles(models);
    this.costs = models.map(levels => [...levels.map(geo => geo.index!.count / 3), 2]);
    scene.add(this.parent);
    afterChunkViews(scene, (camera, frustum) => this.finish(camera, frustum));
  }

  sector(offset: T.Vector3, highway = false) {
    this.highwayOnly &&= highway;
    if (!this.plants.length && !this.floor.length) this.parent.position.subVectors(offset, this.scene.position);
    this.delta.subVectors(offset, this.scene.position).sub(this.parent.position);
  }

  tree(t: Tree, triangles: number) {
    const origin = t.base.clone().add(this.delta);
    this.plants.push({ key: (origin.x + this.parent.position.x).toFixed(3) + ',' + (origin.z + this.parent.position.z).toFixed(3), origin, model: t.model, size: t.height, girth: t.girth,
      yaw: t.yaw, tone: t.tone, distance: t.distance, level: 2 });
    this.budget += triangles;
  }

  low(t: Pick<Tree,'base' | 'height' | 'yaw' | 'model' | 'tone' | 'distance'>, coverage = 1) {
    this.floor.push({ key: '', coverage, origin: t.base.clone().add(this.delta), size: t.height, model: t.model,
      yaw: t.yaw, tone: t.tone, distance: t.distance, level: 2 });
  }

  private groundCover() {
    const count = this.floor.length;
    if (!count) {
      if (this.ground) this.ground.visible = false;
      return;
    }
    if (!this.ground || count > this.ground.instanceMatrix.count) {
      if (this.ground) {
        this.parent.remove(this.ground);
        this.ground.dispose();
      }
      this.ground = new T.InstancedMesh(this.assets.quad, this.assets.material, T.MathUtils.ceilPowerOfTwo(Math.max(count, 512)));
      this.ground.frustumCulled = false;
      this.ground.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.parent.add(this.ground);
    }
    const mesh = this.ground;
    mesh.visible = true;
    mesh.count = count;
    for (let i = 0; i < count; i++) {
      const t = this.floor[i];
      const m = this.matrix.makeRotationY(t.yaw).setPosition(t.origin);
      m.elements[11] = t.coverage ?? 1;
      m.elements[4] = 3 * t.model;
      m.elements[5] = t.size;
      m.elements[6] = t.distance;
      m.elements[7] = t.girth ?? 1;
      m.elements[13] += t.size * .5;
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, t.tone);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }

  private clipTerrain(eye: T.Frustum) {
    let saved = 0;
    for (const blocks of this.previous) if (!this.terrain.has(blocks)) blocks.restore();
    this.previous.clear();
    if (!this.plants.length) {
      for (const blocks of this.terrain) blocks.restore();
      this.terrain.clear();
      return 0;
    }
    const light = this.scene.children.find((m): m is T.DirectionalLight => m instanceof T.DirectionalLight && m.castShadow);
    const camera = light?.shadow.camera;
    if (camera) this.shadow.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const blocks of this.terrain) {
      const clipped = blocks.update(eye, camera ? this.shadow : undefined);
      if (blocks.creditTrees) saved += clipped;
      this.previous.add(blocks);
    }
    this.terrain.clear();
    return saved;
  }

  private finish(camera: T.Camera, eye: T.Frustum) {
    const reuse = this.highwayOnly || camera instanceof T.PerspectiveCamera;
    this.highwayOnly = true;
    const saved = this.clipTerrain(eye);
    this.parent.visible = !!(this.plants.length || this.floor.length);
    const ground = this.floor.length;
    const plants = this.plants;
    if (!plants.length) {
      this.groundCover();
      this.draw([]);
      this.stats = { transition: { starts: 0, finished: 0, immediate: 0, rawChanges: 0, blending: 0 },
        levels: [0,0,0], bands: [[0,0],[0,0],[0,0]], saved, remaining: 0, total: 0, ground };
      this.floor.length = this.budget = this.allowance = 0;
      return;
    }
    plants.sort(bySize);
    this.offset.addVectors(this.parent.position, this.scene.position);
    let budget = this.budget + saved;
    const tight = budget < plants.length * 75;
    if (tight) {
      for (const plant of plants) plant.facing = [];
    }
    const minimumTotal = plants.length * 2;
    // Preserve all crowns even when a single sector has no off-screen terrain.
    budget = Math.max(budget, Math.min(minimumTotal, this.allowance + saved)) - minimumTotal;
    const result = this.plan(plants, this.costs, Math.max(0, Math.min(budget, 40000)), true,
      (plant, level) => this.facing(plant, camera, this.offset, level), keepsVisibleDetail(camera), camera instanceof MountainCamera);
    for (const list of [plants, result.transitions]) {
      for (const plant of list) {
        if (plant.level === 2) this.floor.push(plant);
        else if (plant.level >= 0) this.solid.push(plant);
      }
    }
    this.groundCover();
    this.draw(this.solid, reuse);
    this.solid.length = 0;
    const levels = [0, 0, 0], bands = [[0, 0], [0, 0], [0, 0]];
    for (const t of plants) {
      const band = bands[t.distance < 40 ? 0 : t.distance < 100 ? 1 : 2];
      band[0]++;
      if (t.level < 0) continue;
      levels[t.level]++;
      band[1]++;
    }
    this.stats = { transition: result.stats, levels, bands, saved, remaining: result.budget,
      total: plants.length, ground };
    plants.length = this.floor.length = this.budget = this.allowance = 0;
  }
}
