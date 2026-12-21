import { keepsVisibleDetail } from '../../graphics/mountain-camera';
import { forestFrame } from './forest-frame';
import { attachForestShadows } from './forest-shadows';
import { selectForestSlot } from './forest-view';
import * as T from 'three';
import { onChunkView } from '../../graphics/chunk-view-cull';
import type { ForestAssets } from './forest-assets';
import type { ForestPlanting, Tree } from './forest-planting';

const matrix = new T.Matrix4();
const sphere = new T.Sphere();
const origin = new T.Vector3();
const direction = new T.Vector3();
const byDistance = (a: Tree, b: Tree) => a.distance - b.distance;

// Near and far forest split on the same per-tree radius, so turning the camera never moves the seam.
export const forestHandoff = { origin: new T.Vector3(), reach: { value: 300 } };

export function forestSector(
  root: T.Group,
  group: T.Group,
  plants: ForestPlanting,
  assets: ForestAssets,
  mountain = 0,
  highway = false,
  illustrated = false
) {
  const { trees, triangles: allowance } = plants;
  if (!trees.length) return;
  const bounds = new T.Box3();
  for (const t of trees) bounds.expandByPoint(t.base);
  bounds.expandByScalar(25);
  if (assets.depth) attachForestShadows(group, trees, assets.depth, bounds, illustrated && !!assets.levels);
  function make(geo: T.BufferGeometry, mat: T.Material, capacity: number) {
    if (!capacity && assets.levels) return undefined;
    const mesh = new T.InstancedMesh(geo, mat, capacity);
    mesh.receiveShadow = false;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.boundingBox = bounds;
    mesh.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    group.add(mesh);
    return mesh;
  }
  const near = assets.models.map((model, i) =>
    make(model.geometry, model.material, assets.levels && i < 3 ? 0 : trees.filter((t) => t.model === i).length)
  );
  const costs = assets.models.map(m => m.geometry.index!.count / 3);
  const far = make(assets.quad, assets.material, assets.levels ? 0 : trees.length);
  const dynamic = [...near, far].filter((m) => m !== undefined);
  const candidates: Tree[] = [];
  const sectorBox = new T.Box3();
  const crowns = new T.Box3();
  for (const t of trees) {
    sphere.center.copy(t.base);
    sphere.center.y += t.height * .5;
    sphere.radius = t.height * 1.02;
    crowns.union(sphere.getBoundingBox(sectorBox));
  }
  const nearRange = 40 + 24 * mountain;
  const lowRange = 14 + 10 * mountain;
  onChunkView(root, (camera, frustum, offset, focus, frame, scene, view) => {
    const live = assets.levels && forestFrame(scene, assets);
    const stableView = keepsVisibleDetail(camera);
    live?.sector(offset, highway);
    for (const m of dynamic) {
      m.visible = false;
      m.count = 0;
    }

    if (focus) origin.copy(focus);
    else origin.copy(camera.position).sub(offset);
    const reach = camera instanceof T.PerspectiveCamera ? Math.min(300, camera.far - 20) : 300;
    forestHandoff.origin.copy(origin).add(offset);
    forestHandoff.reach.value = reach;
    if (!frustum.intersectsBox(sectorBox.copy(crowns).translate(offset)) || bounds.distanceToPoint(origin) > reach) {
      if (live) live.allowance += allowance;
      return;
    }
    candidates.length = 0;
    for (const tree of trees) {
      sphere.center.copy(tree.base).add(offset);
      sphere.center.y += tree.height * 0.5;
      sphere.radius = tree.height * 1.02;
      if (!frustum.intersectsSphere(sphere)) continue;
      tree.distance = origin.distanceTo(tree.base);
      if (tree.distance <= reach) candidates.push(tree);
    }
    candidates.sort(byDistance);
    const count = Math.min(candidates.length, Math.floor(allowance / 2));
    // Leave enough room for all prints so entering foliage never displaces a visible GLB.
    const budget = allowance - 2 * (stableView ? trees.length : count);
    const broadleafSlot = selectForestSlot(candidates, count, budget, costs, nearRange, lowRange, stableView, frame);
    let spare = budget;
    for (let i = 0; i < count; i++) {
      const t = candidates[i];
      if (t.close && (t.species !== 2 || t.model === broadleafSlot)) spare -= costs[t.model] - 2;
    }
    let treeAllowance = allowance;
    for (let i = 0; i < count; i++) {
      const t = candidates[i];
      const close = t.close && (t.species !== 2 || t.model === broadleafSlot);
      if (stableView) {
        t.lastView = frame;
        t.close = close;
      }
      matrix.makeRotationY(t.yaw).setPosition(t.base);
      let coverage = close ? 1 : 0;
      if (close && !stableView && !t.low && spare >= 2) {
        coverage = 1 - T.MathUtils.smoothstep(t.distance, nearRange - 15, nearRange - 2);
        if (coverage > 0 && coverage < 1) spare -= 2;
      }
      if (live && t.model < 3) {
        live.tree(t, (coverage > 0 ? costs[t.model] : 0) + (coverage < 1 ? 2 : 0), illustrated && view.anime);
        continue;
      }
      treeAllowance -= coverage ? costs[t.model] : 2;
      if (live && !coverage) {
        live.low(t);
        continue;
      }
      if (coverage > 0) {
        const m = near[t.model]!;
        const width = t.height * (t.girth ?? 1);
        matrix.scale(direction.set(width, t.height, width));
        matrix.elements[3] = coverage;
        m.setColorAt(m.count, t.tone);
        m.setMatrixAt(m.count++, matrix);
      }
      if (far && coverage < 1) {
        matrix.makeRotationY(t.yaw).setPosition(t.base);
        matrix.elements[3] = coverage;
        // The billboard shader reads atlas row, height and distance from the unused Y basis.
        matrix.elements[4] = 3 * t.model;
        matrix.elements[5] = t.height;
        matrix.elements[6] = t.distance;
        matrix.elements[7] = t.girth ?? 1;
        matrix.elements[13] += t.height * 0.5;
        far.setColorAt(far.count, t.tone);
        far.setMatrixAt(far.count++, matrix);
      }
    }
    if (live) live.allowance += treeAllowance;
    for (const m of dynamic) {
      if (!m.count) continue;
      m.visible = true;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.clearUpdateRanges();
      m.instanceColor!.addUpdateRange(0, m.count * 3);
      m.instanceColor!.needsUpdate = true;
    }
  });
  return { near, far };
}
