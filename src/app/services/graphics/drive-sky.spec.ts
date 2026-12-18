import { Color, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { SUNRISE, SUNSET } from '../../models/daytime';
import { buildSky } from './base-resources';
import { DriveSky } from './drive-sky';

describe('DriveSky', () => {
  const { skyMat, skyDome } = buildSky();
  const horizon = new Color(0x465777);

  it('moves the sun and matches the horizon to the fog', () => {
    const sky = new DriveSky();
    sky.update(7, skyMat, horizon);
    expect(skyMat.uniforms['sunDir'].value.x).toBeGreaterThan(0);
    sky.update(18, skyMat, horizon);
    expect(skyMat.uniforms['sunDir'].value.x).toBeLessThan(0);
    expect(skyMat.uniforms['bottomColor'].value.equals(horizon)).toBeTrue();
  });

  it('limits sky rendering to perspective cameras', () => {
    const sky = new DriveSky();
    sky.prepare(new PerspectiveCamera(), skyDome, skyMat, 1);
    expect(skyDome.visible).toBeTrue();
    const downward = new PerspectiveCamera();
    downward.rotateX(-Math.PI / 3);
    sky.prepare(downward, skyDome, skyMat, 1);
    expect(skyDome.visible).toBeFalse();
    sky.prepare(new OrthographicCamera(), skyDome, skyMat, 2);
    expect(skyDome.visible).toBeFalse();
  });

  it('keeps the moon continuous at sunrise and sunset', () => {
    const sky = new DriveSky();
    for (const hour of [SUNRISE, SUNSET]) {
      const moon: Vector3 = skyMat.uniforms['moonDir'].value;
      sky.update(hour - 0.001, skyMat, horizon);
      const before = moon.clone();
      sky.update(hour + 0.001, skyMat, horizon);
      expect(moon.distanceTo(before)).toBeLessThan(0.001);
    }
  });
});
