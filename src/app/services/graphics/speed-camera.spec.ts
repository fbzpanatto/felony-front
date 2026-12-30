import { PerspectiveCamera, Vector3 } from 'three';
import { changeFeel, feelDefaults, speedFeel } from '../game/speed-feel';
import { SpeedCamera } from './speed-camera';
import { SpeedSense } from './speed-sense';

describe('Speed camera', () => {
  const DT = 1 / 60, aim = new Vector3(0, 1.2, 0);
  beforeEach(() => speedFeel.set(feelDefaults()));
  afterEach(() => localStorage.removeItem('game_dev_speed_feel'));

  /** Holds a speed for two seconds behind a car at the origin and returns the lens. */
  function hold(kmh: number, chase = new SpeedCamera(), camera = new PerspectiveCamera(65, 2, .1, 500), blow = 0) {
    const sense = new SpeedSense(), v = kmh / 3.6;
    let z = 0;
    for (let i = 0; i < 120; i++) {
      sense.update(DT, 0, 0, z += v * DT, 0, v, 0, false);
      if (blow && i === 100) Object.assign(sense, { blow, blowZ: -blow });
      camera.position.set(0, 4.1, -8);
      chase.move(camera, aim, sense, 0, DT);
    }
    return camera;
  }

  it('opens the lens, drops and falls back as the speed grows', () => {
    const slow = hold(30), fast = hold(200);
    expect(slow.fov).toBeCloseTo(65, 1);
    expect(fast.fov).toBeGreaterThan(77);
    expect(fast.position.z).toBeLessThan(slow.position.z - .8);
    expect(slow.position.y).toBeLessThan(3.4);
  });

  it('keeps the old view with the camera switched off and gives the lens back at rest', () => {
    changeFeel(saved => ({ ...saved, on: false }));
    const still = hold(130);
    expect(still.fov).toBe(65);
    expect(still.position.distanceTo(new Vector3(0, 4.1, -8))).toBeLessThan(1e-6);
    speedFeel.set(feelDefaults());
    const chase = new SpeedCamera(), camera = hold(130, chase);
    chase.release(camera);
    expect(camera.fov).toBe(65);
  });

  it('is thrown by a crash and stays near the car and above the ground at any slider', () => {
    const calm = hold(100), hit = hold(100, undefined, undefined, 14);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) expect(hit.position.distanceTo(calm.position)).toBeGreaterThan(.02);
    changeFeel(saved => ({ ...saved, levels: Object.fromEntries(Object.keys(saved.levels).map(key => [key, 200])) as typeof saved.levels }));
    const most = hold(300, undefined, undefined, 60);
    expect(most.position.y).toBeGreaterThan(1.2);
    expect(most.position.distanceTo(aim)).toBeLessThan(20);
    expect(most.fov).toBeLessThan(120);
  });

  it('comes closer under full braking and never ends up on top of the car', () => {
    const nearest = (level: number) => {
      speedFeel.set(feelDefaults());
      changeFeel(saved => ({ ...saved, levels: { ...saved.levels, brake: level } }));
      const chase = new SpeedCamera(), sense = new SpeedSense(), camera = new PerspectiveCamera(65, 2, .1, 500);
      let v = 40, z = 0, least = Infinity;
      for (let i = 0; i < 150; i++) {
        if (i > 20) v = Math.max(0, v - 15 * DT);
        sense.update(DT, 0, 0, z += v * DT, 0, v, 0, false);
        camera.position.set(0, 4.1, -8);
        chase.move(camera, new Vector3(0, 1.2, 1.8), sense, 0, DT);
        least = Math.min(least, -camera.position.z);
      }
      return least;
    };
    expect(nearest(100)).toBeLessThan(nearest(0) - 1);
    expect(nearest(100)).toBeGreaterThan(5);
    expect(nearest(200)).toBeGreaterThan(4.4);
  });

  it('trembles lightly while the engine knocks on its limiter, as much as the slider says', () => {
    const shaken = (limiter: number, level: number, inside: boolean) => {
      speedFeel.set(feelDefaults());
      changeFeel(saved => ({ ...saved, levels: { ...saved.levels, revShake: level, revSeat: level, shakeSpeed: 0, seatShake: 0 } }));
      const chase = new SpeedCamera(), sense = new SpeedSense(), camera = new PerspectiveCamera(65, 2, .1, 500), last = camera.quaternion.clone();
      let z = 0, most = 0;
      for (let i = 0; i < 180; i++) {
        sense.update(DT, 0, 0, z += 28 * DT, 0, 28, 0, false);
        sense.limiter = limiter;
        camera.position.set(0, 4.1, -8);
        camera.rotation.set(0, Math.PI, 0);
        if (inside) chase.sway(camera, true, sense, 0, DT);
        else chase.move(camera, aim, sense, 0, DT);
        if (i > 120) most = Math.max(most, camera.quaternion.angleTo(last) * 57.3);
        last.copy(camera.quaternion);
      }
      return most;
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const inside of [false, true]) {
      expect(shaken(0, 100, inside)).toBeLessThan(.02);
      expect(shaken(1, 0, inside)).toBeLessThan(.02);
      const light = shaken(1, 100, inside);
      expect(light).toBeGreaterThan(.15);
      // Two kicks in a row can point opposite ways.
      expect(light).toBeLessThan(1.1);
      expect(shaken(1, 300, inside)).toBeGreaterThan(light * 2);
    }
  });

  it('throws the head of the driver in a crash, but never through the dash', () => {
    const seat = (blow: number, inside: boolean) => {
      const chase = new SpeedCamera(), sense = new SpeedSense(), camera = new PerspectiveCamera(65, 2, .1, 500);
      let far = 0, turned = 0, z = 0;
      for (let i = 0; i < 160; i++) {
        sense.update(DT, 0, 0, z += 28 * DT, 0, 28, 0, false);
        if (i === 100) Object.assign(sense, { blow, blowZ: -blow });
        camera.position.set(0, 1.1, z);
        camera.rotation.set(0, Math.PI, 0);
        const straight = camera.quaternion.clone();
        chase.sway(camera, inside, sense, 0, DT);
        far = Math.max(far, camera.position.distanceTo(new Vector3(0, 1.1, z)));
        turned = Math.max(turned, camera.quaternion.angleTo(straight));
      }
      return { far, turned };
    };
    const calm = seat(0, true), hit = seat(14, true);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) expect(hit.turned).toBeGreaterThan(calm.turned + .03);
    changeFeel(saved => ({ ...saved, levels: { ...saved.levels, seatHit: 200, seatForce: 200, seatShake: 200 } }));
    expect(seat(60, true).far).toBeLessThan(.4);
  });
});
