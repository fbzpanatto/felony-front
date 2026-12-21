export const ridgeFunctions = `
  uniform float serraAnime;

  float serraSummit(vec2 bearing, vec2 peak, float width) {
    float slope = clamp(1. - (1. - dot(bearing, peak)) / width, 0., 1.);
    return slope * slope;
  }

  // Intersect concentric ridges in world space so travel changes their parallax, not their shape.
  vec2 ridgeBearing(vec2 bearing, vec2 shift) {
    float along = dot(shift,bearing);
    return shift + bearing * (sqrt(max(0.,1.-dot(shift,shift)+along*along)) - along);
  }
`;

export const ridgeProfile = `
    vec3 eye = cameraPosition + skyOrigin;
    vec2 ground = (eye.xz - vec2(1800., -39200.)) / 1000.;
    float altitude = clamp((eye.y + 280.) / 1000., -.72, .54);
    vec2 bearing = dir.xz / max(length(dir.xz),.001);
    vec2 farD = ridgeBearing(bearing, ground * .022);
    vec2 midD = ridgeBearing(bearing, ground * .032);
    vec2 nearD = ridgeBearing(bearing, ground * .043);

    float farNoise = texture2D(ridgeMap, farD * 1.21).r - .5;
    float midNoise = texture2D(ridgeMap, midD * 1.77).r - .5;
    float nearNoise = texture2D(ridgeMap, nearD * 1.6).r - .5;
    float back = .177 + .067 * serraSummit(farD,vec2(.362,.932),.09)
      + .036 * serraSummit(farD,vec2(-.999,.044),.297) + .049 * serraSummit(farD,vec2(.39,-.921),.46)
      + .059 * farNoise - .032 * altitude;
    float middle = .125 + .126 * serraSummit(midD,vec2(.749,.663),.14)
      + .058 * serraSummit(midD,vec2(.211,.977),.085)
      + .056 * serraSummit(midD,vec2(-.193,.981),.063) + .083 * serraSummit(midD,vec2(-.891,-.454),.28)
      + .085 * serraSummit(midD,vec2(.836,-.549),.255) + .029 * midNoise - .048 * altitude;
    float shoulder = .278 - .353 * sqrt(.004 + 2. * (1. - dot(nearD,vec2(.86,.51))));
    float highPeak = .261 - .34 * sqrt(.004 + 2. * (1. - dot(nearD,vec2(.946,.324))));
    float lowPeak = .168 - 2.08 * (1. - dot(nearD,vec2(-.148,.989)));
    float front = max(.101 + .106 * serraSummit(nearD,vec2(-.625,-.781),.36)
      + .061 * serraSummit(nearD,vec2(.63,-.777),.277), max(highPeak,lowPeak));
    float shift = .021 * nearNoise - .056 * altitude;
    front += shift;
    shoulder += shift;

    float tree = texture2D(canopyMap, nearD * 3.2).r;
    float forest = .034 + .091 * serraSummit(nearD,vec2(.936,.352),.18) + .059 * serraSummit(nearD,vec2(-.37,.929),.14)
      + .063 * texture2D(ridgeMap, nearD * .98).r - .055 * altitude + .009 * tree;
`;

