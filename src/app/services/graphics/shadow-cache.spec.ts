import * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';
import { CanopyShadow, canopyShadowMaterial } from './canopy-shadow';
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
  const view = new ChunkViewCull();
  cache.install(renderer as unknown as THREE.WebGLRenderer, sun, scene, view);
  const draw = () => (renderer as unknown as THREE.WebGLRenderer).shadowMap.render([sun], scene, camera);
  return { scene, sun, city, traffic, renderer, cache, view, draw, draws, copies: () => copies };
}

describe('Sun shadow passes', () => {
  it('batches roadside crowns and draws them only in the static shadow pass', () => {
    const { city, renderer, draw } = fixture();
    const canopy = new CanopyShadow();
    for (const x of [-1, 1]) {
      canopy.leaf(x, 2, 0, 1, 1, 1);
      canopy.leaf(x, 3, 0, 2, 1, 2);
      canopy.finishTree();
    }
    canopy.attach(city);
    const mesh = city.children[0] as THREE.Mesh;
    expect(city.children.length).toBe(1);
    expect(mesh.geometry.index?.count).toBe(36);
    expect(mesh.castShadow).toBeTrue();
    expect(mesh.material).toBe(canopyShadowMaterial);
    const visible: boolean[] = [];
    spyOn(renderer, 'clear').and.callFake(() => { visible.push(canopyShadowMaterial.visible); });
    draw();
    draw();
    expect(visible).toEqual([true]);
    expect(canopyShadowMaterial.visible).toBeFalse();
    mesh.geometry.dispose();
  });

  it('retains a static map at low quality without a depth copy until the scene or light changes', () => {
    const { sun, city, renderer, cache, draw, draws, copies } = fixture();
    cache.setQuality(renderer.shadowMap, sun, 'low');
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
    for (const tier of ['medium', 'high', 'low'] as const) {
      cache.setQuality(renderer.shadowMap, sun, tier);
      expect(sun.shadow.map).toBeNull();
      expect(renderer.shadowMap.enabled).toBeTrue();
      draw();
      expect(sun.shadow.map).toBeTruthy();
    }
  });

  it('redraws shadows once per rebase and still honors concurrent content changes', () => {
    const { scene, city, cache, view, draw, draws } = fixture();
    draw();
    const forget = spyOn(view, 'forget').and.callThrough();
    cache.rebase(scene, view);
    const box = view.boundsOf(city);
    draw();
    draw();
    expect(draws.length).toBe(2);
    expect(forget).not.toHaveBeenCalled();
    expect(view.boundsOf(city)).toBe(box);
    markStaticShadowDirty();
    cache.rebase(scene, view);
    expect(view.boundsOf(city)).not.toBe(box);
    draw();
    expect(draws.length).toBe(3);
    cache.rebase(scene, view);
    const before = view.boundsOf(city);
    markStaticShadowDirty();
    draw();
    expect(view.boundsOf(city)).not.toBe(before);
    expect(draws.length).toBe(4);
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

  it('updates traffic and police shadows on foot without redrawing the static city', () => {
    const { scene, city, traffic, cache, draw, draws } = fixture();
    const police = new THREE.Group();
    scene.add(police);
    const car = (mesh: THREE.Group) => ({ mesh, spec: { wid: 2, hgt: 1.5, len: 4 } } as Vehicle);
    cache.traffic.setSources([car(traffic)], [car(police)]);
    draw();
    draw();
    expect(draws.length).toBe(2);
    expect(draws[0]).toEqual([city]);
    expect(draws[1].length).toBe(2);
    traffic.matrixWorld.makeTranslation(3, 0, 0);
    police.visible = false;
    draw();
    expect(draws[2].length).toBe(1);
    expect(draws[2][0].matrixWorld.elements[12]).toBe(3);
    scene.remove(traffic);
    draw();
    expect(draws[3]).toEqual([city]);
  });

  it('skips depth copies for distant motion and restores shadows at the sun boundary', () => {
    const { scene, traffic, cache, draw, draws, copies } = fixture();
    const police = new THREE.Group();
    scene.add(police);
    const car = (mesh: THREE.Group) => ({ mesh, spec: { wid: 2, hgt: 1.5, len: 4 } } as Vehicle);
    cache.traffic.setSources([car(traffic)], [car(police)]);
    for (let x = 100; x < 160; x++) {
      police.matrixWorld.makeTranslation(x, 0, 0);
      draw();
    }
    expect(copies()).toBe(2);
    expect(draws.length).toBe(2);
    police.matrixWorld.makeTranslation(5.5, 0, 0);
    draw();
    expect(draws[2].length).toBe(2);
    police.matrixWorld.makeTranslation(100, 0, 0);
    draw();
    expect(draws[3].length).toBe(1);
    expect(copies()).toBe(4);
  });

  it('projects the current vehicle when switching and stops projecting it when leaving', () => {
    const { scene, cache, draw, draws, copies, city, traffic } = fixture();
    const makeVehicle = () => {
      const mesh = new THREE.Group(), body = new THREE.Group();
      mesh.add(body);
      scene.add(mesh);
      return { mesh, body, wheels: [] } as unknown as Vehicle;
    };
    const a = makeVehicle(), b = makeVehicle();
    cache.setVehicle(a);
    draw();
    draw();
    expect(draws.length).toBe(2);
    expect(copies()).toBe(2);
    a.body.position.y += 0.1;
    a.mesh.updateMatrixWorld(true);
    draw();
    expect(draws[0]).toEqual([city]);
    expect(draws[1]).toEqual([a.mesh]);
    expect(draws[2]).toEqual([a.mesh]);
    expect(copies()).toBe(3);
    cache.setVehicle(b);
    draw();
    expect(draws[3]).toEqual([b.mesh]);
    cache.setVehicle(null);
    draw();
    draw();
    expect(draws.length).toBe(5);
    expect(draws[4]).toEqual([city]);
    expect(copies()).toBe(4);
    expect(traffic.visible).toBeTrue();
    expect(a.mesh.parent).toBe(scene);
    expect(city.parent).toBe(scene);
  });
});
