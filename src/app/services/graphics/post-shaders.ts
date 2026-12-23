import * as THREE from 'three';

export const SPEED_BLUR_SAMPLES = 10;
const SPEED_BLUR_REACH = 0.015;

export const speedBlurKernel = `
  vec2 speedBlurStep(vec2 dir, float aspectRatio, float intensity) {
    float radius = length(dir * vec2(aspectRatio, 1.0));
    float outer = mix(0.12, 1.0, smoothstep(0.08, 0.55, radius));
    float nearCar = .38 + .09 * inversesqrt(radius * radius + .0009);
    float gain = max(nearCar, outer);
    return dir * gain * intensity * ${SPEED_BLUR_REACH} / float(${SPEED_BLUR_SAMPLES});
  }
`;

export const SpeedBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    center: { value: new THREE.Vector2(0.5, 0.5) },
    aspect: { value: 1 },
    amount: { value: 0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 center;
    uniform float aspect;
    uniform float amount;
    varying vec2 vUv;
    ${speedBlurKernel}
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec2 stepUv = speedBlurStep(vUv - center, aspect, amount);
      // jitter per pixel turns tap ghosting into fine noise
      float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      vec3 acc = vec3(0.0);
      for (int i = 0; i < ${SPEED_BLUR_SAMPLES}; i++) acc += texture2D(tDiffuse, vUv - stepUv * (float(i) + jitter)).rgb;
      gl_FragColor = vec4(acc / float(${SPEED_BLUR_SAMPLES}), texel.a);
    }
  `
};

export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    contrast: { value: 0 },
    saturation: { value: 0 },
    grain: { value: 0 },
    warmth: { value: 0 },
    seed: { value: 0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float contrast;
    uniform float saturation;
    uniform float grain;
    uniform float warmth;
    uniform float seed;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 c = texel.rgb;
      c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.0 + saturation);
      c *= vec3(1.0 + warmth, 1.0 + warmth * 0.35, 1.0 - warmth);
      float n = fract(sin(dot(vUv * 1000.0 + seed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      c += n * grain * (1.0 - l * 0.6);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), texel.a);
    }
  `
};
