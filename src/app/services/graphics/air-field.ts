import * as T from 'three';
import { mulberry32 } from '../../models/utils';
import { renderOrigin } from './render-origin';

/** One kind of thing that hangs or falls in the air around a point: the lens, or the car when seen from high above. */
export interface AirKind {
  name: string;
  /** Most pieces drawn at 200%. */
  most: number;
  /** Air that holds them, m. One that leaves by a side comes back by the other. */
  box: readonly [number, number, number];
  /** Its own way through the air, m/s. */
  drift: readonly [number, number, number];
  /** Half width and half length, m. */
  size: readonly [number, number];
  /** Seconds the eye holds a moving piece, which draws it as a streak. */
  hold: number;
  /** Distance from the lens where pieces start to show and are full, m. */
  near: readonly [number, number];
  leaf?: boolean;
  /** A round grain. Without it a piece is a streak with straight ends, which near the lens reads as a square. */
  round?: boolean;
  /** Least half width on the screen, px, and how much of a piece thinner than that still shows. */
  least?: number;
  faint?: number;
  /** Share of the camera's own travel that slants the streaks. */
  slant?: number;
}

const vertexShader = `
  attribute vec4 seed;
  uniform vec3 place, box, drift, travel, center;
  uniform vec2 size, near;
  uniform float hold, clock, thin, faint;
  varying vec2 spot;
  varying float fade, dice;
  void main() {
    vec3 at = fract(seed.xyz + place) - .5;
    vec3 border = 1. - smoothstep(.36, .5, abs(at));
    at = at * box + center;
    dice = seed.w;
    float turn = seed.w * 61.;
    #ifdef LEAF
      at += .5 * vec3(sin(clock * 1.7 + turn), .4 * sin(clock * 2.3 + turn), cos(clock * 1.3 + turn * 1.7));
    #endif
    vec4 head = viewMatrix * vec4(at, 1.);
    vec3 way = mat3(viewMatrix) * ((drift * (.8 + .4 * seed.w) - travel) * hold);
    float away = -head.z;
    // A tail that comes near the lens would draw a white block over the screen, as when the camera jumps.
    if (!isOrthographic && way.z < 0.) way *= min(1., .4 * max(away, .01) / -way.z);
    vec4 tail = head;
    tail.xyz -= way;
    float grow = size.x * (.7 + .6 * fract(seed.w * 7.3));
    // No thinner than a pixel, only fainter: thin lines crawl.
    float least = isOrthographic ? thin : thin * away;
    fade = border.x * border.y * border.z * (isOrthographic ? 1. : smoothstep(near.x, near.y, away)) * max(faint, min(1., grow / least));
    grow = max(grow, least);
    spot = position.xy * 2.;
    vec2 along = isOrthographic ? tail.xy - head.xy : tail.xy / -tail.z - head.xy / -head.z;
    float span = length(along);
    vec2 dir = span > 1e-5 ? along / span : vec2(0., 1.);
    vec4 p = mix(head, tail, position.y + .5);
    #ifdef LEAF
      float a = clock * (2.6 + 3. * seed.x) + turn, tip = .35 + .65 * abs(cos(clock * (2.1 + 2.7 * seed.z) + turn * 2.3));
      vec2 leaf = vec2(position.x * tip, position.y * size.y / size.x) * 2. * grow;
      p.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * leaf;
    #else
      p.xy += (vec2(-dir.y, dir.x) * position.x + dir * position.y * size.y / size.x) * 2. * grow;
    #endif
    gl_Position = fade > .003 ? projectionMatrix * p : vec4(2., 2., 2., 1.);
  }
`;

const fragmentShader = `
  uniform vec3 tone, tone2;
  uniform float opacity;
  varying vec2 spot;
  varying float fade, dice;
  void main() {
    #ifdef LEAF
      // A pointed blade with a darker half and a vein, flat like the other drawn leaves.
      float half_ = (1. - spot.y * spot.y) * .72;
      float shape = smoothstep(half_ + .06, half_ - .06, abs(spot.x));
      vec3 color = mix(tone, tone2, fract(dice * 13.)) * (spot.x > 0. ? 1. : .74);
      color *= 1. - .3 * smoothstep(.1, .03, abs(spot.x));
      gl_FragColor = vec4(color, shape * min(1., fade * opacity));
    #else
      #ifdef ROUND
        float shape = 1. - smoothstep(.2, 1., length(spot));
      #else
      float shape = exp(-3.2 * spot.x * spot.x) * (1. - smoothstep(.7, 1., abs(spot.x))) * (1. - smoothstep(.55, 1., abs(spot.y)));
      #endif
      gl_FragColor = vec4(mix(tone, tone2, dice), shape * fade * opacity);
    #endif
  }
`;

