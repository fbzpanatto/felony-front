import * as THREE from 'three';
import type { AssetsService } from '../assets.service';
import { CITY_KIT, KIT_CHUNK_TRIS, KitBudget, cityKitPieces, cityKitSettled, extractKitParts, kitTake, kitTriangles, loadCityKit, resetCityKitForTests } from './city-kit';

function quadMesh(materialName: string): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 4 }, () => [1, 0.5, 0.25]).flat(), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const mat = new THREE.MeshBasicMaterial();
  mat.name = materialName;
  return new THREE.Mesh(geo, mat);
}

function sampleScene(): THREE.Group {
  const root = new THREE.Group();
  root.position.set(10, 0, 0);
  root.add(quadMesh('MI_RedBrick'), quadMesh('MI_Dirt'), quadMesh('MI_Dirt'), quadMesh('MI_Mystery'));
  return root;
}

function fakeAssets(load: () => Promise<{ scene: THREE.Object3D }>): AssetsService {
  return { loadModel: load } as unknown as AssetsService;
}

describe('city kit', () => {
  afterEach(() => resetCityKitForTests());

  it('keeps the required attributes and vertex colors while dropping unused UV sets', () => {
    const parts = extractKitParts(sampleScene());
    expect(parts.length).toBe(3);
    for (const part of parts) {
      expect(Object.keys(part.geo.attributes).sort()).toEqual(['color', 'normal', 'position', 'uv']);
      const colors = part.geo.getAttribute('color');
      expect(colors.itemSize).toBe(3);
      expect(colors.count).toBe(part.geo.getAttribute('position').count);
      for (let i = 0; i < colors.count; i++) {
        expect([colors.getX(i), colors.getY(i), colors.getZ(i)]).toEqual([1, 0.5, 0.25]);
      }
      expect(part.geo.index).not.toBeNull();
    }
  });

  it('accepts primitives without vertex colors and leaves source attributes intact', () => {
    const mesh = quadMesh('MI_RedBrick');
    mesh.geometry.deleteAttribute('color');
    const [part] = extractKitParts(mesh);
    expect(Object.keys(part.geo.attributes).sort()).toEqual(['normal', 'position', 'uv']);
    expect(mesh.geometry.hasAttribute('uv1')).toBeTrue();
    expect(part.geo.getAttribute('position')).not.toBe(mesh.geometry.getAttribute('position'));
  });

  it('maps materials to keys and merges primitives sharing a key', () => {
    const parts = extractKitParts(sampleScene());
    const byKey = new Map(parts.map((p) => [p.key, p.geo]));
    expect(Array.from(byKey.keys()).sort()).toEqual(['brick', 'concrete', 'dark']);
    expect(byKey.get('dark')?.getAttribute('position').count).toBe(8);
    expect(byKey.get('dark')?.index?.count).toBe(12);
  });

  it('bakes the node transform into the positions', () => {
    const brick = extractKitParts(sampleScene()).find((p) => p.key === 'brick');
    expect(brick?.geo.getAttribute('position').getX(0)).toBeCloseTo(10);
    expect(brick?.geo.getAttribute('normal').getZ(0)).toBeCloseTo(1);
  });

  it('exposes no pieces before the kit is ready', () => {
    expect(cityKitSettled()).toBeFalse();
    expect(cityKitPieces('ac').length).toBe(0);
  });

  it('exposes the pieces once loaded', async () => {
    if (!CITY_KIT) return;
    const assets = fakeAssets(() => Promise.resolve({ scene: sampleScene() }));
    const load = spyOn(assets, 'loadModel').and.callThrough();
    await loadCityKit(assets);
    expect(cityKitSettled()).toBeTrue();
    expect(cityKitPieces('cornice').length).toBe(3);
    expect(load.calls.allArgs().map(([url]) => url)).toEqual(jasmine.arrayWithExactContents([
      'assets/city-kit/Cornice_Brick_Center.gltf', 'assets/city-kit/Prop_ACUnit.gltf',
      'assets/city-kit/Prop_Bollard.gltf', 'assets/city-kit/Prop_Planter_Single.gltf',
    ]));
  });

  it('settles without pieces and warns once when loading fails', async () => {
    if (!CITY_KIT) return;
    const warn = spyOn(console, 'warn');
    const assets = fakeAssets(() => Promise.reject(new Error('offline')));
    await loadCityKit(assets);
    expect(cityKitSettled()).toBeTrue();
    expect(cityKitPieces('bollard').length).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('counts triangles from the index of every part', () => {
    expect(kitTriangles(extractKitParts(sampleScene()))).toBe(8);
  });

  it('places kit pieces only while the chunk total stays within the cap', () => {
    const parts = extractKitParts(sampleScene());
    const budget = new KitBudget();
    const perPiece = kitTriangles(parts);
    const fit = Math.floor(KIT_CHUNK_TRIS / perPiece);
    expect(kitTake(budget, parts, fit)).toBeTrue();
    expect(budget.tris).toBeLessThanOrEqual(KIT_CHUNK_TRIS);
    expect(kitTake(budget, parts, fit)).toBeFalse();
    expect(budget.tris).toBe(fit * perPiece);
  });

  it('takes a group atomically and ignores empty requests', () => {
    const parts = extractKitParts(sampleScene());
    const budget = new KitBudget();
    const fit = Math.floor(KIT_CHUNK_TRIS / kitTriangles(parts));
    expect(kitTake(budget, parts, fit - 1)).toBeTrue();
    const before = budget.tris;
    expect(kitTake(budget, parts, 2)).toBeFalse();
    expect(budget.tris).toBe(before);
    expect(kitTake(budget, [], 1)).toBeFalse();
    expect(kitTake(budget, parts, 0)).toBeFalse();
  });

  it('starts every chunk budget from zero', () => {
    const parts = extractKitParts(sampleScene());
    const first = new KitBudget();
    kitTake(first, parts, 100);
    expect(first.tris).toBeGreaterThan(0);
    expect(new KitBudget().tris).toBe(0);
  });
});
