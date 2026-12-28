export const forestPaint = `
  if (camposAnime > 0. && plant != 3. && plant != 5.) {
    float green = smoothstep(-.009, .011, diffuseColor.g - diffuseColor.r);
    float light = dot(outgoingLight, vec3(.25,.67,.08));
    float middle = smoothstep(.014,.034,light);
    float crownLight = smoothstep(.064,.098,light);
    float tip = smoothstep(.14,.21,light);
    float season = 0.;
    #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
      season = smoothstep(.86,1.95,vColor.r/max(.001,vColor.b));
    #endif
    vec3 family = plant == 0. ? vec3(.73,.93,1.07) : plant == 1. ? vec3(.79,.90,1.06) : vec3(1.18,1.06,.84);
    family *= mix(vec3(.80,1.,1.15),vec3(1.29,1.07,.76),season);
    vec3 leafInk = mix(vec3(.005,.014,.023),family*vec3(.021,.068,.038),middle);
    leafInk = mix(leafInk,family*vec3(.112,.197,.057),crownLight);
    leafInk = mix(leafInk,family*vec3(.313,.38,.097),tip);
    #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
      leafInk = mix(leafInk,.72 * placeLight(leafInk) * vColor.rgb,placeWeight);
    #endif
    vec3 trunkInk = mix(vec3(.014,.012,.021),vec3(.149,.079,.041),smoothstep(.018,.061,light));
    trunkInk += vec3(.19,.128,.047)*smoothstep(.085,.16,light);
    float lift = camposAnime * (1. - .90 * forestNight) * (plant < 3. ? .79 : .57);
    outgoingLight = mix(outgoingLight, mix(trunkInk,leafInk,green),lift);
  }
`;

export const forestMist = `
  #ifdef USE_FOG
    if (camposAnime > 0.) {
      float dist = length(vViewPosition);
      float mist = smoothstep(230., 2080., dist);
      float farMix = smoothstep(100., 450., dist);
      vec3 air = mix(vec3(.008,.019,.048), vec3(.049,.109,.146), 1. - forestNight);
      vec3 ink = mix(outgoingLight,air,.11 + .67 * farMix);
      ink = mix(ink,fogColor,.36 * mist);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, ink, camposAnime * farMix);
    }
  #endif
`;
