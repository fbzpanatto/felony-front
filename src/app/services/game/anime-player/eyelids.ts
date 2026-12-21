import type { WebGLProgramParametersWithUniforms } from 'three';

export const eyelidShader = `
  varying float closure;
  vec4 eyelids(sampler2D atlas,vec2 uv) {
    vec4 art=texture2D(atlas,uv);
    if(closure<.001 || uv.x>=.25 || uv.y>=.25) return art;
    vec2 p=(4.*uv-.005)/.99;
    float x=abs(p.x-.495);
    float t=(x-.273)/.174;
    if(abs(t)>1.05 || p.y<.425 || p.y>.567) return art;
    float rim=abs(t);
    float top=.432+.055*t*t-.018*t;
    float lid=mix(top,.532-.019*t*t-.01*t,closure);
    float cover=smoothstep(top-.009,top+.003,p.y)*(1.-smoothstep(lid+.002,lid+.011,p.y));
    cover=max(cover,smoothstep(.78,.99,closure)*(1.-smoothstep(.553,.567,p.y))*smoothstep(top-.008,top+.004,p.y));
    float lash=(1.-smoothstep(.002,.011,abs(p.y-lid)))*(1.-smoothstep(.82,1.02,rim));
    vec3 skin=texture2D(atlas,vec2(uv.x,.149)).rgb;
    art.rgb=mix(art.rgb,skin,cover*(1.-smoothstep(.97,1.05,rim)));
    art.rgb=mix(art.rgb,vec3(.023,.012,.015),lash*smoothstep(0.,.35,closure));
    return art;
  }
`;

export function animatedEyes(shader: WebGLProgramParametersWithUniforms): void {
  shader.vertexShader='varying float closure;\n'+shader.vertexShader.replace(
    '#include <morphtarget_vertex>', '#include <morphtarget_vertex>\nclosure=morphTargetInfluences[0];');
  shader.fragmentShader=eyelidShader+shader.fragmentShader.replace(
    '#include <map_fragment>', 'diffuseColor *= eyelids(map,vMapUv);');
}
