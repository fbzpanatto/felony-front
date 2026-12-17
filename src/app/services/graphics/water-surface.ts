import type { WebGLProgramParametersWithUniforms } from 'three';

export const waterPhase = { value: 0 };

const waves = `
  vec2 waterPoint = vMapUv * 12.0;
  vec2 waterSlope = vec2(0.0);
  {
    float current = smoothstep(.03,.44,length(vWaterFlow));
    vec2 wind = vec2(waterPoint.x - waterPoint.y, waterPoint.y + waterPoint.x) * 0.7071;
    vec4 swell, ripple;
    if (current > 0.0) {
      // Crossfade two short advections so bends never stretch the texture indefinitely.
      float t = fract(waterPhase*32.0);
      float other = fract(t+.5);
      float blend = abs(2.0*t-1.0);
      vec2 velocity = vWaterFlow * mix(.55,1.0,waterDepth);
      vec2 a = waterPoint - velocity*(4.0*t-2.0);
      vec2 b = waterPoint - velocity*(4.0*other-2.0);
      swell = mix(texture2D(landFields,a/38.0),texture2D(landFields,b/38.0),blend);
      ripple = mix(texture2D(landFields,a/12.0),texture2D(landFields,b/12.0),blend);
    } else {
      swell = texture2D(landFields, wind / vec2(62.0, 27.0) + waterPhase * vec2(1.0, -4.0));
      ripple = texture2D(landFields, (wind + vec2(wind.y, -wind.x) * 0.14) / vec2(42.0, 6.3)
        + waterPhase * vec2(-1.0, -7.0) + swell.rg * 0.031);
    }
    waterSlope = (swell.gb - 0.5) * vec2(0.10, 0.105) + (ripple.gb - 0.5) * vec2(0.13, 0.16);
    waterSlope *= 0.38 + 0.88 * swell.r;
    vec3 shallows = mix(vec3(0.092, 0.095, 0.048), vec3(0.038, 0.121, 0.097), swell.r);
    vec3 basin = mix(vec3(0.006, 0.029, 0.035), vec3(0.023, 0.118, 0.114), swell.r);
    diffuseColor.rgb = mix(shallows, basin, waterDepth);
    float rim = 1.0 - smoothstep(.0,.19,waterDepth);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.14,.126,.075),rim*(.2+.36*ripple.r));
    waterSlope *= 1.0-.45*rim;
    roughnessFactor = 0.16 + 0.1 * ripple.g;
  }
`;

const reflection = `
  {
    vec3 eye = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
    vec3 reflected = transformDirectionByInverseViewMatrix(reflect(-eye, normal), viewMatrix);
    float grazing = 1.0 - clamp(dot(eye, normal), 0.0, 1.0);
    float fresnel = 0.046 + 0.954 * pow(grazing, 5.0);
    vec3 sky = vec3(0.42, 0.59, 0.72);
    #ifdef USE_FOG
      sky = fogColor;
    #endif
    float horizon = 1.0 - smoothstep(0.22, 0.88, reflected.y);
    vec3 mirror = sky * mix(vec3(0.43, 0.67, 0.93), vec3(1.24, 1.35, 1.46), horizon);
    mirror += sky * 1.8 * smoothstep(0.68, 0.92, horizon);
    mirror *= mix(vec3(0.21, 0.32, 0.19), vec3(1.0), smoothstep(0.0, 0.8, waterDepth));
    outgoingLight = mix(outgoingLight, mirror, min(1.0, fresnel + 0.085 * horizon));
  }
`;

export function waterSurface(shader: WebGLProgramParametersWithUniforms, coverage: string, finish = ''): void {
  shader.uniforms['waterPhase'] = waterPhase;
  const light = finish ? 'vec3 incidentWater = outgoingLight;' : '';
  shader.vertexShader = 'attribute vec2 waterFlow; varying vec2 vWaterFlow;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWaterFlow = waterFlow;');
  shader.fragmentShader = 'varying vec2 vWaterFlow; uniform float waterPhase;\n' + shader.fragmentShader
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + coverage + waves)
    .replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      vec3 waveNormal = mat3(viewMatrix) * vec3(waterSlope.x, 1.0, waterSlope.y);
      normal = normalize(waveNormal);
    `)
    .replace('#include <opaque_fragment>', light + reflection + finish + '\n#include <opaque_fragment>');
}
