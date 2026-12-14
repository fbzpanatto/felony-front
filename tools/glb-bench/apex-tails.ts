import * as THREE from 'three';

export function previewApexTails(root: THREE.Group, state: string, design: 'rings' | 'fd'): void {
  const body = root.getObjectByName('body');
  if (!(body instanceof THREE.Mesh)) throw new Error('Missing Apex body');

  const panel = body.getObjectByName('glb_lamp_apex');
  if (panel) panel.visible = false;
  const material = new THREE.ShaderMaterial({
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    uniforms: {
      fd: { value: design !== 'rings' },
      running: { value: state.includes('night') },
      braking: { value: state.includes('brake') },
      reversing: { value: state.includes('reverse') },
      blinking: { value: state.includes('blink') },
    },
    vertexShader: `
      varying vec3 point;
      void main() {
        point = position * 1000.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 point;
      uniform bool fd;
      uniform bool running, braking, reversing, blinking;

      float disk(float radius, float d) {
        float aa = max(0.28, fwidth(d) * 0.5);
        return 1.0 - smoothstep(radius - aa, radius + aa, d);
      }

      void main() {
        vec2 p = vec2(abs(point.x), point.y - 185.0);
        vec3 c = vec3(0.002, 0.002, 0.004);
        if (fd) {
          if (point.z > -410.0) discard;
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
            if (d > 18.5) discard;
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
        } else {
          vec2 lens = vec2(abs(p.x - 179.5) - 20.5, p.y);
          float r = length(lens);
          bool turn = p.y > 0.0;
          vec2 tip = vec2(p.x - 232.0 + p.y * 0.38, abs(p.y) - 4.5);
          float strip = length(max(abs(tip) - vec2(7.8, 0.85), 0.0));
          if (point.z > -420.0 || (r > 18.5 && strip > 4.0)) discard;

          if (p.x < 220.0) {
            float up = clamp(0.5 + p.y / 34.0, 0.0, 1.0);
            c += vec3(0.12, 0.105, 0.11) * up * disk(17.5, r);
            c = mix(c, vec3(0.018, 0.001, 0.003), disk(16.6, r));
            vec3 ring = vec3(0.54, 0.004, 0.009) * (0.6 + up * 0.6);
            if (running) ring = vec3(1.0, 0.012, 0.008);
            if (braking) ring = vec3(1.0, 0.095, 0.034);
            c = mix(c, ring, disk(14.8, r) - disk(10.2, r));
            c += ring * 0.42 * disk(0.65, abs(r - 13.6));
            vec3 core = braking ? vec3(1.0, 0.04, 0.016) : vec3(0.19, 0.002, 0.006);
            c = mix(c, core * (0.42 + 0.58 * disk(6.3, r)), disk(8.1, r));
            c += vec3(0.19, 0.085, 0.075) * pow(up, 6.0) * disk(16.1, r);
          } else {
            vec3 signal = blinking ? vec3(1.0, 0.38, 0.004) : vec3(0.32, 0.058, 0.004);
            vec3 backup = reversing ? vec3(0.87, 0.96, 1.0) : vec3(0.15, 0.16, 0.18);
            c = mix(c, turn ? signal : backup, disk(2.4, strip));
          }
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  body.add(new THREE.Mesh(body.geometry, material));
}
