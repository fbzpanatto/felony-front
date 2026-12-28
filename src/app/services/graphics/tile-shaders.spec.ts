import { Group, Scene } from 'three';
import { shadersReady, warmShadersWith } from './tile-shaders';

describe('streamed tile shaders', () => {
  it('holds a tile back until its shaders are built', async () => {
    const scene = new Scene(), tile = new Group();
    let built!: () => void;
    const warm = jasmine.createSpy('warm').and.returnValue(new Promise<void>(resolve => { built = resolve; }));
    warmShadersWith(scene, warm);
    const steps = shadersReady(scene, tile, () => false);
    expect(steps.next().done).toBeFalse();
    expect(steps.next().done).toBeFalse();
    expect(warm).toHaveBeenCalledOnceWith(tile);
    built();
    await Promise.resolve();
    expect(steps.next().done).toBeTrue();
  });

  it('starts the build but never waits inside a loop that drains it at once', () => {
    const scene = new Scene();
    let rushed = false;
    const warm = jasmine.createSpy('warm').and.returnValue(new Promise<void>(() => undefined));
    warmShadersWith(scene, warm);
    expect(shadersReady(scene, new Group(), () => true).next().done).toBeTrue();
    expect(warm).toHaveBeenCalledTimes(1);
    const waiting = shadersReady(scene, new Group(), () => rushed);
    expect(waiting.next().done).toBeFalse();
    rushed = true;
    expect(waiting.next().done).toBeTrue();
  });
});
