import {
  BoxGeometry, DataUtils, Group, HalfFloatType, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { CopyShader } from 'three/examples/jsm/shaders/CopyShader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { CONFIG } from '../../models/constants';
import type { VehicleType } from '../../models/types';
import { realHeadlights } from '../game/dev-trials';
import { CAR_HEADS } from '../vehicles/car-heads';
import { AnimeOutput } from './anime-output';
import { castHeadlights, HeadlightPass, headlights } from './headlight-pass';
import { sceneDepth } from './ground-light';

const SIZE = 512;

function car(type: VehicleType = 'bavarian', role = 'player') {
  const mesh = new Group(), body = new Group();
  mesh.add(body);
  return { type, role, isStored: false, mesh, body } as unknown as NonNullable<typeof headlights.car>;
}

describe('Headlights that light the ground', () => {
  beforeEach(() => {
    realHeadlights.set(true);
    headlights.ready = true;
  });

  afterEach(() => {
    Object.assign(headlights, { car: null, level: 0, ready: false });
    realHeadlights.set(true);
  });

  it('take over from the flat beam only on the player\'s car, whatever it is, at night and while the pass runs', () => {
    expect(castHeadlights(car(), 1)).toBeTrue();
    expect(castHeadlights(car(), 0)).toBeFalse();
    expect(castHeadlights(car('sedan'), 1)).toBeTrue();
    expect(castHeadlights(car('bavarian', 'traffic'), 1)).toBeFalse();
    headlights.ready = false;
    expect(castHeadlights(car(), 1)).toBeFalse();
    headlights.ready = true;
    realHeadlights.set(false);
    expect(castHeadlights(car(), 1)).toBeFalse();
    expect(headlights.car).toBeNull();
  });

  it('nod with the body and go out when the car leaves the scene', () => {
    const scene = new Scene(), camera = new PerspectiveCamera(), driven = car(), pass = new HeadlightPass();
    scene.add(driven.mesh);
    castHeadlights(driven, 1);
    pass.prepare(scene, camera);
    expect(pass.enabled).toBeTrue();
    expect((pass.uniforms['ahead'].value as Vector3).y).toBeCloseTo(0, 6);
    driven.body.rotation.x = 0.05;
    pass.prepare(scene, camera);
    expect((pass.uniforms['ahead'].value as Vector3).y).toBeCloseTo(-Math.sin(0.05), 6);
    driven.mesh.removeFromParent();
    pass.prepare(scene, camera);
    expect(pass.enabled).toBeFalse();
    pass.dispose();
  });

  it('stay level when a motorcycle leans, and lean with the body of a car', () => {
    const scene = new Scene(), camera = new PerspectiveCamera(), pass = new HeadlightPass();
    const tilt = (type: VehicleType) => {
      const driven = car(type);
      driven.body.rotation.z = 0.6;
      scene.add(driven.mesh);
      castHeadlights(driven, 1);
      pass.prepare(scene, camera);
      const { right, up, ahead } = pass.uniforms;
      expect(right.value.dot(up.value)).toBeCloseTo(0, 6);
      expect(ahead.value.z).toBeCloseTo(1, 6);
      expect(right.value.x).toBeLessThan(0);
      return Math.abs((right.value as Vector3).y);
    };
    expect(tilt('superbike')).toBeCloseTo(0, 6);
    expect(tilt('sedan')).toBeCloseTo(Math.sin(0.6), 6);
    pass.dispose();
  });

  describe('on screen', () => {
    let renderer: WebGLRenderer, picture: WebGLRenderTarget, pass: HeadlightPass, scene: Scene, camera: PerspectiveCamera;

    beforeAll(() => {
      renderer = new WebGLRenderer();
      picture = new WebGLRenderTarget(SIZE, SIZE, { type: HalfFloatType, depthTexture: sceneDepth(SIZE, SIZE) });
      pass = new HeadlightPass();
      pass.setSize(SIZE, SIZE);
    });

    afterAll(() => {
      [picture, pass].forEach(part => part.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    });

    beforeEach(() => {
      scene = new Scene();
      const driven = car();
      scene.add(driven.mesh);
      camera = new PerspectiveCamera(60, 1, 0.5, 2000);
      camera.position.set(0, 9, -12);
      camera.lookAt(0, 0, 14);
      castHeadlights(driven, 1);
    });

    const dark = () => new MeshBasicMaterial({ color: 0x223344 });
    const ground = (rise: number) => {
      const road = new Mesh(new PlaneGeometry(200, 200), dark());
      road.rotation.x = -Math.PI / 2 - rise;
      scene.add(road);
    };

    /** How much brighter each place got. */
    function gain(...places: Vector3[]): number[] {
      const red = () => places.map(place => {
        const at = place.clone().project(camera), texel = new Uint16Array(4);
        renderer.readRenderTargetPixels(picture, Math.floor((at.x + 1) / 2 * SIZE), Math.floor((at.y + 1) / 2 * SIZE), 1, 1, texel);
        expect(DataUtils.fromHalfFloat(texel[3])).toBe(1);
        return DataUtils.fromHalfFloat(texel[0]);
      });
      camera.updateMatrixWorld();
      renderer.setRenderTarget(picture);
      renderer.render(scene, camera);
      const before = red();
      pass.prepare(scene, camera);
      pass.render(renderer, picture, picture);
      expect(renderer.getContext().getError()).toBe(0);
      return red().map((after, i) => after / before[i]);
    }

    it('fall on the road ahead and leave the road beside the car dark', () => {
      ground(0);
      const [ahead, far, beside] = gain(new Vector3(0, 0, 14), new Vector3(0, 0, 30), new Vector3(-5, 0, 0));
      expect(ahead).toBeGreaterThan(3);
      expect(far).toBeGreaterThan(1.5);
      expect(beside).toBeCloseTo(1, 3);
    });

    it('light the road ahead of every vehicle, from its own lamps', () => {
      for (const type of Object.keys(CAR_HEADS) as VehicleType[]) {
        const driven = car(type), start = CONFIG.VEHICLES[type].len / 2;
        scene.clear();
        scene.add(driven.mesh);
        camera.position.set(0, 9 + start, -8 - start);
        camera.lookAt(0, 0, 14 + start);
        ground(0);
        castHeadlights(driven, 1);
        const [ahead, beside] = gain(new Vector3(0, 0, 12 + start), new Vector3(-5, 0, 0));
        expect(ahead).withContext(type).toBeGreaterThan(2.5);
        expect(beside).withContext(type).toBeCloseTo(1, 3);
      }
    });

    it('climb and drop with the road instead of sinking into it', () => {
      for (const rise of [0.05, -0.03]) {
        scene.clear();
        scene.add(headlights.car!.mesh);
        ground(rise);
        expect(gain(new Vector3(0, Math.tan(rise) * 14, 14))[0]).withContext(`rise ${rise}`).toBeGreaterThan(2);
      }
    });

    it('fade along a road that waves, with no hard line across it', () => {
      for (const start of [0, 6, 12, 18, 24]) {
        const height = (z: number) => 0.35 * (Math.sin((z + start) / 30 * 2 * Math.PI) - Math.sin(start / 30 * 2 * Math.PI));
        const shape = new PlaneGeometry(60, 200, 1, 400).rotateX(-Math.PI / 2), at = shape.getAttribute('position');
        for (let i = 0; i < at.count; i++) at.setY(i, height(at.getZ(i)));
        scene.clear();
        scene.add(headlights.car!.mesh, new Mesh(shape, dark()));
        const light = gain(...Array.from({ length: 28 }, (_, i) => new Vector3(0, height(6 + i), 6 + i))).map(value => value - 1);
        const strongest = Math.max(...light);
        light.slice(1).forEach((value, i) => expect(Math.abs(value - light[i])).withContext(`wave ${start}, ${7 + i} m`).toBeLessThan(strongest * 0.2));
        expect(Math.min(...light)).withContext(`wave ${start}`).toBeGreaterThan(strongest * 0.05);
      }
    });

    it('leave a picture when smoothing, colour or speed blur follow the Anime finish', () => {
      ground(0);
      const composer = new EffectComposer(renderer, picture.clone()), lights = new HeadlightPass(), anime = new AnimeOutput(), last = new ShaderPass(CopyShader);
      [new RenderPass(scene, camera), lights, anime, last].forEach(part => composer.addPass(part));
      anime.enabled = true;
      renderer.setRenderTarget(null);
      const gl = renderer.getContext(), texel = new Uint8Array(4);
      for (let frame = 0; frame < 3; frame++) {
        lights.prepare(scene, camera);
        anime.prepare(camera, composer.readBuffer, 1, 1);
        composer.render(0);
        gl.readPixels(gl.drawingBufferWidth / 2, gl.drawingBufferHeight / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, texel);
        expect(gl.getError()).withContext(`frame ${frame}`).toBe(0);
        expect(texel[0] + texel[1] + texel[2]).withContext(`frame ${frame}`).toBeGreaterThan(30);
      }
      expect(lights.enabled).toBeTrue();
      [lights, anime, last, composer].forEach(part => part.dispose());
    });

    it('stop at what stands in front', () => {
      ground(0);
      const behind = new Vector3(0, 0, 17), [open] = gain(behind);
      const box = new Mesh(new BoxGeometry(2.4, 1.4, 1.5), dark());
      box.position.set(0, 0.7, 10);
      scene.add(box);
      const [shaded] = gain(behind);
      expect(shaded - 1).toBeLessThan((open - 1) * 0.4);
    });
  });
});
