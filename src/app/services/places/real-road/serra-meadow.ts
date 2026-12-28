export const slopeLight = (grade: string) =>
  `smoothstep(.19,.68, .89*field.r + .11*field.g + .06*smoothstep(.119,.178,${grade}))`;

export const breeze = (point: string) =>
  `sin(clock * 1.75 + dot(${point}, vec2(.4,.53)))`;

export const serraMeadow = `
  float foliageShade = 1. - smoothstep(.065,.144,vColor.g);
  #ifdef SERRA_PILOT
    foliageShade = max(foliageShade,clamp(canopyShade,0.,1.));
  #endif

  float footprint = max(length(dFdx(vGround)),length(dFdy(vGround)));
  float closeGrass = 1. - smoothstep(.075,.49,footprint);
  vec2 hill = vec2(vGround.x + .3*vGround.z, vGround.z - .42*vGround.x);
  vec4 strokes = texture2D(landFields, vec2(.055*hill.x+.023*vGround.y,.043*hill.y-.012*hill.x)+.006*tufts.rg);
  float wild = strokes.g-.5 + .49 * (strokes.b-.5) + .34 * (fleck.g-.5);

  float rise = smoothstep(.105,.163,grade);
  float rim = smoothstep(.042,.106,grade)*(1.-rise);
  float shoulder = clamp(vEarth,0.,1.);
  float patchTone = .54*field.r + .25*tufts.r + .21*strokes.r + .085*wild
    - .162*rise - .09*foliageShade + .127*rim + .081*(field.g-.5) - .12*shoulder;
  float dryField = smoothstep(.36,.77,field.g*.67 + tufts.b*.33 + .14*rim - .23*rise - .16*shoulder);
  float slopeMask = smoothstep(.005,.045,grade);
  float grazing = mix(smoothstep(.21,1.24,footprint),smoothstep(.18,.84,footprint),slopeMask);
  vec2 farUV = vec2(vGround.z-.35*vGround.x, 1.18*vGround.y-.186*vGround.x)*.035;
  vec3 sweep = texture2D(tuftMap,farUV).rgb;
  float plain = .392 + .16*rim + .22*(field.r-.5) + .14*(field.g-.5) + .23*wild;
  float slope = .353 + .311*rim + .04*(field.r-.5) - .055*rise + dot(sweep,vec3(.05,.09,-.15));
  patchTone = mix(patchTone,mix(mix(patchTone,plain,.95),slope,slopeMask),grazing);
  dryField = mix(dryField,.78+.22*sweep.g,grazing*slopeMask);
  vec2 bankUV = vec2(-hill.y*.108,.105*hill.x + .018*vGround.y) + .039*tufts.rg;
  float bankCover = smoothstep(.022,.123,grade);
  vec3 grassInk = texture2D(tuftMap,bankUV).rgb * bankCover;
  patchTone += .154 * closeGrass * (grassInk.r + grassInk.g - grassInk.b);
  float sunPatch = smoothstep(.481-.024*grazing,.536+.035*grazing,patchTone + .041*dryField);
  vec3 shade = mix(vec3(.075,.168,.033),vec3(.046,.126,.043),slopeMask);
  vec3 lowMeadow = mix(vec3(.013,.091,.064),shade,smoothstep(.344-.034*grazing,.402+.04*grazing,patchTone));
  vec3 highMeadow = mix(vec3(.14,.281,.04),mix(vec3(.28,.425,.072),vec3(.267,.432,.077),slopeMask),dryField);
  vec3 meadowTone = mix(lowMeadow,highMeadow,sunPatch);
  meadowTone *= .81 + .33*strokes.r + .11*sweep.g*grazing*slopeMask + .11*wild + .42*smoothstep(.27,.39,wild)*closeGrass;
  vec3 canopyTint = mix(vec3(1.),vec3(.48,.75,.84),foliageShade);
  meadowTone *= canopyTint;

  meadowTone += vec3(.054,.085,.012)*smoothstep(.54,.69,tufts.r + .34*wild) * (.4+.6*rim);

  vec4 erosion = texture2D(landFields,vec2(.078*hill.y+.061*vGround.y,.029*vGround.y)+.013*field.gb+.004*strokes.rg);
  float cut = smoothstep(.108,.218,grade) + .081*clamp(vRock,0.,1.) + .43*shoulder;
  float face = cut + .111*rise - .225 * slopeMask * smoothstep(.53,.755,strokes.r+.22*wild)
    + .19*(erosion.r-.5) + .13*(erosion.g-.5) + .087*wild - .31*(field.b-.5) - .11*(strokes.r-.5);
  face -= .40*smoothstep(.55,.76,strokes.r + .21*wild) * smoothstep(.186,.261,grade);
  face -= .085*smoothstep(.42,.73,strokes.r + .28*wild);
  face -= .63 * slopeMask * (1.-smoothstep(.46,.693,field.g+.1*wild)) * smoothstep(.077,.29,field.r) + .18 * grassInk.r * closeGrass;
  vec3 fronds = texture2D(tuftMap,vec2(-hill.y*.078+.012*hill.x,.073*hill.x+.018*vGround.y)+.213).rgb * bankCover;
  face -= closeGrass * (.11*fronds.r + .073*grassInk.b + .068*grassInk.g);
  float bank = smoothstep(.543,.607,face);
  float crease = .61*erosion.g + .24*erosion.r + .15*strokes.r + .12*wild + .35*(erosion.b-.5);
  vec3 clay = mix(vec3(.09,.063,.045),vec3(.227,.126,.052),smoothstep(.35,.43,crease));
  clay = mix(clay,vec3(.328,.184,.073),smoothstep(.57,.63,crease));
  clay = mix(vec3(.064,.049,.038),clay,smoothstep(.57,.721,face));

  float lip = slopeMask * smoothstep(.17,.41,cut-.33*(field.b-.5))*(1.-smoothstep(.49,.67,face));
  meadowTone += vec3(.046,.047,.002) * lip * smoothstep(.27,.71,tufts.r+.23*wild);
  meadowTone += (grassInk.r * vec3(.65,.505,.054) + grassInk.g * vec3(.088,.087,.008)) * closeGrass * (.34+.61*lip);
  meadowTone += closeGrass*(vec3(.18,.142,.017)*fronds.r + vec3(.082,.091,.006)*fronds.b);
  meadowTone *= 1. - .31*grassInk.b*closeGrass;
  float tuftShade = .59*grassInk.b + .41*fronds.b;
  float tuftCrest = .54*grassInk.r + .24*grassInk.g + .22*fronds.r;
  float wash = ${slopeLight('grade')} + .49*(strokes.r-.5) + .085*wild + .14*(tufts.r-.5)
    + .11*(sweep.g-sweep.b) - .18*rise + .14*closeGrass*(tuftCrest-tuftShade);
  vec3 under = mix(vec3(.019,.074,.05),vec3(.068,.164,.063),smoothstep(.03,.44,wash));
  under = mix(under,vec3(.113,.258,.061),smoothstep(.32,.64,wash));
  under = mix(under,vec3(.207,.395,.088),smoothstep(.61,.92,wash));
  under *= 1. - .24*tuftShade*closeGrass;
  under += mix(vec3(.021,.046,.009),vec3(.123,.13,.038),smoothstep(.32,.83,wash)) * tuftCrest * closeGrass;
  under *= canopyTint * (.97 + .19*(strokes.r-.5) + .054*wild);
  meadowTone = mix(meadowTone,under,.92*smoothstep(.005,.026,grade));
  vec2 inkUV = vec2(-hill.y, hill.x) * .142 + .035 * strokes.rg;
  vec4 shoots = texture2D(tuftMap,inkUV);
  float meadowPatch = smoothstep(.26,.73,.65*tufts.g+.35*strokes.r);
  float detailWeight = (1. - smoothstep(.04,.215,footprint)) * (.46 + .54*meadowPatch);
  meadowTone *= 1. + detailWeight * (.29*shoots.g - .38*shoots.r - .16*shoots.b);
  float blooms = (1.-shoots.a) * meadowPatch * (1.-smoothstep(.025,.09,footprint)) * (1.-shoulder);
  meadowTone = mix(meadowTone,vec3(.98,.87,.54)*canopyTint,blooms);
  if (placeWeight > 0.) {
    float light = placeLight(meadowTone);
    meadowTone = placeGrass(meadowTone);
    float cover = smoothstep(.47,.58,.46*field.b + .3*strokes.g + .24*tufts.r + .09*wild);
    meadowTone = mix(meadowTone,placeGround[3] * (.3 + 3.1*light),.86*cover);
    meadowTone = mix(meadowTone,placeBloom * (.45 + 1.2*light),blooms);
    clay = placeRamp(1.9*placeLight(clay),placeSoil[0],placeSoil[1],placeSoil[2]);
    surfaceColor = placeRamp(1.3*placeLight(surfaceColor),placeSoil[0],placeSoil[1],placeSoil[2]);
  }
  vec3 painted = mix(meadowTone,clay,bank);
  float rock = smoothstep(.53,.85,vRock) * smoothstep(.19,.35,grade);
  surfaceColor = mix(painted,surfaceColor,.045 + .82*rock);
  reliefHeight *= .22;
`;
