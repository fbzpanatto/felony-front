import * as T from 'three';
import { foliageShadow, foliageVertex, vegetationAtmosphere, vegetationLight, vegetationShadow, vegetationUniforms } from '../../graphics/vegetation-light';
import { pixelClock } from '../../graphics/pixel-coat';
import { placeTones, placeUniforms } from '../../graphics/serra-place';
import { serraSprays } from './serra-sprays';

let material: T.ShaderMaterial | undefined;

export function serraInk(): T.ShaderMaterial {
  return (material ??= new T.ShaderMaterial({
    name: 'SP-123 · Bosque',
    side: T.DoubleSide,
    fog: true,
    lights: true,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      sprites: { value: serraSprays() },
      ...vegetationUniforms(),
      clock: pixelClock,
      ...placeUniforms,
    },
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec3 color;
      varying float coverage;
      attribute vec3 brush;
      attribute vec3 axis;
      ${foliageVertex}
      uniform float clock, placeWeight;
      varying vec2 coord;
      varying vec3 tint;
      varying vec3 detail;
      void main() {
        float kind = brush.z;
        vec3 local = position;
        vec3 direction = axis;
        vec2 spread = brush.xy;
        coverage = 1.;
        #ifdef USE_INSTANCING
          coverage = instanceMatrix[0].w;
          if (kind == 2.) kind += instanceMatrix[2].w;
          vec3 size = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          spread *= size.xy;
          direction = mat3(instanceMatrix) * (axis / size);
          local = (instanceMatrix * vec4(position, 1.)).xyz;
        #endif
        vec4 mvPosition = modelViewMatrix * vec4(local, 1.);
        float range = length(mvPosition.xyz);
        float key = dot(inkDirection, direction) * smoothstep(0.,.18,inkEnergy.x);
        if (kind >= 0.) {
          float sway = sin(clock * 1.75 + local.x * .4 + local.z * .53);
          float low = step(1.5,kind);
          float cover = 1. - low * smoothstep(31., 55., range);
          float movement = mix(.018, .095, low) * sway * (1. - uv.y);
          mvPosition.xy += vec2(spread.x + movement, spread.y) * cover;
        }
        vec2 cell = vec2(mod(kind, 2.),floor(kind*.5));
        coord = (cell + .008 + uv*.984)*.5;
        tint = color;
        #ifdef USE_INSTANCING_COLOR
          float dye = kind < -.5 ? .34 * (1. - placeWeight) : kind < 1.5 ? mix(.34,1.,placeWeight) : .34;
          tint *= mix(vec3(1.),instanceColor,dye);
        #endif
        detail = vec3(kind, key, range);
        ${foliageShadow}
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying float coverage;
      uniform sampler2D sprites;
      ${vegetationShadow}
      ${vegetationLight}
      ${placeTones}
      varying vec2 coord;
      varying vec3 tint;
      varying vec3 detail;
      void main() {
        if (coverage < 1.) {
          float mask = fract(52.982 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056,.00583715))));
          if (coverage < 0. ? mask < -coverage : mask >= coverage) discard;
        }
        float kind = detail.x;
        float key = detail.y;
        vec3 paint;
        if (kind < -.5) {
          float side = smoothstep(-.15,.08,key);
          float lit = smoothstep(.58,.7,key);
          vec3 wood = mix(vec3(.024,.012,.011),vec3(.112,.042,.015),side);
          paint = mix(wood,vec3(.29,.118,.034),lit) * tint;
        } else {
          vec4 sampleInk = texture2D(sprites,coord);
          if (sampleInk.a < mix(.49,.32,smoothstep(25.,100.,detail.z))) discard;
          float shape = sampleInk.r/max(.45,sampleInk.a);
          float grass = step(1.5,kind);
          float tone = shape + .155 * key + .075 * grass - .055 * step(.5,kind) * (1.-grass);
          vec3 bottom = vec3(.004,.016,.023);
          vec3 shade = mix(vec3(.019,.048,.05),vec3(.036,.072,.014),grass);
          vec3 green = mix(vec3(.065,.123,.052),vec3(.145,.215,.021),grass);
          vec3 tip = mix(vec3(.31,.378,.032),vec3(.77,.59,.093),grass);
          paint = mix(bottom,shade,smoothstep(.22,.29,tone));
          paint = mix(paint,green,smoothstep(.48,.55,tone));
          paint = mix(paint,tip,smoothstep(.74,.82,tone));
          if (placeWeight > 0.) paint = grass > 0. ? placeGrass(paint) : vec3(placeLight(paint));
          paint *= tint;
          if (kind > 2.5) paint = mix(paint,mix(vec3(1.3,.61,.024),placeBloom,placeWeight),smoothstep(.77,.90,shape));
        }
        float exposure = vegetationSun() * (.78 + .22 * smoothstep(-.38,.51,key));
        paint = litVegetation(paint,exposure);
        ${vegetationAtmosphere}
      }`,
  }));
}
