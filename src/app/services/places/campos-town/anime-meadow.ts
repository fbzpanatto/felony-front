export const hillsidePaint = `
  if (camposAnime > 0.) {
    float foot = max(length(dFdx(vGround)),length(dFdy(vGround)));
    float nearby = 1. - smoothstep(.034,.19,foot);
    float group = .56 * field.r + .26 * field.g + .18 * tufts.r + .09 * (fleck.r - .5);
    float shade = smoothstep(.30,.41,group + .077 * (field.b - .5));
    float light = smoothstep(.54,.665,group + .12 * (dry - .5));
    vec3 greens = mix(vec3(.027,.082,.057),vec3(.081,.161,.054),shade);
    greens = mix(greens,vec3(.177,.231,.081),light);
    greens *= clamp(.62 + 2.55 * vColor.rgb,vec3(.59),vec3(1.24));
    float dash = smoothstep(.61,.72,fleck.g + .40 * blades);
    greens *= .89 + .19 * pastureMix + nearby * (.28 * dash + .45 * blades);
    vec3 bankColor = mix(soil * vec3(.84,.89,1.06),soil * vec3(1.24,1.03,.86),smoothstep(.41,.59,field.g));
    vec3 paint = mix(greens,bankColor,earth);
    float fade = camposAnime * (1. - exposed) * (.79 - nearby * .24);
    surfaceColor = mix(surfaceColor,paint,fade);
  }
`;
