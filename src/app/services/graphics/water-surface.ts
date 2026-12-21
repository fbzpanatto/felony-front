import { animeCoat } from './anime-coat';
import { bindSceneInk } from './anime-light';
import { bindHorizon } from './coat-horizon';
import { bindSkyReflection, captureSkyShadow } from './anime-reflection';
import { bindCampos } from './campos-anime';
import { lakePaint } from './campos-scenery';
import { pixelCoat } from './pixel-coat';
import { pixelMirror, pixelWaves, waterLight } from './pixel-water';
import { lightDeclarations, shore } from './reflected-lights';
import type { WebGLProgramParametersWithUniforms } from 'three';

export const waterPhase = { value: 0 };

const waves = `
  vec2 waterPoint = vMapUv * 12.0;
  vec2 waterSlope = vec2(0.0);
  float bankShade;
  float waveMark = 0.;
  float waterStreak = 0.;
  float shoreFoam = 0.;
  float current = smoothstep(.03,.44,length(vWaterFlow));
  {
    vec2 wind = vec2(waterPoint.x - waterPoint.y, waterPoint.y + waterPoint.x) * 0.7071;
    vec4 swell, ripple;
    if (current > 0.0) {
      // Crossfade two short advections so bends never stretch the texture indefinitely.
      float t = fract(waterPhase*32.0);
      float other = fract(t+.5);
      float blend = abs(2.0*t-1.0);
      vec2 velocity = vWaterFlow * mix(.55,1.0,waterDepth);
      if (pixelWater || animeWater) {
        blend = smoothstep(0.,1.,blend);
        velocity = vWaterFlow * mix(.26,1.,smoothstep(.02,.65,waterDepth));
      }
      vec2 a = waterPoint - velocity*(4.0*t-2.0);
      vec2 b = waterPoint - velocity*(4.0*other-2.0);
      swell = mix(texture2D(landFields,a/38.0),texture2D(landFields,b/38.0),blend);
      if (pixelWater || animeWater) {
        vec2 crossFlow = vec2(-vWaterFlow.y,vWaterFlow.x);
        vec2 drift = crossFlow * (swell.r - .5) * .28;
        a += drift + velocity * (.84*t - .42);
        b += drift + velocity * (.84*other - .42);
      }
      ripple = mix(texture2D(landFields,a/12.0),texture2D(landFields,b/12.0),blend);
    } else {
      #ifdef OPEN_SEA
        vec2 sea = vec2(vMapUv.x, -vMapUv.y);
        swell = texture2D(landFields, mat2(7.,12.,-5.,9.) * sea + waterPhase * vec2(1.,-4.));
        ripple = texture2D(landFields, mat2(11.,39.,-6.,42.) * sea + waterPhase * vec2(-1.,-7.) + swell.rg * .031);
      #else
      swell = texture2D(landFields, wind / vec2(62.0, 27.0) + waterPhase * vec2(1.0, -4.0));
      ripple = texture2D(landFields, (wind + vec2(wind.y, -wind.x) * 0.14) / vec2(42.0, 6.3)
        + waterPhase * vec2(-1.0, -7.0) + swell.rg * 0.031);
      #endif
    }
    float variation = .63 * swell.r + .37 * ripple.r;
    waterSlope = (swell.gb - .5) * vec2(.14,.12) + (ripple.gb - .5) * vec2(.15,.20);
    waterSlope *= (.47 + .83 * variation) * (1. + .29 * current);
    bankShade = 1. - smoothstep(.02,.83,waterDepth + .18 * (variation - .5));
    float shallows = 1. - smoothstep(.0,.23,waterDepth);
    waterSlope *= 1. - .52 * shallows;
    if (pixelWater) {
      ${pixelWaves}
    } else if (animeWater) {
      vec2 phase = vec2(dot(wind,vec2(.076,.39)),dot(wind,vec2(-.15,.66)))
        + vec2(.33,.22) * swell.rg - vec2(19.,31.) * waterPhase;
      vec2 waves = sin(6.2831853 * fract(phase)) * (1. - smoothstep(vec2(.09),vec2(.45),fwidth(phase)));
      float roll = dot(waves,vec2(.64,.36)) * (1. - current);
      waterSlope += vec2(.016,.031) * roll * (1. - .71 * shallows);
      float depthInk = clamp(waterDepth + (variation - .5) * .12 * bankShade, 0., 1.);
      float deep = smoothstep(.09,.81,depthInk);
      vec3 bed = mix(vec3(.128,.109,.054), vec3(.039,.139,.114), smoothstep(.0,.18,depthInk));
      vec3 pool = mix(vec3(.009,.050,.088),vec3(.018,.076,.071),current);
      waveMark = smoothstep(.43,.57,swell.r + .15 * (ripple.g - .5) + .09 * roll);
      diffuseColor.rgb = mix(bed,pool,deep) * (.87 + .23 * waveMark);
      float crest = waterSlope.y - .43 * waterSlope.x;
      float aa = max(.007,.55 * fwidth(crest));
      waterStreak = smoothstep(.041-aa,.041+aa,crest) * smoothstep(.37,.61,ripple.r) * min(1.,.019/aa);
      float wetLine = waterDepth - (.035 + .032 * (swell.r - .5) + .019 * (ripple.r - .5) + .009 * roll);
      float width = max(.004,.6 * fwidth(wetLine));
      shoreFoam = (1. - smoothstep(.009-width,.009+width,abs(wetLine))) * min(1.,.011/width)
        * smoothstep(.32,.62,variation);
      waterSlope *= mix(.66,1.,deep) * (.88 + .21 * waveMark);
      roughnessFactor = .23 + .085 * current + .12 * shallows;
    } else {
      vec3 basin = mix(vec3(.009,.029,.032),vec3(.028,.073,.061),swell.r);
      basin = mix(basin, vec3(.048,.071,.043), .48 * current);
      vec3 bed = mix(vec3(.054,.048,.027),vec3(.149,.126,.076),variation);
      diffuseColor.rgb = mix(basin, bed, bankShade * (.38 + .62 * shallows));
      diffuseColor.rgb *= .86 + .32 * ripple.g;
      roughnessFactor = .19 + .11 * ripple.g + .045 * current;
    }
  }
`;

