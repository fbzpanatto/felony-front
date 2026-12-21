import * as T from 'three';
import { bindSceneInk, sceneInk } from '../graphics/anime-light';
import type { FloorPlan } from './floor-plan';

const windowLight = `
  float paneLight(vec3 pos, vec4 pane, vec4 bounds) {
    if (any(lessThan(pos.xz,bounds.xy)) || any(greaterThan(pos.xz,bounds.zw))) return 0.;
    vec2 rel = pos.xz - pane.xy;
    float depth = dot(rel,pane.zw);
    float across = dot(rel,vec2(pane.w,-pane.z)) + depth*.34;
    float height = pos.y + depth*.49 - 1.68;
    vec2 q = abs(vec2(across,height));
    vec2 beam = (1.-smoothstep(vec2(.79,.6),vec2(.86,.69),q))*smoothstep(vec2(.012),vec2(.058),q);
    return step(.08,depth)*beam.x*beam.y;
  }
`;

export function lightRoom(scene: T.Scene, plan: FloorPlan): void {
  const panes = plan.furniture.filter(item => item.model === 'window').map(({ x,z,turn }) => {
    const angle = (turn ?? 0)*Math.PI/2;
    return new T.Vector4(x,z,Math.sin(angle),Math.cos(angle));
  });
  const bounds = plan.furniture.filter(item => item.model === 'window').map(item => {
    const [left,back,right,front] = item.lightBounds ?? [-plan.width/2,-plan.depth/2,plan.width/2,plan.depth/2];
    return new T.Vector4(left,back,right,front);
  });
  const beams = panes.map((_,i) => 'paneLight(roomPoint,panes['+i+'],bounds['+i+'])').join(' + ') || '0.';
  const materials = new Map<T.Material,T.Material>();
  function finish(source: T.Material): T.Material {
    const cached = materials.get(source);
    if (cached) return cached;
    const material = source.clone();
    material.customProgramCacheKey = () => 'room-'+panes.length;
    material.onBeforeCompile = shader => {
      bindSceneInk(shader);
      shader.uniforms['bounds'] = { value:bounds };
      shader.uniforms['panes'] = { value:panes };
      shader.vertexShader = 'varying vec3 roomPoint;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        vec4 localPoint = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          localPoint = instanceMatrix*localPoint;
        #endif
        roomPoint = (modelMatrix*localPoint).xyz;
      `);
      shader.fragmentShader = 'varying vec3 roomPoint; uniform vec4 panes['+Math.max(1,panes.length)+'], bounds['+Math.max(1,panes.length)+'];\n'+windowLight+shader.fragmentShader.replace('#include <opaque_fragment>',`
        float beam = min(1.,${beams}) * (1.-inkNight);
        float topFace = smoothstep(.48,.52,dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.)));
        outgoingLight *= mix(vec3(.82,.84,.94),vec3(1.09,1.04,1.),topFace);
        outgoingLight *= mix(vec3(1.),vec3(.72,.75,.91),inkNight);
        outgoingLight += beam*(diffuseColor.rgb*vec3(1.48,1.03,.52)+vec3(.115,.065,.025));
        #include <opaque_fragment>
      `);
    };
    materials.set(source,material);
    return material;
  }
  scene.traverse(mesh => {
    if (mesh instanceof T.Mesh && (mesh.material instanceof T.MeshLambertMaterial || mesh.material instanceof T.MeshStandardMaterial)) mesh.material = finish(mesh.material);
  });
  const sun = new T.DirectionalLight(0xffe1b9,2.15);
  sun.position.set(5,7,3);
  const sky = new T.HemisphereLight(0xfff6ea,0xb09aaa,1.6);
  sky.intensity -= sceneInk.inkNight.value*.25;
  scene.add(sun,sky);
}
