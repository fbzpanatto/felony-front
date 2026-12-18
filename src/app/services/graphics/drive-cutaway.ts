import { Material, Vector4 } from 'three';

const installed = new WeakSet<Material>();

const vertex = `
#include <project_vertex>
  vec3 delta = mvPosition.xyz - driveTarget.xyz;
  float height = dot(delta, viewMatrix[1].xyz) + driveTarget.w;
  vDriveOffset = vec4(driveTarget.xy * mvPosition.z - mvPosition.xy * driveTarget.z, delta.z, height);
`;

const fragment = `
#include <clipping_planes_fragment>
  if (driveTarget.w > 0.0 && vDriveOffset.z > 0.0 && vDriveOffset.w > 0.18) {
    vec2 offset = vDriveOffset.xy * gl_FragCoord.w;
    float radiusSq = dot(offset, offset);
    if (radiusSq < 30.25) {
      float noise = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
      if (noise >= smoothstep(10.24, 30.25, radiusSq)) discard;
    }
  }
`;

export function installDriveCutaway(material: Material, target: { value: Vector4 }): void {
  if (installed.has(material)) return;
  installed.add(material);
  const compile = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  const declarations = 'uniform vec4 driveTarget;\nvarying vec4 vDriveOffset;\n';
  material.customProgramCacheKey = () => key + '-drive-cutaway';
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    if (!shader.batching) return;
    shader.uniforms['driveTarget'] = target;
    shader.vertexShader = declarations + shader.vertexShader.replace('#include <project_vertex>', vertex);
    shader.fragmentShader = declarations + shader.fragmentShader.replace('#include <clipping_planes_fragment>', fragment);
  };
  material.needsUpdate = true;
}
