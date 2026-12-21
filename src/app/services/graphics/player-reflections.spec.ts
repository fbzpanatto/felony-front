import { Group, Mesh, MeshStandardMaterial, ShaderMaterial, Vector3 } from 'three';
import { Vehicle } from '../../models/vehicle';
import { addRailLight, clearRailLights } from './rail-headlights';
import { PlayerReflections } from './player-reflections';

describe('PlayerReflections', () => {
  const sky = new ShaderMaterial();
  const body = () => {
    const mesh = new Mesh(undefined, new MeshStandardMaterial());
    mesh.geometry.userData['paintIndex'] = null;
    return mesh;
  };

  it('keeps the warmed program when a patrol enters another vehicle’s headlights', () => {
    const reflections = new PlayerReflections();
    const car = new Vehicle('police', 'interceptor', 0);
    const shell = body(), glass = body();
    glass.name = 'glb_glass';
    car.body = new Group().add(shell, glass);
    car.mesh = new Group().add(car.body);
    const samples = new Group();
    const keys = () => [shell, glass].map(part => part.material.customProgramCacheKey());
    clearRailLights();
    try {
      reflections.prepareTraffic(car.body, sky, true, samples);
      const prepared = samples.children.map(part => (part as typeof shell).material.customProgramCacheKey());
      reflections.apply(car.body, sky, undefined, 'driver', car);
      const unlit = shell.material;
      expect(keys()).toEqual(prepared);
      reflections.restore();
      addRailLight(new Vector3(0, 0, -8), 0, 1, 0, 1, 2, 1, 30, 5, 1);
      reflections.apply(car.body, sky, undefined, 'driver', car);
      expect(shell.material).not.toBe(unlit);
      expect(keys()).toEqual(prepared);
      reflections.restore();
      clearRailLights();
      reflections.apply(car.body, sky, undefined, 'driver', car);
      expect(shell.material).toBe(unlit);
    } finally {
      reflections.dispose();
      clearRailLights();
    }
  });

  it('isolates shared traffic materials, wheels and paint changes', () => {
    const reflections = new PlayerReflections();
    const root = new Group();
    const shell = body();
    const traffic = shell.clone();
    const wheel = new Mesh(undefined, shell.material);
    root.add(shell, wheel);
    const original = shell.material;
    reflections.apply(root, sky);
    const coat = shell.material;
    expect(coat).not.toBe(original);
    expect(traffic.material).toBe(original);
    expect(wheel.material).toBe(original);
    reflections.restore();
    expect(shell.material).toBe(original);
    reflections.apply(root, sky);
    expect(shell.material).toBe(coat);
    reflections.restore();
    const red = new MeshStandardMaterial({ color: 0xff0000 });
    shell.material = red;
    reflections.apply(root, sky);
    expect(shell.material.color.getHex()).toBe(0xff0000);
    reflections.restore();
    expect(shell.material).toBe(red);
    reflections.dispose();
  });

  it('picks up a late GLB, separates glass and releases the previous car', () => {
    const reflections = new PlayerReflections();
    const root = new Group();
    reflections.apply(root, sky);
    reflections.restore();
    const shell = body();
    const glass = shell.clone();
    glass.name = 'glb_glass';
    const original = glass.material;
    root.add(new Group().add(shell, glass));
    reflections.apply(root, sky);
    expect(glass.material).not.toBe(original);
    expect(glass.material.customProgramCacheKey()).not.toEqual(shell.material.customProgramCacheKey());
    reflections.restore();
    reflections.apply(undefined, sky);
    expect(glass.material).toBe(original);
    expect(shell.material).toBe(original);
    reflections.dispose();
  });

  it('shares one finish across visible cars and restores every panel after the frame', () => {
    const reflections = new PlayerReflections();
    const a = body(), b = a.clone(), c = a.clone();
    const original = a.material;
    reflections.apply(a, sky);
    reflections.apply(b, sky);
    expect(a.material).not.toBe(original);
    expect(b.material).toBe(a.material);
    expect(c.material).toBe(original);
    reflections.restore();
    expect(a.material).toBe(original);
    expect(b.material).toBe(original);
    reflections.apply(c, sky);
    expect(a.material).toBe(original);
    expect(c.material).not.toBe(original);
    reflections.dispose();
    expect(c.material).toBe(original);
  });
});
