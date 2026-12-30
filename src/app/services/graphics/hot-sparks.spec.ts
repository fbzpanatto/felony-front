import { InstancedBufferAttribute, Mesh, Scene, type InstancedBufferGeometry } from 'three';
import { HotSparks } from './hot-sparks';

describe('Hot sparks', () => {
  const site = { x: 0, z: 0, floor: 10, nx: 1, nz: 0, speed: 20, slide: 25, wall: true } as const;
  const drawn = (scene: Scene) => {
    const { geometry, visible } = scene.children[0] as Mesh<InstancedBufferGeometry>;
    return { geometry, count: visible ? geometry.instanceCount : 0 };
  };

  it('throws a shower off the wall that never sinks into the road and burns out', () => {
    const sparks = new HotSparks(), scene = new Scene();
    sparks.level = 1;
    sparks.burst(site, 1);
    sparks.update(scene, 1 / 60);
    const { geometry, count } = drawn(scene), head = geometry.getAttribute('head') as InstancedBufferAttribute;
    expect(count).toBeGreaterThan(80);
    let out = 0;
    for (let i = 0; i < 30; i++) {
      sparks.update(scene, 1 / 60);
      for (let n = 0; n < geometry.instanceCount; n++) {
        expect(head.getY(n)).toBeGreaterThan(9.99);
        out += head.getX(n);
      }
    }
    expect(out).toBeGreaterThan(0);
    for (let i = 0; i < 180; i++) sparks.update(scene, 1 / 60);
    expect(drawn(scene).count).toBe(0);
  });

  it('keeps a steady jet while the car grinds, in proportion to the slider', () => {
    let dice = 0;
    spyOn(Math, 'random').and.callFake(() => (dice = (dice * 16807 + 11) % 2147483647) / 2147483647);
    const jet = (level: number) => {
      dice = 7;
      const sparks = new HotSparks(), scene = new Scene();
      sparks.level = level;
      let total = 0;
      for (let i = 0; i < 600; i++) {
        sparks.scrape({ ...site, grind: 2 }, 1);
        sparks.update(scene, 1 / 60);
        total += drawn(scene).count;
      }
      return total / 600;
    };
    const half = jet(.5), full = jet(1);
    expect(half).toBeGreaterThan(60);
    expect(full).toBeGreaterThan(half * 1.4);
  });
});
