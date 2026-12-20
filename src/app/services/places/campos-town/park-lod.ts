import { batchTown } from './town-batches';
import * as T from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { onChunkView } from '../../graphics/chunk-view-cull';

export async function parkLevels(source: T.BufferGeometry, waterline: number) {
  const index = source.index;
  if (!index || !MeshoptSimplifier.supported) return [source];
  await MeshoptSimplifier.ready;
  const position = source.getAttribute('position'), uv = source.getAttribute('uv');
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    if (Math.max(position.getY(a),position.getY(b),position.getY(c)) < waterline) continue;
    kept.push(a,b,c);
  }
  const indices = new Uint32Array(kept);
  const levels = [source];
  for (const [ratio, error] of [[.48,.006],[.19,.018]]) {
    const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
      indices, position.array as Float32Array, 3, uv.array as Float32Array, 2, [.15,.15], null,
      Math.floor(indices.length * ratio / 3) * 3, error
    );
    if (!reduced.length || reduced.length >= levels.at(-1)!.index!.count) break;
    const geometry = new T.BufferGeometry();
    for (const [name,attr] of Object.entries(source.attributes)) geometry.setAttribute(name,attr);
    geometry.setIndex(new T.BufferAttribute(reduced,1));
    levels.push(geometry);
  }
  return levels;
}

export function parkDetail(distance: number, near: number, previous: number) {
  if (distance < near * (previous === 0 ? 1.1 : 1)) return 0;
  return distance < near * (previous === 2 ? 1.8 : 2) ? 1 : 2;
}

function drawList(root: T.Group, name: string, geometry: T.BufferGeometry, material: T.Material,
                  transforms: T.Matrix4[], colors?: number[]) {
  const mesh = new T.InstancedMesh(geometry,material,transforms.length);
  mesh.name = name;
  mesh.receiveShadow = true;
  mesh.visible = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const color = new T.Color();
  const order = new Int32Array(transforms.length).fill(-1);
  let dirty = false;
  function add(i: number) {
    const k = mesh.count++;
    if (order[k] === i) return;
    order[k] = i;
    mesh.setMatrixAt(k,transforms[i]);
    if (colors) mesh.setColorAt(k,color.setHex(colors[i]));
    dirty = true;
  }
  mesh.count = 0;
  for (let i = 0; i < transforms.length; i++) add(i);
  mesh.instanceColor?.setUsage(T.DynamicDrawUsage);
  // Bounds must include the entire batch even when the first frame shows only one instance.
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  root.add(mesh);
  function flush() {
    mesh.visible = mesh.count > 0;
    if (!dirty || !mesh.visible) return;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    dirty = false;
  }
  return { mesh, add, flush };
}

export interface ParkSection {
  start: number;
  split: number;
  end: number;
}

function sectionBounds(spots: T.Sphere[], sections: ParkSection[], whole: T.Sphere) {
  if (!sections.length) return [{start: 0, split: spots.length, end: spots.length, bounds: whole, distant: false}];
  const groups: (ParkSection & {bounds: T.Sphere; distant: boolean})[] = [];
  let first = 0;
  function add(start: number, split: number, end: number) {
    if (start === end) return;
    const bounds = spots[start].clone();
    for (let i=start+1; i<end; i++) bounds.union(spots[i]);
    groups.push({ start, split, end, bounds, distant: false });
  }
  for (const {start,split,end} of sections) {
    add(first,start,start);
    add(start,split,end);
    first = end;
  }
  add(first,spots.length,spots.length);
  return groups;
}

export function parkBatch(root: T.Group, name: string, levels: T.BufferGeometry[], material: T.Material,
                          transforms: T.Matrix4[], near: number, colors?: number[],
                          options: { sections?: ParkSection[]; splitFurniture?: boolean } = {}) {
  if (!transforms.length) return;
  const main = drawList(root,name,levels[0],material,transforms,colors);
  const separate = options.splitFurniture && transforms.length > 1 && levels.length > 1;
  const far = separate || (colors && levels.length > 1)
    ? drawList(root,name,separate ? levels[levels.length-1] : levels[1],material,transforms,colors) : undefined;
  const bounds = main.mesh.boundingSphere!;
  const sphere = new T.Sphere(), eye = new T.Vector3();
  const local = levels[0].boundingSphere!;
  const spots = transforms.map(matrix => local.clone().applyMatrix4(matrix));
  const detail = new Uint8Array(spots.length);
  const groups = sectionBounds(spots,options.sections ?? [],bounds);
  let level = 0;
  onChunkView(root,(camera,frustum,offset,focus,_frame,scene) => {
    const iso = camera instanceof T.OrthographicCamera;
    if (iso && focus) eye.copy(focus);
    else eye.copy(camera.position).sub(offset);
    sphere.copy(bounds).translate(offset);
    main.mesh.count = 0;
    if (far) far.mesh.count = 0;
    if (frustum.intersectsSphere(sphere) && eye.distanceToSquared(bounds.center) < (210+bounds.radius)**2) {
      const perspectiveScale = iso ? 1 : 2.41 / camera.projectionMatrix.elements[5];
      const zoom = iso ? Math.min(1, (camera.top-camera.bottom) / (54*camera.zoom)) : 1;
      let nearest = Infinity;
      const factor = perspectiveScale * zoom;
      for (const group of groups) {
        if (groups.length > 1) {
          sphere.copy(group.bounds).translate(offset);
          if (!frustum.intersectsSphere(sphere) || eye.distanceToSquared(group.bounds.center) > (210+sphere.radius)**2) continue;
        }
        if (group.split < group.end) {
          const range = (eye.distanceTo(group.bounds.center)-group.bounds.radius)*factor;
          group.distant = range > (group.distant ? 56 : 64);
        }
        const end = group.distant ? group.end : group.split;
        for (let i=group.distant ? group.split : group.start; i<end; i++) {
          const spot = spots[i];
          sphere.copy(spot).translate(offset);
          if (!frustum.intersectsSphere(sphere)) continue;
          const distance = eye.distanceTo(spot.center);
          if (distance > 210+spot.radius) continue;
          const range = distance * factor;
          if (far) {
            detail[i] = parkDetail(range,near,detail[i]);
            if (colors && detail[i] === 2 && spot.radius < .26) continue;
            if (detail[i] >= (separate ? levels.length-1 : 1)) {
              far.add(i);
              continue;
            }
          }
          nearest = Math.min(nearest,range);
          main.add(i);
        }
      }
      if ((!far || separate) && main.mesh.count) {
        level = parkDetail(nearest,near,level);
        main.mesh.geometry = levels[Math.min(level,levels.length-1)];
      }
    }
    main.flush();
    far?.flush();
    batchTown(scene,main.mesh);
    if (far) batchTown(scene,far.mesh);
  });
}
