import * as T from 'three';
import { Vehicle } from '../../models/vehicle';
import { flashSiren } from '../police/siren';
import { PlayerReflections } from './player-reflections';
import { SirenLight } from './siren-light';

function patrol(scene: T.Scene, z: number): Vehicle {
  const car = new Vehicle('police', 'interceptor', 0);
  car.mesh = new T.Group();
  car.body = new T.Group();
  car.mesh.add(car.body);
  car.mesh.position.z = z;
  scene.add(car.mesh);
  car.sirenR = new T.Mesh(new T.BoxGeometry().translate(-.35, 0, 0));
  car.sirenB = new T.Mesh(new T.BoxGeometry().translate(.35, 0, 0));
  car.sirenGlow = new T.Sprite();
  car.body.add(car.sirenR, car.sirenB, car.sirenGlow);
  flashSiren(car, .15, true);
  return car;
}

describe('Siren light', () => {
  it('uses the two nearest active bars including off-camera cars in a shifted scene', () => {
    const scene = new T.Scene();
    scene.position.z = -4800;
    const focus = new T.Vector3(0, 0, 4800);
    const police = [4813, 4793, 4804, 4801, 4802].map(z => patrol(scene, z));
    police[3].mesh.visible = false;
    flashSiren(police[4], 0, false);
    const lights = new SirenLight();
    lights.update(police, focus, scene);
    expect(lights.uniforms.sirenCount.value).toBe(2);
    expect(lights.uniforms.sirenLamps.value.map(p => p.z)).toEqual([4, -7]);
    lights.update(police, new T.Vector3(), scene);
    expect(lights.uniforms.sirenCount.value).toBe(0);
  });

  it('flashes the facing paint and glass in sync with the active lens', () => {
    const renderer = new T.WebGLRenderer();
    const target = new T.WebGLRenderTarget(1, 1);
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 10);
    camera.position.z = 3;
    const panel = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshStandardMaterial({ color: 0, roughness: .4 }));
    panel.geometry.userData['paintIndex'] = null;
    const scene = new T.Scene().add(panel, new T.DirectionalLight(0, 0));
    const car = patrol(scene, 6);
    const sky = new T.ShaderMaterial({ uniforms: {
      topColor: { value: new T.Color(0) }, bottomColor: { value: new T.Color(0) },
      sunDir: { value: new T.Vector3(0, -1, 0) }, sunColor: { value: new T.Color() }, night: { value: 1 },
    } });
    const pixels = new Uint8Array(4);
    const reflections = new PlayerReflections();
    const sample = (time: number, active = true) => {
      flashSiren(car, time, active);
      reflections.siren.update([car], panel.position, scene);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixels);
      return [...pixels];
    };
    try {
      renderer.setRenderTarget(target);
      for (const name of ['body', 'glb_glass']) {
        panel.name = name;
        reflections.apply(new T.Group().add(panel), sky);
        scene.add(panel);
        const red = sample(.15);
        expect(car.sirenGlow!.position.x).toBeCloseTo(-.35);
        const blue = sample(.21);
        expect(car.sirenGlow!.position.x).toBeCloseTo(.35);
        expect(red[0]).toBeGreaterThan(red[2] + 50);
        expect(blue[2]).toBeGreaterThan(blue[0] + 50);
        expect(sample(.21, false)[2]).toBeLessThan(5);
        car.mesh.position.z = -6;
        expect(sample(.15)[0]).toBeLessThan(5);
        car.mesh.position.z = 6;
        reflections.restore();
      }
    } finally {
      reflections.restore();
      reflections.dispose();
      panel.geometry.dispose();
      panel.material.dispose();
      sky.dispose();
      target.dispose();
      renderer.dispose();
    }
  });
});
