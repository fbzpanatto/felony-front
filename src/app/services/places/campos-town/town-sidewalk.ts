import { pixelSidewalk } from './pixel-pavement';

export const sidewalkFinish = `
  // Paired with the longitudinal UV bands in road-mesh.
  if (vStreet.z < .5 && vBorder.y > .5) {
    float band = floor((vBorder.y + 1.5) * .5);
    float across = clamp(vBorder.y - (2. * band - 1.), 0., 1.);
    vec2 p = vStreet.xy;
    vec2 grain = vec2(texture2D(aggregateMap, p / 7.3).r, texture2D(aggregateMap, p.yx / 12.7).r) - .5;
    vec2 deposit = texture2D(aggregateMap, p / 87.).rg - .5;
    float stain = deposit.r;
    float damp = texture2D(aggregateMap, p / 534.).r - .5;
    float weather = .34 * stain + .23 * damp + .32 * deposit.g;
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
      float extra = pixelStreet ? .017 : 0.;
      float joint = (1. - smoothstep(.018 + extra - halfPixel, .026 + extra + halfPixel, seam))
        * min(1., (.029 + extra) / halfPixel);
      float pocket = smoothstep(-.18, .22, deposit.g + .58 * stain + .21 * speck);
      float crust = 1. - smoothstep(.015, .15, min(seam, edge) + .055 * speck);
      vec3 finish;
      if (slab) {
        float soil = smoothstep(.74, 1., across + .24 * stain + .13 * damp + .06 * speck);
        float moss = smoothstep(-.23,.31, damp + stain);
        finish = vec3(.282,.263,.23) * (1. + .52 * speck + weather + .22 * tone);
        finish = mix(finish, mix(vec3(.146,.117,.078),vec3(.112,.128,.065),moss), .62 * soil);
        finish *= .81 + .19 * smoothstep(0.,.085,edge);
      } else {
        float bevel = 1. - smoothstep(.025,.19,edge);
        finish = vec3(.303,.288,.259) * (1. + .55 * speck + weather + .19 * tone);
        finish *= band < 2.5 ? .36 + .43 * across : 1. + bevel * (.16 - .42 * across);
      }
      vec3 sediment = slab ? vec3(.083,.089,.048) : vec3(.092,.068,.044);
      finish = mix(finish, sediment, crust * (.12 + .56 * pocket));
      diffuseColor.rgb = finish * (1. - .45 * joint);
      ${pixelSidewalk}
    }
    borderRelief = grain * (pixelStreet ? .055 : .21);
  }`;
