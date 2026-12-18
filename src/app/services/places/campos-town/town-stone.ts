import type * as THREE from 'three';
import { aggregateMap } from '../real-road/pavement-finish';

export function stoneMaps(shader: THREE.WebGLProgramParametersWithUniforms, paving?: THREE.MeshStandardMaterial) {
  shader.uniforms['aggregateMap'] = { value: aggregateMap };
  // The apron swaps its canvas maps for flagstone after the first shader compilation.
  shader.uniforms['accessStone'] = { get value() { return paving?.map; } };
  shader.uniforms['accessRelief'] = { get value() { return paving?.normalMap; } };
  shader.fragmentShader = 'uniform sampler2D aggregateMap, accessStone, accessRelief;\n' + shader.fragmentShader
    .replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = normalize(normal + mat3(viewMatrix) * vec3(relief.x, 0., relief.y));
    `);
}

export const stoneFinish = `
      vec2 relief = vec2(0.);
      vec2 pavingUv = pavingPosition / 2.65;
      vec2 du = dFdx(pavingUv), dv = dFdy(pavingUv);
      float aa = clamp(fwidth(accessMask.r), .018, .14);
      if (accessMask.b > .7 && accessMask.r > .34) {
        vec2 grit = textureGrad(aggregateMap, pavingUv * .363, du * .363, dv * .363).rg - .5;
        float margin = accessMask.r + .058 * grit.x + .11 * grit.y;
        float coverage = smoothstep(.5 - aa, .5 + aa, margin);
        vec3 flagstone = textureGrad(accessStone, pavingUv, du, dv).rgb;
        vec3 tint = mix(vec3(.94, .84, .69), vec3(.80, .78, .72), smoothstep(.01,.56,accessMask.g));
        float luma = dot(flagstone, vec3(.30, .59, .11));
        float soil = 1. - smoothstep(.5, .73, margin + .1 * grit.y);
        float patina = clamp(.84 + .36 * grit.x + .61 * grit.y, .64, 1.06);
        vec3 paving = mix(vec3(luma), flagstone, .52) * tint * patina;
        float deposits = smoothstep(.06, .42, -grit.y + .23 * soil);
        paving *= mix(vec3(1.), vec3(.48,.49,.36), soil);
        paving *= mix(vec3(1.), vec3(.68,.73,.52), deposits);
        paving *= 1. - .23 * smoothstep(.43, .82, luma);
        diffuseColor.rgb = mix(diffuseColor.rgb, paving, coverage);
        relief = (textureGrad(accessRelief, pavingUv, du, dv).xy * 2. - 1.) * (.36 * coverage);
      }`;
