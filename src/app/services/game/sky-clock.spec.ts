import { Color, MeshBasicMaterial, Scene } from 'three';
import type { CityService } from '../city.service';
import type { GraphicsService } from '../graphics.service';
import type { VehicleFactoryService } from '../vehicle-factory.service';
import { SerraFog } from '../graphics/campos-atmosphere';
import type { OnFoot } from './on-foot';
import { headlampLevel, SkyClock } from './sky-clock';

describe('Headlamp timing', () => {
  it('fades to zero by sunrise and keeps the evening schedule', () => {
    expect(headlampLevel(5.5)).toBe(1);
    expect(headlampLevel(5.9)).toBe(1);
    expect(headlampLevel(5.95)).toBeCloseTo(.5, 8);
    expect(headlampLevel(6 - 1 / 3600)).toBeLessThan(.0001);
    expect(headlampLevel(6)).toBe(0);
    expect(headlampLevel(17.99)).toBe(0);
    expect(headlampLevel(18)).toBe(1);
    expect(headlampLevel(0)).toBe(1);
  });
});

describe('Hour of a mountain run', () => {
  function clock(style: string) {
    const scene = new Scene(), updateSky = jasmine.createSpy('updateSky'), post = { enabled: true, visualStyle: () => style };
    scene.background = new Color();
    const graphics = { scene, post, updateSky, mat: { beam: new MeshBasicMaterial() } } as unknown as GraphicsService;
    const vehicles = { setNight: () => undefined } as unknown as VehicleFactoryService;
    const foot = { actorX: () => 0, actorZ: () => 0 } as unknown as OnFoot;
    const city = { setNight: () => undefined, chunks: new Map() } as unknown as CityService;
    const sky = new SkyClock({ player: undefined } as unknown as ConstructorParameters<typeof SkyClock>[0], foot, city, graphics, vehicles);
    const run = (hour?: number) => {
      scene.fog = new SerraFog('rastro', hour);
      const level = sky.challengeLight();
      sky.challengeLight();
      return level;
    };
    return { run, updateSky };
  }

  it('follows the choice of the player and falls back to the hour of the place', () => {
    const { run, updateSky } = clock('anime');
    expect(run(22)).toBe(1);
    expect(run(12)).toBe(0);
    expect(run()).toBe(0);
    expect(updateSky.calls.allArgs().map(([hour]) => hour)).toEqual([22, 12, 10.3]);
  });

  it('also reaches the other styles, which keep their own clock without a choice', () => {
    const { run, updateSky } = clock('pixel');
    expect(run()).toBeUndefined();
    expect(updateSky).not.toHaveBeenCalled();
    expect(run(22)).toBe(1);
    expect(updateSky.calls.mostRecent().args[0]).toBe(22);
  });
});
