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
