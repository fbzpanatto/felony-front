import { animeTreeCards } from './anime-tree-cards';
import { registerCampos } from '../../graphics/campos-anime';
import * as T from 'three';
import { CAMPOS_TOP as TOP, TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { afterChunkViews, skipInMirrors } from '../../graphics/chunk-view-cull';
import { RELIEF_RANGE as RANGE, reliefMaterial, reliefProjection, reliefView } from './valley-haze';
import type { ForestAssets } from './forest-assets';
import { forestHandoff } from './forest-sector';
import type { FarTree } from './far-trees';
import type { TownPack } from './town-pack';

const STEP = 40;
const NX = W / STEP, NZ = D / STEP;
const STRIDE = NX + 1;
const PER_TILE = 6 * NX * NZ;
const STRETCH = 500;
/** Half the card of the tallest tree. */
const TALLEST = 16;

export function townRelief(pack: TownPack, scene: T.Scene) {
  if (pack.campos) registerCampos(scene, (i,j) => !!pack.tile(i,j));
  const tiles = pack.manifest.tiles;
  const vertices = new Float32Array(tiles.length * STRIDE * (NZ + 1) * 3);
  const Elements = vertices.length / 3 > 65535 ? Uint32Array : Uint16Array;
  const full = new Elements(tiles.length * PER_TILE);
  const point = new T.Vector3();
  let vertex = 0, cursor = 0;
  const blocks = tiles.map(({ i, j }) => {
    const tile = pack.tile(i,j)!;
    const box = new T.Box3();
    const start = cursor;
    for (let row = 0; row <= NZ; row++) {
      for (let col = 0; col <= NX; col++) {
        const x = tile.minX + col * STEP, z = tile.minZ + row * STEP;
        point.set(x, pack.naturalHeight(tile,x,z), z);
        point.toArray(vertices, vertex * 3);
        box.expandByPoint(point);
        if (row && col) {
          const a = vertex - STRIDE - 1;
          full[cursor++] = a;
          full[cursor++] = vertex - 1;
          full[cursor++] = vertex;
          full[cursor++] = a;
          full[cursor++] = vertex;
          full[cursor++] = a + 1;
        }
        vertex++;
      }
    }
    return { sphere: box.getBoundingSphere(new T.Sphere()), start, visible: false };
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(vertices,3));
  const index = new T.BufferAttribute(full.slice(),1).setUsage(T.DynamicDrawUsage);
  geo.setIndex(index);
  geo.setDrawRange(0,0);
  geo.computeVertexNormals();
  const mesh = new T.Mesh(geo, reliefMaterial(RANGE));
  mesh.name = 'Campos · Valley';
  mesh.position.set(TOP.x,TOP.y,TOP.z);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 9900;
  scene.add(mesh);

  const offset = new T.Vector3(), eye = new T.Vector3();
  const inView = ({ planes }: T.Frustum, { center, radius }: T.Sphere): boolean => {
    // The near plane looks straight ahead.
    const depth = point.subVectors(center, eye).dot(planes[5].normal);
    if (depth + radius < 105 || depth - radius >= RANGE) return false;
    return besideView({ planes }, point.addVectors(center, offset), radius);
  };
  afterChunkViews(scene, (camera, frustum) => {
    mesh.visible = false;
    if (!(camera instanceof T.PerspectiveCamera)) return;
    mesh.material.uniforms['streetFar'].value = camera.far;
    if (scene.fog) mesh.material.uniforms['horizon'].value.copy(scene.fog.color);
    offset.addVectors(scene.position, mesh.position);
    reliefView.origin.value.copy(offset);
    eye.subVectors(camera.position, offset);
    if (!pack.tile(Math.round(eye.x/W), Math.round(eye.z/D))) return;
    let changed = false;
    for (const block of blocks) {
      const visible = inView(frustum, block.sphere) || frustum.behind.some(view => inView(view, block.sphere));
      if (visible === block.visible) continue;
      block.visible = visible;
      changed = true;
    }
    if (changed) {
      let count = 0;
      for (const block of blocks) {
        if (!block.visible) continue;
        index.array.set(full.subarray(block.start, block.start + PER_TILE),count);
        count += PER_TILE;
      }
      geo.setDrawRange(0,count);
      index.clearUpdateRanges();
      index.addUpdateRange(0,count);
      index.needsUpdate = true;
    }
    mesh.visible = geo.drawRange.count > 0;
  });
  return mesh;
}

/** The four side planes apply to both cameras. The chase camera clips the street at 220 m. */
function besideView({ planes }: Pick<T.Frustum, 'planes'>, center: T.Vector3, radius: number): boolean {
  for (let i = 0; i < 4; i++) if (planes[i].distanceToPoint(center) < -radius) return false;
  return true;
}

export function farForest(relief: T.Mesh<T.BufferGeometry, T.ShaderMaterial>, assets: ForestAssets, trees: FarTree[]) {
  const material = assets.material.clone();
  const base = assets.material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    base.call(assets.material, shader, renderer);
    shader.uniforms['streetFar'] = relief.material.uniforms['streetFar'];
    shader.uniforms['forestOrigin'] = { value: forestHandoff.origin };
    shader.uniforms['forestReach'] = forestHandoff.reach;
    shader.vertexShader = 'uniform float streetFar;\nuniform vec3 forestOrigin;\nuniform float forestReach;\n' + shader.vertexShader.replace(
      'gl_Position=projectionMatrix*mvPosition;',
      'gl_Position=projectionMatrix*mvPosition;\nfloat reliefDepth=-mvPosition.z;\n' + reliefProjection(RANGE) +
      'vec3 treeBase = (modelMatrix * vec4(instanceMatrix[3].xyz - vec3(0., .5 * instanceMatrix[1].y, 0.), 1.)).xyz;\n' +
      `if (reliefDepth > ${RANGE.toFixed(1)} || distance(treeBase, forestOrigin) < forestReach) gl_Position = vec4(0., 0., 2., 1.);\n`);
  };
  if (!trees.length) return;
  // The video card reads every tree it is handed, in the picture or not, so each stretch of valley is its own mesh.
  const stretches = new Map<string, FarTree[]>();
  for (const t of trees) {
    const key = Math.floor(t.x / STRETCH) + ',' + Math.floor(t.z / STRETCH);
    const stretch = stretches.get(key);
    if (stretch) stretch.push(t);
    else stretches.set(key, [t]);
  }
  const matrix = new T.Matrix4(), tone = new T.Color(), box = new T.Box3(), point = new T.Vector3();
  const stands = [...stretches.values()].map(stand => {
    const mesh = new T.InstancedMesh<T.BufferGeometry, T.Material>(assets.quad, material, stand.length);
    mesh.name = 'Campos · Far forest';
    mesh.frustumCulled = false;
    mesh.renderOrder = relief.renderOrder + 1;
    box.makeEmpty();
    stand.forEach((t, n) => {
      const m = matrix.makeRotationY(t.yaw).setPosition(t.x, t.y, t.z);
      // The billboard shader reads atlas row, height and girth from the unused Y basis.
      m.elements[11] = 1;
      m.elements[4] = 3 * t.model;
      m.elements[5] = t.height;
      m.elements[6] = 0;
      m.elements[7] = t.girth;
      m.elements[13] += t.height * .5;
      mesh.setMatrixAt(n, m);
      mesh.setColorAt(n, tone.setRGB(t.r, t.g, t.b));
      box.expandByPoint(point.set(t.x, t.y + t.height * .5, t.z));
    });
    relief.add(mesh);
    return { mesh, sphere: box.expandByScalar(TALLEST).getBoundingSphere(new T.Sphere()) };
  });
  if (!(relief.parent instanceof T.Scene)) return;
  let ink: T.ShaderMaterial | undefined;
  const origin = new T.Vector3(), eye = new T.Vector3();
  afterChunkViews(relief.parent, (camera, frustum, anime) => {
    if (!relief.visible) return;
    if (anime) ink ??= animeTreeCards({ streetFar: relief.material.uniforms['streetFar'], ...forestHandoff });
    origin.setFromMatrixPosition(relief.matrixWorld);
    eye.setFromMatrixPosition(camera.matrixWorld).sub(origin);
    for (const { mesh, sphere } of stands) {
      mesh.material = anime ? ink! : material;
      mesh.visible = sphere.distanceToPoint(eye) < RANGE && besideView(frustum, point.addVectors(sphere.center, origin), sphere.radius);
    }
  });
  for (const { mesh } of stands) skipInMirrors(relief.parent, mesh);
}
