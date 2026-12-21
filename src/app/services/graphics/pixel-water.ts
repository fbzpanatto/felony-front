import { Vector4 } from 'three';

export const waterLight = { value: new Vector4(0, 1, 0, 0) };

export const pixelWaves = `
    float footprint = length(fwidth(waterPoint));
    float resolved = 1. - smoothstep(.12,.72,footprint);
    float facets = .48 * swell.r + .32 * ripple.g + .20 * ripple.r;
    float riffle = smoothstep(.21,.83,length(vWaterFlow));
    vec2 phase = vec2(dot(wind,vec2(.11,.92)),dot(wind,vec2(-.47,1.36)))
      + 1.34 * swell.rg + .55 * ripple.rg - vec2(34.,47.) * fract(waterPhase);
    vec2 waves = sin(6.2831853 * fract(phase));
    float wave = dot(waves,vec2(.58,.42)) * resolved;
    float chop = mix(.5 + .5 * wave, .54 * ripple.g + .46 * ripple.b, current);
    float crest = .52 * chop + .27 * ripple.g + .21 * swell.g;
    waterStreak = smoothstep(.57,.78,crest) * smoothstep(.31,.59,swell.r);
    waterSlope = waterSlope * (.48 + .18 * riffle)
      + vec2(.013,.017) * wave * (1. - current) * (1. - .76 * shallows);
    float crestHeight = mix(.73,.69, riffle);
    waveMark = smoothstep(crestHeight,crestHeight+.14,crest) * (.30+.46*riffle);
    waveMark *= resolved * (1. - .82 * shallows);
    roughnessFactor = .39 + .11 * riffle;

    vec2 bedUv = waterPoint / 12.;
    vec2 du = dFdx(bedUv), dv = dFdy(bedUv);
    vec3 sediment = vec3(.5);
    if (waterDepth < .72) {
      vec2 refraction = waterSlope * (.027 * max(0.,waterDepth-.10));
      sediment = textureGrad(landFields, bedUv + refraction, du, dv).rgb;
    }
    float shore = smoothstep(.21,.82,.61 * sediment.r + .32 * sediment.g + .07 * sediment.b);
    float wetLine = .014 + .029 * shore;
    float aa = max(.002,.5*fwidth(waterDepth));
    if (waterDepth < wetLine) discard;
    float wet = 1. - smoothstep(.31,.72,waterDepth);
    float shelf = waterDepth - (wetLine + .076 * shore) * wet + .075 * (sediment.g - .5) * wet;
    float stone = smoothstep(.54,.74,.69 * sediment.g + .31 * sediment.b) * resolved;
    vec3 gravel = mix(vec3(.089,.063,.036),vec3(.227,.179,.103),sediment.r);
    gravel = mix(gravel,vec3(.063,.077,.061),stone);
    vec3 shelfTint = mix(vec3(.041,.178,.147), vec3(.059,.138,.099), current);
    vec3 basin = mix(vec3(.006,.029,.074),vec3(.009,.041,.051),current);
    float depth = .58 * smoothstep(.12,.76,shelf) + .42 * smoothstep(.31,1.,waterDepth);
    vec3 column = mix(shelfTint,basin,depth);
    float transmission = exp2(-8.5 * max(.0,shelf-.025)) * wet;
    diffuseColor.rgb = mix(column,gravel,transmission);
    diffuseColor.rgb *= .82 + .17 * smoothstep(.37,.51,facets) + .19 * smoothstep(.54,.69,facets);
    bankShade = 1. - smoothstep(.02,.55,shelf);
    float edge = wetLine + .024 + .025 * (crest - .5);
    float lace = smoothstep(.46,.72,facets) * mix(.14,.42,riffle);
    shoreFoam = (1. - smoothstep(.013-aa,.013+aa,abs(waterDepth-edge))) * min(1.,.013/aa) * lace;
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
    float strength = (.12 + .22 * horizon + .29 * grazing * grazing) * (.52 + .48 * openWater);
    outgoingLight = mix(outgoingLight, tint, strength * (.7 + .3 * openWater));
    vec3 rim = mix(vec3(.255,.53,.58),vec3(.045,.094,.22),dark);
    float trail = smoothstep(.935,.996,alignment) * openWater;
    vec3 gleam = mix(vec3(1.3,.91,.48),vec3(.37,.54,.92),dark);
    outgoingLight += waveMark * (rim * (.21 + .06 * current) + gleam * trail);
    outgoingLight += gleam * smoothstep(.996,.9995,alignment) * .41 * openWater;
    float sparkle = smoothstep(.66,.91,waterStreak) * smoothstep(.77,.99,alignment);
    outgoingLight += gleam * sparkle * (1. - dark) * openWater * .42;
    outgoingLight += tint * waterStreak * strength * .48 * openWater;
    outgoingLight = mix(outgoingLight, mix(vec3(.62,.74,.76),vec3(.09,.13,.24),dark), shoreFoam * .8);
`;
