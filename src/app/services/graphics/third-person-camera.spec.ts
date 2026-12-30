import { Vector3 } from 'three';
import { ThirdPersonCamera } from './third-person-camera';

describe('ThirdPersonCamera', () => {
  const camera = new ThirdPersonCamera(16 / 9);
  const shake = new Vector3();

  it('follows the vehicle heading and road elevation', () => {
    camera.resetOrbit();
    camera.follow(10, 7, 20, Math.PI / 2, false, shake);

    expect(camera.position.x).toBeLessThan(10);
    expect(camera.position.y).toBeGreaterThan(7);
    expect(camera.position.z).toBeCloseTo(20);
    expect(camera.getWorldDirection(new Vector3()).x).toBeGreaterThan(0);
  });

  it('keeps the on-foot heading independent of movement and supports orbiting', () => {
    camera.resetOrbit();
    camera.follow(0, 0, 0, 0, true, shake);
    camera.follow(0, 0, 0, Math.PI, true, shake);
    expect(camera.position.z).toBeLessThan(0);

    camera.orbit(Math.PI / 2);
    camera.follow(0, 0, 0, Math.PI, true, shake);
    expect(camera.getWorldDirection(new Vector3()).x).toBeLessThan(0);
    expect(camera.position.z).toBeCloseTo(0);
  });

  it('orbits around the car in yaw and pitch, and resets behind it', () => {
    camera.resetOrbit();
    camera.follow(0, 0, 0, 0, false, shake);
    const behindY = camera.position.y;
    expect(camera.position.z).toBeLessThan(0);

    camera.orbit(-3 * Math.PI / 4, 0.4);
    camera.follow(0, 0, 0, 0, false, shake);
    expect(camera.getWorldDirection(new Vector3()).x).toBeGreaterThan(0);
    expect(camera.position.z).toBeGreaterThan(0);
    expect(camera.position.y).toBeGreaterThan(behindY);

    camera.resetOrbit();
    camera.follow(0, 0, 0, 0, false, shake);
    expect(camera.position.z).toBeLessThan(0);
    expect(camera.position.y).toBeCloseTo(behindY);
  });

  it('follows the travel direction with lag while the body yaws in a drift', () => {
    camera.resetOrbit();
    camera.follow(0, 0, 0, 0, false, shake, 1 / 60, 0, 20);
    camera.follow(0, 0, 0, 0.8, false, shake, 1 / 60, 0, 20);
    expect(camera.position.x).toBeCloseTo(0);

    camera.follow(0, 0, 0, 0.8, false, shake, 1 / 60, 14, 14);
    expect(camera.position.x).toBeLessThan(0);
    expect(camera.position.x).toBeGreaterThan(-1);
  });

  describe('in a slide', () => {
    // Travelling along +z the screen's right is -x, and a positive angle points the nose to the left.
    const aside = (angle: number, onFoot = false) => {
      camera.resetOrbit();
      for (let i = 0; i < 240; i++) camera.follow(0, 0, 0, angle, onFoot, shake, 1 / 60, 0, 20);
      return camera.position.x;
    };

    it('moves to the side opposite the drift, and looks into the bend', () => {
      expect(aside(0.6)).toBeLessThan(-1.5);
      expect(camera.getWorldDirection(new Vector3()).x).toBeGreaterThan(0.1);
      expect(aside(-0.6)).toBeGreaterThan(1.5);
      expect(aside(0.05)).toBeCloseTo(0);
    });

    it('stays behind the player on foot', () => expect(aside(0.6, true)).toBeCloseTo(-4.6 * Math.sin(0.6)));

    it('starts gently and crosses over without a jump when the car changes sides', () => {
      let { x } = new Vector3(aside(0.6));
      for (let i = 0; i < 180; i++) {
        camera.follow(0, 0, 0, -0.6, false, shake, 1 / 60, 0, 20);
        expect(Math.abs(camera.position.x - x)).toBeLessThan(i ? 0.07 : 0.01);
        ({ x } = camera.position);
      }
      expect(x).toBeGreaterThan(1.5);
    });
  });

  it('zooms in and out with limits, and resets the zoom', () => {
    camera.resetOrbit();
    camera.follow(0, 0, 0, 0, false, shake);
    const base = camera.position.length();

    camera.zoomBy(0.5);
    camera.follow(0, 0, 0, 0, false, shake);
    expect(camera.position.length()).toBeCloseTo(base * 0.8);

    camera.zoomBy(100);
    camera.follow(0, 0, 0, 0, false, shake);
    expect(camera.position.length()).toBeCloseTo(base * 3, 0);

    camera.resetOrbit();
    camera.follow(0, 0, 0, 0, false, shake);
    expect(camera.position.length()).toBeCloseTo(base);
  });
});
