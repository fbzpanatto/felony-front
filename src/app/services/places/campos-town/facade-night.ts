import type { MeshStandardMaterial } from 'three';
import { pixelCoat } from '../../graphics/pixel-coat';
import { pixelFacade } from './pixel-facade';
import { pilotNightUniforms } from '../../graphics/pilot-night';

export const hospitality = new Set(['hotel-urbano', 'pousada-enxaimel', 'chocolateria', 'loja-com-arcadas',
  'loja-com-apartamentos', 'comercial-capivari', 'estacao-da-vila', 'mercado-de-bairro']);

export function facadeNight(material: MeshStandardMaterial, types: string[]): void {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const profiles = types.map(type => hospitality.has(type) ? 1 : 0);
  material.customProgramCacheKey = () => key + '-rooms-' + profiles.join('');
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, pilotNightUniforms, { pixelFacade: pixelCoat });
    const shop = profiles.map((v,i) => v ? 'facadeSlot == ' + i + '.0' : 'false').join(' || ');
    shader.vertexShader = 'varying vec4 vHouse; varying vec3 vWall;\n' + shader.vertexShader
      .replace('#include <batching_vertex>', `
        #include <batching_vertex>
        #ifdef USE_BATCHING
          mat4 building = batchingMatrix;
          float shop = (${shop}) ? 1. : 0.;
        #else
          mat4 building = instanceMatrix;
          float shop = ${profiles[0]}.;
        #endif
        vec3 origin = building[3].xyz;
        vHouse = vec4(position * vec3(length(building[0].xyz), building[1].y, length(building[2].xyz)),
          fract(dot(origin, vec3(.1367,.713,.3921))));
        vWall = vec3(1. - abs(normal.y), shop, abs(normal.z));
      `);
    shader.fragmentShader = `
      uniform bool pixelFacade;
      uniform float uStreet, uRooms;
      varying vec4 vHouse;
      varying vec3 vWall;
      float facadePane(vec3 g) {
        float pane = smoothstep(.001,.007,g.b) * (1. - smoothstep(.105,.164,g.b));
        pane *= smoothstep(-.040,-.012,g.b - g.r);
        return pane * smoothstep(-.035,-.012,g.b - g.g);
      }
    ` + shader.fragmentShader
      .replace('#include <opaque_fragment>', pixelFacade + '\n#include <opaque_fragment>')
      .replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      if (uStreet > .09 && vWall.x > .55 && vHouse.y > .08) {
        float power = smoothstep(.09,.83,uStreet) * smoothstep(.55,.94,vWall.x);
        float h = vHouse.y;
        float front = smoothstep(.0,1.6,vHouse.z);
        float shop = vWall.y * front * (1. - smoothstep(2.8,4.4,h));
        float across = mix(vHouse.z, vHouse.x, vWall.z);
        float floorId = floor((h + .12) / 3.2);
        float pick = fract(vHouse.w + .618 * floorId);
        vec3 glass = diffuse * texture2D(map, vMapUv, 2.).rgb;
        float pane = max(facadePane(diffuse * texture2D(map, vMapUv).rgb), facadePane(glass));
        pane *= max(vWall.z, 1. - smoothstep(5.4,6.1,h));
        pane *= smoothstep(.1,.68,h);
        float room = smoothstep(pick-.10,pick+.10,uRooms*.87 + .055);
        float open = mix(room,1.,shop * smoothstep(.04,.28,uRooms));
        float wave = fract(across * .137 + vHouse.w);
        float light = .27 + .73 * smoothstep(.06,.47,abs(wave - .5));
        light *= .38 + .62 * smoothstep(.0,1.7,h - 3.2 * floorId);
        vec3 lamp = mix(vec3(1.,.36,.08),vec3(1.,.65,.32),fract(3.7*pick));
        float trim = max(0.,1. - abs(h-2.6)*.35);
        vec3 wash = glass * vColor.rgb * vec3(1.,.59,.26) * max(shop,vWall.y*front*.32) * trim * (.35 + 1.35 * light);
        totalEmissiveRadiance += power * (lamp * pane * light * open * (.44 + shop*.18) + wash);
      }
    `);
  };
}
