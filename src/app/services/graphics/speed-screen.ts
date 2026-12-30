import { Vector2, Vector3, type Camera } from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { clamp } from '../../models/utils';
import { feel } from '../game/speed-feel';
import { seatMark } from './anime-output';
import type { SpeedSense } from './speed-sense';

/** Streak at the border of the screen at 100%, as a share of the way to the vanishing point. */
const STREAK = .15;
/** Radius of the clean middle, in screen heights. */
const CLEAR = .2;
const LINES = .8, LINES_ALPHA = .7, LINES_REACH = .42;
/** Lives a streak goes through per second. */
const BEATS = 2.6;
const LENS = .75;

const fragment = `
uniform sampler2D tDiffuse;
uniform vec2 center, car, carSize;
uniform float aspect, blur, clearing, lines, linesAlpha, linesReach, linesTone, linesSoft, drawing, seated, daze, sway, lens, lensTime, gloom, taps;
varying vec2 vUv;

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }

/** One layer of drops: where the glass bends the picture (xy) and how much of the drop covers the pixel (z). */
vec3 drops(vec2 uv, float cells, float seed) {
  vec2 grid = uv * cells, id = floor(grid);
  vec2 dice = hash2(id + seed);
  float life = fract(lensTime * (.11 + .16 * dice.y) + dice.x);
  vec2 dice2 = hash2(id + seed + floor(lensTime * (.11 + .16 * dice.y) + dice.x) * 7.3);
  // The wind of the run pushes the drops up and away from the middle of the glass.
  // It never leaves its cell, or the border would cut it straight.
  vec2 at = fract(grid) - .5 - (dice2 - .5) * .36 - vec2(0., .16 * life * life);
  float size = (.06 + .17 * dice2.x * dice2.x) * smoothstep(0., .04, life) * (1. - smoothstep(.55, 1., life));
  float body = length(at * vec2(1.12, .92));
  float cover = step(1. - .55 * lens, dice2.y) * smoothstep(size, size * .55, body);
  return vec3(at / max(size, .01) * cover, cover);
}

void main() {
  vec2 uv = vUv;
  float wet = 0., rim = 0.;
  if (lens > 0.) {
    vec2 glass = vec2(uv.x * aspect, uv.y);
    vec3 drop = drops(glass, 7., 3.) + drops(glass + .37, 13., 11.);
    wet = min(1., drop.z);
    // A drop is a small lens: it shows the scene upside down, bright below and dark above.
    rim = drop.y * (.35 + .65 * dot(drop.xy, drop.xy));
    uv = clamp(uv - drop.xy * vec2(.07, .13), .001, .999);
  }
  vec2 ray = uv - center;
  float radius = length(ray * vec2(aspect, 1.));
  // The car stays as sharp as the road ahead: both sit inside the clean area.
  vec2 body = (uv - car) / carSize;
  float open = smoothstep(clearing, clearing + .55, radius) * smoothstep(.8, 1.75, length(body));
  float reach = blur * open;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  vec4 source = texture2D(tDiffuse, uv);
  // From the seat, the car around you carries a mark and stays sharp; only the world outside runs.
  bool own = seated > .5 && source.a >= 1.5;
  vec3 color = source.rgb;
  if (reach > .0008 && !own) {
    vec4 sum = vec4(source.rgb, 1.) * .001;
    for (float i = 0.; i < taps; i++) {
      vec4 tap = texture2D(tDiffuse, uv - ray * reach * (i + grain) / taps);
      sum += vec4(tap.rgb, 1.) * (seated > .5 && tap.a >= 1.5 ? 0. : 1.);
    }
    color = sum.rgb / sum.a;
  }
  if (daze > .002) {
    // Two eyes that no longer agree, wide apart at the blow and back together as the head clears.
    vec2 apart = vec2(.026 * daze * (1. + .35 * sway), .007 * daze * sway);
    vec3 ghosts = .5 * (texture2D(tDiffuse, uv + apart).rgb + texture2D(tDiffuse, uv - apart).rgb);
    vec3 soft = .25 * (texture2D(tDiffuse, uv + apart * .5 + vec2(0., .006 * daze)).rgb + texture2D(tDiffuse, uv - apart * .5 + vec2(0., .006 * daze)).rgb
      + texture2D(tDiffuse, uv + apart * .45 - vec2(0., .006 * daze)).rgb + texture2D(tDiffuse, uv - apart * .45 - vec2(0., .006 * daze)).rgb);
    color = mix(color, mix(ghosts, soft, .45), min(1., 1.25 * daze));
    float grey = dot(color, vec3(.2126, .7152, .0722));
    color = mix(color, vec3(grey), .55 * daze);
    vec2 edge = vUv - .5;
    color *= 1. - min(.92, daze) * smoothstep(.12, .62, dot(edge, edge) * 2.2);
  }
  if (gloom > 0.) {
    float grey = dot(color, vec3(.2126, .7152, .0722));
    color = mix(color, vec3(grey) * vec3(.9, .97, 1.05), .42 * gloom) * (1. - .16 * gloom);
  }
  if (lines > 0. && !own) {
    vec2 flat_ = ray * vec2(aspect, 1.);
    float turn = atan(flat_.y, flat_.x) / 6.2831853 + .5, ink = 0.;
    for (float layer = 0.; layer < 2.; layer++) {
      float count = 44. + 39. * layer, slot = turn * count + layer * .37, id = floor(slot), across = (fract(slot) - .5) * 2.;
      float dice = hash(id * 1.3 + layer * 53.);
      // Each streak has a life of its own: it fades in, rushes outwards and fades out.
      float beat = drawing * (.9 + 1.3 * dice) + dice * 31., n = floor(beat), life = fract(beat);
      float chance = hash(id * 1.7 + n * 5.3 + layer * 11.), dice2 = hash(id * 2.9 + n * 3.1);
      if (chance > lines * (.52 + .12 * layer)) continue;
      float start = mix(.95, .24, min(1., linesReach) * (.4 + .6 * dice2)) + .2 * life;
      float along = smoothstep(start, start + .34, radius);
      float width = (.14 + .3 * dice2) * mix(.8, 1.25, linesSoft);
      float edge = exp(-pow(abs(across) / width, mix(7., 1.7, linesSoft)) * 1.4);
      ink = max(ink, edge * along * sin(3.14159 * life) * (.55 + .45 * dice));
    }
    ink *= smoothstep(.9, 1.7, length(body));
    // Air smeared by the speed: it darkens what is behind it instead of painting over it.
    color = mix(color, mix(color * .1 + vec3(.004, .005, .009), vec3(.96, .97, 1.), linesTone), ink * linesAlpha);
  }
  color *= 1. - wet * .42 * clamp(rim, -.7, 1.);
  gl_FragColor = vec4(color, seated > .5 ? 1. : source.a);
}`;

