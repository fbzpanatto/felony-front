export const pixelAsphalt = `
  if (pixelStreet) {
    float wear = patches.g + .28 * grain.g + .12 * mottling;
    float fadedBand = smoothstep(.09, .17, wear);
    vec3 slate = mix(vec3(.049, .054, .073), vec3(.076, .079, .096), fadedBand);
    float tar = smoothstep(.045, .125, -repair);
    slate *= 1. - .37 * tar + .26 * smoothstep(.042, .11, repair);
    slate *= 1. - track * (.12 + .24 * rubber);
    diffuseColor.rgb = mix(diffuseColor.rgb, slate, urban * mix(.77, .29, streetNight));
  }
`;

export const pixelSidewalk = `
  if (pixelStreet) {
    float pale = smoothstep(-.025, .09, weather + .25 * tone + .08 * speck);
    vec3 concrete;
    if (slab) {
      concrete = mix(vec3(.167, .169, .185), vec3(.352, .301, .226), pale);
      float verge = smoothstep(.73, .91, across + .29 * stain + .12 * damp);
      concrete = mix(concrete, vec3(.129, .102, .065), .74 * verge);
      concrete *= .69 + .31 * smoothstep(.0, .11, edge);
    } else if (band < 2.5) {
      concrete = mix(vec3(.047, .042, .057), vec3(.141, .132, .144), smoothstep(.2, .72, across));
    } else {
      concrete = mix(vec3(.42, .37, .292), vec3(.55, .49, .38), pale);
      concrete *= 1. - .51 * smoothstep(.67, .94, across);
    }
    concrete *= 1. - .22 * crust * pocket;
    concrete = mix(concrete, vec3(.04, .036, .053), .84 * joint);
    diffuseColor.rgb = mix(diffuseColor.rgb, concrete, .74);
  }
`;
