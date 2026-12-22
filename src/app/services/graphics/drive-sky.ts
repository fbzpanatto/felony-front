import { SerraSky } from './serra-sky';
import { reflectSky } from './anime-reflection';
import { reflectHorizon } from './coat-horizon';
import { sceneInk, updateSceneInk } from './anime-light';
import { Color, MathUtils, Mesh, PerspectiveCamera, ShaderMaterial, SRGBColorSpace, Vector3, Vector4, type Camera, type DirectionalLight } from 'three';
import { waterLight } from './pixel-water';
import { atmosphereSettings } from './atmosphere-settings';
import { ridgeOrigin } from './campos-atmosphere';
import { ridgeVisibility } from './ridge-visibility';
import { makeSkySample, sampleSky, skyBodyDirs, sunDir, SUNRISE, SUNSET, type SkyBodyDir } from '../../models/daytime';
import { PILOT_SUN_DIR, type PilotDaylight } from '../../models/pilot-daylight';
import type { ShadowTrial } from './sun-trial';

export const valleyLight = { value: new Vector4(0, 1, 0, 0) };
export const rimLight = new Vector4(0, 1, 0, 1);
const HANDOVER_HOURS = .1;

export class DriveSky {
  private readonly skyArt = new SerraSky();
  private readonly sample = makeSkySample();
  private readonly ray = new Vector3();
  private directPower?: number;
  private highlightPower = 0;

  update(hour: number, material: ShaderMaterial, horizon: Color, animeLight?: PilotDaylight): void {
    const sky = sampleSky(hour, this.sample);
    const u = material.uniforms;
    const sun: Vector3 = u['sunDir'].value;
    const moon: Vector3 = u['moonDir'].value;
    skyBodyDirs(hour, sun, moon);
    const h = MathUtils.euclideanModulo(hour, 24);
    const daylight = MathUtils.smoothstep(Math.min(h - SUNRISE, SUNSET - h), -HANDOVER_HOURS, HANDOVER_HOURS);
    const body = daylight > .5 ? sun : moon;
    // Fade the discrete rim before its sampling direction flips.
    rimLight.set(body.x, body.y, body.z, Math.abs(2 * daylight - 1));
    waterLight.value.set(
      MathUtils.lerp(moon.x, sun.x, daylight),
      MathUtils.lerp(moon.y, sun.y, daylight),
      MathUtils.lerp(moon.z, sun.z, daylight),
      sky.night,
    );
    valleyLight.value.copy(waterLight.value);
    u['topColor'].value.setRGB(sky.topR, sky.topG, sky.topB, SRGBColorSpace);
    u['sunColor'].value.setRGB(sky.sunR, sky.sunG, sky.sunB, SRGBColorSpace);
    u['night'].value = sky.night;
    if (animeLight) {
      updateSceneInk(sky, animeLight, horizon, u['topColor'].value, u['sunColor'].value, u['moonColor'].value,
        sun, moon, rimLight, daylight);
      this.highlightPower = sceneInk.inkSource.value.w;
    }
    this.directPower = animeLight?.sunPower;
    u['bottomColor'].value.copy(horizon);
  }

  lighting(hour: number, direction: SkyBodyDir, anime: boolean, mode: ShadowTrial): void {
    if (mode !== 'dynamic' && mode !== 'hybrid') {
      if (anime) sceneInk.inkDirection.value.set(PILOT_SUN_DIR.x, PILOT_SUN_DIR.y, PILOT_SUN_DIR.z);
      return;
    }
    if (!anime) {
      sunDir(hour, direction);
      return;
    }
    direction.x = rimLight.x;
    direction.y = rimLight.y;
    direction.z = rimLight.z;
    sceneInk.inkDirection.value.set(direction.x, direction.y, direction.z);
  }

  prepare(camera: Camera, dome: Mesh, material: ShaderMaterial, time: number, strength = 0, challenge = false,
    haze?: Color, direct?: DirectionalLight): void {
    const top = camera instanceof PerspectiveCamera ? Math.max(this.topRay(camera, -1), this.topRay(camera, 1)) : 0;
    dome.visible = top > 0;
    const u = material.uniforms;
    const corridor = this.skyArt.prepare(camera, dome, challenge, !!direct);
    if (this.skyArt.city) strength = 0;
    ridgeOrigin(u['skyOrigin'].value, challenge);
    if (direct) u['skyOrigin'].value.z += this.skyArt.valleyShift;
    if (direct && this.directPower !== undefined) {
      const visibility = ridgeVisibility(rimLight, camera.position, u['skyOrigin'].value, strength, corridor);
      direct.intensity = this.directPower * visibility;
      // Several frames can share one sky sample during a challenge.
      sceneInk.inkSource.value.w = this.highlightPower * visibility;
      sceneInk.inkEnergy.value.x = direct.intensity / 3.58;
    }
    u['serraAnime'] = this.skyArt.ridges;
    u['ridgeStrength'].value = strength * (dome.visible ? MathUtils.smoothstep(top, 0, .06) : 1);
    reflectSky(this.skyArt, time, u['cloudCover']?.value ?? .45);
    reflectHorizon(material, strength);
    if (!dome.visible) return;
    const { twilight, ridges } = atmosphereSettings();
    u['camposAnime'] = this.skyArt;
    u['camposCloudMap'] = this.skyArt.clouds;
    u['pixelAtmosphere'].value.set(twilight / 100, ridges / 100);
    u['time'].value = time;
    u['hazeColor'].value.copy(haze ?? u['bottomColor'].value);
  }

  private topRay(camera: PerspectiveCamera, x: number): number {
    return this.ray.set(x, 1, 0).applyMatrix4(camera.projectionMatrixInverse).applyQuaternion(camera.quaternion).normalize().y;
  }
}
