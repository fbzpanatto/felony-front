import { Color, MathUtils, Mesh, PerspectiveCamera, ShaderMaterial, SRGBColorSpace, Vector3, type Camera } from 'three';
import { waterLight } from './pixel-water';
import { ridgeOrigin } from './campos-atmosphere';
import { makeSkySample, sampleSky, skyBodyDirs } from '../../models/daytime';

export class DriveSky {
  private readonly sample = makeSkySample();
  private readonly ray = new Vector3();

  update(hour: number, material: ShaderMaterial, horizon: Color): void {
    const sky = sampleSky(hour, this.sample);
    const u = material.uniforms;
    const sun: Vector3 = u['sunDir'].value;
    const moon: Vector3 = u['moonDir'].value;
    skyBodyDirs(hour, sun, moon);
    const body = sun.y > moon.y ? sun : moon;
    waterLight.value.set(body.x, body.y, body.z, sky.night);
    u['topColor'].value.setRGB(sky.topR, sky.topG, sky.topB, SRGBColorSpace);
    u['bottomColor'].value.copy(horizon);
    u['sunColor'].value.setRGB(sky.sunR, sky.sunG, sky.sunB, SRGBColorSpace);
    u['night'].value = sky.night;
  }

  prepare(camera: Camera, dome: Mesh, material: ShaderMaterial, time: number, strength = 0, challenge = false, haze?: Color): void {
    const top = camera instanceof PerspectiveCamera ? Math.max(this.topRay(camera, -1), this.topRay(camera, 1)) : 0;
    dome.visible = top > 0;
    if (!dome.visible) return;
    const u = material.uniforms;
    u['time'].value = time;
    u['ridgeStrength'].value = strength * MathUtils.smoothstep(top, 0, 0.06);
    if (strength === 0) return;
    ridgeOrigin(u['skyOrigin'].value, challenge);
    u['hazeColor'].value.copy(haze ?? u['bottomColor'].value);
  }

  private topRay(camera: PerspectiveCamera, x: number): number {
    return this.ray.set(x, 1, 0).applyMatrix4(camera.projectionMatrixInverse).applyQuaternion(camera.quaternion).normalize().y;
  }
}
