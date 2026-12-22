import * as THREE from 'three';
import { bindSceneInk } from '../../graphics/anime-light';
import { pixelAsphaltSurface } from '../../graphics/pixel-surface';
import { ROAD_DEPTH } from '../../graphics/road-depth';
import { aggregateMap, dryPavement } from '../../places/real-road/pavement-finish';
import { brushStrokes, stoneFlecks } from '../../places/real-road/serra-asphalt';

const markings = `
  float finish = station - floor(station / lapLength + .5) * lapLength;
  float ahead = startLine - finish;
  float grid = floor((ahead + 1.) / 8.);
  float slot = ahead - grid * 8.;
  float column = (mod(grid, 2.) - .5) * .94 * halfWidth;
  float acrossBox = abs(metres.x - column);
  float aa = clamp(.52 * fwidth(metres.y), .01, .45);
  float endLine = 1. - smoothstep(.23-aa, .23+aa, abs(ahead));
  float stripe = 1. - smoothstep(.71-aa, .71+aa, abs(finish));
  float tile = mod(floor(metres.x / .42) + floor((finish + .63) / .42), 2.);
  float flag = mix(tile, .5, smoothstep(.1, .37, max(fwidth(metres.x), aa)));
  vec3 checker = mix(vec3(.009,.016,.034), paintWhite, max(flag, smoothstep(.595,.635,abs(finish))));
  diffuseColor.rgb = mix(diffuseColor.rgb, checker, stripe);
  if (grid >= 1. && grid <= 22.) {
    float ends = 1. - smoothstep(.073-aa, .073+aa, abs(slot));
    float sides = 1. - smoothstep(.066-feather, .066+feather, abs(acrossBox-1.53));
    float bar = ends * (1. - smoothstep(1.53, 1.64, acrossBox));
    float ears = sides * smoothstep(-.08,.04,slot) * (1. - smoothstep(1.35,1.53,slot));
    float stop = (1. - smoothstep(.08-aa,.08+aa,abs(slot-1.05))) * (1. - smoothstep(.56,.67,acrossBox));
    float fade = 1. - smoothstep(.10, .36, aa);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.99,.65,.024),stop * fade);
    endLine = max(endLine, max(bar,ears) * fade);
  }
  chalk = max(chalk,endLine);
`;

const surface = `
  vec2 metres = vRace.xy;
  float station = metres.y;
  float halfWidth = vRace.z;
  float edge = halfWidth - abs(metres.x);
  float feather = clamp(.55 * fwidth(edge), .009, .23);
  float chalk = 1. - smoothstep(.127-feather, .127+feather, abs(edge-.168));
  vec2 grain = texture2D(aggregateMap, metres / 6.4).rg - .5;
  vec2 wear = texture2D(aggregateMap, metres / vec2(19., 86.)).rg - .5;
  float grit = grain.r;
  float across = abs(metres.x - vRace.w + .11 * wear.g);
  float groove = 1. - smoothstep(.52, 2.64, across + .27 * wear.g);
  float tyre = 1. - smoothstep(.035, .38, abs(across-.81) + .075 * grain.g);
  float streak = texture2D(aggregateMap, metres / vec2(21., 470.)).r - .5;
  asphaltWear = .52 + .28 * groove + .12 * tyre;
  diffuseColor.rgb *= (1. + .28 * grit + .18 * grain.g + .12 * wear.g + .09 * streak)
    * (1. - .14 * groove - tyre * (.10 + .08 * wear.g));
  if (inkActive) {
    ${brushStrokes}
    ${stoneFlecks}
    float sheen = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition)));
    float light = isOrthographic ? .065 : .41 * pow(saturate(sheen), 4.);
    diffuseColor.rgb *= vec3(1.06, 1.01, .99) * (.97 + .085 * stroke + .052 * flick + .34 * fleck);
    diffuseColor.rgb += light * vec3(.18,.23,.27) * inkFill * (1. - .33 * groove);
  }
  vec3 paintWhite = vec3(.89,.918,.871) * (.97 + .14 * grit + .11 * grain.g);
  #ifdef PIT_LANE
    chalk *= .7;
    paintWhite = vec3(.98,.68,.075);
  #else
    ${markings}
  #endif
  diffuseColor.rgb = mix(diffuseColor.rgb, paintWhite, chalk);
`;

export function raceAsphalt(length: number, start: number, pit: boolean) {
  const material = new THREE.MeshStandardMaterial({
    color: pit ? 0x928e85 : 0x797671, roughness: .96, ...ROAD_DEPTH,
    polygonOffsetFactor: pit ? -1 : -2, polygonOffsetUnits: pit ? -2 : -4,
  });
  if (pit) material.defines = { PIT_LANE: 1 };
  material.onBeforeCompile = shader => {
    bindSceneInk(shader);
    shader.uniforms['aggregateMap'] = { value: aggregateMap };
    shader.uniforms['lapLength'] = { value: length };
    shader.uniforms['startLine'] = { value: start };
    shader.vertexShader = 'attribute vec4 race; varying vec4 vRace;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vRace = race;');
    shader.fragmentShader = `
      uniform sampler2D aggregateMap;
      uniform float lapLength, startLine;
      varying vec4 vRace;
    ` + dryPavement(shader.fragmentShader).replace('float asphaltWear = 0.0;', 'float asphaltWear = 0.0;\n' + surface);
    pixelAsphaltSurface(shader);
  };
  return material;
}
