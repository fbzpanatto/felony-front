import { vegetationLight, vegetationShadow } from '../../graphics/vegetation-light';
export { vegetationUniforms as grassLighting } from '../../graphics/vegetation-light';

export const grassShadowVertex = `
  vec3 slopeNormal = normalize(mat3(modelMatrix) * vec3(-gradient.x,1.,-gradient.y));
  grassNormal = slopeNormal;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vec4 rootWorld = modelMatrix * vec4(p,1.);
    rootWorld.xyz += slopeNormal * directionalLightShadows[0].shadowNormalBias;
    vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * rootWorld;
  #endif
`;

export const grassLight = `
  ${vegetationShadow}
  ${vegetationLight}
  varying vec3 grassNormal;

  vec3 litGrass(vec3 pigment) {
    float incidence = dot(grassNormal,inkDirection);
    return litVegetation(pigment,vegetationSun() * smoothstep(-.09,.41,incidence));
  }
`;
