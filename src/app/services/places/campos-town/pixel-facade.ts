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
    facade *= 1. + wall * warm * (1. - plaster) * relief * .54;
    float glass = wall * facadePane(paint) * smoothstep(.1, .72, vHouse.y);
    float stripe = step(.74, fract(.38 * along - .53 * vHouse.y + vHouse.w));
    vec3 sky = vec3(.011, .030, .064) * (1. + stripe * detail * 1.15);
    facade = mix(facade, facade * .62 + sky * (.09 + .91 * daylight), glass);

    vec3 slate = surface * vec3(.86, .94, 1.12);
    vec3 clay = surface * vec3(1.21, .94, .81) + vec3(.027, .008, .004) * daylight;
    vec3 tiles = mix(slate, clay, warm) * (1. + slope * relief);
    outgoingLight = mix(facade, tiles, roof) + totalEmissiveRadiance;
  }
`;
