import { UniformsLib, UniformsUtils } from 'three';
import { inkUniforms, sceneInk } from './anime-light';
import { shadowFadeRange } from './sun-trial';

export function vegetationUniforms() {
  return {
    ...UniformsUtils.clone(UniformsLib.lights),
    ...sceneInk,
    foliageRange: { value: shadowFadeRange },
  };
}

export const vegetationHaze = `
  #ifdef USE_FOG
    vec3 air = mix(vec3(.06,.12,.159),vec3(.008,.019,.048),inkNight);
    air = mix(air,placeAir * .42,placeWeight * (1. - inkNight));
    gl_FragColor.rgb = mix(gl_FragColor.rgb,air,(.34*smoothstep(60.,200.,vFogDepth) + .44*smoothstep(200.,520.,vFogDepth)) * (1. - .85*placeWeight));
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef USE_FOG
    vec3 clearPaint = gl_FragColor.rgb;
    #include <fog_fragment>
    float hazeLimit = .095 + .265 * smoothstep(230.,2080.,vFogDepth);
    gl_FragColor.rgb = mix(clearPaint,fogColor,min(fogFactor,hazeLimit));
  #endif
`;

export const vegetationAtmosphere = `
  gl_FragColor = vec4(paint + vec3(.001,.002,.006) * inkNight,1.);
  ${vegetationHaze}
`;

export const foliageVertex = `
  #include <shadowmap_pars_vertex>
  uniform vec3 inkDirection;
  uniform vec2 inkEnergy;
`;

// The final view-space position includes the billboard offsets and the wind.
export const foliageShadow = `
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vec3 worldLeaf = cameraPosition + mvPosition.xyz * mat3(viewMatrix);
    worldLeaf += inkDirection * directionalLightShadows[0].shadowNormalBias;
    vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(worldLeaf,1.);
  #endif
`;

export const vegetationShadow = `
  #include <common>
  #include <shadowmap_pars_fragment>
  uniform vec2 foliageRange;
  float vegetationSun() {
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec4 coord = vDirectionalShadowCoord[0];
      vec2 edge = abs(coord.xy - .5);
      float fade = smoothstep(foliageRange.x,foliageRange.y,max(edge.x,edge.y));
      if (fade >= 1. || coord.z <= 0. || coord.z >= 1.) return 1.;
      DirectionalLightShadow sun = directionalLightShadows[0];
      return getShadow(directionalShadowMap[0],sun.shadowMapSize,sun.shadowIntensity * (1. - fade),
        sun.shadowBias,sun.shadowRadius,coord);
    #else
      return 1.;
    #endif
  }
`;

export const vegetationLight = `
  ${inkUniforms}
  vec3 litVegetation(vec3 pigment, float exposure) {
    vec3 shade = inkFill * vec3(.43,.55,.73) * inkEnergy.y;
    float power = sqrt(clamp(inkEnergy.x,0.,1.));
    vec3 light = mix(shade,inkKey,exposure * power);
    vec3 moon = inkFill * vec3(.038,.064,.14) * inkEnergy.y + inkKey * vec3(.04,.06,.14) * exposure * power;
    return pigment * mix(light,moon,inkNight);
  }
`;
