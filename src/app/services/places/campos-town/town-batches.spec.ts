import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { batchTown } from './town-batches';
import { compactLevels } from './town-geometry';
import { detectMultiDraw, drawFacade, groupFacades } from './facade-batch';

describe('Campos shared draws', () => {
  it('welds exact tuples across shared LOD buffers without merging UV or normal seams', () => {
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(12),3));
    g.setAttribute('normal',new T.Float32BufferAttribute([0,1,0, 0,1,0, 0,1,0, 1,0,0],3));
    g.setAttribute('uv',new T.Float32BufferAttribute([0,0, 0,0, 1,0, 0,0],2));
    g.setIndex([0,2,3, 1,2,3]);
    const lod = new T.BufferGeometry();
    for (const [key,attr] of Object.entries(g.attributes)) lod.setAttribute(key,attr);
    lod.setIndex([1,2,3]);
    compactLevels([g,lod]);
    expect(g.getAttribute('position').count).toBe(3);
    expect(lod.getAttribute('uv')).toBe(g.getAttribute('uv'));
    expect(Array.from(lod.index!.array)).toEqual([0,1,2]);
    expect(Array.from(g.index!.array)).toEqual([0,1,2,0,1,2]);
  });

  it('batches matching tiles and drops all instances after unloading', () => {
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(), view = new ChunkViewCull();
    const geometry = new T.BoxGeometry(), material = new T.MeshStandardMaterial();
    for (const x of [2,5]) {
      const tile = new T.Group(), mesh = new T.InstancedMesh(geometry,material,1);
      scene.add(tile);
      tile.add(mesh);
      mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(x,0,0));
      batchTown(scene,mesh);
    }
    view.hide(scene,camera);
    const combined = scene.children.at(-1) as T.InstancedMesh;
    expect(combined.count).toBe(2);
    expect(combined.instanceMatrix.array[28]).toBe(5);
    view.show();
    view.hide(scene,camera);
    expect(combined.visible).toBeFalse();
  });

  it('preserves the fallback and switches geometry at constant visible count', () => {
    const scene = new T.Scene(), tile = new T.Group(), camera = new T.PerspectiveCamera();
    const view = new ChunkViewCull();
    scene.add(tile);
    const models = [1,2].map(width => new T.Mesh(new T.BoxGeometry(width),
      new T.MeshStandardMaterial({ side:T.DoubleSide, map:new T.Texture() })));
    groupFacades(models);
    const sources = models.map(model => {
      const mesh = new T.InstancedMesh(model.geometry,model.material,1);
      mesh.setColorAt(0,new T.Color());
      tile.add(mesh);
      return mesh;
    });
    expect(drawFacade(scene,sources[0])).toBeFalse();
    detectMultiDraw({extensions:{has:()=>true}} as unknown as T.WebGLRenderer,scene);
    for (const [id,source] of sources.entries()) {
      expect(drawFacade(scene,source)).toBeTrue();
      view.hide(scene,camera);
      const shared = scene.children.at(-1) as T.BatchedMesh;
      expect(shared.getGeometryIdAt(0)).toBe(id);
      expect(shared.getVisibleAt(0)).toBeTrue();
      view.show();
    }
  });
});
