import * as T from 'three';
import { animeCoat } from '../../graphics/anime-coat';
import { pixelCoat } from '../../graphics/pixel-coat';
import type { RealRoad } from '../real-road/real-road';
import { summitMeadow } from './summit-meadow';
import { townGroundMaterial } from './town-ground';
import type { TownWorld } from './town-world';

describe('SP-123 summit meadow', () => {
  function approach(wet = false) {
    const route = jasmine.createSpyObj<RealRoad>('route', ['sample']);
    route.sample.and.returnValue({ offset: 9, radius: 7, height: 0, cut: 0, along: 0, grade: 0, gate: 0, structure: 'road' });
    const blend = jasmine.createSpyObj<TownWorld['blend']>('blend', ['weight']);
    blend.weight.and.returnValue(0);
    const water = jasmine.createSpyObj<TownWorld['water']>('water', ['sample']);
    if (wet) water.sample.and.callFake(x => x < 0 ? { edge: 0, level: 0, stream: false, park: false } : undefined);
    return jasmine.createSpyObj<TownWorld>('world', [], { route, blend, water });
  }

  it('excludes the town side and the water margin from the road mask', () => {
    const world = approach(true);
    const mesh = new T.Mesh(new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new T.MeshStandardMaterial());
    Array.from(summitMeadow(world, mesh));
    const weights = mesh.geometry.getAttribute('serraWeight');
    expect(Array.from(weights.array)).toEqual([0, 0, 0, 255]);
    mesh.material.dispose();
    mesh.geometry.dispose();
  });

  it('keeps both earlier styles intact when road and town share the same ground', () => {
    const renderer = new T.WebGLRenderer();
    const target = new T.WebGLRenderTarget(64, 64);
    const scene = new T.Scene().add(new T.AmbientLight(0xffffff, Math.PI));
    const camera = new T.OrthographicCamera(-8, 8, 8, -8, .1, 50);
    camera.position.set(0, 20, 60);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 60);
    const geometry = new T.PlaneGeometry(16, 16).rotateX(-Math.PI / 2).translate(0, 0, 60);
    geometry.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(12).fill(.18), 3));
    geometry.setAttribute('rockExposure', new T.Float32BufferAttribute([0, 0, 0, 0], 1));
    geometry.setAttribute('soilExposure', new T.Float32BufferAttribute([0, 0, .8, .8], 1));
    const map = new T.DataTexture(new Uint8Array([64, 64, 64, 0]), 1, 1);
    map.needsUpdate = true;
    const pilotGrass = new T.MeshStandardMaterial({ map });
    const tile = { i: 0, j: 0, minX: -240, minZ: -180, h: [], roads: [] };
    const original = townGroundMaterial({ pilotGrass }, map, tile);
    const styled = townGroundMaterial({ pilotGrass }, map, tile);
    const mesh = new T.Mesh(geometry, styled);
    Array.from(summitMeadow(approach(), mesh));
    scene.add(mesh);
    const previous = [animeCoat.value, pixelCoat.value];
    function capture(material: T.MeshStandardMaterial, anime: boolean, pixel: boolean) {
      mesh.material = material;
      animeCoat.value = anime;
      pixelCoat.value = pixel;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      expect(renderer.info.render.calls).toBe(1);
      const pixels = new Uint8Array(64 * 64 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 64, 64, pixels);
      return pixels;
    }
    try {
      const anime = capture(styled, true, false);
      expect(anime).not.toEqual(capture(original, true, false));
      for (const pixel of [false, true]) {
        expect(capture(styled, false, pixel)).toEqual(capture(original, false, pixel));
        expect(capture(styled, true, false)).toEqual(anime);
      }
      expect(renderer.getContext().getError()).toBe(0);
    } finally {
      [animeCoat.value, pixelCoat.value] = previous;
      for (const asset of [geometry, original, styled, pilotGrass, map, target, renderer]) asset.dispose();
    }
  });
});
