import { PhotoCamera } from './photo-camera';

describe('Camera of the photo mode', () => {
  const origin = { x: 1000, z: -500 };
  let camera: PhotoCamera;
  const place = (ground?: (x: number, z: number) => number) => camera.place(origin, ground, 40, 0, 16 / 9);
  beforeEach(() => {
    camera = new PhotoCamera(1);
    camera.begin(1010, 30, -480, 0);
  });

  it('starts ahead of the car and keeps it in the middle of the picture', () => {
    place();
    expect(camera.position.z).toBeGreaterThan(20);
    for (const [yaw, tilt] of [[0, 0], [2, .6], [-5, -.3]]) {
      camera.turn(yaw, tilt);
      place();
      const car = camera.subject(origin).project(camera);
      expect(Math.hypot(car.x, car.y)).toBeLessThan(1e-3);
    }
  });

  it('opens from the other corner when a wall hides the first one', () => {
    place();
    const side = Math.sign(camera.position.x - 10);
    camera.begin(1010, 30, -480, 0, lens => Math.sign(lens.x - 1010) === side);
    place();
    expect(Math.sign(camera.position.x - 10)).toBe(-side);
    expect(camera.position.z).toBeGreaterThan(20);
  });

  it('slides the way the player sees it, never far from the car nor under the ground', () => {
    place();
    camera.slide(1, 0, 0);
    place();
    expect(camera.subject(origin).project(camera).x).toBeLessThan(-.1);
    camera.slide(0, 0, 500);
    place();
    expect(camera.aim.distanceTo(camera.subject(origin))).toBeLessThan(25.01);
    camera.turn(0, -9);
    place(() => 31);
    expect(camera.position.y).toBeGreaterThanOrEqual(31.25);
  });
});
