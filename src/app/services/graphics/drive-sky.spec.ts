import { Color, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import { SUNRISE, SUNSET } from '../../models/daytime';
import { buildSky } from './base-resources';
import { waterLight } from './pixel-water';
import { DriveSky, rimLight, valleyLight } from './drive-sky';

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

  it('crossfades the valley and water and suppresses the rim at both handovers', () => {
    const sky = new DriveSky();
    for (const h of [SUNRISE, SUNSET]) {
      sky.update(h - 1 / 3600, skyMat, horizon);
      const before = waterLight.value.clone();
      sky.update(h, skyMat, horizon);
      expect(rimLight.w).toBeCloseTo(0, 8);
      expect(waterLight.value.x).toBeCloseTo(0, 8);
      expect(waterLight.value.z).toBeGreaterThan(.3);
      sky.update(h + 1 / 3600, skyMat, horizon);
      expect(valleyLight.value.equals(waterLight.value)).toBeTrue();
      expect(Math.abs(before.x - waterLight.value.x)).toBeLessThan(.009);
      expect(rimLight.w).toBeLessThan(.005);
    }
    for (const h of [5.5, 7, 15, 17.5, 18, 19, 22]) {
      sky.update(h, skyMat, horizon);
      const body: Vector3 = skyMat.uniforms[h > SUNRISE && h < SUNSET ? 'sunDir' : 'moonDir'].value;
      expect(waterLight.value.toArray().slice(0, 3)).toEqual(body.toArray());
      expect(waterLight.value.w).toBe(skyMat.uniforms['night'].value);
      expect(rimLight.w).toBe(1);
    }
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
