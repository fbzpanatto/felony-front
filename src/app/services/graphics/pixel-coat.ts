export const pixelCoat = { value: false };

// Leave headroom for additive lamp halos. The RGBA8 palette target clamps these tags back to opaque.
export const panelTag = 8;
export const pixelFinish = `
  if (pixelCoat) {
    float horizon = ray.y - ridge;
    float strip = 1. - smoothstep(.04, .1, abs(horizon - .08));
    float upper = smoothstep(.12, .16, horizon);
    float ribbon = 1. - smoothstep(.035, .075, abs(ray.y + .32 * ray.x - .67));
    float glint = smoothstep(.84, .9, sun) * smoothstep(.0, .12, coatSun.y);
    vec3 tint = mix(vec3(.68, .84, 1.), vec3(.38, .55, 1.), coatNight);
    #ifdef VILLAGE_GLASS
      float sweep = dot(paneOffset, vec2(.82, -.57)) + dot(ray.xz, vec2(.64, .39)) + .25 * horizon;
      float width = clamp(fwidth(sweep), .022, .12);
      float bar = 1. - smoothstep(.065, .105 + width, abs(sweep + .29));
      float sliver = 1. - smoothstep(.01, .022 + width, abs(sweep + .53));
      float sky = smoothstep(-.12, .25, horizon);
      float fade = smoothstep(-.48, .58, paneOffset.y + .24 * ray.y);
      float shine = strip * .075 + upper * .009 + glint * .09
        + (.34 + .66 * sky) * (.16 + .84 * fade) * (bar * .092 + sliver * .038);
      float warm = smoothstep(.015, .24, coatHorizon.r - coatHorizon.b);
      tint = mix(vec3(.5, .83, 1.), vec3(1., .71, .56), warm);
      tint = mix(tint, vec3(.32, .56, .97), coatNight);
    #else
      float shine = strip * .21 + upper * .012 + ribbon * .071 + glint * .2;
      tint = mix(tint, diffuseColor.rgb, .55);
    #endif
    outgoingLight += gloss * shine * mix(1., .32, coatNight) * tint;
  }
  #include <opaque_fragment>
  #if defined(OPAQUE) && !defined(PREMULTIPLIED_ALPHA)
    if (pixelCoat && gloss > .45) {
      #ifdef VILLAGE_GLASS
        gl_FragColor.a = ${2 * panelTag}.;
      #else
        gl_FragColor.a = ${panelTag}.;
      #endif
    }
  #endif
`;
