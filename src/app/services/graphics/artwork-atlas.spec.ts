import * as THREE from 'three';
import { loadingFrame } from '../game/loading-frame';
import { artworkAtlasDemand, createArtworkAtlasLoader } from './artwork-atlas';
import { cinemaPosterMaterial } from './cinema-posters';
import { muralMaterial } from './mural-art';

describe('artwork atlas demand', () => {
  it('loads each atlas once and reveals it after uploading its texture', async () => {
    const scene = new Image();
    const bitmap = { width: 3200, height: 1232 } as ImageBitmap;
    const decode = spyOn(window, 'createImageBitmap').and.resolveTo(bitmap);
    const deliveries = new Map<string, () => void>();
    const imageLoad = spyOn(THREE.ImageLoader.prototype, 'load').and.callFake((url, onLoad) => {
      deliveries.set(url, () => onLoad?.(scene));
      return scene;
    });
    const cinema = cinemaPosterMaterial();
    const mural = muralMaterial();
    const upload = jasmine.createSpy('initTexture').and.callFake((texture: THREE.Texture) => {
      expect(texture.image).toBe(bitmap);
      expect(texture.flipY).toBeFalse();
      expect((texture === cinema.map ? cinema : mural).visible).toBeFalse();
    });
    const renderer = {
      initTexture: upload,
      capabilities: { getMaxAnisotropy: () => 8 },
    } as unknown as THREE.WebGLRenderer;
    const register = createArtworkAtlasLoader(renderer);
    register(cinema, 'cinema.webp', true);
    register(mural, 'mural.webp');

    expect(imageLoad).not.toHaveBeenCalled();
    expect(cinema.emissiveMap).toBe(cinema.map);
    expect(mural.emissiveMap).toBeNull();
    expect(cinema.visible || mural.visible).toBeFalse();
    const requestCinema = artworkAtlasDemand(cinema)!;
    requestCinema();
    requestCinema();
    expect(imageLoad.calls.allArgs().map(([url]) => url)).toEqual(['cinema.webp']);
    artworkAtlasDemand(mural)!();
    deliveries.get('cinema.webp')!();
    deliveries.get('mural.webp')!();
    expect(decode).toHaveBeenCalledTimes(2);
    expect(upload).not.toHaveBeenCalled();

    for (let frame = 0; frame < 4 && !mural.visible; frame++) await loadingFrame();
    expect(upload.calls.allArgs()).toEqual([[cinema.map], [mural.map]]);
    expect(cinema.visible && mural.visible).toBeTrue();
    expect(artworkAtlasDemand(cinema)).toBeUndefined();
  });
});
