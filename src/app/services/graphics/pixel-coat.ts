export const pixelCoat = { value: false };
export const pixelClock = { value: 0 };

// Leave headroom for additive lamp halos. The RGBA8 palette target clamps these tags back to opaque.
export const panelTag = 8;
export const pixelFinish = `
  if (pixelCoat) {
    float horizon = ray.y - ridge;
    float strip = 1. - smoothstep(.04, .1, abs(horizon - .08));
    float upper = smoothstep(.12, .16, horizon);
    vec3 tint = mix(vec3(.68, .84, 1.), vec3(.38, .55, 1.), coatNight);
    #ifdef VILLAGE_GLASS
      float shine = strip * .075 + upper * (.009 + .025 * fresnel) + glint * .09;
      float warm = smoothstep(.015, .24, coatHorizon.r - coatHorizon.b);
      tint = mix(vec3(.5, .83, 1.), vec3(1., .71, .56), warm);
      tint = mix(tint, vec3(.32, .56, .97), coatNight);
    #else
      float edgeLight = smoothstep(.21, .85, facing);
      float shine = strip * (.155 + .13 * edgeLight) + upper * .012 + glint * .2;
      float sunset = smoothstep(.06, .31, coatHorizon.r - coatHorizon.b) * (1. - coatNight);
      tint = mix(tint, vec3(1., .66, .43), sunset * strip);
      tint = mix(tint, diffuseColor.rgb, .55 - .23 * edgeLight);
    #endif
    outgoingLight += gloss * shine * mix(1., .32, coatNight) * tint;
  }
  #include <opaque_fragment>
  #if defined(OPAQUE) && !defined(PREMULTIPLIED_ALPHA)
    if ((pixelCoat || animeCoat) && gloss > .45) {
      #ifdef VILLAGE_GLASS
        gl_FragColor.a = ${2 * panelTag}.;
      #else
        gl_FragColor.a = ${panelTag}.;
      #endif
    }
  #endif
`;
