import { bindCampos } from '../../graphics/campos-anime';
import { forestMist, forestPaint } from './anime-forest';
import type { WebGLProgramParametersWithUniforms } from 'three';
import { pixelFoliageSurface } from '../../graphics/pixel-surface';
import { pixelCoat as pixelArt } from '../../graphics/pixel-coat';
import { pilotNightUniforms } from '../../graphics/pilot-night';
import { bindPlace } from '../../graphics/serra-place';

export function pixelFoliage(shader: WebGLProgramParametersWithUniforms, species: 'nearSpecies' | 'kind' | 'plantKind'): void {
  bindCampos(shader);
  bindPlace(shader);
  shader.uniforms['pixelForest'] = pixelArt;
  shader.uniforms['forestNight'] = pilotNightUniforms.uStreet;
  shader.fragmentShader = 'uniform bool pixelForest; uniform float forestNight;\n' +
    shader.fragmentShader.replace('#include <opaque_fragment>', `
      float plant = floor(${species} + .5);
      ${forestPaint}
      float greenery = 0.;
      if (pixelForest && plant != 3. && plant != 5.) {
        greenery = smoothstep(-.004, .009, diffuseColor.g - diffuseColor.r);
        float seed = 1.;
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          seed = vColor.r / max(vColor.b, .001);
        #endif
        float ochre = plant == 2. ? smoothstep(1.09, 1.35, seed) : 0.;
        float amber = smoothstep(1.24, 1.61, seed);
        float warmth = smoothstep(.92, 1.88, seed);
        vec3 family = plant == 0. ? vec3(.62, .98, 1.48)
                    : plant == 1. ? vec3(.92, .81, .94)
                    : plant == 4. ? vec3(.88, 1.13, .85)
                    : plant == 6. ? vec3(1.59, 1.13, .68) : vec3(1.16, 1.08, .87);
        family *= mix(vec3(.82, .97, 1.19), vec3(1.24, 1.07, .79), warmth);
        float light = dot(outgoingLight, vec3(.25, .68, .07));
        float shade = smoothstep(.011, .026, light);
        float sun = smoothstep(.054, .084, light);
        float gold = smoothstep(.143, .189, light);
        vec3 deep = vec3(.004, .007, .012);
        vec3 mid = mix(vec3(.011, .042, .031) * family, vec3(.094, .033 + .022 * amber, .009), ochre);
        vec3 lit = mix(vec3(.061, .135, .049) * family, vec3(.34, .099 + .088 * amber, .012), ochre);
        vec3 tip = mix(vec3(.23, .29, .079) * family, vec3(.81, .31 + .18 * amber, .039), ochre);
        vec3 blocks = mix(mix(mix(deep, mid, shade), lit, sun), tip, gold);
        float distanceFade = isOrthographic ? 1. : 1. - .94 * smoothstep(58., 205., vViewPosition.z);
        float amount = distanceFade * (plant < 3. ? .81 : .49);
        outgoingLight = mix(outgoingLight, blocks, greenery * amount * (1. - .63 * forestNight));
      }
      #include <opaque_fragment>
    `);
  shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', '#include <fog_fragment>\n' + forestMist);
  pixelFoliageSurface(shader, 'greenery');
}
