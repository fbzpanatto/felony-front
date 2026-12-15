export const sidewalkFinish = `
  // Paired with the longitudinal UV bands in road-mesh.
  if (vStreet.z < .5 && vBorder.y > .5) {
    float band = floor((vBorder.y + 1.5) * .5);
    float across = clamp(vBorder.y - (2. * band - 1.), 0., 1.);
    vec2 p = vStreet.xy;
    vec2 grain = vec2(texture2D(aggregateMap, p / 7.3).r, texture2D(aggregateMap, p.yx / 12.7).r) - .5;
    float stain = texture2D(aggregateMap, p / 87.).r - .5;
    float damp = texture2D(aggregateMap, p / 534.).r - .5;
    float weather = .29 * stain + .23 * damp;
    float speck = grain.x + .45 * grain.y;
    float edge = min(across, 1. - across);
    if (band > 4.5) {
      float silt = smoothstep(.12,.43,edge + .06*stain);
      float joint = 1. - smoothstep(.008,.018 + fwidth(vBorder.x),abs(fract(vBorder.x*.5+.5)-.5)*2.);
      diffuseColor.rgb *= 1. + .55*speck + weather - .14*silt - .21*joint;
    } else if (band < 1.5) {
      float grime = smoothstep(.42, 1., across + .32 * stain);
      diffuseColor.rgb = mix(vec3(.143,.136,.123), vec3(.067,.061,.051), grime)
        * (1. + .59 * speck + weather - .32 * smoothstep(.86, 1., across));
    } else {
      bool slab = band > 3.5;
      float station = vBorder.x;
      float unit = slab ? 1.72 : .96;
      float course = station / unit;
      if (slab) course += .105 * sin(station * 1.43) + .065 * sin(station * 2.14);
      float tone = fract(52.982 * fract(floor(course) * .06711)) - .5;
      float halfPixel = max(.001, .5 * fwidth(course) * unit);
      float seam = abs(fract(course + .5) - .5) * unit;
      float joint = (1. - smoothstep(.018 - halfPixel, .026 + halfPixel, seam))
        * min(1., .029 / halfPixel);
      vec3 finish;
      if (slab) {
        float soil = smoothstep(.74, 1., across + .24 * stain + .13 * damp + .06 * speck);
        float moss = smoothstep(-.23,.31, damp + stain);
        finish = vec3(.317,.298,.264) * (1. + .34 * speck + weather + .135 * tone);
        finish = mix(finish, mix(vec3(.146,.117,.078),vec3(.112,.128,.065),moss), .62 * soil);
        finish *= .81 + .19 * smoothstep(0.,.085,edge);
      } else {
        float bevel = 1. - smoothstep(.025,.19,edge);
        finish = vec3(.355,.351,.333) * (1. + .55 * speck + weather + .19 * tone);
        finish *= band < 2.5 ? .52 + .28 * across : 1. + bevel * (.16 - .42 * across);
      }
      diffuseColor.rgb = finish * (1. - .42 * joint);
    }
    borderRelief = grain * .21;
  }`;
