import * as THREE from 'three';
import { trafficOverlayMaps, TrafficTexturePrewarm } from './traffic-texture-prewarm';

function texture(size = 2048): THREE.Texture {
  const value = new THREE.Texture({ width: size, height: size });
  value.needsUpdate = true;
  return value;
}

function vehicle(map: THREE.Texture, roughnessMap: THREE.Texture | null = null): THREE.Group {
  return new THREE.Group().add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map, roughnessMap })));
}

describe('TrafficTexturePrewarm', () => {
  function harness(alreadyUploaded: readonly THREE.Texture[] = []) {
    const resident = new Set(alreadyUploaded);
    const initTexture = jasmine.createSpy('initTexture').and.callFake((map: THREE.Texture) => resident.add(map));
    const renderer = {
      capabilities: { maxTextureSize: 4096 },
      properties: { get: (map: THREE.Texture) => ({ __webglTexture: resident.has(map) ? {} : undefined }) },
      getContext: () => ({ isContextLost: () => false }),
      initTexture,
    } as unknown as THREE.WebGLRenderer;
    return {renderer, initTexture};
  }

  it('uploads every new RGBA texture of every vehicle once, across loading screens', async () => {
    const a = texture(), b = texture(), c = texture(), d = texture();
    const {renderer, initTexture} = harness();
    const prewarm = new TrafficTexturePrewarm();

    await prewarm.upload(renderer, [{mesh: vehicle(a, a)}, {mesh: vehicle(b, c)}], () => true);
    await prewarm.upload(renderer, [{mesh: vehicle(d, a)}], () => true);

    expect(initTexture.calls.allArgs()).toEqual([[a], [b], [c], [d]]);
  });

  it('uploads the shared logo atlas once across distinct paint materials and resets', async () => {
    const base = texture(1024), overlay = texture(1024);
    const {renderer, initTexture} = harness([base]);
    const prewarm = new TrafficTexturePrewarm();
    const fleet = Array.from({ length: 7 }, () => {
      const material = new THREE.MeshStandardMaterial({ map: base });
      trafficOverlayMaps.set(material, overlay);
      return { mesh: new THREE.Group().add(new THREE.Mesh(new THREE.BufferGeometry(), material)) };
    });
    await prewarm.upload(renderer, fleet, () => true);
    await prewarm.upload(renderer, fleet, () => true);
    expect(initTexture.calls.allArgs()).toEqual([[overlay]]);
  });

  it('skips resident, small and oversized textures', async () => {
    const resident = texture(), small = texture(512), chosen = texture();
    const {renderer, initTexture} = harness([resident]);
    await new TrafficTexturePrewarm().upload(renderer, [
      {mesh: vehicle(resident, small)},
      {mesh: vehicle(texture(8192))},
      {mesh: vehicle(chosen)},
    ], () => true);

    expect(initTexture.calls.allArgs()).toEqual([[chosen]]);
  });

  it('uploads an approaching paint once, even if the first traffic frame needs it too', async () => {
    const paint = texture(1024);
    const { renderer, initTexture } = harness();
    const prewarm = new TrafficTexturePrewarm();
    await prewarm.upload(renderer, paint, () => false);
    expect(initTexture).not.toHaveBeenCalled();
    await Promise.all([
      prewarm.upload(renderer, paint, () => true),
      prewarm.upload(renderer, [{ mesh: vehicle(paint) }], () => true),
    ]);
    expect(initTexture.calls.allArgs()).toEqual([[paint]]);
  });

  it('stops if the next loading frame belongs to another world', async () => {
    const {renderer, initTexture} = harness();
    let checks = 0;
    await new TrafficTexturePrewarm().upload(renderer, [
      {mesh: vehicle(texture(), texture())},
    ], () => ++checks === 1);

    expect(initTexture).toHaveBeenCalledTimes(1);
  });
});
