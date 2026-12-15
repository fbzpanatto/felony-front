import * as T from 'three';

export function foliageMaterial(maps: (T.Texture | null)[]) {
  const material = new T.MeshStandardMaterial({ map: maps[0], vertexColors: true, roughness: 1 });
  material.onBeforeCompile = shader => {
    shader.uniforms['pine'] = { value: maps[1] };
    shader.uniforms['broad'] = { value: maps[2] };
    const vars = 'varying float kind, blendWeight; varying vec3 wood;\n';
    shader.vertexShader = vars + 'attribute float species, coverage;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        kind=species;
        blendWeight=coverage;
        wood=position;
      `);
    shader.fragmentShader = vars + `
      uniform sampler2D pine, broad;
      float cluster(vec3 p) {
        vec3 q=fract(floor(p)*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
        if(blendWeight < 1.) {
          float mask=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
          if(blendWeight < 0. ? mask < -blendWeight : mask >= blendWeight) discard;
        }
        if(kind < .5) diffuseColor *= texture2D(map,vMapUv);
        else if(kind < 1.5) diffuseColor *= texture2D(pine,vMapUv);
        else if(kind < 2.5) diffuseColor *= texture2D(broad,vMapUv);
        else if(vColor.g > vColor.r*.48) {
          vec3 patchPos=wood*vec3(1.35,2.7,1.35);
          float detail=cluster(patchPos*2.6);
          float green=cluster(patchPos+detail*.48);
          float edge=abs(dot(normalize(vNormal),normalize(vViewPosition)));
          if(green + detail*.67 < .78 - .67*edge) discard;
          diffuseColor.rgb*=vec3(.49,.56,.52)+green*vec3(.57,.46,.37)+detail*.39;
        }
      `);
  };
  return material;
}
