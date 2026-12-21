import { Vector3, type ShaderMaterial, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import { camposFoothill, camposPeaks } from './campos-atmosphere';
import { ridgeFunctions, ridgeProfile } from './serra-ridges';

const horizon = `
  uniform sampler2D ridgeMap, canopyMap;
  uniform vec3 skyOrigin;
  uniform float ridgeStrength;
  ${ridgeFunctions}

  // x is the painted skyline. y blends visibility, just as the sky blends layers.
  vec2 reflectedHorizon(vec3 dir, float blur) {
    vec2 result = vec2(0.,smoothstep(-blur,blur,dir.y));
    if (dir.y > .48 || dir.y < -.17) return result;
    if (serraAnime < 1. && ridgeStrength > 0. && dir.y < .23 + blur) {
      ${camposPeaks}
      ${camposFoothill}
      float nearPeak = crest + canopyHeight - clamp(eye.y,-.047,.08) / .36;
      float top = max(max(peaks.x,peaks.y),max(peaks.z,nearPeak));
      result = mix(result,vec2(top,smoothstep(top-blur,top+blur,dir.y)),ridgeStrength);
    }
    if (serraAnime > 0.) {
      ${ridgeProfile}
      float peaks = max(max(back,middle),max(shoulder,front));
      float top = max(peaks,forest);
      result = mix(result,vec2(top,smoothstep(top-blur,top+blur,dir.y)),serraAnime);
    }
    return result;
  }

`;

let sky: ShaderMaterial | undefined;
const origin = new Vector3();
const uniforms = {
  ridgeMap: { get value(): Texture | null { return sky?.uniforms['ridgeMap']?.value ?? null; } },
  canopyMap: { get value(): Texture | null { return sky?.uniforms['canopyMap']?.value ?? null; } },
  skyOrigin: { get value(): Vector3 { return sky?.uniforms['skyOrigin']?.value ?? origin; } },
  ridgeStrength: { value: 0 },
  serraAnime: { get value(): number { return sky?.uniforms['serraAnime']?.value ?? 0; } },
};

export function reflectHorizon(material: ShaderMaterial, strength: number): void {
  sky = material;
  // The horizon remains visible in reflections when the camera tilts below the sky.
  uniforms.ridgeStrength.value = strength;
}

export function bindHorizon(shader: WebGLProgramParametersWithUniforms): void {
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = horizon + shader.fragmentShader;
}
