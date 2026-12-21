import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, ShaderMaterial, Texture } from 'three';
import { Vehicle } from '../../models/vehicle';
import { BAVARIAN_SPECIAL, PAINT } from '../../models/vehicle-paints';
import { BavarianPrewarm } from './bavarian-prewarm';
import { DamagePrewarm } from './damage-prewarm';

describe('Bavarian prewarm', () => {
  function vehicle(color: number, map: Texture, type: 'bavarian' | 'kaido' = 'bavarian'): Vehicle {
    const car = new Vehicle('traffic', type, color);
    const body = new Mesh(new BoxGeometry(2, 1, 4), new MeshStandardMaterial({ map }));
    body.name = 'body';
    body.geometry.userData['paintIndex'] = null;
    car.body = new Group().add(body);
    return car;
  }

  it('defers only the special with a known solid atlas and leaves the real material intact', () => {
    const warm = new BavarianPrewarm();
    const atlas = new Texture(), livery = new Texture();
    const car = vehicle(BAVARIAN_SPECIAL, livery);
    expect(warm.capture(car)).toBeUndefined();
    expect(warm.capture(vehicle(PAINT.blue, atlas))).toBeUndefined();
    expect(warm.capture(vehicle(BAVARIAN_SPECIAL, livery, 'kaido'))).toBeUndefined();
    expect(warm.capture(vehicle(BAVARIAN_SPECIAL, atlas))).toBeUndefined();
    const sample = warm.capture(car);
    expect(sample).toBe(atlas);
    const damage = new DamagePrewarm(), scene = new Scene();
    damage.prepare(car, new ShaderMaterial(), false, new Group(), sample);
    damage.render(scene, () => {
      const mesh = scene.children[0].children[0] as Mesh<BoxGeometry, MeshStandardMaterial>;
      expect(mesh.material.map).toBe(atlas);
    });
    const body = car.body.getObjectByName('body') as Mesh<BoxGeometry, MeshStandardMaterial>;
    expect(body.material.map).toBe(livery);
    damage.dispose();
  });

  it('schedules once and cancels stale uploads even when the next world reuses the texture', () => {
    const warm = new BavarianPrewarm();
    const car = vehicle(BAVARIAN_SPECIAL, new Texture());
    const pending: Array<() => boolean> = [];
    const graphics = { prewarmTrafficTextures: async (source: readonly Vehicle[] | Texture, active: () => boolean) => {
      expect(source).toBe((car.body.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>).material.map!);
      pending.push(active);
    } };
    for (let i = 0; i < 2; i++) {
      warm.reset();
      warm.approach(graphics);
      warm.capture(vehicle(PAINT.blue, new Texture()));
      warm.capture(car);
      warm.approach(graphics);
      warm.approach(graphics);
      expect(pending.length).toBe(i + 1);
      expect(pending[i]()).toBeTrue();
    }
    expect(pending[0]()).toBeFalse();
  });
});
