import type * as THREE from 'three';

export function stoneMaps(shader: THREE.WebGLProgramParametersWithUniforms, paving?: THREE.MeshStandardMaterial) {
  shader.uniforms['accessStone'] = { value: paving?.map };
  shader.uniforms['accessRelief'] = { value: paving?.normalMap };
  shader.fragmentShader = 'uniform sampler2D accessStone, accessRelief;\n' + shader.fragmentShader
    .replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = normalize(normal + mat3(viewMatrix) * vec3(relief.x, 0., relief.y));
    `);
}

export const stoneFinish = `
      vec2 relief = vec2(0.);
      vec2 pavingUv = pavingPosition / 4.0;
      vec2 du = dFdx(pavingUv), dv = dFdy(pavingUv);
      float aa = clamp(fwidth(accessMask.r), .018, .14);
      if (accessMask.b > .7 && accessMask.r > .34) {
        float coverage = smoothstep(.5 - aa, .5 + aa, accessMask.r);
        float border = smoothstep(.56 - aa, .56 + aa, accessMask.r);
        vec3 flagstone = textureGrad(accessStone, pavingUv, du, dv).rgb;
        vec3 tint = mix(vec3(.74, .67, .56), vec3(.89, .91, .94), smoothstep(.01,.56,accessMask.g));
        float luma = dot(flagstone, vec3(.30, .59, .11));
        vec3 paving = mix(flagstone, vec3(luma), .52) * tint * .84;
        diffuseColor.rgb = mix(diffuseColor.rgb, paving * mix(.58, 1., border), coverage);
        relief = (textureGrad(accessRelief, pavingUv, du, dv).xy * 2. - 1.) * (.48 * coverage);
      }`;
