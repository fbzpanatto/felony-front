export const animeCoat = { value: false };

/** Share of sky, cloud and horizon reflection left on the player's paint; the hood view lowers it. */
export const playerShine = { value: 1 };
export const HOOD_SHINE = 0.15;

export const animeFinish = `
  if (animeCoat) {
    float edge = smoothstep(.28, .78, facing);
    float direct = daylight * coatVisibility * (1. - coatNight);
    float key = dot(normal, mat3(viewMatrix) * coatAxis);
    float rim = smoothstep(.74, .91, facing) * smoothstep(.03, .28, key) * direct;
    vec3 gold = mix(inkKey * vec3(1.,.97,.86),vec3(.09,.16,.29),coatNight);
    float height = ray.y - ridge;
    float feather = clamp(.55 * fwidth(height), .014, .18);
    float ribbon = 1. - smoothstep(.035, .035 + feather, abs(height - .083));
    ribbon *= 1. - smoothstep(.06, .18, feather);
    float canopy = smoothstep(-.11,-.025,height) * (1. - skyMask);
    float pearl = cloud * skyMask * (1. - smoothstep(.025,.12,feather));
    vec3 skyInk = mix(coatHorizon, skyLight, .39) * (1. - .68 * coatNight);
    float spark = glint * smoothstep(.992, .9998, sun);
    #ifdef VILLAGE_GLASS
      float field = smoothstep(-feather, feather, height);
      vec3 shade = mix(vec3(.002, .006, .014), vec3(.009, .022, .043), field);
      outgoingLight *= mix(vec3(.56, .72, .91), vec3(.79, .89, 1.), field);
      outgoingLight += shade * (.61 + .53 * edge) * (1. - .9 * coatNight);
      vec3 highlights = skyInk * (.022 * field + ribbon * (.055 + .11 * edge) + .125 * pearl);
      highlights += vec3(.009,.024,.022) * canopy * (1. - coatNight);
      highlights += gold * (.16 * glint + .39 * spark + .09 * rim);
      outgoingLight += highlights * glassReflection;
    #else
      float plane = smoothstep(.14, .24, key) + smoothstep(.64, .73, key);
      vec3 lacquer = diffuseColor.rgb * (.049 + .036 * inkExposure + .14 * plane * direct);
      lacquer += vec3(.004, .008, .019) * (.66 + .4 * edge);
      vec3 band = skyInk * (ribbon * (.09 + .25 * edge) + .046 * skyMask * edge + .045 * pearl);
      band += vec3(.009,.019,.027) * canopy * edge * (1. - coatNight);
      // Separate the painted base from both the physical clearcoat and the stylized highlights.
      vec3 pigment = uncoated - gloss * daylight * coatSpecular;
      #ifdef USE_CLEARCOAT
        pigment -= gloss * material.clearcoat * (clearcoatSpecularDirect + clearcoatSpecularIndirect - daylight * coatSpecular * Fcc);
      #endif
      vec3 shine = outgoingLight - pigment + gloss * (band + gold * (.25 * glint + .57 * spark));
      float satin = (1. - edge) * (1. - smoothstep(.15, .65, metalnessFactor));
      float peak = max(0., max3(shine) - .055);
      shine *= mix(1., .65 / (1. + 4.5 * peak), satin);
      if (coatShine < 1.) {
        // Reflected in a ceiling 7 m up, so the shapes stream back over the hood at the car's own pace.
        float overhead = overheadInk((point + ray.xz * 7. / max(ray.y, .2)) / 14.) * smoothstep(.02, .16, ray.y);
        // Dark paint shows every reflection harder, so it takes less of it.
        float depth = mix(.3, 1., smoothstep(0., .25, max3(diffuseColor.rgb)));
        shine = shine * coatShine * depth + skyInk * overhead * depth * (.05 + .13 * edge);
      }
      outgoingLight = pigment + shine + gloss * (lacquer * (1. - coatNight) + gold * .24 * rim * coatShine);
    #endif
  }
`;
