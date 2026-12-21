import { MeshStandardMaterial } from 'three';
import { pixelCoat } from '../../graphics/pixel-coat';
import { aggregateMap } from '../real-road/pavement-finish';

export const fenceFinish = new MeshStandardMaterial({ roughness: 1 });

fenceFinish.onBeforeCompile = shader => {
  shader.uniforms['pixelFence'] = pixelCoat;
  shader.uniforms['fenceGrain'] = { value: aggregateMap };
  shader.vertexShader = 'varying vec4 vFence;\n' + shader.vertexShader.replace('#include <color_vertex>', `
    #include <color_vertex>
    vec3 span = vec3(length(instanceMatrix[0].xyz), instanceMatrix[1].y, length(instanceMatrix[2].xyz));
    float rail = 1. - step(.18, span.z);
    vec3 origin = instanceMatrix[3].xyz;
    // Culling reorders instances, so anchor the grain to the part, not its index.
    vec2 seed = fract(vec2(dot(origin, vec3(.137,.713,.321)), dot(origin, vec3(.413,.517,.219))));
    vec3 local = position * span;
    vec2 face = vec2(local.x + local.z, local.y + abs(normal.y) * local.z);
    vFence = vec4(seed + face * mix(vec2(.21), vec2(.021,.53), rail), rail, position.y + .5);
    if (rail > .5) {
      float sun = .18 + .28 * seed.x + .17 * normal.y;
      vColor.rgb = mix(vColor.rgb, vec3(.215,.171,.126), sun) * (.76 + .36 * seed.y);
    } else {
      vColor.rgb *= (.47 + .42 * vFence.w) * (.88 + .19 * seed.x);
    }
  `);
  shader.fragmentShader = 'uniform bool pixelFence; uniform sampler2D fenceGrain; varying vec4 vFence;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    vec2 fibre = texture2D(fenceGrain, vFence.xy).rg - .5;
    float bottom = 1. - smoothstep(.06, .48, vFence.w + .26 * fibre.y);
    float variation = dot(fibre, mix(vec2(.56,.69), vec2(.84,1.12), vFence.z));
    diffuseColor.rgb *= max(.22, 1. + variation - .34 * bottom);
    diffuseColor.rgb += vFence.z * vec3(.059,.051,.041) * smoothstep(.73,1.,vFence.w + .35 * fibre.x);
    if (pixelFence) {
      float cap = smoothstep(.81,.94,vFence.w + .09*fibre.x);
      vec3 granite = mix(vec3(.61,.73,.69), vec3(1.14,1.11,1.), smoothstep(.14,.63,vFence.w));
      vec3 pine = mix(vec3(.78,.48,.35),vec3(1.29,.97,.57),cap);
      diffuseColor.rgb *= mix(granite,pine,vFence.z);
    }
  `);
};
