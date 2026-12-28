import * as T from 'three';
import { paintBlades } from './serra-tussocks';
import { fieldMap } from '../../graphics/land-cover';
import { pixelClock } from '../../graphics/pixel-coat';
import { placeTones, placeUniforms } from '../../graphics/serra-place';
import { vegetationHaze } from '../../graphics/vegetation-light';
import { grassLight, grassLighting, grassShadowVertex } from './serra-grass-light';
import { breeze, slopeLight } from './serra-meadow';

let closeInk: T.ShaderMaterial | undefined;
let hillInk: T.ShaderMaterial | undefined;

export function curvedBlades(): T.InstancedBufferGeometry {
  return paintBlades(new T.InstancedBufferGeometry(), 'near');
}

export function bladeInk(hillside = false): T.ShaderMaterial {
  if (hillside) return hillInk ??= makeInk(true);
  return closeInk ??= makeInk(false);
}

function makeInk(hillside: boolean): T.ShaderMaterial {
  return new T.ShaderMaterial({
    name: hillside ? 'SP-123 · Capim em camadas' : 'SP-123 · Folhas de capim',
    defines: hillside ? { HILLSIDE: 1 } : {},
    side: T.DoubleSide,
    // Keep the anime depth outline on the hillside instead of every blade.
    depthWrite: false,
    fog: true,
    lights: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      ...grassLighting(),
      clock: pixelClock,
      landFields: { value: fieldMap() },
      ...placeUniforms,
    },
    vertexShader: `
      #include <fog_pars_vertex>
      #include <shadowmap_pars_vertex>
      #ifdef HILLSIDE
        attribute vec4 tuft;
        attribute vec4 spread;
        attribute vec4 grade;
      #elif defined(USE_INSTANCING)
        attribute vec4 drySoil;
        attribute vec2 drySlope;
      #else
        attribute vec4 rootSize;
        attribute vec4 habit;
        attribute vec4 soilPoint;
      #endif
      attribute vec2 pigment;
      uniform sampler2D landFields;
      uniform float clock;
      ${placeTones}
      varying vec3 paint;
      varying vec3 grassNormal;
      void main() {
        float t = pigment.x;
        #ifdef HILLSIDE
          vec2 soilUV = grade.zw;
          vec2 gradient = grade.xy;
          vec3 rootPoint = tuft.xyz;
          float size = spread.z;
          float warmth = spread.w;
          float turn = 6.283185 * warmth;
          vec2 spin = vec2(cos(turn), sin(turn));
          vec2 axis = mat2(spread.xy,-spread.y,spread.x) * spin;
          float width = min(1.55, .86 + .26 * tuft.w / size);
          vec3 p = position * vec3(width, .93 + .24 * warmth, width);
          p.xz = mat2(axis,-axis.y,axis.x) * p.xz;
          p *= size;
        #elif defined(USE_INSTANCING)
          vec2 soilUV = drySoil.xy;
          vec2 gradient = drySlope;
          vec3 rootPoint = instanceMatrix[3].xyz;
          float size = instanceMatrix[1].y;
          float warmth = drySoil.z;
          vec3 p = mat3(instanceMatrix) * (position * vec3(1.13,1.22+.21*warmth,1.13));
        #else
          vec2 soilUV = soilPoint.xy;
          vec2 gradient = soilPoint.zw;
          vec3 rootPoint = rootSize.xyz;
          float size = rootSize.w;
          float warmth = habit.z;
          vec3 p = position * vec3(1.16,1.02+.36*pigment.y+.19*warmth,1.16) * size;
          p.xz = mat2(habit.x,habit.y,-habit.y,habit.x) * p.xz;
        #endif
        float wave = ${breeze('soilUV')};
        p.xz += (vec2(-.27,.22) + vec2(.105,.056) * wave) * t * t * size;
        p.y += dot(p.xz,gradient) * (1. - .72*t);
        p += rootPoint;
        float steep = 1.-inversesqrt(1.+dot(gradient,gradient));
        vec2 field = texture2D(landFields, soilUV * .0076).rg;
        float lit = ${slopeLight('steep')};
        vec3 root = mix(vec3(.013,.064,.042),vec3(.048,.144,.041),lit);
        vec3 green = mix(vec3(.032,.116,.062),vec3(.127,.342,.076),lit);
        vec3 straw = mix(vec3(.072,.175,.085),vec3(.433,.632,.168),lit);
        float gleam = smoothstep(.31,.91,.72*pigment.y + .28*warmth);
        paint = mix(root,green,smoothstep(.03,.57,t));
        paint = placeGrass(mix(paint,straw,(.16+.84*gleam)*smoothstep(.45,1.,t)));
        vec4 mvPosition = modelViewMatrix * vec4(p,1.);
        ${grassShadowVertex}
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      ${grassLight}
      ${placeTones}
      #include <fog_pars_fragment>
      varying vec3 paint;
      void main(){
        gl_FragColor = vec4(litGrass(paint),1.);
        ${vegetationHaze}
      }`,
  });
}
