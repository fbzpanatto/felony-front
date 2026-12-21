import { ShaderChunk, type WebGLProgramParametersWithUniforms } from 'three';
import type { SerraSky } from './serra-sky';

let range: SerraSky | undefined;
const clock = { value: 0 };
const cover = { value: 0 };
const weight = { get value() { return range?.value ?? 0; } };
const skyMap = { get value() { return range?.clouds.value ?? null; } };

export function reflectSky(sky: SerraSky, time: number, amount: number): void {
  range = sky;
  clock.value = time;
  cover.value = amount;
}

export function cloudProjection(direction: string, height: string, time: string): string {
  return `
    float heading = atan(${direction}.x, -${direction}.z);
    vec2 uv = vec2(.5 + heading * .15915494 + ${time} * .00039, asin(clamp(${height},0.,1.)) * 1.27323954);
  `;
}

export const cloudVisibility = `
  float cloudVisibility(float h, float alignment, float dark) {
    float day = 1. - smoothstep(.29,.97,dark);
    return smoothstep(0.,.064,h) * (1. - smoothstep(.995,.9994,alignment)) * day;
  }
`;

const cloudSampling = `
  uniform sampler2D mirrorClouds;
  uniform float mirrorRange, mirrorTime, mirrorCover;
  ${cloudVisibility}
  float cloudInk(vec3 ray, vec3 sun, vec3 moon, float dark) {
    if (mirrorRange <= 0. || ray.y <= .057 || ray.y >= .71) return 0.;
    float visibility = cloudVisibility(ray.y,max(dot(ray,sun),dot(ray,moon)),dark);
    if (visibility <= 0.) return 0.;
    ${cloudProjection('ray','ray.y','mirrorTime')}
    vec4 cloud = texture2D(mirrorClouds,uv);
    float body = smoothstep(.27,.71,cloud.a) * smoothstep(.057,.136,ray.y);
    return mirrorRange * visibility * smoothstep(0.,.23,mirrorCover) * body * (.32 + .68 * cloud.b);
  }
`;

export function bindSkyReflection(shader: WebGLProgramParametersWithUniforms): void {
  Object.assign(shader.uniforms, {
    mirrorClouds: skyMap, mirrorRange: weight, mirrorTime: clock, mirrorCover: cover,
  });
  shader.fragmentShader = cloudSampling + shader.fragmentShader;
}

export function captureSkyShadow(shader: WebGLProgramParametersWithUniforms): void {
  // Use the same filtered directional shadow as the surface, before the BRDF.
  shader.fragmentShader = 'float skyVisibility = 0.;\n' + shader.fragmentShader
    .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin)
    .replace(/getDirectionalLightInfo\s*\([^;]+;[\s\S]*?RE_Direct\s*\([^;]+;/, `
      $&
      #if UNROLLED_LOOP_INDEX == 0
        skyVisibility = saturate(max3(directLight.color) / max(.001, max3(directionalLight.color)));
      #endif
    `);
}
