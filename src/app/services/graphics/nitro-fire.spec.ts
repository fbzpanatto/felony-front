import { Group, Vector3 } from 'three';
import { realNitro } from '../game/dev-trials';
import { nitroGlare, NitroJet } from './nitro-fire';

describe('Nitro fire', () => {
  afterEach(() => realNitro.set(true));

  for (const real of [true, false]) {
    it(`shows one ${real ? 'burning' : 'painted'} jet per pipe while the nitro runs and takes it away after`, () => {
      realNitro.set(real);
      const anchor = new Group(), jet = new NitroJet();
      for (const dt of [.25, .1, 1 / 60]) {
        jet.fire(anchor, .5, .2, -2.4, new Vector3(0, 0, -1), .8);
        jet.update(dt);
        expect(anchor.children.length).toBe(1);
        expect(anchor.children[0].visible).toBeTrue();
      }
      const lit = new Vector3();
      expect(nitroGlare(lit) > 0).toBe(real);
      if (real) expect(lit.z).toBeLessThan(-2.4);
      for (let i = 0; i < 40; i++) jet.update(1 / 30);
      expect(anchor.children.length).toBe(0);
      expect(nitroGlare(lit)).toBe(0);
    });
  }

  /** Middle of the fire of a car that drives along +Z while its pipe points along its own back. */
  function slide(angle: number, spin: number, scale = 1) {
    const car = new Group(), jet = new NitroJet(), lit = new Vector3();
    car.rotation.y = angle;
    car.scale.set(.6 * scale + .4, .6 * scale + .4, scale);
    for (let i = 0; i < 40; i++) {
      car.position.z += 25 / 60;
      car.rotation.y += spin / 60;
      jet.fire(car, 0, .3, -2.4, new Vector3(0, 0, -1), .8);
      jet.update(1 / 60);
    }
    car.updateMatrixWorld(true);
    nitroGlare(lit);
    const mesh = car.children[0], { uBend, uLow, uHigh } = (mesh as unknown as { material: { uniforms: Record<string, { value: Vector3 }> } }).material.uniforms;
    jet.reset();
    return { fire: car.worldToLocal(lit), bend: uBend.value.x, wide: uHigh.value.x - uLow.value.x, long: uHigh.value.z * scale };
  }

  it('leaves the gas on the way the car went, like the red trail', () => {
    const straight = slide(0, 0), left = slide(.6, 0), right = slide(-.6, 0), turning = slide(-.4, 1.6);
    expect(Math.abs(straight.fire.x)).toBeLessThan(.01);
    expect(Math.abs(straight.bend)).toBeLessThan(.01);
    expect(left.fire.x).toBeGreaterThan(.1);
    expect(right.fire.x).toBeCloseTo(-left.fire.x, 3);
    expect(left.bend * right.bend).toBeLessThan(0);
    expect(left.wide).toBeGreaterThan(straight.wide);
    expect(turning.long).toBeGreaterThan(1);
    expect(slide(0, 0, .7).long).toBeLessThan(.8 * straight.long);
  });
});
