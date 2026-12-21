import type { WebGLProgramParametersWithUniforms } from 'three';
import { bindAsphaltSiren } from './asphalt-siren';

export const asphaltReduction = { value: 0 };
export const foliageReduction = { value: 0 };

function markSurface(shader: WebGLProgramParametersWithUniforms, reduction: typeof asphaltReduction, weight: string): void {
  shader.uniforms['pixelReduction'] = reduction;
  // Negative half-float alpha carries the reduction without colliding with sky, halos or glossy panels.
  shader.fragmentShader = 'uniform float pixelReduction;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
    #include <opaque_fragment>
    #ifdef OPAQUE
      if (pixelReduction > 0.) {
        float reduction = pixelReduction * (${weight});
        if (reduction > 0.) gl_FragColor.a = -reduction;
      }
    #endif
  `);
}

export function pixelAsphaltSurface(shader: WebGLProgramParametersWithUniforms, mask = '1.'): void {
  bindAsphaltSiren(shader, mask);
  markSurface(shader, asphaltReduction, mask);
}

export function pixelFoliageSurface(shader: WebGLProgramParametersWithUniforms, mask = '1.'): void {
  markSurface(shader, foliageReduction, `isOrthographic ? 0. : smoothstep(35., 154., vViewPosition.z) * (${mask})`);
}
