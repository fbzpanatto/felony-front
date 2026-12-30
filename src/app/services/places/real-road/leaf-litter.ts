const TAU = 2 * Math.PI;
const fract = (value: number) => value - Math.floor(value);

/** How high the leaves lie against the rail, from 0 to 1. `leafLitter` paints the same heaps, so both must agree. */
export function leafHeap(side: number, meters: number): number {
  const turn = .3 * side;
  const wave = .5 + .32 * Math.sin(TAU * fract(meters / 27 + turn)) + .24 * Math.sin(TAU * fract(meters / 11.3 - 1.7 * turn));
  const t = Math.min(1, Math.max(0, (wave - .12) / .76));
  return t * t * (3 - 2 * t);
}

/**
 * Fallen leaves that wind and traffic pushed against the rail, printed on the pavement to any distance.
 * `gap` is a GLSL expression for the metres left to the rail. Campos has no leaves.
 */
export const leafLitter = (gap: string) => `
  if (placeWeight > 0.) {
    float leafGap = ${gap}, leafTurn = .3 * sign(metres.x);
    vec2 leafWave = sin(6.2832 * fract(metres.y / vec2(27.,11.3) + leafTurn * vec2(1.,-1.7)));
    float heap = smoothstep(.12,.88,.5 + dot(leafWave,vec2(.32,.24)));
    vec2 leafEdges = texture2D(leafMap,vec2(metres.y / leafSpan,.5)).rg;
    float leafSpot = mix(1.,metres.x > 0. ? leafEdges.g : leafEdges.r,leafSpotted);
    heap *= leafSpot;
    float leafRich = leafSpotted * smoothstep(.55,.95,leafSpot);
    float leafCover = 1. - smoothstep(.12,.35 + 1.05 * heap + .8 * leafRich,leafGap + .5 * grain.g + .16 * grit);
    leafCover *= mix(1.,.6,placeConcrete) * (.45 + .55 * heap) * smoothstep(0.,.4,leafSpot);
    vec2 leafCell = metres / vec2(.15,.17);
    leafCell += .35 * sin(leafCell.yx * 1.7);
    float leafDetail = 1. - smoothstep(.25,.9,max(fwidth(leafCell.x),fwidth(leafCell.y)));
    vec3 leafDice = fract(vec3(floor(leafCell).xyx) * vec3(.1031,.1030,.0973));
    leafDice += dot(leafDice,leafDice.yzx + 33.33);
    leafDice = fract((leafDice.xxy + leafDice.yzz) * leafDice.zyx);
    vec2 leafAt = fract(leafCell) - .5 + .3 * (leafDice.yz - .5);
    leafAt = abs(mat2(.8,.6,-.6,.8) * leafAt) * mix(vec2(1.,1.7),vec2(1.7,1.),step(.5,leafDice.x));
    float leafBlade = 1. - smoothstep(.36,.44,leafAt.x + leafAt.y * .7);
    vec3 leafMean = .4 * placeBloom + .35 * placeHills[1] + .25 * placeHills[2];
    vec3 leafInk = leafDice.x < .4 ? placeBloom : leafDice.x < .75 ? placeHills[1] : placeHills[2];
    leafInk *= (.62 + .5 * leafDice.y) * mix(.34,1.,leafBlade);
    float leafMask = mix(leafCover,step(leafDice.z,leafCover * 1.15) * mix(.55,1.,leafBlade),leafDetail);
    // Older leaves lie damp and dull under the loose ones.
    diffuseColor.rgb = mix(diffuseColor.rgb,.8 * mix(leafMean * .85,leafInk,leafDetail),.9 * leafMask);
  }
`;
