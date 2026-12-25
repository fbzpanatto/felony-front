import * as T from 'three';
import type { Vehicle } from '../../models/vehicle';
import { CAMPOS_TOP } from '../../models/world-descriptor';
import { cabinLamps } from '../vehicles/cockpit/cabin-kit';
import { sceneInk } from './anime-light';
import { cityShare, CabinSurroundings } from './cabin-surroundings';
import { SerraFog } from './campos-atmosphere';
import { SirenLight } from './siren-light';

describe('What the driver sees around the cabin', () => {
  const scene = new T.Scene(), here = new T.Vector3(CAMPOS_TOP.x, 0, CAMPOS_TOP.z), cabin = new T.Matrix4().makeTranslation(here);
  const car = (x: number, z: number, turned = false, siren?: number): Vehicle => {
    const mesh = new T.Group(), body = new T.Group();
    mesh.position.set(here.x + x, 0, here.z + z);
    mesh.rotation.y = turned ? Math.PI : 0;
    mesh.add(body);
    const glow = new T.Sprite(new T.SpriteMaterial({ color: siren ?? 0, opacity: 0.8 }));
    glow.visible = siren !== undefined;
    body.add(glow);
    scene.add(mesh);
    mesh.updateMatrixWorld(true);
    return { mesh, body, sirenGlow: glow, color: 0xff0000 } as unknown as Vehicle;
  };
  afterEach(() => { scene.clear(); scene.fog = null; cabinLamps.count.value = 0; sceneInk.inkNight.value = 0; });

  it('tells the city from the hills, on the road and in the challenges', () => {
    const around = new CabinSurroundings(), at = (x: number, z: number) => cityShare(x, z);
    expect(at(0, 0)).toBe(1);
    expect(at(CAMPOS_TOP.x, CAMPOS_TOP.z)).toBe(0);
    for (const [horizon, place] of [['city', 1], ['fafe', 0], ['mountains', 0]] as const) {
      scene.fog = new SerraFog(horizon);
      around.reset();
      around.look(cabin, scene, here, 0.016);
      expect(around.place).toBe(place);
    }
  });

  it('keeps the patrol and the nearest car that follow, farthest first', () => {
    const around = new CabinSurroundings(), patrol = car(2, -60, false, 0x0000ff);
    const traffic = [car(0, -12), car(0, 15), car(-3, -8, true), car(1, -40), car(30, -10), car(0, -90)];
    around.look(cabin, scene, here, 0.016, traffic, [patrol]);
    expect(around.behind.map(({ at }) => Math.round(at.z))).toEqual([-60, -12]);
    expect(around.behind[0].siren!.b).toBeCloseTo(0.8);
    expect(around.behind[1].siren).toBeUndefined();
    around.look(cabin, scene, here, 0.016, [], []);
    expect(around.behind.length).toBe(0);
  });

  it('lets a siren beside the car shine in and drops it when the car leaves', () => {
    const around = new CabinSurroundings(), sirens = new SirenLight(), patrol = car(4, -5, false, 0xff0000);
    sirens.update([patrol], here, scene);
    around.look(cabin, scene, here, 0.016, [], [patrol], sirens);
    expect(cabinLamps.count.value).toBe(1);
    expect(cabinLamps.at.value[0].x).toBeCloseTo(4);
    expect(cabinLamps.tint.value[0].r).toBeGreaterThan(0.2);
    around.reset();
    expect(cabinLamps.count.value).toBe(0);
  });
});
