export const pixelFacade = `
  if (pixelFacade) {
    const vec3 weights = vec3(.2126, .7152, .0722);
    vec3 paint = diffuseColor.rgb;
    vec3 surface = max(outgoingLight - totalEmissiveRadiance, vec3(0.));
    float value = dot(paint, weights);
    float daylight = 1. - uStreet;
    float exposure = dot(surface, weights) / max(value, .025);
    float sunlit = smoothstep(.23, .57, exposure);
    float warm = smoothstep(.025, .15, paint.r - paint.b);
    float wall = smoothstep(.65, .94, vWall.x);
    float roof = (1. - smoothstep(.4, .62, vWall.x)) * step(1.6, vHouse.y);
    float along = mix(vHouse.z, vHouse.x, step(.5, vWall.z));
    vec2 course = vec2(along * 1.48 + vHouse.w, vHouse.y * 3.6);
    vec2 footprint = fwidth(course);
    float detail = 1. - smoothstep(.25, .60, max(footprint.x, footprint.y));
    float courseId = floor(course.y);
    vec2 tile = fract(course + vec2(.5 * mod(courseId, 2.), 0.));
    float seam = max(1. - step(.21, tile.y), .68 * step(.86, tile.x));
    float lip = step(.21, tile.y) - step(.41, tile.y);
    float variation = fract(dot(floor(course), vec2(.382, .707)) + vHouse.w);
    float slope = smoothstep(.018, .09, vWall.x);
    float relief = detail * (lip * .21 - seam * .37 + .12 * (variation - .5));

    vec3 shadowTint = mix(vec3(.85, .91, 1.12), vec3(1.13, 1.03, .90), sunlit);
    vec3 facade = surface * shadowTint;
    float plaster = smoothstep(.19, .58, value);
    facade += wall * plaster * surface * vec3(.12, .105, .052);
    float lodge = vWall.y;
    float timber = wall * warm * (1. - plaster);
    float cream = smoothstep(.26, .79, vHouse.w);
    vec3 lime = mix(vec3(.83, .98, 1.07), vec3(1.13, 1., .78), cream);
    float plinth = 1. - smoothstep(.56, .68, vHouse.y);
    facade *= mix(vec3(1.), lime, wall * plaster);
    facade *= 1. - .29 * wall * plinth * (1. - lodge);
    facade *= mix(vec3(1.), vec3(1.08, .79, .66), timber);
    facade *= 1. + wall * warm * (1. - plaster) * relief * .54;
    float glass = wall * facadePane(paint) * smoothstep(.1, .72, vHouse.y);
    float stripe = step(.74, fract(.38 * along - .53 * vHouse.y + vHouse.w));
    vec3 sky = vec3(.011, .030, .064) * (1. + stripe * detail * 1.15);
    facade = mix(facade, facade * .62 + sky * (.09 + .91 * daylight), glass);

    float patina = smoothstep(.17, .86, fract(vHouse.w * 3.31));
    vec3 slate = surface * mix(vec3(.74, .87, 1.12), vec3(.89, 1.07, .97), patina);
    vec3 clay = surface * mix(vec3(1.08, .78, .72), vec3(1.24, 1.17, .89), patina)
      + vec3(.023, .009, .004) * daylight;
    vec3 tiles = mix(slate, clay, warm) * (1. + slope * relief);
    outgoingLight = mix(facade, tiles, roof) + totalEmissiveRadiance;
  }
`;
