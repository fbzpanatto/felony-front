import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { PILOT_SUN_DIR } from '../../models/pilot-daylight';
import { applyIsoFrustum, createSceneLights, SunShadowFollow } from './scene-rig';

describe('Isometric view limits', () => {
  it('frames the menu car off center and clears both offsets on entering play', () => {
    const camera = new THREE.OrthographicCamera();
    const center = new THREE.Vector3();
    applyIsoFrustum(camera, CONFIG.CAM_ISO_D / 1.4, 16 / 9, .16, -.027);
    const menu = center.clone().project(camera);
    expect(menu.x).toBeCloseTo(.32);
    expect(menu.y).toBeCloseTo(.054);
    applyIsoFrustum(camera, CONFIG.CAM_ISO_D, 16 / 9);
    const game = center.project(camera);
    expect(game.x).toBeCloseTo(0);
    expect(game.y).toBeCloseTo(0);
  });

  it('caps both dimensions even with an old third-person zoom or a wide viewport', () => {
    for (const aspect of [9 / 16, 16 / 9, 21 / 9, 32 / 9]) {
      const cam = new THREE.OrthographicCamera();
      applyIsoFrustum(cam, CONFIG.CAM_ISO_D_FAST * 2.5, aspect);
      expect(cam.top).toBeLessThanOrEqual(CONFIG.CAM_ISO_D_FAST * CONFIG.CAM_ISO_ZOOM_MAX);
      expect(cam.right).toBeLessThanOrEqual(CONFIG.CAM_ISO_HALF_WIDTH_MAX);
      expect(cam.right / cam.top).toBeCloseTo(aspect);
    }
  });

  it('preserves the default 16:9 view and zooming in', () => {
    const cam = new THREE.OrthographicCamera();
    for (const d of [CONFIG.CAM_ISO_D, CONFIG.CAM_ISO_D * 0.3]) {
      applyIsoFrustum(cam, d, 16 / 9);
      expect(cam.top).toBe(d);
      expect(cam.right).toBeCloseTo(d * 16 / 9);
    }
  });
});

describe('SunShadowFollow', () => {
  function create(mapSize: number) {
    const { sun } = createSceneLights(new THREE.Scene());
    sun.shadow.mapSize.set(mapSize, mapSize);
    const renderer = { shadowMap: { enabled: true, needsUpdate: false } };
    const view = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 2000);
    const follow = new SunShadowFollow();
    function update(x: number, d = 18, aspect = 16 / 9): boolean {
      view.position.set(x + 42, 50, 42);
      view.lookAt(x, 0, 0);
      applyIsoFrustum(view, d, aspect);
      renderer.shadowMap.needsUpdate = false;
      return follow.update(sun, renderer as unknown as THREE.WebGLRenderer, PILOT_SUN_DIR, x, 0, view);
    }
    return { sun, renderer, update };
  }

  for (const mapSize of [1024, 2048]) {
    it(`reuses the position across nearby snaps at ${mapSize}px, without invalidating static shadows`, () => {
      const { sun, renderer, update } = create(mapSize);
      expect(update(0)).toBeTrue();
      const first = sun.shadow.matrix.clone();
      expect(update(-4.2)).toBeFalse();
      expect(update(-8.3)).toBeFalse();
      expect(sun.shadow.matrix.equals(first)).toBeTrue();
      expect(renderer.shadowMap.needsUpdate).toBeFalse();
      expect(update(-17)).toBeTrue();
      expect(sun.shadow.matrix.equals(first)).toBeFalse();
      expect(sun.shadow.mapSize.x).toBe(mapSize);
    });
  }

  it('recentres before rendering when a wider view would lose coverage', () => {
    const { sun, update } = create(2048);
    update(0);
    expect(update(4.2)).toBeFalse();
    const before = sun.shadow.matrix.clone();
    expect(update(4.2, CONFIG.CAM_ISO_D_FAST, 21 / 9)).toBeTrue();
    expect(sun.shadow.matrix.equals(before)).toBeFalse();
    expect(sun.shadow.camera.position.equals(sun.position)).toBeTrue();
  });

  it('recentres for a teleport or a shadow resolution change', () => {
    const { sun, update } = create(1024);
    update(0);
    expect(update(400)).toBeTrue();
    expect(Math.abs(sun.target.position.x - 400)).toBeLessThan(11);
    sun.shadow.mapSize.set(2048, 2048);
    expect(update(400)).toBeTrue();
  });
});
