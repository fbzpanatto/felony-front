import type { MeshStandardMaterial } from 'three';
import { pixelCoat } from '../../graphics/pixel-coat';
import { pilotNightUniforms } from '../../graphics/pilot-night';
import { aggregateMap } from '../real-road/pavement-finish';

export function weatherShelter(material: MeshStandardMaterial): void {
  material.onBeforeCompile = shader => {
    shader.uniforms['pixelStop'] = pixelCoat;
    shader.uniforms['stopNight'] = pilotNightUniforms.uStreet;
    shader.uniforms['shelterGrain'] = { value: aggregateMap };
    shader.vertexShader = 'varying vec3 vShelter;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vShelter = position;
    `);
    shader.fragmentShader = 'uniform bool pixelStop; uniform float stopNight; uniform sampler2D shelterGrain; varying vec3 vShelter;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      // Local coordinates of the normalized shelter GLB stay fixed across LODs.
      vec3 p = vShelter;
      float roof = smoothstep(.54, .63, p.y);
      float wood = (1. - smoothstep(.26, .31, p.y)) * (1. - smoothstep(.22, .44, diffuseColor.g))
        * smoothstep(.04, .16, diffuseColor.r - diffuseColor.g);
      vec2 plane = vec2(p.x, p.z + p.y);
      vec2 grain = texture2D(shelterGrain, plane * mix(vec2(.98,.39), vec2(.084,1.8), wood)).rg - .5;
      float edge = max(abs(p.x)*2., abs(p.z)*3.83);
      float rim = smoothstep(.78, .99, edge + .1 * grain.x);
      float stain = smoothstep(.02, .31, grain.y + .22 * grain.x);
      vec3 paint = diffuseColor.rgb * (1. + .36 * grain.x + .54 * grain.y - .36 * rim);
      paint += vec3(.045,.056,.047) * stain * (1. - rim);
      paint = mix(paint, vec3(.135,.061,.027), .68 * rim * stain);
      float polish = 1. - smoothstep(.09,.32,abs(p.x) + .1 * grain.y);
      vec3 timber = mix(diffuseColor.rgb, vec3(.29,.203,.125), .39 + .21 * polish);
      timber *= .73 + .22 * polish + .76 * grain.x + .81 * grain.y;
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, timber, wood), paint, roof);
      if (pixelStop) {
        diffuseColor.rgb *= mix(vec3(1.),vec3(.68,1.07,1.18),roof * (1. - rim));
        float under = smoothstep(.09,.41,p.y) * (1. - smoothstep(.47,.58,p.y));
        totalEmissiveRadiance += diffuseColor.rgb * vec3(.41,.235,.099) * under * stopNight;
      }
    `);
  };
}
