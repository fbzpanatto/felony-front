import type { WebGLProgramParametersWithUniforms } from 'three';
import { valleyLight } from '../../graphics/drive-sky';
import { HANDOFF_OVERLAP_M, reliefPaint, reliefView } from './valley-haze';

/** Street ground fades into the far relief's paint before the street far plane, so the hand-off leaves no colour seam. */
export function reliefHandoff(shader: WebGLProgramParametersWithUniforms): void {
  shader.uniforms['valleyLight'] = valleyLight;
  shader.uniforms['reliefStreetFar'] = reliefView.streetFar;
  shader.uniforms['reliefHorizon'] = reliefView.horizon;
  shader.uniforms['reliefOrigin'] = reliefView.origin;
  shader.vertexShader = 'uniform vec3 reliefOrigin;\nvarying vec3 vReliefSite;\n' + shader.vertexShader.replace('#include <project_vertex>', `
    #include <project_vertex>
    vReliefSite = (modelMatrix * vec4(transformed, 1.)).xyz - reliefOrigin;
  `);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `
      uniform vec4 valleyLight;
      uniform float reliefStreetFar;
      uniform vec3 reliefHorizon;
      varying vec3 vReliefSite;
      ${reliefPaint}
      void main() {
    `)
    .replace('#include <fog_fragment>', `
      #include <fog_fragment>
      float handoffEnd = min(reliefStreetFar, 310.);
      float handoff = isOrthographic ? 0. : smoothstep(handoffEnd - ${HANDOFF_OVERLAP_M.toFixed(1)}, handoffEnd, vViewPosition.z);
      if (handoff > 0.) {
        vec3 reliefNormal = inverseTransformDirection(normal, viewMatrix);
        vec4 reliefTexel = vec4(reliefPaint(landFields, pixelTerrain, reliefHorizon, reliefNormal, vReliefSite, vViewPosition.z, -1.), 1.);
        #if defined( TONE_MAPPING )
          reliefTexel.rgb = toneMapping(reliefTexel.rgb);
        #endif
        reliefTexel = linearToOutputTexel(reliefTexel);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, reliefTexel.rgb, handoff);
      }
    `);
}
