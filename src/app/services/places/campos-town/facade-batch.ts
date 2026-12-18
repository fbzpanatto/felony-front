import { facadeNight } from './facade-night';
import * as T from 'three';
import { afterChunkViews } from '../../graphics/chunk-view-cull';

type House = T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
const groups = new WeakMap<T.BufferGeometry,House[]>();
const capable = new WeakMap<T.Scene,boolean>();
const frames = new WeakMap<T.Scene,Map<House[],FacadeBatch>>();

export function detectMultiDraw(renderer: T.WebGLRenderer, scene: T.Scene) {
  if (!capable.has(scene)) capable.set(scene,renderer.extensions.has('WEBGL_multi_draw'));
}

export function groupFacades(models: House[]) {
  const compatible = models.filter(({ material:m,geometry:g }) =>
    m.map && m.map.matrix.equals(new T.Matrix3()) && m.color.getHex() === 0xffffff &&
    m.side === T.DoubleSide && !m.transparent && !m.alphaTest && !m.vertexColors &&
    !m.normalMap && !m.roughnessMap && !m.metalnessMap && !m.emissiveMap && !m.aoMap &&
    Math.fround(m.roughness) === Math.fround(models[0].material.roughness) && m.metalness === 0 && g.index &&
    Object.keys(g.attributes).sort().join() === 'normal,position,uv');
  if (compatible.length < 2 || compatible.length > 8) return;
  for (const model of compatible) groups.set(model.geometry,compatible);
}

function facadeMaterial(models: House[]) {
  const material = models[0].material.clone();
  material.customProgramCacheKey = () => 'campos-facades-' + models.length;
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'flat out float facadeSlot;\n' + shader.vertexShader.replace('#include <color_vertex>',
      '#include <color_vertex>\nfacadeSlot = vColor.a;');
    let uniforms = 'flat in float facadeSlot;\n', sample = '';
    for (let i=1; i<models.length; i++) {
      const name = 'facadeMap' + i;
      uniforms += 'uniform sampler2D ' + name + ';\n';
      shader.uniforms[name] = { value: models[i].material.map };
      sample += 'if (facadeSlot == ' + i + '.0) diffuseColor *= texture2D(' + name + ',vMapUv); else ';
    }
    // Opaque facade colors carry the texture slot in their otherwise unused alpha.
    shader.fragmentShader = uniforms + shader.fragmentShader
      .replace('#include <map_fragment>', sample +
        'diffuseColor *= texture2D(map,vMapUv);')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb;');
  };
  facadeNight(material, models.map(model => model.material.name));
  return material;
}

class FacadeBatch {
  readonly mesh: T.BatchedMesh;
  private readonly matrix = new T.Matrix4();
  private readonly tint = new T.Vector4();
  private count = 0;
  private allocated = 0;

  constructor(scene: T.Scene, private models: House[]) {
    const vertices = models.reduce((n,m) => n+m.geometry.getAttribute('position').count,0);
    const indices = models.reduce((n,m) => n+m.geometry.index!.count,0);
    const mesh = this.mesh = new T.BatchedMesh(128,vertices,indices,facadeMaterial(models));
    mesh.name = 'Campos · Fachadas';
    mesh.sortObjects = mesh.perObjectFrustumCulled = mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    for (const model of models) mesh.addGeometry(model.geometry);
    scene.add(mesh);
    afterChunkViews(scene, () => {
      for (let i=this.count; i<this.allocated; i++) mesh.setVisibleAt(i,false);
      mesh.visible = this.count > 0;
      this.count = 0;
    });
  }

  add(source: T.InstancedMesh) {
    const mesh = this.mesh, origin = source.parent!.position;
    if (this.count+source.count > mesh.maxInstanceCount || (this.count && !origin.equals(mesh.position))) return false;
    mesh.position.copy(origin);
    const id = this.models.findIndex(m => m.geometry === source.geometry);
    for (let i=0; i<source.count; i++) {
      const slot = this.count++;
      if (slot === this.allocated) {
        mesh.addInstance(id);
        this.allocated++;
      } else {
        // Three caches draw ranges until visibility changes, even when a slot changes geometry.
        if (mesh.getGeometryIdAt(slot) !== id) mesh.setVisibleAt(slot,false);
        mesh.setVisibleAt(slot,true);
        mesh.setGeometryIdAt(slot,id);
      }
      source.getMatrixAt(i,this.matrix);
      mesh.setMatrixAt(slot,this.matrix);
      const rgb = source.instanceColor!.array;
      this.tint.set(rgb[i*3],rgb[i*3+1],rgb[i*3+2],id);
      mesh.setColorAt(slot,this.tint);
    }
    source.visible = false;
    return true;
  }
}

export function drawFacade(scene: T.Scene, source: T.InstancedMesh) {
  const models = groups.get(source.geometry);
  if (!models || !capable.get(scene) || source.parent?.parent !== scene) return false;
  let batches = frames.get(scene);
  if (!batches) {
    batches = new Map();
    frames.set(scene,batches);
  }
  let batch = batches.get(models);
  if (!batch) {
    batch = new FacadeBatch(scene,models);
    batches.set(models,batch);
  }
  return batch.add(source);
}