const point = new Vector3();

/** Everything the speed does to the picture itself: tunnel blur, streaks, the daze of a crash and drops on the lens. */
export class SpeedScreen extends ShaderPass {
  /** The player's own switch for the blur. */
  blurs = true;
  private clock = 0;
  private lens = 0;
  private gloom = 0;
  private strokes = 0;
  private readonly middle = new Vector2(.5, .5);

  constructor() {
    super({
      name: 'SpeedScreen',
      uniforms: {
        tDiffuse: { value: null }, center: { value: new Vector2(.5, .5) }, car: { value: new Vector2(.5, .3) }, carSize: { value: new Vector2(.1, .1) },
        aspect: { value: 1 }, blur: { value: 0 }, clearing: { value: CLEAR }, lines: { value: 0 }, linesAlpha: { value: 0 }, linesReach: { value: 0 }, linesTone: { value: 0 }, linesSoft: { value: 1 }, seated: { value: 0 },
        drawing: { value: 0 }, daze: { value: 0 }, sway: { value: 0 }, lens: { value: 0 }, lensTime: { value: 0 }, gloom: { value: 0 }, taps: { value: 12 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: fragment,
    });
    this.enabled = false;
  }

  /** For a photo: only the grey of the rain stays. */
  still(): void {
    for (const name of ['blur', 'lines', 'daze', 'lens']) this.uniforms[name].value = 0;
  }

  rest(): void {
    this.enabled = false;
    seatMark.value = 0;
    this.lens = this.gloom = this.strokes = 0;
  }

  /**
   * @param car centre of the driven car in the space of `camera`, or null from its own seat.
   * @param cabin the view is inside the car.
   * @param tagged the picture tells the car you sit in from the road, as only the anime style does. Without it little is drawn inside.
   * @param rain how hard it rains right here, 0 to 1.
   */
  prepare(camera: Camera, car: Vector3 | null, cabin: boolean, tagged: boolean, sense: SpeedSense, rain: number, aspect: number, dt: number, low: boolean): void {
    const f = feel(), u = this.uniforms;
    this.clock += dt;
    const settle = 1 - Math.exp(-3 * dt);
    this.lens += ((cabin ? 0 : Math.min(1.8, f.rainLens * rain * LENS)) - this.lens) * settle;
    this.gloom += (Math.min(1.6, f.rainSky * rain) - this.gloom) * settle;
    this.strokes += (clamp(sense.pace - .3, 0, 1) / .7 + .45 * sense.nitro - this.strokes) * (1 - Math.exp(-5 * dt));

    // The streaks leave from the point the car travels to, not from the middle of the screen.
    point.set(camera.position.x + Math.sin(sense.course) * 400, camera.position.y - 3, camera.position.z + Math.cos(sense.course) * 400).project(camera);
    const ahead = point.z < 1 && Math.abs(point.x) < 1.4 && Math.abs(point.y) < 1.4 && sense.speed > 3;
    this.middle.lerp(ahead ? new Vector2(point.x * .5 + .5, point.y * .5 + .5) : new Vector2(.5, .5), 1 - Math.exp(-6 * dt));
    u['center'].value.copy(this.middle);
    if (car) {
      point.copy(car).project(camera);
      u['car'].value.set(point.x * .5 + .5, point.y * .5 + .5);
      // Size of the car on this screen, from a car of 2.6 m by 1.9 m at the same distance.
      const e = camera.projectionMatrix.elements, away = Math.max(1, camera.position.distanceTo(car));
      u['carSize'].value.set(.5 * e[0] * 1.55 / away, .5 * e[5] * 1.2 / away);
    } else {
      u['car'].value.set(.5, -9);
      u['carSize'].value.set(.1, .1);
    }
    u['aspect'].value = aspect;
    u['blur'].value = Number(this.blurs) * STREAK * f.blur * Math.min(1.3, sense.pace + .3 * sense.nitro) * (cabin && !tagged ? .15 : car ? 1 : .8);
    u['seated'].value = Number(!car && tagged);
    u['clearing'].value = CLEAR * f.blurClear;
    u['lines'].value = cabin && !tagged ? 0 : LINES * f.lines * clamp(this.strokes, 0, 1.5);
    u['linesAlpha'].value = Math.min(1, LINES_ALPHA * f.linesAlpha);
    u['linesReach'].value = LINES_REACH * f.linesReach * (.6 + .5 * Math.min(1.2, this.strokes)) * 2;
    u['linesTone'].value = clamp(f.linesTone / 100, 0, 1);
    u['linesSoft'].value = clamp(f.linesSoft, 0, 1.6);
    u['drawing'].value = this.clock * BEATS % 512;
    u['daze'].value = Math.min(1.15, f.daze * sense.daze) * (cabin ? .6 : 1);
    u['sway'].value = Math.sin(this.clock * 3.1);
    u['lens'].value = this.lens < .02 ? 0 : this.lens;
    u['lensTime'].value = this.clock % 3600;
    u['gloom'].value = this.gloom < .01 ? 0 : this.gloom;
    u['taps'].value = low ? 12 : 18;
    this.enabled = u['blur'].value > .0005 || u['lines'].value > .01 && u['linesAlpha'].value > 0
      || u['daze'].value > .002 || u['lens'].value > 0 || u['gloom'].value > 0;
    seatMark.value = this.enabled ? u['seated'].value : 0;
  }
}
