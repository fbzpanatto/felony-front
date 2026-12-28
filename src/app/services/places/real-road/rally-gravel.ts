import * as THREE from 'three';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { brushStrokes, stoneFlecks } from './serra-asphalt';
import type { RoadSection } from './real-road';
import { carveGravel, type RallyRoad } from './rally-deck';
import type { Strip } from './road-border';

export const RALLY_LABEL = 'Fafe';

// Granite sand with ruts and holes darkened from the real relief, a loose crown and loose edges; replaces the asphalt pigment.
export const rallyGravel = `
    ${brushStrokes}
    ${stoneFlecks}
    float side = vPavement.z;
    float wander = .38 * drag.r + .19 * patches.g;
    float sealedRoad = 1. - smoothstep(.03, .18, roadBase.r - roadBase.b);
    float shoulderDust = smoothstep(radius - .85, radius + .12, across + .25 * grain.g + .3 * mottling);
    float rut = smoothstep(.004, .045, -vRelief);
    float ridge = smoothstep(.008, .05, vRelief);
    float crown = 1. - smoothstep(.2, .55, abs(side + wander));
    float loose = smoothstep(radius - 1.3, radius - .1, across + .4 * grain.g);
    float wear = smoothstep(-.4, .24, .1 + .4 * patches.g - .24 * drag.g + .14 * grain.g);
    vec3 dirt = mix(vec3(.40, .205, .092), vec3(.66, .445, .235), .36 * crown + .39 * loose + .2 * stroke + .13 * wear);
    dirt = mix(dirt, vec3(.235, .109, .052), rut * (.3 + .48 * wear + .24 * tooth.r));
    dirt *= 1. + .25 * mottling + .16 * grit + .15 * stroke - .1 * flick;
    dirt = mix(dirt, vec3(.155, .083, .047), .85 * smoothstep(.034, .062, -vRelief + .014 * mottling));
    dirt = mix(dirt, vec3(.72, .505, .285), .5 * ridge);
    dirt = mix(dirt, vec3(.73, .57, .36), fleck * (1. - .6 * rut));
    float fray = texture2D(aggregateMap, metres.yy / vec2(23., 9.) + sign(metres.x) * .31).g - .5;
    float turf = smoothstep(radius - .5, radius + .1, across + 1.9 * fray + .35 * grain.g + .2 * streak);
    vec3 edge = vec3(.47, .29, .125) * (1. + .2 * mottling + .15 * grit);
    dirt = mix(dirt, edge, smoothstep(radius - .9, radius, across + .5 * fray));
    dirt = mix(dirt, vec3(.215, .255, .065) * (1. + .4 * mottling + .34 * grit), .85 * turf);
    vec3 tar = vec3(.117,.126,.143) * (1. + .23 * mottling + .29 * grit + .08 * stroke - .32 * rut);
    tar = mix(tar, vec3(.22,.21,.205), fleck * .58);
    diffuseColor.rgb = mix(dirt, tar, sealedRoad * (1. - .72 * shoulderDust)) * mix(vec3(1.), mix(inkFill, inkKey, .58 * inkLowSun), .25);
    asphaltWear = sealedRoad * .6;
`;

// Loose soil spilling from the road edge into the grass.
export const rallyVerge = `
    float lobes = texture2D(aggregateMap, metres.yy / vec2(41., 67.) + sign(metres.x) * .23).g - .5;
    float spill = smoothstep(-.08, .5, vPavement.z * .62 - .35 + 3.1 * lobes + .4 * grain.g + .38 * patches.g + .27 * streak);
    float ditch = smoothstep(.02, .09, -vRelief);
    float rim = 1. - smoothstep(0., .5, vPavement.z);
    float fray = texture2D(aggregateMap, metres.yy / vec2(23., 9.) + sign(metres.x) * .31).g - .5;
    spill = max(spill, rim * smoothstep(-.5, .1, 1.9 * fray + .35 * grain.g + .2 * streak));
    float tips = smoothstep(.05, .19, .54 * grain.g + .44 * streak - .22 * grit);
    vec3 blades = mix(vec3(.105, .149, .036), vec3(.36, .403, .098), tips) * (.89 + .4 * mottling + .34 * grit);
    vec3 soil = mix(vec3(.47, .29, .125), vec3(.35, .21, .08), smoothstep(.2, 1.9, vPavement.z)) * (.9 + .2 * mottling + .15 * grit);
    diffuseColor.rgb = mix(soil, blades, spill * (.84 + .13 * patches.g)) * (1. - .38 * ditch);
`;

export const openVerges = (_: RoadSection, __: -1 | 1) => true;

export function grassBank(a: RoadSection, b: RoadSection, edge: number, strip: Strip, grass: THREE.Color) {
  const side = Math.sign(edge);
  function ridge(s: RoadSection) {
    const wave = .5 + .32 * Math.sin(s.meters * .36 + side) + .18 * Math.sin(s.meters * 1.45);
    const base = side * s.radius + edge;
    return { base, crest: base + side * (.37 + .49 * wave), rise: .12 + .25 * wave };
  }
  const x = ridge(a), z = ridge(b);
  strip(x.base,x.crest,z.base,z.crest,grass,0,x.rise,side < 0,0,z.rise);
  strip(x.crest,x.base+side*1.38,z.crest,z.base+side*1.38,grass,x.rise,-1.2,side < 0,z.rise,-1.2);
}

const dirt = new THREE.Color(0xb17c51);

export function* illustrateGravel(root: THREE.Object3D, deck: THREE.Mesh, anime: THREE.Material,
  road: RallyRoad, spans: readonly number[]): Generator<void, void, void> {
  const colors = deck.geometry.getAttribute('color');
  const strip = deck.geometry.getAttribute('pavement');
  for (let k = 0; k < colors.count; k++) {
    if (strip.getW(k) > 0 && !road.tarmac?.(strip.getY(k))) {
      colors.setXYZ(k, dirt.r, dirt.g, dirt.b);
    }
  }
  yield* carveGravel(deck, road, spans);
  const original = deck.material;
  onChunkView(root, (_, __, ___, ____, _____, ______, view) => deck.material = view.anime ? anime : original);
}
