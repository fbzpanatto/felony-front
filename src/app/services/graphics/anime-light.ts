import { Color, MathUtils, SRGBColorSpace, Vector2, Vector3, Vector4, type WebGLProgramParametersWithUniforms } from 'three';
import { SKY_KEYS, type SkySample } from '../../models/daytime';
import type { PilotDaylight } from '../../models/pilot-daylight';
import { animeCoat } from './anime-coat';

export const sceneInk = {
  inkKey: { value: new Color(1, .94, .83) },
  inkFill: { value: new Color(.83, .94, 1.11) },
  inkNight: { value: 0 },
  inkLowSun: { value: 0 },
  inkSun: { value: new Vector3(0, 1, 0) },
  inkMoon: { value: new Vector3(0, -1, 0) },
  inkSource: { value: new Vector4(0, 1, 0, 1) },
  inkDirection: { value: new Vector3(0, 1, 0) },
  inkEnergy: { value: new Vector2(1, 1) },
};

const minDirect = Math.min(...SKY_KEYS.map(key => key.i));
const maxDirect = Math.max(...SKY_KEYS.map(key => key.i));
const minAmbient = Math.min(...SKY_KEYS.map(key => key.amb));
const maxAmbient = Math.max(...SKY_KEYS.map(key => key.amb));
const ground = new Color();
const air = new Color();

export function updateSceneInk(sky: SkySample, light: PilotDaylight, horizon: Color, zenith: Color,
  tint: Color, moonTint: Color, sun: Vector3, moon: Vector3, source: Vector4, daylight: number): void {
  const night = sky.night;
  const warm = (1 - MathUtils.smoothstep(sun.y, .055, .29)) * (1 - night);
  sceneInk.inkSun.value.copy(sun);
  sceneInk.inkMoon.value.copy(moon);
  sceneInk.inkNight.value = night;
  sceneInk.inkLowSun.value = warm;
  const key = sceneInk.inkKey.value.setRGB(1, .91, .74).lerp(tint, .55).lerp(moonTint, 1 - daylight);
  const fill = sceneInk.inkFill.value.setRGB(.83 + .09 * warm, .92, 1.04).lerp(zenith, .16);
  air.setRGB(.57, .67, .89).lerp(zenith, .28);
  horizon.setRGB(sky.botR, sky.botG, sky.botB, SRGBColorSpace).lerp(air, .25);
  light.background = horizon.getHex();
  light.street = night;
  light.sun = key.getHex();
  light.sky = air.multiply(fill).getHex();
  light.ground = ground.setRGB(sky.gndR, sky.gndG, sky.gndB, SRGBColorSpace).getHex();
  // Keep the pilot's noon exposure while following the sky's intensity curves.
  const direct = MathUtils.inverseLerp(minDirect, maxDirect, sky.i);
  const ambient = MathUtils.inverseLerp(minAmbient, maxAmbient, sky.amb);
  const power = MathUtils.lerp(.64, 3.58, direct);
  light.sunPower = power * source.w;
  light.ambient = MathUtils.lerp(1.10, 1.27, ambient) + .18 * (power - light.sunPower);
  sceneInk.inkSource.value.set(source.x, source.y, source.z, source.w * Math.sqrt(power / 3.58));
  sceneInk.inkEnergy.value.set(light.sunPower / 3.58, light.ambient / 1.27);
}

export const inkUniforms = `
  uniform vec3 inkKey, inkFill;
  uniform vec3 inkSun, inkMoon;
  uniform vec4 inkSource;
  uniform vec3 inkDirection;
  uniform vec2 inkEnergy;
  uniform float inkNight, inkLowSun;
`;

const diffuseInk = (weight: string) => `
  #include <lights_fragment_end>
  float inkExposure = 0.;
  if (inkActive) {
    float key = max3(reflectedLight.directDiffuse);
    float fill = max3(reflectedLight.indirectDiffuse);
    float exposure = key / max(.0001,fill + key);
    inkExposure = smoothstep(.16,.55,exposure);
    float day = (1. - inkNight) * ${weight};
    float edge = smoothstep(.28,.44,exposure);
    reflectedLight.directDiffuse *= mix(vec3(1.), mix(vec3(1.),inkKey,.22) * (.88 + .18 * edge),day);
    reflectedLight.indirectDiffuse *= mix(vec3(1.),inkFill,(1. - inkExposure) * day);
  }
`;

export function bindSceneInk(shader: WebGLProgramParametersWithUniforms, weight = '1.'): void {
  if (shader.uniforms['inkActive']) return;
  Object.assign(shader.uniforms, sceneInk, { inkActive: animeCoat });
  shader.fragmentShader = 'uniform bool inkActive;\n' + inkUniforms + shader.fragmentShader
    .replace('#include <lights_fragment_end>', diffuseInk(weight));
}
