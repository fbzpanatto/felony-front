import { pixelFoliage } from './pixel-foliage';
import { leafBreakup, leafNoise, treeAlbedo } from './tree-canopy';
import * as T from 'three';

const noise = 'fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))))';

export function nearFoliage(material: T.MeshStandardMaterial, model: number) {
  const tree = model < 3;
  material.customProgramCacheKey = () => tree ? 'nearTree' : 'nearGround';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying float coverage;\nvarying vec3 leafPos;\n' +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        coverage = 1.;
        #ifdef USE_INSTANCING
          coverage = instanceMatrix[0].w;
        #endif
      `
        )
        .replace(
          '#include <project_vertex>',
          `
        vec4 mvPosition = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          mvPosition.xyz = (instanceMatrix * mvPosition).xyz;
        #endif
        leafPos = (modelMatrix * vec4(mvPosition.xyz, 1.)).xyz;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
      `
        );
    if (tree) shader.fragmentShader = leafNoise + shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + treeAlbedo + leafBreakup);
    shader.fragmentShader =
      'varying float coverage;\nvarying vec3 leafPos;\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
        #include <clipping_planes_fragment>
        if(coverage < 1. && ${noise} < 1.-coverage) discard;
      `
      );
    shader.uniforms['nearSpecies'] = { value: model };
    shader.fragmentShader = 'uniform float nearSpecies;\n' + shader.fragmentShader;
    pixelFoliage(shader, 'nearSpecies');
  };
}

export function impostorMaterial(color: T.Texture, surface: T.Texture, rows: number) {
  const material = new T.MeshStandardMaterial({ map: color, alphaTest: 0.42, roughness: 1 });
  const vars =
    'flat varying float plantKind; varying vec2 turn; varying vec2 blend; varying vec2 visibility; varying vec2 nextUv; varying vec2 anchor;\n';
  material.onBeforeCompile = (shader) => {
    shader.uniforms['surface'] = { value: surface };
    shader.vertexShader =
      vars +
      shader.vertexShader
        .replace(
          '#include <uv_vertex>',
          `
      #include <uv_vertex>
      vec3 eye = isOrthographic ? vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z) : cameraPosition-(modelMatrix*instanceMatrix[3]).xyz;
      vec3 facing = normalize(eye);
      float heading = atan(eye.x,eye.z);
      vec3 rightAxis = vec3(cos(heading),0.,-sin(heading));
      vec3 upAxis = cross(facing,rightAxis);
      float yaw = atan(instanceMatrix[2].x,instanceMatrix[2].z);
      turn = instanceMatrix[2].zx;
      vec2 frame = vec2((heading-yaw)*2.54647909,clamp((degrees(asin(clamp(facing.y,-1.,1.)))-15.)/25.,0.,2.));
      blend = smoothstep(vec2(.12),vec2(.88),fract(frame));
      vec2 first = floor(frame);
      vec2 last = first + vec2(1.,step(first.y,1.));
      vec2 pitch = radians(vec2(first.y,last.y)*25.+15.);
      anchor = (vec2(length(facing.xz))-cos(pitch))*(.5/1.44);
      // Crop transparent atlas margins without stretching the crown.
      float row = instanceMatrix[1].x;
      plantKind = row / 3.;
      float width = row == 3. ? .60 : (row < 9. ? .88 : 1.);
      vec2 coords = vec2(0.,row)+(vec2((uv.x-.5)*width+.5,uv.y))*.992+.004;
      vMapUv = (vec2(mod(first.x,16.),first.y)+coords)/vec2(16.,${rows}.);
      nextUv = (vec2(mod(last.x,16.),last.y)+coords)/vec2(16.,${rows}.);
      float fade = instanceMatrix[2].w;
      visibility = vec2(fade == 0. ? 1.-instanceMatrix[0].w : fade,1.-smoothstep(270.,300.,instanceMatrix[1].z));
    `
        )
        .replace(
          '#include <project_vertex>',
          `
      vec3 offset=(rightAxis*position.x*width*instanceMatrix[1].w+upAxis*position.y)*instanceMatrix[1].y*1.44;
      vec4 mvPosition=modelViewMatrix*vec4(instanceMatrix[3].xyz+offset,1.);
      gl_Position=projectionMatrix*mvPosition;
    `
        )
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * vec3(0.,1.,0.);');
    shader.fragmentShader =
      vars +
      `
      uniform sampler2D surface;
      vec4 sampleViews(sampler2D atlas, vec2 a, vec2 b) {
        vec4 lo = texture2D(atlas,a);
        if(blend.x>0.) lo=mix(lo,texture2D(atlas,vec2(b.x,a.y)),blend.x);
        if(blend.y==0.) return lo;
        vec4 hi = texture2D(atlas,vec2(a.x,b.y));
        if(blend.x>0.) hi=mix(hi,texture2D(atlas,b),blend.x);
        return mix(lo,hi,blend.y);
      }
    ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        float threshold = ${noise};
        if(threshold >= visibility.y || (visibility.x < 0. ? threshold < -visibility.x : threshold >= visibility.x)) discard;
        vec2 a = vMapUv;
        vec2 b = nextUv;
        vec2 shift = anchor/${rows}.;
        a.y=clamp(a.y+shift.x,(floor(a.y*${rows}.)+.004)/${rows}.,(floor(a.y*${rows}.)+.996)/${rows}.);
        b.y=clamp(b.y+shift.y,(floor(b.y*${rows}.)+.004)/${rows}.,(floor(b.y*${rows}.)+.996)/${rows}.);
        vec4 texel = sampleViews(map,a,b);
        diffuseColor *= vec4(texel.rgb/max(texel.a,.42),texel.a);
      `
        )
        .replace(
          '#include <normal_fragment_begin>',
          `
        #include <normal_fragment_begin>
        vec3 n=sampleViews(surface,a,b).xyz*2.-texel.a;
        n=vec3(dot(n.xz,turn),n.y,dot(n.xz,vec2(-turn.y,turn.x)));
        normal=normalize(mat3(viewMatrix)*(n+vec3(0.,.18,0.)));
      `
        );
    pixelFoliage(shader, 'plantKind');
  };
  return material;
}
