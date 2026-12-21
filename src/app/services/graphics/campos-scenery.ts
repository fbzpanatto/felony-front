import { cloudProjection } from './anime-reflection';

export const alpineSky = `
  if (camposAnime > 0. && h > .0 && night < .97) {
    float dusk = twilight(sunN.y);
    float height = smoothstep(.055,.64,h);
    float warmth = dusk * (.47 + .53 * az);
    vec3 lower = mix(vec3(.49,.795,1.04), vec3(1.18,.345,.136), warmth);
    vec3 upper = mix(mix(topColor * vec3(.37,.93,1.08), vec3(.009,.138,.57), .56),vec3(.134,.096,.293),dusk);
    vec3 cyan = mix(vec3(.035,.411,.99), mix(lower,upper,.62), dusk);
    vec3 clear = mix(lower,cyan,smoothstep(.015,.36,h));
    clear = mix(clear,upper,smoothstep(.28,.81,h));
    clear += vec3(.75,.36,.095) * az * sunLow * sunVis * (1. - height);
    ${cloudProjection('dir','h','time')}
    vec4 cumulus = texture2D(camposCloudMap,uv);
    float opacity = smoothstep(.27,.71,cumulus.a) * smoothstep(.057,.136,h) * smoothstep(0.,.23,cloudCover);
    vec3 relief = cumulus.rgb/max(cumulus.a,.001);
    float side = dot(sunN.xz,vec2(-dir.z,dir.x)/max(.001,length(dir.xz)));
    vec2 slope = relief.rg * 2. - 1.;
    float facet = relief.b + slope.x * side * .123 + slope.y * (.088 + .122 * sunVis);
    vec3 base = mix(vec3(.19,.347,.64),vec3(.213,.117,.276),dusk);
    vec3 shade = mix(vec3(.347,.534,.817),vec3(.555,.235,.269),dusk);
    vec3 face = mix(vec3(.563,.732,.972),vec3(1.,.406,.227),dusk);
    vec3 trim = mix(vec3(1.12,1.15,1.19),vec3(1.75,.77,.281),dusk);
    vec3 paint = mix(base,shade,smoothstep(.48,.68,facet));
    paint = mix(paint,face,smoothstep(.726,.93,facet));
    paint = mix(paint,trim,smoothstep(.984,1.114,facet));
    paint = mix(paint,lower,.41 * (1. - smoothstep(.09,.38,h)));
    vec3 sky = mix(clear,paint,opacity);
    sky += sunTint * (sunHalo + .14 * smoothstep(.956,1.,sd)) * sunVis;
    float blend = camposAnime * cloudVisibility(h,max(sd,md),night);
    col = mix(col,sky,blend * .976);
  }
`;

export const lakePaint = `
  if (animeWater) {
    float day = 1. - inkNight;
    float deep = smoothstep(.04,.63,waterDepth);
    float grove = smoothstep(.4,.64,bank + .16 * (waveMark - .5));
    float opening = reflectedHorizon(reflected,.028).y;
    float cloud = cloudInk(reflected,inkSun,inkMoon,inkNight) * opening * (1. - .62 * current);
    vec3 skyBand = mix(sky * vec3(.34,.65,.91),inkKey,cloud * .59);
    vec3 wash = mix(skyBand,canopy * inkFill,max(grove,1. - opening));
    wash *= mix(vec3(1.),vec3(.87,1.08,1.04),camposAnime);
    outgoingLight = mix(outgoingLight,wash,(.08 + .18 * horizon) * (.31 + .69 * deep));
    float trail = smoothstep(.968,.999,alignment) * smoothstep(.0,.14,inkSource.y);
    vec3 glint = mix(vec3(.12,.21,.38),inkKey,day);
    trail *= skyVisibility * inkSource.w * opening;
    vec3 crestInk = mix(vec3(.014,.031,.062),vec3(.20,.32,.37),day);
    outgoingLight += glint * trail * (.075 + .23 * waveMark + .72 * waterStreak) * (1. - .72 * grove);
    crestInk *= mix(inkFill * .58,inkKey,inkExposure);
    outgoingLight += crestInk * waterStreak * (.18 + .72 * deep);
    outgoingLight = mix(outgoingLight,crestInk * vec3(1.46,1.23,1.03),shoreFoam * .67);
  }
`;
