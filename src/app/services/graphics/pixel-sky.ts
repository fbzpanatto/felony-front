import { serraRidges } from './serra-ridges';
import { cloudVisibility } from './anime-reflection';

export const pixelSky = `
  uniform float camposAnime;
  uniform sampler2D camposCloudMap;
  uniform bool pixelSky;
  uniform vec2 pixelAtmosphere;

  float twilight(float sunHeight) {
    return (1. - smoothstep(.085, .185, sunHeight)) * (1. - smoothstep(.52, .94, night));
  }

  ${serraRidges}
  ${cloudVisibility}

  vec3 paintedSky(vec3 dir, float az, float dusk, out float cover) {
    float h = max(dir.y, 0.);
    float light = 1. - smoothstep(.32, .98, night);
    float glow = dusk * (.46 + .54 * az);
    vec3 horizon = mix(vec3(.045, .082, .19), vec3(.79, .85, .71), light);
    horizon = mix(horizon, vec3(1.25, .36, .145), glow);
    vec3 middle = mix(vec3(.012, .03, .098), vec3(.18, .44, .59), light);
    middle = mix(middle, vec3(.85, .49, .28), glow);
    vec3 upper = mix(vec3(.005, .007, .038), topColor * vec3(.64, .94, .96), light);
    upper = mix(upper, vec3(.075, .108, .29), dusk);
    float level = mix(h, floor(h * 56. + .5) / 56., .38);
    float rise = smoothstep(.045, .22, level);
    float fall = smoothstep(.17, .42, level);
    vec3 sky = mix(horizon, middle, rise);
    sky = mix(sky, upper, fall);
    vec3 shift = vec3(0.);
    if (pixelAtmosphere.x > 0. && dusk > 0.) {
      float morning = smoothstep(-.35, .35, sunDir.x);
      vec3 tint = mix(vec3(-.24, -.35, .45), vec3(-.33, -.035, .43), morning);
      float band = smoothstep(.11, .24, level) * (1. - fall);
      shift = tint * (pixelAtmosphere.x * dusk * band * (1. - .35 * az));
    }
    cover = 0.;
    if (h < .055 || cloudCover <= 0.) return sky + shift;

    vec2 uv = dir.xz * (.43 / (.16 + h)) + vec2(.0018, .0008) * time;
    float bank = texture2D(ridgeMap, uv).r;
    float tuft = texture2D(ridgeMap, uv * 2.7 + .35).r;
    float mass = .72 * bank + .28 * tuft;
    float edge = mix(.75, .27, cloudCover);
    cover = smoothstep(edge - .009, edge + .009, mass) * smoothstep(.055, .116, h);
    float rim = texture2D(ridgeMap, uv - dir.xz * .026 + sunDir.xz * .012).r;
    float relief = bank - rim + (tuft - .5) * .27;
    vec3 base = mix(vec3(.016, .034, .089), vec3(.36, .52, .68), light);
    base = mix(base, vec3(.205, .127, .246), dusk);
    vec3 face = mix(vec3(.035, .067, .135), vec3(.82, .86, .82), light);
    face = mix(face, vec3(.78, .265, .155), dusk);
    vec3 trim = mix(vec3(.073, .128, .205), vec3(1.45, 1.28, .91), light);
    trim = mix(trim, vec3(1.62, .81, .32), dusk);
    vec3 cloud = mix(base, face, step(-.025, relief));
    cloud = mix(cloud, trim, step(.067, relief));
    return mix(sky, cloud, cover * .94) + shift * (1. - cover);
  }
`;

export const pixelRidges = `
  if (pixelSky) {
    float day = 1. - smoothstep(.32, .98, night);
    float sunset = twilight(sunN.y);
    vec3 distant = mix(vec3(.026,.047,.12), vec3(.30,.397,.491), day);
    distant = mix(distant, vec3(.42,.19,.245), sunset * (.65 + .35 * az));
    vec3 middle = mix(vec3(.009,.023,.071), vec3(.107,.195,.283), day);
    middle = mix(middle, vec3(.145,.093,.204), sunset);
    vec3 nearSlope = mix(vec3(.004,.011,.036), vec3(.035,.094,.137), day);
    nearSlope = mix(nearSlope, vec3(.049,.042,.113), sunset);
    float facet = step(.015, fold + .11 * light);
    vec3 rock = mix(distant, middle, bands.g);
    rock = mix(rock, nearSlope, bands.b);
    float valley = mix(peaks.x, peaks.y, bands.g);
    valley = mix(valley, peaks.z, bands.b) - h;
    float mist = .19 * step(.03, valley) + .24 * step(.065, valley);
    mountains = mix(rock * (.85 + .24 * facet), distant, mist);
    float separation = pixelAtmosphere.y * day * (1. - bands.b) * (1. - bands.g);
    mountains += separation * (.8 + mist) * vec3(.12, .14, .18);
  }
`;
