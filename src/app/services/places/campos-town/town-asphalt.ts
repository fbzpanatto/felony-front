import { bindCampos } from '../../graphics/campos-anime';
import { bindSceneInk } from '../../graphics/anime-light';
import { streetPaint } from './anime-village';
import { pilotNightUniforms } from '../../graphics/pilot-night';
import { pixelCoat as pixelArt } from '../../graphics/pixel-coat';
import { pixelAsphalt } from './pixel-pavement';
import { beamPose, beamPower, beamShape, streetLights } from './town-headlights';
import { stoneFinish, stoneMaps } from './town-stone';
import { sidewalkFinish } from './town-sidewalk';
import { pixelAsphaltSurface } from '../../graphics/pixel-surface';
import * as THREE from 'three';
import { makeCanvas } from '../../graphics/canvas-texture';
import { asphaltAge, dryPavement, highwayFinish } from '../real-road/pavement-finish';
import { EDGE_INSET, LANE_WIDTH, type RoadSection } from '../real-road/real-road';
import { pavementTones } from '../real-road/road-mesh';

let repairs: THREE.CanvasTexture | undefined;
const finishes = new WeakMap<AsphaltAnchor, THREE.MeshStandardMaterial>();

function repairMap() {
  if (repairs) return repairs;
  const canvas = makeCanvas(512,512), ctx = canvas.getContext('2d')!;
  let seed = 71023;
  const roll = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = '#808080';
  ctx.fillRect(0,0,512,512);
  for (let i = 0; i < 23; i++) {
    ctx.save();
    ctx.translate(42 + roll()*428, 42 + roll()*428);
    ctx.rotate(roll()*Math.PI);
    const w = 3 + roll()*11, h = 6 + roll()*19;
    ctx.fillStyle = roll() > .26 ? '#575757' : '#a0a0a0';
    ctx.strokeStyle = '#282828';
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(-w,-h);
    ctx.lineTo(w*.22,-h+2);
    ctx.lineTo(w-2,-h+1);
    ctx.lineTo(w,h);
    ctx.lineTo(-w+1,h-1);
    ctx.lineTo(-w+2,h*.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = '#383838';
  ctx.lineWidth = .75;
  for (let i = 0; i < 85; i++) {
    let x = 58 + roll()*396, y = 58 + roll()*396;
    const angle = roll()*Math.PI*2;
    ctx.beginPath();
    ctx.moveTo(x,y);
    for (let k = 0; k < 9; k++) {
      const a = angle + (roll()-.5)*1.8;
      x += 5*Math.cos(a);
      y += 5*Math.sin(a);
      ctx.lineTo(x,y);
    }
    ctx.stroke();
  }
  repairs = new THREE.CanvasTexture(canvas);
  repairs.wrapS = repairs.wrapT = THREE.RepeatWrapping;
  repairs.anisotropy = 4;
  return repairs;
}

const streetFinish = `
  if (vStreet.z > 0.5) {
    vec2 point = vStreet.xy;
    float distanceIn = length(point);
    float urban = smoothstep(0., 175., distanceIn);
    vec2 grain = texture2D(aggregateMap, point / 5.6).rg - 0.5;
    float grit = grain.r;
    vec2 patches = texture2D(aggregateMap, point / 73.0).rg - 0.5;
    float mottling = patches.r;
    vec3 base = diffuseColor.rgb;
    if (vStreet.z < 1.5) {
      ${asphaltAge}
      float lane = abs(fract(vBorder.x) - 0.5);
      float track = -vBorder.y * (1.0 - smoothstep(0.01, 0.16, abs(lane - 0.22 + 0.04 * grain.g)));
      vec2 patchUv = (point + 0.24 * vec2(grain.g,mottling)) / vec2(43.0, 47.0);
      float repair = texture2D(streetRepairs, patchUv).r - 0.502;
      asphaltWear = 0.94 + 0.26 * grit + 0.20 * mottling - abs(repair);
      float age = 1.0 + 0.81 * grit + 0.29 * mottling + repair * urban * (1.16 + 0.65 * mottling)
        + 0.26 * faded + 0.32 * weathering - track * (0.08 + 0.26 * rubber);
      diffuseColor.rgb *= age * mix(vec3(1.), vec3(1.25,1.14,1.06), urban);
      ${streetPaint}
      ${pixelAsphalt}
    } else {
      float worn = clamp(0.12 + 0.13 * urban + 0.45 * grit + 0.25 * mottling, 0., 0.7);
      diffuseColor.rgb = mix(base, vec3(0.07), worn);
    }
    if (distanceIn < 52.) {
      vec3 street = diffuseColor.rgb;
      float streetWear = asphaltWear;
      diffuseColor.rgb = base;
      float along = dot(point, summit.xy);
      float acrossRoad = dot(point, vec2(summit.y, -summit.x));
      float rim = min(abs(abs(acrossRoad) - 0.12) / 0.06, abs(abs(acrossRoad) - summit.w) / 0.07);
      vec4 vPavement = vec4(acrossRoad, along, vStreet.z < 1.5 ? acrossRoad : rim, vStreet.z < 1.5 ? summit.z : -2.);
      ${highwayFinish}
      float blend = smoothstep(0., 52., distanceIn);
      diffuseColor.rgb = mix(diffuseColor.rgb, street, blend);
      asphaltWear = mix(asphaltWear, streetWear, blend);
    }
  }`;

export type AsphaltAnchor = Pick<RoadSection, 'tx' | 'tz' | 'radius'>;

export function townAsphalt(base: THREE.MeshStandardMaterial, summit: AsphaltAnchor, paving?: THREE.MeshStandardMaterial) {
  const cached = finishes.get(summit);
  if (cached) return cached;
  const material = base.clone();
  material.onBeforeCompile = shader => {
    bindCampos(shader);
    bindSceneInk(shader);
    stoneMaps(shader, paving);
    shader.uniforms['pixelStreet'] = pixelArt;
    shader.uniforms['streetNight'] = pilotNightUniforms.uStreet;
    shader.uniforms['beamPose'] = { value: beamPose };
    shader.uniforms['beamPower'] = beamPower;
    shader.uniforms['beamShape'] = { value: beamShape };
    shader.uniforms['streetRepairs'] = { value: repairMap() };
    shader.uniforms['laneWidth'] = { value: LANE_WIDTH };
    shader.uniforms['summit'] = { value: new THREE.Vector4(summit.tx, summit.tz, summit.radius, summit.radius - EDGE_INSET) };
    for (const [key,value] of Object.entries(pavementTones)) shader.uniforms[key] = { value };
    shader.vertexShader = 'uniform vec3 asphalt, white, yellow; varying vec3 vStreet; varying vec2 vBorder;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float kind = distance(color, asphalt) < 0.0001 ? 1.0 :
          min(distance(color, white), distance(color, yellow)) < 0.0001 ? 2.0 : 0.0;
        vBorder = uv;
        vStreet = vec3(position.xz, kind);
      `);
    shader.fragmentShader = 'uniform bool pixelStreet; uniform sampler2D streetRepairs; uniform float laneWidth, streetNight, beamPower; uniform vec4 summit, beamPose, beamShape; varying vec3 vStreet; varying vec2 vBorder;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        ${streetFinish}
        vec2 borderRelief = vec2(0.);
        vec2 pavingPosition = vStreet.xy;
        vec3 accessMask = vec3(0.);
        if (vColor.r < 0.) {
          accessMask = vec3(vColor.b, vColor.g, 1.);
        }
        ${sidewalkFinish}
        ${stoneFinish}
        relief += borderRelief * (1. - smoothstep(.36,.5,accessMask.r));
      `)
      .replace('#include <opaque_fragment>', `
        ${streetLights}
        #include <opaque_fragment>
      `);
    shader.fragmentShader = dryPavement(shader.fragmentShader);
    pixelAsphaltSurface(shader, 'vStreet.z > .5 && vStreet.z < 1.5 ? 1. : 0.');
  };
  finishes.set(summit, material);
  return material;
}
