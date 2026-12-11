import * as THREE from 'three';
import { TrafficTexturePrewarm } from './traffic-texture-prewarm';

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

  it('keeps new RGBA textures and mipmaps within 64 MiB across loading screens', async () => {
    const a = texture(), b = texture(), c = texture(), d = texture();
    const {renderer, initTexture} = harness();
    const prewarm = new TrafficTexturePrewarm();

    await prewarm.upload(renderer, [{type: 'hatch', mesh: vehicle(a, a)}, {type: 'van', mesh: vehicle(b, c)}], () => true);
    await prewarm.upload(renderer, [{type: 'escort', mesh: vehicle(d)}], () => true);

    expect(initTexture.calls.allArgs()).toEqual([[a], [b], [c]]);
  });

  it('skips resident, small, over-budget and unselected textures', async () => {
    const resident = texture(), small = texture(1024), unselected = texture(), chosen = texture();
    const {renderer, initTexture} = harness([resident]);
    await new TrafficTexturePrewarm().upload(renderer, [
      {type: 'hatch', mesh: vehicle(resident, small)},
      {type: 'sedan', mesh: vehicle(unselected)},
      {type: 'van', mesh: vehicle(texture(4096))},
      {type: 'pickup', mesh: vehicle(chosen)},
    ], () => true);

    expect(initTexture.calls.allArgs()).toEqual([[chosen]]);
  });

  it('stops if the next loading frame belongs to another world', async () => {
    const {renderer, initTexture} = harness();
    let checks = 0;
    await new TrafficTexturePrewarm().upload(renderer, [
      {type: 'van', mesh: vehicle(texture(), texture())},
    ], () => ++checks === 1);

    expect(initTexture).toHaveBeenCalledTimes(1);
  });
});
