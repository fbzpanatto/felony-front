import { Vector4 } from 'three';

export const waterLight = { value: new Vector4(0, 1, 0, 0) };

export const pixelWaves = `
    float facets = .48 * swell.r + .32 * ripple.g + .20 * ripple.r;
    float depth = smoothstep(.12, .25, waterDepth) * .47 + smoothstep(.42, .56, waterDepth) * .53;
    vec3 shallowsTint = mix(vec3(.055,.136,.123), vec3(.084,.128,.088), current);
    vec3 channel = mix(vec3(.012,.063,.123), vec3(.018,.073,.082), current);
    diffuseColor.rgb = mix(shallowsTint, channel, depth);
    diffuseColor.rgb *= .72 + .44 * smoothstep(.41,.45,facets) + .38 * smoothstep(.59,.63,facets);
    roughnessFactor = .48;
    waterSlope *= .58;
    float crest = ripple.g * .64 + swell.g * .21 + ripple.r * .15;
    waveMark = smoothstep(.674,.728,crest) + .34 * smoothstep(.60,.65,crest);
    waveMark *= 1. - smoothstep(.25,1.2,length(fwidth(waterPoint)));
`;

export const pixelMirror = `
    float dark = smoothstep(.25,.98,waterLight.w);
    float alignment = dot(reflected, waterLight.xyz);
    float gold = (1. - smoothstep(.09,.19,waterLight.y)) * (1. - dark)
      * (.18 + .82 * smoothstep(.56,.998,alignment));
    float farSky = smoothstep(.38,.68,horizon + waterSlope.y * 2.);
    vec3 deep = mix(vec3(.021,.093,.165),vec3(.004,.012,.048),dark);
    vec3 pale = mix(vec3(.149,.374,.486),vec3(.016,.042,.118),dark);
    pale = mix(pale,vec3(.49,.242,.158),gold);
    vec3 tint = mix(deep,pale,farSky);
    tint = mix(tint, tint * vec3(.84,.89,.72), current);
    tint *= 1. - .73 * bank;
    float openWater = 1. - .78 * bankShade;
    float strength = .21 + .33 * horizon;
    outgoingLight = mix(outgoingLight, tint, strength * (.7 + .3 * openWater));
    vec3 rim = mix(vec3(.255,.53,.58),vec3(.045,.094,.22),dark);
    float trail = smoothstep(.935,.996,alignment) * openWater;
    vec3 gleam = mix(vec3(1.3,.91,.48),vec3(.37,.54,.92),dark);
    outgoingLight += waveMark * (rim * (.21 + .06 * current) + gleam * trail);
    outgoingLight += gleam * smoothstep(.996,.9995,alignment) * .41 * openWater;
`;
