import * as THREE from 'three';
import { renderOrigin } from './render-origin';
import { CAR_REARS, MODEL_LENS } from '../vehicles/car-rears';
import { TailTrail } from './tail-trail';

describe('tail lamp trail', () => {
  const lenses = [-0.6, 0.6].map(x => ({ x, y: 0.7, z: -2, w: MODEL_LENS.w, h: MODEL_LENS.h }));
  const DT = 1 / 60;
  let trail: TailTrail, lamp: THREE.Mesh, scene: THREE.Scene;
  let car: { tailLamp: THREE.Mesh; braking: boolean };
  const center = () => trail.mesh.geometry.getAttribute('position');
  const power = () => trail.mesh.geometry.getAttribute('edge').getZ(0);
  /** Where the left lamp was, from the car backwards. */
  const path = () => Array.from({ length: center().count / 8 }, (_, i) => new THREE.Vector2(center().getX(2 * i), center().getZ(2 * i)));
  const drive = (seconds: number, speed: number, turn = 0, night = 1) => {
    for (let t = 0; t < seconds; t += DT) {
      lamp.rotation.y += turn * DT;
      lamp.translateZ(speed * DT);
      trail.update(car as never, lamp, lenses, DT, night);
    }
  };

  beforeEach(() => {
    scene = new THREE.Scene();
    lamp = new THREE.Mesh();
    scene.add(lamp);
    car = { tailLamp: new THREE.Mesh(), braking: false };
    trail = new TailTrail();
  });

  afterEach(() => {
    trail.dispose();
    renderOrigin.x = 0;
  });

  it('stays on the way the car took instead of pointing straight back', () => {
    drive(1, 30);
    const straight = path().at(-1)!;
    expect(straight.x).toBeCloseTo(path()[0].x, 3);
    expect(path()[0].y - straight.y).toBeGreaterThan(12);
    drive(0.6, 30, 1.5);
    const now = path();
    const middle = now[Math.floor(now.length / 3)], back = new THREE.Vector2().lerpVectors(now[0], now.at(-1)!, 0.5);
    expect(now[0].x).toBeGreaterThan(straight.x + 3);
    expect(middle.distanceTo(back)).toBeGreaterThan(0.5);
    expect(now.some((p) => Math.abs(p.x - straight.x) < 0.01)).withContext('the old straight part never moves').toBeTrue();
  });

  it('grows with the dark, the brakes and the speed', () => {
    drive(1, 20, 0, 1);
    const dark = power();
    car.braking = true;
    drive(DT, 20, 0, 1);
    expect(power()).toBeGreaterThan(dark * 1.3);
    car.braking = false;
    drive(DT, 20, 0, 0.4);
    const dusk = power();
    drive(DT, 20, 0, 0);
    expect(dusk).toBeLessThan(dark * 0.7);
    expect(power()).toBeLessThan(dusk * 0.4);
    drive(DT, 1, 0, 1);
    expect(power()).toBe(0);
  });

  it('is short behind a slow car, long behind a fast one and draws in when the car brakes', () => {
    const length = () => path().slice(1).reduce((sum, p, i) => sum + p.distanceTo(path()[i]), 0);
    const at = (kmh: number) => { trail.clear(); drive(1.5, kmh / 3.6); return length(); };
    expect(at(30)).toBeLessThan(1.5);
    expect(at(40)).toBeLessThan(2.5);
    expect(at(60)).toBeLessThan(8);
    expect(at(85)).toBeGreaterThan(12);
    expect(at(120)).toBeGreaterThan(25);
    for (let v = 120; v > 30; v -= 1.5) drive(DT, v / 3.6);
    expect(length()).toBeLessThan(6);
    drive(0.4, 30 / 3.6);
    expect(length()).toBeLessThan(2);
  });

  it('draws one band for each lamp, as big as that lamp', () => {
    const edges = () => { const { start, count } = trail.mesh.geometry.drawRange; return [start, count]; };
    const size = (i: number) => { const lens = trail.mesh.geometry.getAttribute('lens'); return [lens.getX(i), lens.getY(i)]; };
    const band = center().count / 4;
    drive(0.5, 30);
    const [, pair] = edges();
    expect(size(0)).toEqual([jasmine.any(Number), jasmine.any(Number)]);
    expect(size(0)[0]).toBeCloseTo(MODEL_LENS.w, 5);
    for (let t = 0; t < 0.5; t += DT) {
      lamp.translateZ(30 * DT);
      trail.update(car as never, lamp, CAR_REARS.kaido.tail, DT, 1);
    }
    expect(edges()).toEqual([0, 2 * pair]);
    expect(size(2 * band)[0]).toBeCloseTo(CAR_REARS.kaido.tail[2].w, 5);
    expect(trail.mesh.geometry.getAttribute('edge').getZ(3 * band)).withContext('the fourth lamp shines too').toBeGreaterThan(0);
  });

  it('fades out after the lamps go off or the car stops, and freezes in a pause', () => {
    drive(1, 20);
    trail.update(car as never, lamp, lenses, 0, 1);
    expect(trail.mesh.visible).toBeTrue();
    car.tailLamp.visible = false;
    drive(0.3, 20);
    expect(trail.mesh.visible).withContext('the light already in the air remains').toBeTrue();
    drive(1, 20);
    expect(trail.mesh.visible).toBeFalse();
    car.tailLamp.visible = true;
    drive(0.5, 20);
    drive(1.2, 0);
    expect(trail.mesh.visible).toBeFalse();
  });

  it('never draws a line across a respawn or bends when the world origin moves', () => {
    drive(1, 20);
    const before = path();
    renderOrigin.x = 4800;
    lamp.position.x -= 4800;
    drive(DT, 20);
    expect(path().at(-1)!.x + 4800).toBeCloseTo(before.at(-1)!.x, 1);
    expect(trail.mesh.visible).toBeTrue();
    lamp.position.x += 300;
    drive(DT, 20);
    expect(trail.mesh.visible).toBeFalse();
    expect(new Set(path().map((p) => Math.round(p.x))).size).toBe(1);
  });
});
