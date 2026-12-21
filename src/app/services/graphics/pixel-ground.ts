export const pixelGround = `
  if (pixelTerrain) {
    float footprint = max(length(dFdx(vGround)), length(dFdy(vGround)));
    float nearDetail = 1. - smoothstep(.095, .32, footprint);
    float weight = (1. - smoothstep(.28, 1.15, footprint)) * (1. - max(exposed, vRock));
    float roots = 1. - smoothstep(.065, .144, vColor.g);
    float speck = (tufts.b - .5) * nearDetail;
    float cover = .42 * field.r + .34 * tufts.r + .24 * fleck.g + .16 * speck - .14 * roots;
    float brokenEdge = earth + .28 * (tufts.r - .58) + .23 * (fleck.g - .5) + .28 * speck;
    #ifdef BANK_TRIAL
      if (weight > 0. && vRock == 0. && exposed == 0. && vEarth > 0. && vEarth < 1.
          && earth > 0. && earth < 1. && brokenEdge > .04 && brokenEdge < .58) {
        // Local SP-123 survey Z, outside town, bridge and tunnel sectors.
        float dryRoad = smoothstep(1200., 1280., vGround.z) - smoothstep(3220., 3300., vGround.z)
                      + smoothstep(4100., 4180., vGround.z) - smoothstep(10120., 10200., vGround.z);
        float edgeBand = smoothstep(.04, .16, brokenEdge) * (1. - smoothstep(.42, .58, brokenEdge));
        float mixedSoil = 4. * earth * (1. - earth);
        float bankMix = dryRoad * edgeBand * mixedSoil * smoothstep(0., .15, vEarth) * (1. - smoothstep(.85, 1., vEarth));
        brokenEdge += .08 * bankMix * (tufts.r - fleck.g);
      }
    #endif
    #ifdef MEADOW_TRIAL
      if (feature.a == 0. && max(vEarth, vRock) <= 0. && earth == 0. && exposed == 0.) {
        float distanceMix = smoothstep(.05, .19, footprint);
        float interior = 1. - smoothstep(.02, .04, brokenEdge);
        float clearing = .56 * field.r + .08 * field.g + .36 * tufts.r;
        float broad = .5 + 1.05 * (clearing - .5) - .12 * roots - .045 * smoothstep(.01, .09, grade);
        float blend = distanceMix * interior;
        cover = mix(cover, broad, blend);
        float farWeight = 1. - smoothstep(.75, 1.8, footprint);
        surfaceColor = mix(surfaceColor, pasture, .65 * blend * farWeight);
      }
    #endif
    float moss = smoothstep(.29, .39, cover);
    float sunlit = smoothstep(.56, .63, cover);
    vec3 meadowColor = mix(vec3(.027, .074, .054), vec3(.074, .138, .054), moss);
    meadowColor = mix(meadowColor, vec3(.149, .184, .056), sunlit);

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
