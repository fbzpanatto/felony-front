import { MountainCamera } from '../graphics/mountain-camera';
import * as THREE from 'three';
import { renderOrigin } from '../graphics/render-origin';
import { SpawnView } from './spawn-view';

describe('Police spawn visibility', () => {
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
    new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  let camera: THREE.Camera | null;
  let solids: THREE.Box3[];
  let view: SpawnView;

  beforeEach(() => {
    camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 2000);
    camera.position.set(0, 4, -10);
    camera.lookAt(0, 1.5, 0);
    solids = [];
    view = new SpawnView(() => camera, () => [{ spawnOccluders: solids }]);
  });

  it('keeps drive camera cutaways clear even behind opaque boxes', () => {
    camera = new MountainCamera(60, 16 / 9, 0.5, 2000);
    camera.position.set(0, 4, -10);
    camera.lookAt(0, 1.5, 0);
    solids.push(box(-10, 0, 30, 10, 20, 50));
    expect(view.hidden(0, 100, 5)).toBeFalse();
    expect(view.hidden(0, -100, 5)).toBeTrue();
  });

  it('rejects an open street ahead and allows an unseen street behind', () => {
    expect(view.hidden(0, 100, 5)).toBeFalse();
    expect(view.hidden(0, -100, 5)).toBeTrue();
  });

  it('checks visibility at the actual road height after rebasing in Campos', () => {
    const saved = { ...renderOrigin };
    try {
      renderOrigin.x = 4800;
      renderOrigin.z = -48000;
      camera!.position.y += 982;
      expect(view.hidden(4800, -47900, 5, 982)).toBeFalse();
      expect(view.hidden(4800, -48100, 5, 982)).toBeTrue();
    } finally {
      Object.assign(renderOrigin, saved);
    }
  });

  it('waits for a valid camera instead of spawning during a camera switch', () => {
    camera = null;
    expect(view.hidden(0, -100, 5)).toBeFalse();
  });

  it('allows a whole vehicle behind an opaque building, then reveals it as the corner opens', () => {
    solids.push(box(-20, 0, 30, 20, 20, 50));
    expect(view.hidden(0, 100, 5)).toBeTrue();
    camera!.position.x = 50;
    camera!.lookAt(0, 1.5, 100);
    expect(view.hidden(0, 100, 5)).toBeFalse();
  });

  it('rejects a spawn when only the centre is occluded or the roof is exposed', () => {
    solids.push(box(-1, 0, 30, 1, 20, 50));
    expect(view.hidden(0, 100, 5)).toBeFalse();
    solids[0] = box(-20, 0, 30, 20, 2, 50);
    expect(view.hidden(0, 100, 5)).toBeFalse();
  });

  it('does not use buildings beyond the candidate as cover', () => {
    solids.push(box(-50, 0, 150, 50, 30, 200));
    expect(view.hidden(0, 100, 5)).toBeFalse();
  });

  it('checks the entire roadblock, not only its centre', () => {
    solids.push(box(-10, 0, 30, 10, 20, 50));
    expect(view.hidden(0, 100, 5)).toBeTrue();
    expect(view.hidden(0, 100, 25)).toBeFalse();
  });

  it('protects the portion of a car that crosses the screen edge', () => {
    camera = new THREE.OrthographicCamera(-40, 40, 40, -40, 0.1, 500);
    camera.position.set(0, 100, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    expect(view.hidden(45, 0, 5)).toBeFalse();
    expect(view.hidden(60, 0, 5)).toBeTrue();
  });

  it('uses parallel rays for an isometric camera and respects building height', () => {
    camera = new THREE.OrthographicCamera(-100, 100, 60, -60, -100, 2000);
    camera.position.set(42, 50, 42);
    camera.lookAt(0, 0, 0);
    solids.push(box(15, 0, 15, 50, 60, 50));
    expect(view.hidden(0, 0, 5)).toBeTrue();
    solids[0].max.y = 5;
    expect(view.hidden(0, 0, 5)).toBeFalse();
  });
});
