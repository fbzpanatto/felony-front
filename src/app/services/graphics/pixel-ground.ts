export const pixelGround = `
  if (pixelTerrain) {
    float footprint = max(length(dFdx(vGround)), length(dFdy(vGround)));
    float nearDetail = 1. - smoothstep(.095, .32, footprint);
    float weight = (1. - smoothstep(.28, 1.15, footprint)) * (1. - max(exposed, vRock));
    float roots = 1. - smoothstep(.065, .144, vColor.g);
    float speck = (tufts.b - .5) * nearDetail;
    float cover = .42 * field.r + .34 * tufts.r + .24 * fleck.g + .16 * speck - .14 * roots;
    float moss = smoothstep(.29, .39, cover);
    float sunlit = smoothstep(.56, .63, cover);
    vec3 meadowColor = mix(vec3(.027, .074, .054), vec3(.074, .138, .054), moss);
    meadowColor = mix(meadowColor, vec3(.149, .184, .056), sunlit);

    float brokenEdge = earth + .28 * (tufts.r - .58) + .23 * (fleck.g - .5) + .28 * speck;
    float border = smoothstep(.04, .31, brokenEdge);
    vec3 groundColor = mix(meadowColor, vec3(.178, .144, .058), border);
    groundColor = mix(groundColor, vec3(.19, .092, .049), smoothstep(.41, .58, brokenEdge));
    float tips = smoothstep(.65, .78, tufts.b + .38 * (fleck.g - .5)) * nearDetail;
    float litter = max(roots, .57 * border);
    vec3 accent = mix(vec3(.265, .309, .064), vec3(.58, .162, .024), litter);
    groundColor = mix(groundColor, accent, tips * (.18 + .67 * litter));
    surfaceColor = mix(surfaceColor, groundColor, .7 * weight);
  }
`;
