import * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';
import { ChunkViewCull } from './chunk-view-cull';
import { markStaticShadowDirty, ShadowCache, STATIC_SHADOW } from './shadow-cache';

function fixture() {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(), camera = new THREE.OrthographicCamera();
  const city = new THREE.Group(), traffic = new THREE.Group();
  city.userData[STATIC_SHADOW] = true;
  scene.add(city, traffic);
  const target = new THREE.WebGLRenderTarget(64, 64, { depthTexture: new THREE.DepthTexture(64, 64) });
  const draws: THREE.Object3D[][] = [];
  let copies = 0;
  const renderer = {
    shadowMap: {
      enabled: true, autoUpdate: false, needsUpdate: false,
      render(_lights: THREE.Light[], pass: THREE.Scene) {
        if (!this.needsUpdate) return;
        sun.shadow.map = target;
        renderer.clear();
        draws.push([...pass.children]);
        this.needsUpdate = false;
      },
    },
    clear() {}, initRenderTarget() {}, setRenderTarget() {}, getRenderTarget: () => target,
    copyTextureToTexture() { copies++; },
  };
  const cache = new ShadowCache();
  cache.install(renderer as unknown as THREE.WebGLRenderer, sun, scene, new ChunkViewCull());
  const draw = () => (renderer as unknown as THREE.WebGLRenderer).shadowMap.render([sun], scene, camera);
  return { scene, sun, city, traffic, renderer, cache, draw, draws, copies: () => copies };
}

describe('Sun shadow passes', () => {
  it('skips low and retains a static map without a depth copy until the scene or light changes', () => {
    const { sun, city, renderer, cache, draw, draws, copies } = fixture();
    cache.setQuality(renderer.shadowMap, sun, 'low');
    expect(sun.castShadow).toBeFalse();
    draw();
    expect(draws.length).toBe(0);
    cache.setQuality(renderer.shadowMap, sun, 'medium');
    expect(sun.castShadow).toBeTrue();
    for (let i = 0; i < 120; i++) draw();
    expect(draws.length).toBe(1);
    expect(draws[0]).toEqual([city]);
    markStaticShadowDirty();
    draw();
    sun.shadow.matrix.makeTranslation(2, 0, 0);
    draw();
    city.visible = false;
    draw();
    expect(draws.length).toBe(4);
    expect(draws[3]).toEqual([]);
    expect(copies()).toBe(0);
    cache.setQuality(renderer.shadowMap, sun, 'low');
    expect(sun.shadow.map).toBeNull();
    expect(renderer.shadowMap.enabled).toBeFalse();
  });

  it('ignores distant streamed roots and refreshes local casters on arrival and removal', () => {
    const { scene, draw, draws } = fixture();
    draw();
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry()));
    root.userData[STATIC_SHADOW] = true;
    root.position.x = 5000;
    scene.add(root);
    draw();
    scene.remove(root);
    draw();
    expect(draws.length).toBe(1);
    root.position.set(0, 0, -1);
    scene.add(root);
    draw();
    expect(draws[1]).toContain(root);
    scene.remove(root);
    draw();
    expect(draws.length).toBe(3);
  });

  it('projects only the current vehicle and restores contacts when switching or leaving', () => {
    const { scene, cache, draw, draws, copies, city, traffic } = fixture();
    const makeVehicle = () => {
      const mesh = new THREE.Group(), body = new THREE.Group(), blob = new THREE.Mesh();
      blob.userData['isBlob'] = true;
      mesh.add(body, blob);
      scene.add(mesh);
      return { vehicle: { mesh, body, wheels: [] } as unknown as Vehicle, blob };
    };
    const a = makeVehicle(), b = makeVehicle();
    cache.setVehicle(a.vehicle);
    draw();
    draw();
    expect(draws.length).toBe(2);
    expect(copies()).toBe(2);
    a.vehicle.body.position.y += 0.1;
    a.vehicle.mesh.updateMatrixWorld(true);
    draw();
    expect(a.blob.visible).toBeFalse();
    expect(b.blob.visible).toBeTrue();
    expect(draws[0]).toEqual([city]);
    expect(draws[1]).toEqual([a.vehicle.mesh]);
    expect(draws[2]).toEqual([a.vehicle.mesh]);
    expect(copies()).toBe(3);
    cache.setVehicle(b.vehicle);
    draw();
    expect(draws[3]).toEqual([b.vehicle.mesh]);
    expect(a.blob.visible).toBeTrue();
    expect(b.blob.visible).toBeFalse();
    cache.setVehicle(null);
    draw();
    draw();
    expect(b.blob.visible).toBeTrue();
    expect(draws.length).toBe(5);
    expect(draws[4]).toEqual([city]);
    expect(copies()).toBe(4);
    expect(traffic.visible).toBeTrue();
    expect(a.vehicle.mesh.parent).toBe(scene);
    expect(city.parent).toBe(scene);
  });
});
