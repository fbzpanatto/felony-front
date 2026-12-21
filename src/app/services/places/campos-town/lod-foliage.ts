import { pixelFoliage } from './pixel-foliage';
import { leafBreakup, leafNoise, treeAlbedo } from './tree-canopy';
import * as T from 'three';

export function foliageMaterial(maps: (T.Texture | null)[]) {
  const material = new T.MeshStandardMaterial({ map: maps[0] ?? null, vertexColors: true, roughness: 1 });
  material.side = T.DoubleSide;
  material.onBeforeCompile = shader => {
    shader.uniforms['pine'] = { value: maps[1] };
    shader.uniforms['broad'] = { value: maps[2] };
    const vars = 'varying float kind, blendWeight, crown;\nvarying vec3 leafPos;\n';
    shader.vertexShader = vars + 'attribute float species, coverage;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        crown=step(3.,species);
        kind=species-3.*crown;
        blendWeight=coverage;
        leafPos=position;
      `);
    shader.fragmentShader = vars + `
      uniform sampler2D pine, broad;
    ` + leafNoise + shader.fragmentShader.replace('#include <map_fragment>', `
        if(!gl_FrontFacing && crown < .5) discard;
        if(blendWeight < 1.) {
          float mask=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
          if(blendWeight < 0. ? mask < -blendWeight : mask >= blendWeight) discard;
        }
        if(kind < .5) diffuseColor *= texture2D(map,vMapUv);
        else if(kind < 1.5) diffuseColor *= texture2D(pine,vMapUv);
        else diffuseColor *= texture2D(broad,vMapUv);
        ${treeAlbedo}
        ${leafBreakup}
        if(!gl_FrontFacing) diffuseColor.rgb *= .83;
      `).replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        normal *= faceDirection;
      `);
    pixelFoliage(shader, 'kind');
  };
  return material;
}
