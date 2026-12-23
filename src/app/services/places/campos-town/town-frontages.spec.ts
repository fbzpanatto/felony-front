import { AmbientLight, Group, OrthographicCamera, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';
import { frontages } from './town-frontages';
import type { Lot } from './town-lots';
import { TownBarriers } from './town-walls';

describe('Campos gardens', () => {
  const lots: Lot[] = [0,24,48].map(x => ({
    x, z: 0, fx: 0, fz: 1, yaw: 0, size: 11, base: 0, corners: [], type: 'casa-serrana', interior: false
  }));

  function garden(clearance: number) {
    const group = new Group();
    const cover = frontages(group,lots,() => 0,new TownBarriers(),{clearance: () => clearance});
    expect(group.children.length).toBe(1);
    return [...cover!.patches.values()].flatMap(patch => patch.plants);
  }

  it('keeps ferns behind fences and away from the gate and garage', () => {
    const plants = garden(3);
    expect(plants.length).toBeGreaterThan(0);
    for (const { base, height, model } of plants) {
      const u = base.x - 24*Math.round(base.x/24);
      expect(model).toBe(4);
      expect(base.z + height/2).toBeLessThan(10);
      expect(u < -6 || u > 3).toBeTrue();
    }
  });

  it('omits planting when pavement is too close without removing fences', () => {
    expect(garden(2)).toEqual([]);
  });

  it('renders the rails and supports together with variation along a board', () => {
    const scene = new Scene(), group = new Group();
    frontages(group, lots.slice(0,1), () => 0, new TownBarriers(), { clearance: () => 0 });
    scene.add(group, new AmbientLight(0xffffff, Math.PI));
    const camera = new OrthographicCamera(-1,1,.05,-.05,.1,10);
    camera.position.set(4.1,.76,12);
    const renderer = new WebGLRenderer();
    const error = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = error;
    const target = new WebGLRenderTarget(128,8);
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      expect(error).not.toHaveBeenCalled();
      expect(renderer.info.render.calls).toBe(1);
      const row = new Uint8Array(128*4);
      renderer.readRenderTargetPixels(target,0,4,128,1,row);
      const red = row.filter((_, i) => i % 4 === 0);
      expect(Math.min(...red)).toBeGreaterThan(0);
      expect(Math.max(...red) - Math.min(...red)).toBeGreaterThan(8);
    } finally {
      target.dispose();
      renderer.dispose();
    }
  });
});
