import * as T from 'three';
import { sceneInk } from '../../graphics/anime-light';
import { placeTones, placeUniforms } from '../../graphics/serra-place';
import { foliageShadow, foliageVertex, vegetationAtmosphere, vegetationLight, vegetationShadow, vegetationUniforms } from '../../graphics/vegetation-light';
import { TREE_PITCHES, TREE_SPAN, TREE_VIEWS, townTreeAtlas } from './anime-tree-atlas';
import { RELIEF_RANGE, reliefProjection } from './valley-haze';

interface Horizon {
  streetFar?: T.IUniform<number>;
  origin: T.Vector3;
  reach: T.IUniform<number>;
  /** Where the cards end. They grow in from there and cross over to the near forest without a gap. */
  rim?: T.IUniform<number>;
}

export function animeTreeCards(horizon?: Horizon): T.ShaderMaterial {
  const vars = `
    varying vec2 firstUv;
    varying vec2 nextUv;
    varying vec2 blend;
    varying vec2 rowCenter;
    varying vec2 visibility;
    varying vec3 tint;
    varying float distanceM;
    varying vec2 trunk;
  `;
  return new T.ShaderMaterial({
    name: 'Campos · Copas ilustradas',
    fog: true,
    lights: !horizon,
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      atlas: { get value() { return townTreeAtlas(); } },
      ...placeUniforms,
      ...(horizon ? sceneInk : vegetationUniforms()),
      ...(horizon ? { origin: {value: horizon.origin}, reach: horizon.reach } : {}),
      ...(horizon?.streetFar ? { streetFar: horizon.streetFar } : {}),
      ...(horizon?.rim ? { rim: horizon.rim } : {}),
    },
    vertexShader: vars + `
      #include <fog_pars_vertex>
      ${horizon ? 'uniform vec3 inkDirection; uniform vec2 inkEnergy;' : foliageVertex}
      ${horizon ? 'uniform vec3 origin; uniform float reach;' : ''}
      ${horizon?.streetFar ? 'uniform float streetFar;' : ''}
      ${horizon?.rim ? 'uniform float rim;' : ''}
      void main() {
        vec3 center = instanceMatrix[3].xyz;
        float size = instanceMatrix[1].y;
        vec3 world = (modelMatrix * vec4(center,1.)).xyz;
        ${horizon ? `
          float away = distance(world - vec3(0.,size*.5,0.), origin);
          if (away < reach${horizon.rim ? ' - 30. || away > rim' : ''}) {
            gl_Position = vec4(0.,0.,2.,1.);
            return;
          }` : ''}
        vec3 eye = isOrthographic ? vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z) : normalize(cameraPosition-world);
        float heading = atan(eye.x,eye.z);
        vec3 right = vec3(cos(heading),0.,-sin(heading));
        vec3 up = cross(eye,right);
        float yaw = atan(instanceMatrix[2].x,instanceMatrix[2].z);
        float pitch = asin(clamp(eye.y,-1.,1.));
        vec2 frame = vec2((heading-yaw) * ${TREE_VIEWS / (2 * Math.PI)}, 1.+clamp(degrees(pitch)/(pitch < 0. ? 25. : 35.),-1.,2.));
        vec2 base = floor(frame);
        blend = smoothstep(vec2(.08),vec2(.92),fract(frame));
        vec2 row = min(base.y + vec2(0.,1.),vec2(3.));
        vec2 anchor = (cos(radians((row-1.)*mix(vec2(25.),vec2(35.),step(1.,row))))-cos(pitch)) * (.5/${TREE_SPAN});
        float speciesRow = instanceMatrix[1].x * (${TREE_PITCHES.length}./3.);
        vec2 tile = vec2(uv.x,speciesRow+1.-uv.y);
        vec2 grid = vec2(${TREE_VIEWS}.,${TREE_PITCHES.length * 3}.);
        rowCenter = (speciesRow + row + .5)/grid.y;
        trunk = vec2(position.x * dot(right,inkDirection) * smoothstep(0.,.18,inkEnergy.x),position.y);
        firstUv = (tile + vec2(base.x,row.x+anchor.x))/grid;
        nextUv = (tile + vec2(base.x+1.,row.y+anchor.y))/grid;
        visibility = vec2(instanceMatrix[2].w,1.-smoothstep(270.,300.,instanceMatrix[1].z));
        ${horizon?.rim ? `
          visibility.x = away < reach ? -smoothstep(0.,30.,reach - away) : 1.;
          float grown = 1. - smoothstep(.8 * rim,rim,away);
          center.y -= .5 * size * (1. - grown);
          size *= grown;` : ''}
        tint = instanceColor;
        vec3 offset = right * position.x * instanceMatrix[1].w + up * position.y;
        vec4 mvPosition = modelViewMatrix * vec4(center + offset * size * ${TREE_SPAN},1.);
        distanceM = -mvPosition.z;
        ${horizon ? '' : foliageShadow}
        gl_Position = projectionMatrix * mvPosition;
        ${horizon?.streetFar ? reliefProjection(RELIEF_RANGE) + `
          if (distanceM > ${RELIEF_RANGE}.) gl_Position = vec4(0.,0.,2.,1.);
        ` : ''}
        #include <fog_vertex>
      }
    `,
    fragmentShader: vars + `
      #include <fog_pars_fragment>
      ${horizon ? '' : vegetationShadow}
      ${vegetationLight}
      ${placeTones}
      uniform sampler2D atlas;
      vec4 rowSample(float y) {
        vec4 a = texture2D(atlas,vec2(firstUv.x,y));
        return blend.x == 0. ? a : mix(a,texture2D(atlas,vec2(nextUv.x,y)),blend.x);
      }
      void main() {
        float mask = fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
        if (mask >= visibility.y || (visibility.x < 0. ? mask < -visibility.x : mask >= visibility.x)) discard;
        vec2 y = clamp(vec2(firstUv.y,nextUv.y),rowCenter-${.48/(TREE_PITCHES.length*3)},rowCenter+${.48/(TREE_PITCHES.length*3)});
        vec4 ink = rowSample(y.x);
        if (blend.y > 0.) ink = mix(ink,rowSample(y.y),blend.y);
        if (ink.a < mix(.32,.16,smoothstep(220.,600.,distanceM))) discard;
        float tone = ink.g / ink.a + .11 * trunk.x;
        vec3 leaf = mix(vec3(.004,.016,.023),vec3(.019,.048,.05),smoothstep(.22,.29,tone));
        leaf = mix(leaf,vec3(.065,.123,.052),smoothstep(.48,.55,tone));
        leaf = mix(leaf,vec3(.31,.378,.032),smoothstep(.72,.81,tone));
        float bark = smoothstep(-.006,.004,trunk.x);
        vec3 wood = mix(vec3(.042,.016,.009),vec3(.205,.077,.021),bark);
        wood *= 1. - .44 * smoothstep(.10,.24,trunk.y);
        leaf = mix(leaf,vec3(placeLight(leaf)),placeWeight) * mix(vec3(1.),tint,mix(.34,1.,placeWeight));
        wood *= mix(vec3(1.),tint,.34 * (1. - placeWeight));
        vec3 paint = mix(leaf,wood,smoothstep(.03,.13,(ink.r-ink.g)/ink.a));
        float exposure = .78 + .22 * smoothstep(-.38,.51,trunk.x * 2.);
        paint = litVegetation(paint,exposure * ${horizon ? '1.' : 'vegetationSun()'});
        ${vegetationAtmosphere}
      }
    `,
  });
}
