import * as THREE from 'three';
import type { LampDrivers } from '../kaido/glb-texture-lamps';
import { apexPanel } from './recess';

const smokedPanel = `
  vec3 panelFinish(vec2 p, vec3 viewDir) {
    float y = p.y - 0.9 * cos(p.x * 0.014);
    vec2 q = vec2(max(0.0, p.x + 0.42 * p.y - 236.0), y);
    float edge = length(q) - 21.5;
    if (edge > 0.0) discard;
    float shoulder = smoothstep(185.0, 262.0, p.x);
    float sky = smoothstep(1.0, 13.0, y + viewDir.y * 9.0 + shoulder * 4.0);
    float highlight = exp(-pow(abs(y - 10.0 + viewDir.y * 6.0 + shoulder * 5.0) / 3.8, 2.0));
    vec3 glass = vec3(0.004, 0.005, 0.008) + vec3(0.017, 0.021, 0.028) * sky * (0.56 + 0.44 * smoothstep(0.0, 218.0, p.x));
    glass += vec3(0.019, 0.024, 0.032) * highlight * (0.22 + shoulder);
    glass += vec3(0.024, 0.003, 0.002) * smoothstep(8.0, 18.0, -y);
    float seam = smoothstep(0.25, 1.3, abs(p.x - 129.0));
    glass *= mix(0.16, 1.0, seam);
    float up = smoothstep(-14.0, 14.0, y);
    float bevel = exp(-pow(abs(edge + 2.7) / 1.15, 2.0));
    vec3 flange = vec3(0.002) + vec3(0.088, 0.034, 0.029) * bevel * (1.0 - up);
    glass += vec3(0.065, 0.076, 0.09) * up * exp(-pow(abs(edge + 4.5) / 0.85, 2.0));
    return mix(flange, glass, smoothstep(3.5, 4.7, -edge));
  }
`;

const lights = {
  running: { value: false },
  braking: { value: false },
  reversing: { value: false },
  blinkL: { value: false },
  blinkR: { value: false },
};

const material = new THREE.ShaderMaterial({
  polygonOffset: true,
  polygonOffsetFactor: -4,
  polygonOffsetUnits: -4,
  fog: true,
  uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...lights },
  vertexShader: `
    #include <fog_pars_vertex>
    varying vec3 point, eye;
    void main() {
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      eye = -mvPosition.xyz;
      point = position * 1000.0;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `
    varying vec3 point, eye;
    #include <fog_pars_fragment>
    uniform bool running, braking, reversing, blinkL, blinkR;

    ${smokedPanel}
    float disk(float radius, float d) {
      float aa = max(0.28, fwidth(d) * 0.5);
      return 1.0 - smoothstep(radius - aa, radius + aa, d);
    }

    void main() {
      vec2 p = vec2(abs(point.x), point.y - 185.0);
      vec3 c = vec3(0.002, 0.002, 0.004);
      if (point.z > -395.0) discard;
      if (p.y > -35.0) c = panelFinish(p, normalize(eye));
      bool blinking = point.x > 0.0 ? blinkL : blinkR;
      bool amber = p.x > 218.0;
      vec2 uv = vec2(amber ? p.x - 235.0 : abs(p.x - 179.5) - 20.5, p.y);
      if (amber) uv = vec2((uv.x + 0.23 * uv.y) * 1.16, (uv.y + 1.0) * 1.1);
      float d = length(uv);
      float backup = length(max(abs(p - vec2(142.0, -93.0)) - vec2(15.0, 4.0), 0.0));
      float stop = length(vec2(max(0.0, p.x - 56.0), p.y - 10.0));
      if (backup < 4.0) {
        float ribs = 0.85 + 0.15 * cos(p.x * 2.2);
        c = mix(c, reversing ? vec3(0.94, 0.97, 1.0) : vec3(0.21, 0.20, 0.19) * ribs, disk(2.6, backup));
      } else if (stop < 3.5) {
        c = mix(c, braking ? vec3(1.0, 0.013, 0.004) : vec3(0.065, 0.001, 0.002), disk(2.3, stop));
      } else {
        if (p.y <= -35.0) discard;
        c *= 0.18 + 0.82 * smoothstep(16.2, 18.5, d);
        float dome = max(0.0, 1.0 - d * d / 256.0);
        float prism = 0.84 + 0.1 * cos(uv.x * 2.7) + 0.06 * cos(uv.y * 2.7);
        float shine = smoothstep(6.0, 16.0, uv.y);
        vec3 tint = amber ? vec3(0.54, 0.105, 0.003) : vec3(0.48, 0.003, 0.006);
        vec3 lens = tint * (0.32 + 0.68 * sqrt(dome) - 0.012 * uv.y) * prism;
        lens *= 1.0 - 0.34 * disk(0.65, abs(d - 13.5));
        if (amber && blinking) lens += vec3(1.0, 0.36, 0.004) * dome;
        if (!amber && (braking || running)) lens += vec3(1.0, 0.019, 0.006) * dome * (braking ? 2.5 : 0.68);
        c += vec3(0.048) * shine * disk(17.6, d);
        c = mix(c, lens, disk(15.8, d));
        c += vec3(0.12, 0.095, 0.085) * shine * disk(15.1, d);
      }
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
});

export function attachApexTails(skin: THREE.Object3D, drivers: LampDrivers): void {
  const body = skin.getObjectByName('body');
  if (!(body instanceof THREE.Mesh)) return;
  const panel = apexPanel(body.geometry);
  if (!panel) return;
  const mesh = new THREE.Mesh(panel, material);
  mesh.name = 'glb_lamp_apex';
  mesh.onBeforeRender = () => {
    lights.running.value = !!drivers.tail?.visible;
    lights.braking.value = lights.running.value && drivers.tail?.material instanceof THREE.MeshBasicMaterial;
    lights.reversing.value = !!drivers.reverse?.visible;
    lights.blinkL.value = !!drivers.blinkL?.visible;
    lights.blinkR.value = !!drivers.blinkR?.visible;
    material.uniformsNeedUpdate = true;
  };
  body.add(mesh);
}
