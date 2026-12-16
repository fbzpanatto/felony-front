import * as T from 'three';
import { ChunkViewCull, VIEW_MARGIN } from '../../graphics/chunk-view-cull';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { roadView } from './road-view';

describe('Road camera culling', () => {
  function setup() {
    const scene = new T.Scene();
    const root = new T.Group();
    root.userData[STATIC_SHADOW] = true;
    root.position.x = 500;
    scene.position.x = -500;
    scene.add(root);
    scene.updateMatrixWorld(true);
    const iso = new T.OrthographicCamera(-10, 10, 10, -10, .1, 200);
    iso.position.z = 40;
    const view = new ChunkViewCull();
    return { scene, root, iso, view };
  }

  it('keeps the margin, tint and order across zoom, walking and perspective switches', () => {
    const { scene, root, iso, view } = setup();
    const batch = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 3);
    [80, 10 + VIEW_MARGIN, 0].forEach((x, i) => {
      batch.setMatrixAt(i, new T.Matrix4().makeTranslation(x, 0, 0));
      batch.setColorAt(i, new T.Color().setRGB(i / 2, 1, 1));
    });
    root.add(batch);
    roadView(root, batch);
    function check(camera: T.Camera, positions: number[], red: number[]) {
      view.hide(scene, camera);
      expect(batch.count).toBe(positions.length);
      positions.forEach((x, i) => {
        expect(batch.instanceMatrix.array[16 * i + 12]).toBe(x);
        expect(batch.instanceColor!.getX(i)).toBe(red[i]);
      });
      view.show();
    }
    check(iso, [10 + VIEW_MARGIN, 0], [.5, 1]);
    const version = batch.instanceMatrix.version;
    check(iso, [10 + VIEW_MARGIN, 0], [.5, 1]);
    expect(batch.instanceMatrix.version).toBe(version);
    iso.zoom = 2;
    iso.updateProjectionMatrix();
    check(iso, [0], [1]);
    iso.position.x = 80;
    check(iso, [80], [0]);
    check(new T.PerspectiveCamera(), [80, 10 + VIEW_MARGIN, 0], [0, .5, 1]);
  });

  it('clips opted-in frontage instances in perspective and restores them after turning', () => {
    const { scene, root, view } = setup();
    const batch = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 2);
    for (const [i,x] of [0,80].entries()) batch.setMatrixAt(i, new T.Matrix4().makeTranslation(x,0,0));
    root.add(batch);
    roadView(root, batch, true);
    const camera = new T.PerspectiveCamera(55,1,.1,200);
    camera.position.z = 40;
    for (const x of [0,80,0]) {
      camera.position.x = x;
      camera.updateMatrixWorld();
      view.hide(scene,camera);
      expect(batch.count).toBe(1);
      expect(batch.instanceMatrix.array[12]).toBe(x);
      view.show();
    }
  });

  it('restores offscreen casters for the shadow pass and on camera return', () => {
    const { scene, root, iso, view } = setup();
    const mesh = new T.Mesh(new T.BoxGeometry(1, 1, 120).translate(40, 0, 0));
    mesh.castShadow = true;
    root.add(mesh, new T.Mesh(new T.BoxGeometry()));
    roadView(root, mesh);
    view.hide(scene, iso);
    expect(root.visible).toBeTrue();
    expect(mesh.visible).toBeFalse();
    view.reveal();
    expect(mesh.visible).toBeTrue();
    view.conceal();
    expect(mesh.visible).toBeFalse();
    view.show();
    iso.position.x = 40;
    view.hide(scene, iso);
    expect(mesh.visible).toBeTrue();
    view.show();
  });
});