const reflection = `
  {
    vec3 eye = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
    vec3 reflected = transformDirectionByInverseViewMatrix(reflect(-eye, normal), viewMatrix);
    float grazing = 1.0 - clamp(dot(eye, normal), 0.0, 1.0);
    float horizon = 1. - smoothstep(.08, .79, reflected.y);
    float bank = clamp(bankShade * .70 + current * .16 + .29 * smoothstep(.6,.96,horizon),0.,.91);
    if (pixelWater) {
      ${pixelMirror}
    } else {
      float fresnel = .047 + .86 * pow(grazing, 4.);
      vec3 sky = vec3(.42,.59,.72);
      #ifdef USE_FOG
        sky = fogColor;
      #endif
      vec3 mirror = sky * mix(vec3(.32,.49,.68), vec3(.83,.98,1.06), horizon);
      vec3 canopy = sky * vec3(.095,.156,.099);
      mirror = mix(mirror,canopy,bank);
      float alignment = dot(reflected,inkSource.xyz);
      outgoingLight = mix(outgoingLight, mirror, min(.88, fresnel + .16 * horizon));
      ${lakePaint}
    }
  }
`;

export function waterSurface(shader: WebGLProgramParametersWithUniforms, coverage: string, finish = ''): void {
  bindCampos(shader);
  bindSceneInk(shader);
  bindSkyReflection(shader);
  bindHorizon(shader);
  captureSkyShadow(shader);
  shader.uniforms['waterPhase'] = waterPhase;
  shader.uniforms['pixelWater'] = pixelCoat;
  shader.uniforms['animeWater'] = animeCoat;
  shader.uniforms['waterLight'] = waterLight;
  if (finish) {
    shader.uniforms['villageCount'] = shore.count;
    shader.uniforms['villageLights'] = shore.sources;
    shader.uniforms['villageFacing'] = shore.facing;
    shader.fragmentShader = lightDeclarations + shader.fragmentShader;
  }
  shader.vertexShader = 'attribute vec2 waterFlow; varying vec2 vWaterFlow;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWaterFlow = waterFlow;');
  shader.fragmentShader = `
    varying vec2 vWaterFlow;
    uniform float waterPhase;
    uniform bool animeWater;
    uniform vec4 waterLight;
    #ifdef OPEN_SEA
      const bool pixelWater = false;
    #else
      uniform bool pixelWater;
    #endif
  ` + shader.fragmentShader
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + coverage + waves)
    .replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      vec3 waveNormal = mat3(viewMatrix) * vec3(waterSlope.x, 1.0, waterSlope.y);
      normal = normalize(waveNormal);
    `)
    .replace('#include <opaque_fragment>', reflection + finish + '\n#include <opaque_fragment>');
}
