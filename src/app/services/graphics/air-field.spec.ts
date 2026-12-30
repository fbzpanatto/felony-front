import * as T from 'three';
import { AirField } from './air-field';
import { DUST, POUR, POUR_HIGH } from './speed-fx';

const W = 960, H = 540, white = new T.Color(1, 1, 1);

describe('Rain in the air', () => {
  let renderer: T.WebGLRenderer, scene: T.Scene, target: T.WebGLRenderTarget;

  beforeAll(() => {
    renderer = new T.WebGLRenderer();
    target = new T.WebGLRenderTarget(W, H);
  });
  beforeEach(() => scene = new T.Scene());
  afterAll(() => {
    target.dispose();
    renderer.dispose();
  });

  /** How many pixels the drops light and the side of the largest square they fill. A thin streak only fills a small one. */
  function look(camera: T.Camera): { lit: number; block: number } {
    const data = new Uint8Array(W * H * 4);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 1);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, W, H, data);
    const side = new Uint16Array(W * H);
    let lit = 0, block = 0;
    for (let y = 1; y < H; y++) {
      for (let x = 1; x < W; x++) {
        const i = y * W + x;
        if (data[4 * i] <= 40) continue;
        side[i] = 1 + Math.min(side[i - 1], side[i - W], side[i - W - 1]);
        lit++;
        block = Math.max(block, side[i]);
      }
    }
    return { lit, block };
  }

  it('never draws a block over the screen when the camera jumps', () => {
    const camera = new T.PerspectiveCamera(60, W / H, .1, 500), rain = new AirField(POUR);
    let worst = 0;
    for (let i = 0; i < 30; i++) {
      // Every third frame the camera leaps back, as when the view changes or the car is put back on the road.
      if (i % 3 === 2) camera.position.z += 4;
      camera.updateMatrixWorld();
      rain.update(scene, camera, 1 / 60, 1, 1, 1, white, white);
      worst = Math.max(worst, look(camera).block);
    }
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThan(15);
  });

  it('draws dust as round grains, never as squares', () => {
    const flat = new T.OrthographicCamera(-20, 20, 11.25, -11.25, -100, 100), dust = new AirField(DUST);
    flat.position.z = 1;
    flat.updateMatrixWorld();
    // One grain, half a metre wide.
    dust.update(scene, flat, 0, 2 / DUST.most, 1, 50, white, white, new T.Vector3());
    const { lit, block } = look(flat);
    expect(block).toBeGreaterThan(6);
    expect(lit).toBeGreaterThan(1.2 * block * block);
  });

  it('shows from the two cameras high above the car', () => {
    const flat = new T.OrthographicCamera(-60, 60, 34, -34, -100, 2000), deep = new T.PerspectiveCamera(36, W / H, 1, 2000), car = new T.Vector3(0, 8, 0);
    for (const camera of [flat, deep]) {
      camera.position.set(42, 50, 42);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      const rain = new AirField(POUR_HIGH);
      rain.update(scene, camera, 1 / 60, 1, 1, 1, white, white, car);
      expect(look(camera).lit).toBeGreaterThan(W * H * .01);
      rain.hide();
      expect(look(camera).lit).toBe(0);
    }
  });
});
