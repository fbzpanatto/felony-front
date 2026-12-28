import { placeTones } from '../../graphics/serra-place';

/** Lifts the lowland to a flat bank of cloud once it is far enough not to touch the road. */
export const cloudSheet = `
  vec2 reach = (modelMatrix * vec4(position,1.)).xz - cameraPosition.xz;
  float sheet = placeLowland.y * smoothstep(1300.,2700.,length(reach));
  cloudBank = vec2(placeLowland.x - vSite.y,sheet);
  point.y += max(0.,cloudBank.x) * sheet;
`;

/** Forest, cliffs and lowland of the other mountains on the real relief; Campos keeps reliefPaint. */
export const placeRelief = `
  ${placeTones}
  varying vec2 cloudBank;
  // Nearest crown: offset from its centre in crown widths, then its own dice.
  vec3 nearestCrown(vec2 p) {
    vec2 corner = floor(p - .5);
    vec3 nearest = vec3(9.,9.,0.);
    for (int i = 0; i < 4; ++i) {
      vec2 cell = corner + vec2(i & 1,i >> 1);
      vec3 dice = fract(vec3(cell.xyx) * vec3(.1031,.1030,.0973));
      dice += dot(dice,dice.yzx + 33.33);
      vec2 seed = fract((dice.xx + dice.yz) * dice.zy);
      vec2 offset = p - cell - .2 - .6 * seed;
      if (dot(offset,offset) < dot(nearest.xy,nearest.xy)) nearest = vec3(offset,fract(seed.x * 7.31 + seed.y));
    }
    return nearest;
  }
  float townLight(vec2 site, float size) {
    vec2 cell = floor(site / size), spot = fract(site / size) - .5;
    vec3 dice = fract(vec3(cell.xyx) * vec3(.1031,.1030,.0973));
    dice += dot(dice,dice.yzx + 33.33);
    vec2 seed = fract((dice.xx + dice.yz) * dice.zy);
    vec2 blur = fwidth(site / size);
    vec2 gap = abs(spot - (seed - .5) * .7);
    vec2 shape = 1. - smoothstep(vec2(.03),vec2(.07) + blur,gap);
    return shape.x * shape.y * step(.42,seed.x) * (.4 + .6 * seed.y) / (1. + 4. * max(blur.x,blur.y));
  }
  vec3 placeRelief(sampler2D fields, vec3 horizon, vec3 normal, vec3 site, float distanceM) {
    float day = 1. - smoothstep(.08,.97,valleyLight.w);
    vec2 uv = (site.xz + site.y * vec2(.42,-.51)) * .0014;
    vec4 field = texture2D(fields,uv), stand = texture2D(fields,uv * 3.4 + .021 * field.rg);
    vec4 crowns = texture2D(fields,uv * 11.3 + .05 * stand.rg);
    vec2 tree = site.xz / 13.;
    vec3 crown = nearestCrown(tree);
    float detail = 1. - smoothstep(.22,.8,max(length(dFdx(tree)),length(dFdy(tree))));
    detail *= .3 + .7 * day;
    float brush = dot(stand,vec4(.3,.24,.16,.06)) + dot(crowns.rgb,vec3(.12,.1,.08));
    float sun = dot(normal,inkDirection) * sqrt(inkEnergy.x);
    float lit = smoothstep(.02,.86,.75 * sun + .26 + (brush - .5) * .8);
    lit += detail * (.3 + .55 * dot(crown.xy,normalize(inkDirection.xz + 1e-4)) - 1.5 * dot(crown.xy,crown.xy));
    float bands = .58 * smoothstep(.16,.3,lit) + .42 * smoothstep(.55,.68,lit);
    float turn = mix(.5 + 1.5 * (stand.g - .5),step(.5,.3 + .4 * crown.z + 1.1 * (stand.g - .4)),.8 * detail);
    vec3 leaf = mix(placeHills[1],placeHills[2],clamp(turn,0.,1.));
    float cliff = smoothstep(.46,.66,1. - normal.y + .3 * (stand.b - .5));
    float evergreen = smoothstep(.5,.57,.62 * field.b + .38 * stand.r + .16 * detail * (crown.z - .5));
    leaf = mix(leaf,placeHills[3],placeLowland.y > 0. ? cliff : evergreen);
    vec3 paint = mix(placeHills[0],leaf,bands) * mix(inkFill * inkEnergy.y,inkKey,bands * sqrt(inkEnergy.x));

    float low = (1. - placeLowland.y) * smoothstep(120.,-60.,site.y - placeLowland.x + 130. * (stand.g - .5));
    float town = smoothstep(.44,.6,.65 * field.r + .35 * stand.g);
    vec3 fields_ = mix(vec3(.2,.215,.13),vec3(.4,.4,.41),town * smoothstep(.42,.55,crowns.g));
    paint = mix(paint,fields_ * mix(inkFill,inkKey,.6),low);

    float far = smoothstep(500.,17000.,distanceM);
    vec3 haze = mix(placeAir,horizon,.3 * far);
    paint = mix(paint,haze,.09 * smoothstep(200.,900.,distanceM) + .83 * sqrt(far));

    vec3 night = mix(vec3(.004,.008,.02),vec3(.011,.02,.042),bands) + horizon * .5 * sqrt(far);
    float lamps = townLight(site.xz,120.) + .8 * townLight(site.zx + 71.,210.) + .12 * town;
    night += low * (.25 + .75 * town) * lamps * mix(vec3(2.3,1.32,.52),vec3(1.5,1.72,2.),step(.62,crowns.b)) * exp(-distanceM / 21000.);
    paint = mix(night,paint,day);

    if (placeLowland.y > 0.) {
      float edge = cloudBank.x + 130. * (field.r - .5) + 70. * (stand.g - .5);
      float bank = smoothstep(-12.,46.,edge) * smoothstep(.1,.7,cloudBank.y);
      vec2 drift = site.xz * .00021;
      vec4 puffs = texture2D(fields,drift + .03 * field.rg), wisps = texture2D(fields,drift * 5.7);
      float relief = .62 * puffs.r + .38 * wisps.g;
      vec3 cloud = mix(vec3(.38,.53,.8),vec3(.7,.82,.98),smoothstep(.36,.45,relief));
      cloud = mix(cloud,vec3(1.08,1.06,1.03),smoothstep(.5,.57,relief + .1 * sun));
      cloud = mix(cloud,mix(haze,horizon,.6) * 1.1,.6 * sqrt(far));
      cloud = mix(mix(vec3(.013,.024,.055),vec3(.045,.068,.125),smoothstep(.42,.56,relief)),cloud,day);
      paint = mix(paint,cloud,bank);
    }
    return paint;
  }
`;
