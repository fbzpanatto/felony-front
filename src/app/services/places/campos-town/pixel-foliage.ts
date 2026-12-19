import type { WebGLProgramParametersWithUniforms } from 'three';
import { pixelCoat as pixelArt } from '../../graphics/pixel-coat';
import { pilotNightUniforms } from '../../graphics/pilot-night';

export function pixelFoliage(shader: WebGLProgramParametersWithUniforms, species: 'nearSpecies' | 'kind' | 'plantKind'): void {
  shader.uniforms['pixelForest'] = pixelArt;
  shader.uniforms['forestNight'] = pilotNightUniforms.uStreet;
  shader.fragmentShader = 'uniform bool pixelForest; uniform float forestNight;\n' +
    shader.fragmentShader.replace('#include <opaque_fragment>', `
      float plant = floor(${species} + .5);
      if (pixelForest && plant != 3. && plant != 5.) {
        float greenery = smoothstep(-.004, .009, diffuseColor.g - diffuseColor.r);
        float seed = 1.;
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          seed = vColor.r / max(vColor.b, .001);
        #endif
        float ochre = plant == 2. ? smoothstep(.87, 1.12, seed) : 0.;
        float amber = smoothstep(1.08, 1.51, seed);
        float light = dot(outgoingLight, vec3(.25, .68, .07));
        float shade = smoothstep(.011, .026, light);
        float sun = smoothstep(.054, .084, light);
        float gold = smoothstep(.143, .189, light);
        vec3 deep = vec3(.004, .007, .012);
        vec3 mid = mix(vec3(.011, .042, .031), vec3(.099, .016 + .022 * amber, .009), ochre);
        vec3 lit = mix(vec3(.061, .135, .049), vec3(.41, .056 + .098 * amber, .009), ochre);
        vec3 tip = mix(vec3(.23, .29, .079), vec3(.92, .25 + .22 * amber, .031), ochre);
        vec3 blocks = mix(mix(mix(deep, mid, shade), lit, sun), tip, gold);
        float distanceFade = isOrthographic ? 1. : 1. - .94 * smoothstep(35., 154., vViewPosition.z);
        float amount = distanceFade * (plant < 3. ? .81 : .49);
        outgoingLight = mix(outgoingLight, blocks, greenery * amount * (1. - .63 * forestNight));
      }
      #include <opaque_fragment>
    `);
}
