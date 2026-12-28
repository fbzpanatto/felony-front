export const brushStrokes = `
    vec2 tooth = texture2D(aggregateMap, metres / vec2(4.2, 32.)).rg - .5;
    vec2 drag = texture2D(aggregateMap, metres / vec2(8.4, 145.)).rg - .5;
    // X and Y carry the broad stroke and the shorter overpaint along the same road.
    vec2 pitch = vec2(1.17, .613);
    vec2 brush = metres.x / pitch + vec2(.50, .33) + .096 * drag.g + .043 * tooth.g;
    vec2 row = floor(brush);
    vec2 acrossStroke = fract(brush) - .5;
    vec2 jitter = fract(row * (.48 + .16 * row));
    vec2 along = metres.y / (vec2(9.12, 3.92) + (jitter - .5) * vec2(1.86, .74)) + jitter;
    vec2 index = mod(floor(along), 283.);
    vec2 seed = fract((row * 7.31 + index) * (.17 * index + .37 * row + .71));
    vec2 slant = seed - .5;
    vec2 u = acrossStroke + slant * .16 + .031 * tooth.r + .012 * grit;
    vec2 v = fract(along) - .5 + u * slant * 1.63 + .178 * tooth.g + .099 * drag.r + .05 * tooth.r;
    vec2 shape = max(abs(v) + abs(u) * .21, abs(u + slant * v * .25) + abs(v) * .136);
    vec2 mark = 1. - smoothstep(vec2(.37,.32), vec2(.39,.338), shape);
    float stroke = mark.x * (.74 + .38 * seed.x);
    float flick = mark.y * smoothstep(.05, .52, seed.y);
`;

export const stoneFlecks = `
    vec2 chipUV = metres / vec2(.113, .243);
    vec2 footprint = fwidth(chipUV);
    float chipFade = 1. - smoothstep(.16, .72, max(footprint.x, footprint.y));
    flick *= .36 + .64 * chipFade;
    vec2 cell = floor(chipUV);
    vec3 grainID = fract(cell.xyx * vec3(.1031, .1030, .0973));
    grainID += dot(grainID, grainID.yzx + 33.33);
    vec3 chip = fract((grainID.xxy + grainID.yzz) * grainID.zyx);
    vec2 positionInCell = fract(chipUV) - .5 + (chip.xy - .5) * .36;
    float chipEdge = max(abs(positionInCell.y), abs(positionInCell.x + positionInCell.y * (chip.y - .5)))
      + .27 * abs(positionInCell.x - positionInCell.y);
    float fleck = (1. - smoothstep(.155, .245, chipEdge - .10 * (chip.y - .5)))
      * smoothstep(.845, .926, chip.z + 1.42 * grain.g + .19 * tooth.g) * chipFade;
`;

export const serraShoulder = `
    float gravel = smoothstep(.07,.22,patches.g + .43 * grain.g + .16 * streak);
    float stone = smoothstep(.19,.39,grit + .18 * mottling);
    float brush = smoothstep(-.15,.03,.56 * streak + grain.g + .19 * patches.g);
    float sand = smoothstep(.028,.065,diffuseColor.r - diffuseColor.b);
    float verge = vPavement.z + grain.g * .19 + patches.g * .34;
    float shoulderEdge = smoothstep(.56,.98,verge);
    float rut = 1. - smoothstep(.02,.16,abs(verge-.31));
    vec3 shale = diffuseColor.rgb * mix(vec3(.45,.52,.66),vec3(.79,.79,.81),brush);
    vec3 dust = mix(vec3(.085,.067,.052),vec3(.185,.131,.076),gravel);
    dust = mix(dust,vec3(.082,.074,.039),shoulderEdge * (.57 + .3 * brush));
    diffuseColor.rgb = mix(shale,dust,sand * (.35 + .33 * gravel));
    diffuseColor.rgb *= 1. - .21 * rut * sand - .19 * shoulderEdge;
    diffuseColor.rgb *= .88 + .13 * mottling + .11 * grit + .27 * stone;
`;

export const serraAsphalt = `
    ${brushStrokes}
    ${stoneFlecks}
    float bristles = smoothstep(.06, .105, .24 * tooth.r + .16 * drag.r + .42 * tooth.g);
    float paint = .034 * weathering + .037 * drag.g - .039 * track - .021 * seam
      + .043 * tooth.r + .03 * drag.r + .049 * grit + .145 * stroke + .13 * flick;
    vec3 slate = vec3(.627, .959, 1.15) + vec3(.106, .066, .049) * stroke;
    slate += vec3(.448, .406, .378) * (fleck + .17 * bristles + .805 * flick) * (.52 + .42 * stroke);

    vec3 sight = isOrthographic ? vec3(0., 0., 1.) : normalize(vViewPosition);
    float tilt = clamp(1. - abs(dot(normalize(vNormal), sight)), 0., 1.);
    float rangeM = isOrthographic ? 0. : length(vViewPosition);
    float distanceFade = smoothstep(4., 43., rangeM);
    float sheen = pow(tilt, 6.) * (.49 + .86 * distanceFade);
    vec3 pigment = mix(slate * (1. + paint), vec3(.802, 1.09, 1.26), smoothstep(4., 19., rangeM) * .56);
    float dryLight = min(sheen, .88);
    vec3 skyBounce = mix(inkFill,inkKey,.58 * inkLowSun);
    vec3 asphalt = roadBase * (pigment + dryLight * vec3(1.64, 2.06, 2.10) * skyBounce);

    if (placeConcrete > 0.) {
      // Cast slabs: pale, stained along the tyre tracks, with a sawn joint every six metres.
      float slab = fract(metres.y / 6.);
      float joint = 1. - smoothstep(.004, .004 + .7 * fwidth(metres.y / 6.) + .004, min(slab, 1. - slab));
      float pour = fract(sin(floor(metres.y / 6.) * 12.99 + step(0., metres.x) * 4.1) * 43758.5);
      vec3 concrete = vec3(.262, .268, .262) * (.88 + .15 * pour + 1.3 * paint + .2 * mottling - .22 * track);
      concrete = mix(concrete, vec3(.052, .078, .058), .5 * smoothstep(.02, .24, patches.g + .3 * grain.g));
      concrete *= 1. - .62 * joint;
      asphalt = mix(asphalt, concrete * (1. + .5 * dryLight) * mix(vec3(1.), skyBounce, .4), placeConcrete);
    }

    float verge = smoothstep(radius - .87, radius, across + .52 * grain.g + .24 * drag.r);
    asphalt = mix(asphalt, vec3(.208, .139, .081), verge * (.68 + .33 * tooth.r));
    float approach = smoothstep(0., 20., metres.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, asphalt, approach);
    asphaltWear = mix(asphaltWear, (.59 + .09 * track + .1 * drag.g) * (1. - verge), approach);
`;
