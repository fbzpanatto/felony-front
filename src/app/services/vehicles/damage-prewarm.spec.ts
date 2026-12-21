import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, ShaderMaterial } from 'three';
import { Vehicle } from '../../models/vehicle';
import { scuffPaint, syncPanelDamage } from '../../models/paint-scuffs';
import { DamagePrewarm } from './damage-prewarm';

describe('Damage prewarm', () => {
  it('includes the logo shader on a van but skips other colors of the same finish', () => {
    const warm = new DamagePrewarm(), programs = new Group(), sky = new ShaderMaterial();
    for (const key of ['glbPaint', 'glbPaint:vanLogo', 'glbPaint:vanLogo']) {
      const car = new Vehicle('traffic', 'van', 0);
      const panel = new Mesh(new BoxGeometry(2, 2, 4), new MeshStandardMaterial());
      panel.name = 'body';
      panel.geometry.userData['paintIndex'] = null;
      panel.material.customProgramCacheKey = () => key;
      car.body = new Group().add(panel);
      warm.prepare(car, sky, true, programs);
    }
    const keys = programs.children.map(part => (part as Mesh<BoxGeometry, MeshStandardMaterial>).material.customProgramCacheKey());
    expect(keys.filter(key => key.startsWith('glbPaint:vanLogo:'))).toEqual([
      'glbPaint:vanLogo:playerPaint:trafficLights', 'glbPaint:vanLogo:crush:playerPaint:trafficLights',
    ]);
    warm.dispose();
  });

  it('prepares police lights and both intact and damaged panels under passing headlights', () => {
    const warm = new DamagePrewarm();
    const car = new Vehicle('police', 'interceptor', 0);
    const programs = new Group();
    const sky = new ShaderMaterial();
    const body = new Mesh(new BoxGeometry(2, 1.2, 4), new MeshStandardMaterial());
    body.name = 'body';
    body.geometry.userData['paintIndex'] = null;
    const glass = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    glass.name = 'glb_glass';
    const lens = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    lens.name = 'siren_blue';
    lens.geometry.userData['paintIndex'] = null;
    car.body = new Group().add(body, glass, lens);
    const originals = [body.material, glass.material, lens.material];
    warm.prepare(car, sky, true, programs);
    const keys = () => programs.children.map(part => (part as Mesh<BoxGeometry, MeshStandardMaterial>).material.customProgramCacheKey());
    const initial = keys();
    for (const effect of [':playerPaint', ':glass:driver', ':crush:playerPaint', ':fracture:glass:driver']) {
      expect(initial.some(key => key.endsWith(effect + ':trafficLights'))).withContext(effect).toBeTrue();
    }
    expect(programs.children.some(part => (part as Mesh).geometry === lens.geometry)).toBeTrue();
    warm.prepare(car, sky, true, programs);
    expect(keys()).toEqual(initial);
    expect([body.material, glass.material, lens.material]).toEqual(originals);
    warm.dispose();
  });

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
