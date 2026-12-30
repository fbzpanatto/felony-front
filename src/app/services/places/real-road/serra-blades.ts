import * as T from 'three';
import { paintBlades } from './serra-tussocks';
import { fieldMap } from '../../graphics/land-cover';
import { placeTones, placeUniforms } from '../../graphics/serra-place';
import { vegetationHaze } from '../../graphics/vegetation-light';
import { grassLight, grassLighting, grassShadowVertex } from './serra-grass-light';
import { FADE, FAR_BLADES, fieldEye, fieldShareInk, THIN_FROM, THIN_TO } from './field-share';
import { grassWind, grassWindUniforms } from './grass-wind';
import { slopeLight } from './serra-meadow';

type Growth = 'close' | 'hill' | 'field';
const names = { close: 'SP-123 · Folhas de capim', hill: 'SP-123 · Capim em camadas', field: 'Serra · Campo vivo' };
const inks = new Map<Growth, T.ShaderMaterial>();

export function curvedBlades(): T.InstancedBufferGeometry {
  return paintBlades(new T.InstancedBufferGeometry(), 'near');
}

export function bladeInk(growth: Growth = 'close'): T.ShaderMaterial {
  let ink = inks.get(growth);
  if (!ink) inks.set(growth, ink = makeInk(growth));
  return ink;
}

function makeInk(growth: Growth): T.ShaderMaterial {
  return new T.ShaderMaterial({
    name: names[growth],
    defines: growth === 'hill' ? { HILLSIDE: 1 } : growth === 'field' ? { FIELD: 1 } : {},
    side: T.DoubleSide,
    // Keep the anime depth outline on the hillside instead of every blade.
    depthWrite: false,
    fog: true,
    lights: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      ...grassLighting(),
      ...grassWindUniforms,
      fieldEye,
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
      #elif defined(FIELD)
        attribute vec4 seat;
        attribute vec4 look;
        attribute vec4 soil;
        attribute vec2 edge;
        uniform vec3 fieldEye;
        ${fieldShareInk}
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
      ${grassWind}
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
        #elif defined(FIELD)
          vec2 gradient = vec2(0.);
          vec3 rootPoint = seat.xyz;
          float warmth = look.y;
          float far = distance((modelMatrix * vec4(rootPoint,1.)).xyz,fieldEye);
          float size = seat.w * smoothstep(0.,.14,${FADE} * fieldShare(far) - look.z) * (1. - placeWeight * look.w);
          vec4 spot = projectionMatrix * modelViewMatrix * vec4(rootPoint,1.);
          if (size <= 0. || abs(spot.x) > spot.w + 2.) {
            gl_Position = vec4(0.,0.,2.,1.);
            return;
          }
          size *= edge.y < ${FAR_BLADES}. ? 1. : 1. - smoothstep(${THIN_FROM}.,${THIN_TO}.,far);
          float turn = 6.283185 * look.x;
          vec2 axis = vec2(cos(turn),sin(turn));
          vec3 p = position * vec3(1.1 + far / 40.,1.02 + .3*pigment.y,1.1 + far / 40.) * size;
          p.xz = mat2(axis,-axis.y,axis.x) * p.xz;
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
        vec4 wind = grassWind((modelMatrix * vec4(rootPoint,1.)).xyz);
        p.xz *= 1. + .7 * wind.w;
        p.xz += wind.xy * t * t * size;
        p.y *= (1. - .3 * t * dot(wind.xy,wind.xy)) * (1. - .75 * wind.w);
        p.y += dot(p.xz,gradient) * (1. - .72*t);
        #ifdef FIELD
          // Seen from the side a flat blade is thinner than a pixel and breaks into dots.
          vec3 gaze = fieldEye - (modelMatrix * vec4(rootPoint,1.)).xyz;
          vec3 across = normalize(cross(p + vec3(0.,.5 * size,0.),gaze));
          p += across * sign(edge.x) * max(abs(edge.x) * size * (1.1 + far / 60.),step(t,.99) * .0006 * far * smoothstep(0.,.12,size));
        #endif
        p += rootPoint;
        float steep = 1.-inversesqrt(1.+dot(gradient,gradient));
        #ifdef FIELD
          vec3 ground = soil.rgb * soil.rgb;
          float lit = smoothstep(.1,.36,ground.g);
          ground *= .84 + .3*warmth;
          vec3 root = ground * .5;
          // Each blade has its own tone, or a tuft reads as one solid fan.
          vec3 green = ground * (.66 + .5*pigment.y) + vec3(.004,.016,.004);
          vec3 straw = mix(ground * (1.02 + .66*pigment.y) + vec3(.01,.03,.006),vec3(.433,.632,.168),.1 + .14*lit);
        #else
          vec2 field = texture2D(landFields, soilUV * .0076).rg;
          float lit = ${slopeLight('steep')};
          vec3 root = mix(vec3(.013,.064,.042),vec3(.048,.144,.041),lit);
          vec3 green = mix(vec3(.032,.116,.062),vec3(.127,.342,.076),lit);
          vec3 straw = mix(vec3(.072,.175,.085),vec3(.433,.632,.168),lit);
        #endif
        float gleam = smoothstep(.31,.91,.72*pigment.y + .28*warmth);
        paint = mix(root,green,smoothstep(.03,.57,t));
        // A gust turns the pale side of the blades up, so it shows as a wave of light crossing the field.
        paint = placeGrass(mix(paint,straw,min(1.,.16 + .84*gleam + .45*wind.z)*smoothstep(.45,1.,t)));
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
        // The ground keeps far more of the night light than the trees, and blades lit like trees stand on it as black stains.
        gl_FragColor = vec4(litGrass(paint) * mix(vec3(1.),vec3(5.2,5.,2.3),pow(inkNight,5.)),1.);
        ${vegetationHaze}
      }`,
  });
}
