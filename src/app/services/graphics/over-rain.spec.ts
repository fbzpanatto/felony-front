import { Group, Layers, Mesh, Object3D, PerspectiveCamera, Scene, type WebGLRenderer } from 'three';
import { drawOverRain, holdBack, overRain } from './over-rain';

describe('Effects over the rain', () => {
  it('leave the picture until the rain is laid, then only the visible ones in the scene are drawn', () => {
    const scene = new Scene(), car = new Group(), hidden = new Group(), usual = new Layers();
    const fire = overRain(new Mesh()), parked = overRain(new Mesh()), loose = overRain(new Mesh());
    hidden.visible = false;
    car.add(fire);
    hidden.add(parked);
    scene.add(car, hidden);
    const drawn: Object3D[] = [], camera = new PerspectiveCamera();
    const render = (stage: Object3D) => { drawn.push(...stage.children); };
    holdBack(scene);
    for (const effect of [fire, parked, loose]) expect(effect.layers.test(camera.layers)).toBeFalse();
    drawOverRain({ render } as unknown as WebGLRenderer, camera);
    expect(drawn).toEqual([fire]);
    expect(fire.parent).toBe(car);
    for (const effect of [fire, parked, loose]) expect(effect.layers.mask).toBe(usual.mask);
  });
});
