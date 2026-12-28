import { CANOPY_TILE, SLIM } from './canopy-map';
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
  uniform sampler2D canopy;
  /** The drawn forest, standing upright on the two steep planes and laid flat on the valley floor. */
  vec4 canopyAt(vec3 site, vec3 normal, float dice) {
    vec3 at = site / ${CANOPY_TILE.toFixed(1)};
    vec3 side = abs(normal) * vec3(1.,.62,1.) + .16 * (dice - .5) * vec3(1.,0.,-1.);
    side = max(side - .82 * max(side.x,max(side.y,side.z)),0.);
    side /= side.x + side.y + side.z;
    // Both the flat and the upright sheets run a little faster than the height, as slopes are longer than they are tall.
    return side.x * texture2D(canopy,vec2(at.z,1.25 * at.y)) + side.z * texture2D(canopy,vec2(at.x + .37,1.25 * at.y))
      + side.y * texture2D(canopy,at.xz + .61);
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
    vec4 tree = canopyAt(site,normal,stand.r);
    float detail = 1. - smoothstep(900.,4200.,distanceM);
    float power = sqrt(inkEnergy.x);
    float sun = dot(normal,inkDirection) * power;
    // Light on the hill, then on each crown: its open top, the side that faces the sun and the strokes of its leaves.
    float hill = smoothstep(-.12,.5,sun + .3 * (stand.g - .5));
    vec3 across = abs(normal.x) > abs(normal.z) ? vec3(0.,0.,1.) : vec3(1.,0.,0.);
    float facing = (tree.a - .5) * 2. * dot(across,inkDirection);
    float open = tree.g * (.8 + .4 * facing);
    float tone = tree.r + .2 * facing + .12 * (tree.g - .5);
    float dice = tree.b, slim = 1. - step(mix(${SLIM.haruna.toFixed(2)},${SLIM.rastro.toFixed(2)},placeLowland.y),dice);
    float turn = clamp(.5 + 1.5 * (stand.g - .5) + .7 * (dice - .5),0.,1.);
    vec3 leaf = mix(placeHills[1],placeHills[2],turn);
    if (placeLowland.y > 0.) {
      leaf = mix(leaf,placeBloom * .42,step(.955 - .05 * step(.55,stand.b),dice));
      leaf = mix(leaf,placeHills[2] * vec3(1.35,1.05,.8),slim);
    } else {
      leaf = mix(leaf,mix(placeHills[3],placeHills[2] * vec3(1.1,1.15,.8),step(.62,fract(dice * 9.))),slim);
    }
    leaf *= mix(1.15,1.75,placeLowland.y);
    vec3 deep = placeHills[0] * .7;
    vec3 paint = mix(deep,leaf * .5,smoothstep(.2,.34,tone));
    paint = mix(paint,leaf,smoothstep(.42,.56,tone));
    paint = mix(paint,leaf * 1.45 + vec3(.03,.035,.004),smoothstep(.7,.82,tone));
    paint = mix(deep,paint,smoothstep(.02,.5,open));
    float bands = hill * mix(.62,smoothstep(.12,.5,open) * smoothstep(.25,.6,tone),.35 + .65 * detail);
    float cliff = smoothstep(.46,.66,1. - normal.y + .3 * (stand.b - .5));
    if (placeLowland.y > 0.) paint = mix(paint,placeHills[3] * (.5 + 1.1 * crowns.g),cliff);
    paint *= mix(inkFill * vec3(.62,.82,.8) * inkEnergy.y,inkKey,bands * power);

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