export const serraRidges = `
  ${ridgeFunctions}
  vec3 serraHorizon(vec3 sky, vec3 dir, float h, float az, vec3 sun, float sunVis) {
    ${ridgeProfile}
    float aa = .00165;
    vec4 mask = smoothstep(vec4(h-aa),vec4(h+aa),vec4(back,middle,shoulder,front));
    float woods = smoothstep(h-aa,h+aa,forest);
    float visible = max(max(mask.x,mask.y),max(mask.z,max(mask.w,woods)));
    if (visible <= 0.) return sky;

    vec2 side = vec2(-nearD.y,nearD.x);
    vec2 uv = nearD + (side * -1.41 + nearD * 1.16) * (.23 - h);
    float folds = texture2D(ridgeMap, uv * 3.23).r;
    float detail = texture2D(ridgeMap, uv * 12.3).r;
    float sunSide = dot(sun.xz,side);
    float brush = texture2D(ridgeMap, uv * 21. + nearD * h * 9.).r;
    float angle = folds + .37 * (detail-.5) + .22 * (brush-.5) + .066 * sunSide;

    float day = 1. - smoothstep(.23,.98,night);
    float amber = twilight(sun.y) * (.52+.48*az);
    vec3 farTone = mix(vec3(.185,.378,.704),vec3(.38,.182,.293),amber);
    float echo = .19 + .049 * farNoise - .19 * (1. - dot(farD,vec2(.47,.883))) - .032 * altitude;
    farTone *= 1. - .17 * smoothstep(h-aa,h+aa,echo + .009 * (folds-.5));
    float drop = front - h;
    float fleck = brush-.5 + .58 * (detail-.5);
    // Anchor the bristle pattern to the local crest as the camera climbs.
    float grain = texture2D(ridgeMap, nearD * (2.86 + 7. * drop) + side * .325).r - .5;
    float paint = grain + .30 * fleck + .086 * sunSide;
    float cut = smoothstep(.44,.484,folds+.10*fleck+.023*sunSide + .06*midNoise);
    vec3 blue = mix(vec3(.047,.15,.292),vec3(.092,.227,.416),cut);
    blue = mix(blue,farTone,.045 + .35 * smoothstep(0.,.15,middle-h));
    vec3 flank = mix(vec3(.03,.118,.155),vec3(.061,.179,.156),smoothstep(-.015,.055,paint));

    float cap = .025 + .025 * (angle-.49) + .009 * fleck + .012 * grain;
    float depth = drop - .018 * grain - .007 * fleck;
    float light = smoothstep(-.215,-.128,paint) * smoothstep(-.002,.002,cap-depth)
      * smoothstep(.002,.006,depth+.012*(folds-.55));
    vec3 grass = mix(vec3(.182,.305,.087),vec3(.296,.238,.068),amber);
    float edge = smoothstep(-.34,-.13,paint) * smoothstep(-.003,.003,cap-depth+.009);
    float crestHeight = smoothstep(.131,.193,front + altitude*.056);
    vec3 hill = mix(flank,grass,(.25*edge + .75*light)*sunVis*(.22+.78*crestHeight));

    float split = .035 - drop + .014 * fleck - .031 * grain;
    float accent = smoothstep(-.002,.002,split) * (1. - smoothstep(.006,.012,split));
    hill = mix(hill,grass,.79 * accent * sunVis * smoothstep(.23,.52,angle));

    float fold = .237 - .72 * sqrt(.004 + 2. * (1. - dot(nearD,vec2(.895,.446))));
    float ledge = max(fold,.168 - 12. * (1. - dot(nearD,vec2(.965,.263))));
    ledge += .008 * fleck + .013 * grain - .056 * altitude;
    float stroke = smoothstep(h-.002,h+.002,ledge) * smoothstep(ledge-.044,ledge-.035,h+.014*fleck);
    hill = mix(hill,vec3(.092,.13,.134),.73*stroke);
    hill = mix(hill,blue,.38 * smoothstep(.03,.17,drop));

    float spurDepth = shoulder-h + .013*fleck + .009*(angle-.5);
    float spurLight = smoothstep(.002,.007,spurDepth) * (1. - smoothstep(.026,.03,spurDepth))
      * smoothstep(.16,.32,.64-folds+.21*fleck);
    vec3 spur = mix(flank,grass,spurLight*sunVis);

    vec3 mountain = mix(farTone,blue,mask.g);
    mountain = mix(mountain,mix(spur,blue,.35),mask.b);
    mountain = mix(mountain,hill,mask.a);
    vec3 copse = mix(vec3(.019,.064,.064),vec3(.041,.115,.074),smoothstep(.464,.574,angle+.18*(tree-.5)+.61*(brush-.5)));
    float grove = forest - .042 + .085 * nearNoise + .012 * (brush-.5);
    float mist = .28 * (1. - smoothstep(.0,.125,h));
    copse = mix(copse,flank,.42 * smoothstep(grove-aa,grove+aa,h));
    mountain = mix(mountain,mix(copse,blue,mist),woods);
    float veil = .16 * smoothstep(.02,.13,drop) + .09 * az;
    mountain = mix(mountain,farTone,veil * sunVis);
    mountain = mix(mountain,mountain * vec3(1.16,.65,1.06) + vec3(.041,.012,.034),amber);
    mountain = mix(vec3(.003,.009,.022) + mountain * .032,mountain,day);
    return mix(sky,mix(mountain,hazeColor,smoothstep(.0,.21,-h)),visible);
  }
`;
