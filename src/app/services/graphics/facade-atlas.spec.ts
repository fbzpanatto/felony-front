import * as THREE from 'three';
import { cityBatch } from './facade-lookup';
import { FacadeAtlasBuilder } from './facade-atlas';

describe('facade atlas texture semantics', () => {
  let textures: Record<string, THREE.Texture>;
  let builder: FacadeAtlasBuilder;

  beforeEach(() => {
    textures = {};
    builder = new FacadeAtlasBuilder({
      tex: textures, mat: {},
      renderer: () => ({ capabilities: { getMaxAnisotropy: () => 4 } }) as unknown as THREE.WebGLRenderer,
    });
  });

  afterEach(() => {
    for (const texture of Object.values(textures)) texture.dispose();
  });

  it('resolves the original numbered slots through the procedural atlas', () => {
    for (let tile = 0; tile < 6; tile++) {
      expect(cityBatch(builder, 'facade_' + tile).key).toBe('facade');
    }
  });

  it('keeps legacy roughness and normals linear with the same normalized atlas layout', () => {
    builder.buildAtlas();
    expect(textures['facadeRoughnessAtlas'].colorSpace).toBe(THREE.NoColorSpace);
    expect(textures['facadeNormalAtlas'].colorSpace).toBe(THREE.NoColorSpace);
    for (const key of ['facadeAtlas', 'facadeGlowAtlas', 'roofAtlas', 'groundAtlas']) {
      expect(textures[key].colorSpace).toBe(THREE.SRGBColorSpace);
    }
    expect(builder.atlas['facadeRoughness']).toBe(builder.atlas['facade']);
    expect(builder.atlas['facadeGlow']).toBe(builder.atlas['facade']);
    const diffuse = textures['facadeAtlas'].image as HTMLCanvasElement;
    const rough = textures['facadeRoughnessAtlas'].image as HTMLCanvasElement;
    expect([rough.width, rough.height]).toEqual([Math.round(diffuse.width / 2), Math.round(diffuse.height / 2)]);
    const glow = textures['facadeGlowAtlas'].image as HTMLCanvasElement;
    expect([glow.width, glow.height]).toEqual([diffuse.width, diffuse.height]);
    for (const key of ['facadeGlowAtlas', 'facadeRoughnessAtlas', 'facadeNormalAtlas']) {
      const image = textures[key].image as HTMLCanvasElement;
      expect(image.width / image.height).toBeCloseTo(diffuse.width / diffuse.height, 2);
    }
  });
});