const wrap = (value: number) => T.MathUtils.euclideanModulo(value, 1);

/** Pieces fixed in the world air, moved and stretched by the graphics card alone. */
export class AirField {
  private readonly offset = new T.Vector3();
  private readonly last = new T.Vector3(NaN, 0, 0);
  private readonly travel = new T.Vector3();
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;

  constructor(private readonly kind: AirKind) {
    const quad = new T.PlaneGeometry(1, 1), geometry = new T.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setAttribute('seed', new T.InstancedBufferAttribute(Float32Array.from({ length: kind.most * 4 }, mulberry32(kind.most + 71)), 4));
    geometry.instanceCount = 0;
    this.mesh = new T.Mesh(geometry, new T.ShaderMaterial({
      name: kind.name, vertexShader, fragmentShader, defines: { ...kind.leaf && { LEAF: '' }, ...kind.round && { ROUND: '' } },
      uniforms: {
        place: { value: this.offset }, box: { value: new T.Vector3(...kind.box) }, drift: { value: new T.Vector3(...kind.drift) }, travel: { value: this.travel },
        size: { value: new T.Vector2(...kind.size) }, near: { value: new T.Vector2(...kind.near) }, hold: { value: kind.hold }, clock: { value: 0 }, thin: { value: .001 },
        center: { value: new T.Vector3() }, faint: { value: kind.faint ?? 0 },
        tone: { value: new T.Color() }, tone2: { value: new T.Color() }, opacity: { value: 1 },
      },
      // The alpha of the picture holds the ink tags, so only the colour is mixed.
      transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false,
      blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    }));
    this.mesh.name = kind.name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  hide(): void {
    this.mesh.visible = false;
    this.last.x = NaN;
  }

  /** @param amount share of the pieces, 1 for 100% of the panel. @param center middle of the air that holds them. */
  update(scene: T.Object3D, camera: T.PerspectiveCamera | T.OrthographicCamera, dt: number, amount: number, opacity: number, scale: number, tone: T.Color, tone2: T.Color,
    center = camera.position): void {
    const { kind, mesh, offset, last, travel } = this, count = Math.round(Math.min(1, amount / 2) * kind.most);
    if (!count || opacity <= .004) return this.hide();
    if (mesh.parent !== scene) scene.add(mesh);
    const x = center.x + renderOrigin.x, { y } = center, z = center.z + renderOrigin.z, slant = kind.slant ?? 1;
    const moved = Math.hypot(x - last.x, y - last.y, z - last.z);
    // A cut to another place or camera is not a move.
    if (dt > 0 && moved < 1 + 110 * dt) travel.lerp(new T.Vector3(x - last.x, y - last.y, z - last.z).multiplyScalar(slant / dt), 1 - Math.exp(-20 * dt));
    else if (dt > 0) travel.setScalar(0);
    last.set(x, y, z);
    const u = mesh.material.uniforms, clock = u['clock'].value = (u['clock'].value + dt) % 7200;
    const [bx, by, bz] = kind.box, [dx, dy, dz] = kind.drift;
    offset.set(wrap((dx * clock - x) / bx), wrap((dy * clock - y) / by), wrap((dz * clock - z) / bz));
    u['size'].value.set(kind.size[0] * scale, kind.size[1] * scale);
    const half = camera instanceof T.OrthographicCamera ? (camera.top - camera.bottom) / 2 : Math.tan(T.MathUtils.DEG2RAD * camera.fov / 2);
    u['thin'].value = (kind.least ?? .4) * 2 * half / Math.max(1, window.innerHeight);
    u['center'].value.copy(center);
    u['opacity'].value = opacity;
    u['tone'].value.copy(tone);
    u['tone2'].value.copy(tone2);
    mesh.geometry.instanceCount = count;
    mesh.visible = true;
  }
}
