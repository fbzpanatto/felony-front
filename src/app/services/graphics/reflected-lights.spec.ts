import * as T from 'three';
import { CAMPOS_TOP } from '../../models/world-descriptor';
import { pilotNightUniforms } from './pilot-night';
import { PlayerReflections } from './player-reflections';
import { registerLights, shore, updateReflectedLights, windows, type LightSite } from './reflected-lights';

const facade = (x: number, z: number, fz = 1): LightSite =>
  ({ x, y: 2.1, z, lamp: false, shop: true, seed: 1.3, fx: 0, fz, half: 5 });

describe('Reflected village lights', () => {
  const { uStreet, uRooms } = pilotNightUniforms;
  let street = 0, rooms = 0;
  beforeEach(() => { street = uStreet.value; rooms = uRooms.value; });
  afterEach(() => {
    uStreet.value = street;
    uRooms.value = rooms;
    windows.count.value = shore.count.value = 0;
  });

  it('keeps the six nearest sources with their facing and clears them by day or on unload', () => {
    const scene = new T.Scene(), root = new T.Group();
    const lamp: LightSite = { x: 1, y: 3, z: 0, lamp: true, shop: false, seed: 0, fx: 0, fz: 0, half: 0 };
    registerLights(root, [lamp, ...Array.from({ length: 9 }, (_, i) => facade(0, 3 + 4*i, -1))]);
    scene.add(root);
    const focus = new T.Vector3(CAMPOS_TOP.x, 0, CAMPOS_TOP.z);
    uStreet.value = uRooms.value = 1;
    updateReflectedLights(scene, focus);
    expect(windows.count.value).toBe(6);
    expect(windows.sources.value[0].w).toBeLessThan(0);
    expect(windows.sources.value.slice(1).map(p => p.z)).toEqual([3, 7, 11, 15, 19]);
    expect(windows.facing.value[1].toArray()).toEqual([0, -1, 5, 1.3]);
    uStreet.value = 0;
    updateReflectedLights(scene, focus);
    expect(windows.count.value).toBe(0);
    uStreet.value = 1;
    scene.remove(root);
    updateReflectedLights(scene, focus);
    expect(windows.count.value).toBe(0);
  });

  it('mirrors a lit shopfront on glass only when the facade faces the car', () => {
    const renderer = new T.WebGLRenderer(), target = new T.WebGLRenderTarget(1, 1, { type: T.FloatType });
    const color = (hex: number) => ({ value: new T.Color(hex) });
    const sky = new T.ShaderMaterial({ uniforms: {
      topColor: color(0), bottomColor: color(0), sunColor: color(0),
      sunDir: { value: new T.Vector3(0, -1, 0) }, night: { value: 1 },
    } });
    const glass = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshStandardMaterial({ color: 0 }));
    glass.name = 'glb_glass';
    const car = new T.Group().add(glass);
    car.position.set(CAMPOS_TOP.x, CAMPOS_TOP.y + 1.2, CAMPOS_TOP.z);
    const scene = new T.Scene().add(car);
    const camera = new T.PerspectiveCamera(10, 1, .1, 50);
    camera.position.set(CAMPOS_TOP.x, CAMPOS_TOP.y + 1.2, CAMPOS_TOP.z + 4);
    camera.lookAt(car.position);
    const reflections = new PlayerReflections();
    const sample = (fz: number | undefined) => {
      windows.count.value = 0;
      if (fz !== undefined) windows.add(facade(0, 12, fz), 0, 1);
      reflections.apply(car, sky);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      reflections.restore();
      const pixel = new Float32Array(4);
      renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixel);
      return pixel;
    };
    try {
      const dark = sample(undefined), lit = sample(-1), away = sample(1);
      expect(lit[0]).toBeGreaterThan(dark[0] + .002);
      expect(lit[0]).toBeGreaterThan(lit[2]);
      expect(away[0]).toBe(dark[0]);
    } finally {
      reflections.dispose();
      target.dispose();
      renderer.dispose();
    }
  });
});
