import * as THREE from 'three';

const VERT = `
  varying vec2 vUv;
  varying float vRim;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vRim = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = `
  uniform float uTime;
  uniform float uPower;
  uniform vec3 uCore;
  uniform vec3 uMid;
  uniform vec3 uTip;
  varying vec2 vUv;
  varying float vRim;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  void main() {
    float t = vUv.y;
    vec2 q = vec2(vUv.x * 6.0, t * 3.0 - uTime * 9.0);
    float n = noise(q) * 0.6 + noise(q * 2.3 + 4.0) * 0.4;
    float body = smoothstep(1.0, 0.05, t + (n - 0.5) * 0.6);
    float a = clamp(body * (0.35 + 0.65 * vRim) * uPower * 1.6, 0.0, 1.0);
    vec3 col = mix(uCore, uMid, smoothstep(0.0, 0.3, t));
    col = mix(col, uTip, smoothstep(0.35, 0.8, t + n * 0.2));
    gl_FragColor = vec4(col * a, a);
  }
`;

function flameGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.55, 0),
    new THREE.Vector2(0.85, 0.12),
    new THREE.Vector2(0.9, 0.28),
    new THREE.Vector2(0.7, 0.5),
    new THREE.Vector2(0.38, 0.75),
    new THREE.Vector2(0.0, 1),
  ];
  const g = new THREE.LatheGeometry(profile, 14);
  g.rotateX(Math.PI / 2);
  return g;
}

function flameMaterial(core: number, mid: number, tip: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPower: { value: 1 },
      uCore: { value: new THREE.Color(core).multiplyScalar(3.0) },
      uMid: { value: new THREE.Color(mid).multiplyScalar(2.6) },
      uTip: { value: new THREE.Color(tip).multiplyScalar(2.2) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

const AHEAD = new THREE.Vector3(0, 0, 1);

export class NitroFlame {
  private readonly group = new THREE.Group();
  private readonly outer: THREE.Mesh;
  private readonly inner: THREE.Mesh;
  private readonly mats: THREE.ShaderMaterial[];
  private hold = 0;
  private power = 0;
  private time = 0;

  constructor() {
    const geo = flameGeometry();
    const outerMat = flameMaterial(0x9fd8ff, 0x2f7bff, 0xff6a10);
    const innerMat = flameMaterial(0xffffff, 0xbfe6ff, 0x5aa8ff);
    this.mats = [outerMat, innerMat];
    this.outer = new THREE.Mesh(geo, outerMat);
    this.inner = new THREE.Mesh(geo, innerMat);
    this.outer.scale.set(0.24, 0.24, 1.15);
    this.inner.scale.set(0.13, 0.13, 0.6);
    this.outer.frustumCulled = false;
    this.inner.frustumCulled = false;
    this.group.add(this.outer, this.inner);
    this.group.visible = false;
  }

  /** @param aim unit vector in the frame of `anchor`. Straight back when left out. */
  fire(anchor: THREE.Object3D, x: number, y: number, z: number, aim?: THREE.Vector3, size = 1): void {
    if (this.group.parent !== anchor) anchor.add(this.group);
    this.group.position.set(x, y, z);
    if (aim) this.group.quaternion.setFromUnitVectors(AHEAD, aim);
    else this.group.rotation.set(0, Math.PI, 0);
    this.group.scale.set(size, size, Math.min(1, 0.5 + 0.7 * size));
    this.hold = 0.1;
  }

  reset(): void {
    this.hold = 0;
    this.power = 0;
    this.group.visible = false;
    this.group.removeFromParent();
  }

  update(dt: number): void {
    // A slow frame must still show the jet fired during its physics steps.
    const target = this.hold > 0 ? 1 : 0;
    this.hold = Math.max(0, this.hold - dt);
    this.power += (target - this.power) * Math.min(1, dt * (target ? 18 : 10));
    this.group.visible = this.power > 0.02;
    if (!this.group.visible) {
      this.group.removeFromParent();
      return;
    }
    this.time += dt;
    const flick = 0.85 + Math.random() * 0.3;
    this.outer.scale.z = 1.15 * flick * this.power;
    this.inner.scale.z = 0.6 * (0.9 + Math.random() * 0.2) * this.power;
    for (const m of this.mats) {
      m.uniforms['uTime'].value = this.time;
      m.uniforms['uPower'].value = this.power;
    }
  }
}
