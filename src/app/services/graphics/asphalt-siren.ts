import type { WebGLProgramParametersWithUniforms } from 'three';
import { pilotNightUniforms } from './pilot-night';
import { SirenLight } from './siren-light';

export const streetSirens = new SirenLight();

export function bindAsphaltSiren(shader: WebGLProgramParametersWithUniforms, mask: string): void {
  Object.assign(shader.uniforms, streetSirens.uniforms, { sirenNight: pilotNightUniforms.uStreet });
  shader.fragmentShader = `
    uniform int sirenCount;
    uniform vec4 sirenLamps[2];
    uniform vec3 sirenTints[2];
    uniform float sirenNight;
  ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
    if (sirenCount > 0 && (${mask}) > 0.) {
      vec3 roadPoint = cameraPosition - vViewPosition * mat3(viewMatrix);
      vec3 bounce = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
      vec3 spill = vec3(0.);
      for (int i = 0; i < sirenCount; i++) {
        vec4 lamp = sirenLamps[i];
        vec3 delta = lamp.xyz - roadPoint;
        float rangeSq = dot(delta, delta);
        if (rangeSq > 100. || delta.y < .1 || delta.y > 4.) continue;
        float reach = (1. - smoothstep(9., 100., rangeSq)) * (1. - smoothstep(2.6, 4., delta.y));
        float alignment = saturate(dot(bounce, delta * inversesqrt(rangeSq)));
        float sheen = pow4(pow4(alignment));
        spill += sirenTints[i] * lamp.w * reach * (.32 / (1. + .12 * rangeSq) + .65 * sheen);
      }
      float grain = clamp(.7 + 4. * diffuseColor.g, .7, 1.2);
      outgoingLight += min(spill, vec3(.6)) * grain * mix(.008, .065, sirenNight);
    }
    #include <opaque_fragment>
  `);
}
