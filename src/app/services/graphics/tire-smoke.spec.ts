import * as THREE from 'three';
import { tireSmoke } from '../game/dev-trials';
import { ParticleFx } from './particle-fx';
import { renderOrigin } from './render-origin';
import { TireSmoke } from './tire-smoke';

describe('tyre smoke', () => {
  let smoke: TireSmoke, z: number;
  const puff = () => smoke.mesh.geometry.getAttribute('puff');
  const age = () => smoke.mesh.geometry.getAttribute('state');
  const count = () => smoke.mesh.geometry.instanceCount;
  const slide = (seconds: number, speed: number, fps = 60, quality = 1) => {
    for (let t = 0; t < seconds; t += 1 / fps) {
      z += speed / fps;
      smoke.step.set(0, speed / fps);
      smoke.emit(0, z, 100, quality);
      smoke.update(1 / fps);
    }
  };
  const gap = () => {
    const at = Array.from({ length: count() }, (_, i) => puff().getZ(i)).sort((a, b) => a - b);
    return Math.max(...at.slice(1).map((v, i) => v - at[i]));
  };

  beforeEach(() => {
    z = 0;
    smoke = new TireSmoke();
    smoke.mount(new THREE.Scene());
  });

  afterEach(() => {
    renderOrigin.x = renderOrigin.z = 0;
    tireSmoke.set(true);
  });

  it('is one wall without holes at any speed, frame rate or quality', () => {
    for (const [speed, fps, quality] of [[10, 60, 1], [30, 60, 1], [30, 25, 1], [30, 60, .5]]) {
      smoke.clear();
      slide(1.2, speed, fps, quality);
      expect(gap()).withContext(`${speed} m/s at ${fps} fps`).toBeLessThan(2);
    }
  });

  it('grows above the car, stays where it was made and thins out for good', () => {
    slide(1, 25);
    const all = Array.from({ length: count() }, (_, i) => i);
    expect(Math.min(...all.map(i => puff().getZ(i)))).toBeLessThan(3);
    expect(Math.max(...all.map(i => puff().getY(i) + puff().getW(i)))).toBeGreaterThan(102);
    const full = count();
    for (let i = 0; i < 120; i++) smoke.update(1 / 60);
    expect(count()).toBeGreaterThan(0);
    expect(count()).toBeLessThan(full / 2);
    for (let i = 0; i < 180; i++) smoke.update(1 / 60);
    expect(count()).toBe(0);
  });

  it('makes far less of it for a car whose wheels follow the slide', () => {
    const veil = () => Array.from({ length: count() }, (_, i) => age().getZ(i) * puff().getW(i) ** 2).reduce((a, b) => a + b, 0);
    slide(2, 25);
    const usual = veil();
    smoke.clear();
    smoke.feed = .45;
    slide(2, 25);
    expect(veil()).toBeGreaterThan(0);
    expect(veil()).toBeLessThan(usual * .4);
  });

  it('starts thin on cold tyres and never outgrows its buffer', () => {
    slide(1 / 60, 25);
    expect(age().getZ(0)).toBeLessThan(.16);
    slide(6, 60);
    expect(Math.max(...Array.from({ length: count() }, (_, i) => age().getZ(i)))).toBeGreaterThan(.3);
    expect(count()).toBeLessThanOrEqual(puff().count);
  });

  it('never covers the car with a solid puff', () => {
    slide(3, 25);
    for (let i = 0; i < count(); i++) expect(age().getZ(i)).toBeLessThanOrEqual(.5);
  });

  it('climbs the back of the tyre and turns the way the wheel turns', () => {
    const eye = smoke['eye'];
    const follow = (side: number) => {
      smoke.clear();
      eye.set(side * 6, 100.4, 0);
      smoke.heading.set(0, 1);
      const track: { angle: number; y: number; z: number; roll: number }[] = [];
      let held: typeof smoke['puffs'][number] | undefined;
      for (let i = 0; i < 900 && !(held && !held.tyre); i++) {
        smoke.roll(2, 0, 0, side, .34);
        smoke.emit(0, 0, 100, 1);
        smoke.update(1 / 60);
        held ??= smoke['puffs'].find(p => p.tyre && p.until > 1.65);
        if (held?.tyre) track.push({ angle: held.angle, y: held.y, z: held.z, roll: held.roll });
      }
      return track;
    };
    for (const side of [1, -1]) {
      const track = follow(side), top = track[track.length - 1];
      expect(top.z).toBeLessThan(-.3);
      expect(top.y).toBeGreaterThan(track[0].y + .2);
      expect(Math.sign(top.roll - track[0].roll)).withContext(`seen from side ${side}`).toBe(side);
    }
  });

  it('stays put when the world origin moves', () => {
    slide(.5, 25);
    const mean = () => Array.from({ length: count() }, (_, i) => puff().getX(i)).reduce((a, b) => a + b, 0) / count();
    const before = mean();
    renderOrigin.x = 4800;
    smoke.update(0);
    expect(mean()).toBeCloseTo(before - 4800, 2);
  });

  it('stays small and close to the rubber, and is gone before the upper half of the tyre', () => {
    for (let i = 0; i < 300; i++) {
      smoke.roll(2, 0, 0, 1, .34);
      smoke.emit(0, 0, 100, 1);
      smoke.update(1 / 60);
      for (const p of smoke['puffs']) {
        if (!p.tyre) {
          if (p.age < p.life) expect(p.until).withContext('still there above the hub').toBeLessThan(1.7);
          continue;
        }
        expect(p.angle).toBeLessThan(1.7);
        expect(p.born).toBeLessThan(.22);
        expect(Math.hypot(p.z, p.y - 100.34)).toBeLessThan(.34 + .17);
      }
    }
  });

  it('leaves the tyre in uneven gusts, never as a perfect ring', () => {
    const caught: number[] = [], paces: number[] = [];
    for (let i = 0; i < 600; i++) {
      smoke.roll(2, 0, 0, 1);
      smoke.emit(0, 0, 100, 1);
      smoke.update(1 / 60);
      if (i % 12 === 11) caught.push(smoke['puffs'].filter(p => p.tyre).length);
      for (const p of smoke['puffs']) if (p.tyre) paces.push(p.pace);
    }
    const mean = caught.reduce((a, b) => a + b, 0) / caught.length;
    expect(Math.min(...caught)).toBeLessThan(mean * .5);
    expect(Math.max(...caught)).toBeGreaterThan(mean * 1.5);
    expect(Math.max(...paces) / Math.min(...paces)).toBeGreaterThan(1.8);
  });

  it('replaces the grey puffs of the driven tyres only, and dust keeps its own', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { spark: new THREE.BoxGeometry() }, mat: {} });
    fx.init();
    const old = scene.children[1] as THREE.InstancedMesh;
    const puffs = () => fx.tires.mesh.geometry.instanceCount;
    fx.smoke(0, 0, .55, 0);
    fx.smoke(0, 0, .9, 0);
    fx.smoke(0, 0, 1.6, 0, 0xc9a77c);
    fx.update(.05);
    expect(puffs()).toBeGreaterThan(0);
    expect(old.count).toBe(1);
    fx.reset();
    tireSmoke.set(false);
    fx.smoke(0, 0, .9, 0);
    fx.update(.01);
    expect([puffs(), old.count]).toEqual([0, 1]);
  });
});
