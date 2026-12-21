import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, ShaderMaterial } from 'three';
import { Vehicle } from '../../models/vehicle';
import { scuffPaint, syncPanelDamage } from '../../models/paint-scuffs';
import { DamagePrewarm } from './damage-prewarm';

describe('Damage prewarm', () => {
  it('warms once per model without leaving changes on the car or the scene', () => {
    const warm = new DamagePrewarm();
    const scene = new Scene();
    const car = new Vehicle('traffic', 'sedan', 0);
    const paint = new MeshStandardMaterial();
    const body = new Mesh(new BoxGeometry(2, 1.2, 4), paint);
    const geometry = body.geometry;
    geometry.morphAttributes.position = [geometry.attributes['position'].clone()];
    body.name = 'body';
    const glass = new Mesh(new BoxGeometry(1, 1, 1), paint);
    glass.name = 'glb_glass';
    car.body = new Group().add(body, glass);
    const sky = new ShaderMaterial();
    for (let i = 0; i < 2; i++) warm.prepare(car, sky, false);
    expect(body.material).toBe(paint);
    expect(glass.material).toBe(paint);
    expect(body.geometry).toBe(geometry);
    expect(geometry.hasAttribute('restPoint')).toBeFalse();
    let key = '';
    expect(() => warm.render(scene, () => {
      const parts = scene.children[0].children as Mesh<BoxGeometry, MeshStandardMaterial>[];
      expect(parts.length).toBe(2);
      expect(parts[0].geometry.hasAttribute('restPoint')).toBeTrue();
      expect(parts[0].geometry.morphAttributes.position?.[0].count).toBe(3);
      key = parts[0].material.customProgramCacheKey();
      throw new Error('draw');
    })).toThrowError('draw');
    expect(scene.children.length).toBe(0);
    car.hp *= .5;
    scuffPaint(car, 0, 2, 20);
    syncPanelDamage(car, false);
    expect(body.material.customProgramCacheKey()).toBe(key);
    expect(body.geometry).not.toBe(geometry);
    warm.dispose();
  });
});
