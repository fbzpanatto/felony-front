import { ROAD_DEPTH } from './road-depth';
import * as THREE from 'three';

export function tireMarkMaterial(): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({
    ...ROAD_DEPTH, color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false,
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 vTrack;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vTrack = vec3(uv.x, (instanceMatrix * vec4(position, 1.0)).xz);
    `);
    shader.fragmentShader = 'varying vec3 vTrack;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      #ifdef USE_COLOR
        if (vColor.r > 0.1) {
          float grain = fract(sin(dot(floor(vTrack.yz * 22.0), vec2(12.9898, 78.233))) * 43758.5453);
          float edge = min(vTrack.x, 1.0 - vTrack.x);
          diffuseColor.rgb *= 0.65 + 0.35 * grain;
          diffuseColor.a = smoothstep(0.0, 0.14, edge - grain * 0.12) * (0.60 + grain * 0.34);
        }
      #endif
    `);
  };
  return material;
}
