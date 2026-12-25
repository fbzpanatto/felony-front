import * as THREE from 'three';
import { type Brush, CHALK, dice, painted, repaint, shape } from './cabin-paint';
import type { CabinFrame, RearCar } from './cabin-kit';

/** How a mirror looks back, in shares of its own picture. */
export interface MirrorView {
  /** Where the driver's straight-back line meets the glass, from the left. */
  readonly centre: number;
  readonly horizon: number;
  /** Width covered by one metre at one metre away, then the same for the height. */
  readonly wide: number;
  readonly tall: number;
  /** Sideways place of the mirror in the car (m). */
  readonly x: number;
  /** Share of the panorama seen at once. */
  readonly share: number;
}

export interface Mirror {
  readonly material: THREE.ShaderMaterial;
  /** Paints the fixed layers again, for a car that changed colour. */
  repaint(): void;
  show(frame: CabinFrame): void;
}

export const REAR_CARS = 2;
const PANORAMA = [1024, 256] as const;
const DUSK = new THREE.Color(1, 0.8, 0.74), NIGHTFALL = new THREE.Color(0.02, 0.035, 0.07);
/** Cars are drawn a little larger than life, so they read on so small a glass (m). */
const EYE_HEIGHT = 1.15, CAR_WIDTH = 2.5, CAR_HEIGHT = 1.9;

function clouds(c: Brush, w: number, roll: () => number): void {
  for (let i = 0; i < 9; i++) {
    const x = i * w / 9 + roll() * 40, y = 22 + roll() * 22;
    for (let k = 0; k < 7; k++) {
      c.fillStyle = k < 3 ? '#9cc7e6' : '#fbf6e8';
      c.beginPath();
      c.arc((x + k * 9 - (k < 3 ? 0 : 24)) % w, y + (k < 3 ? 5 : 0) - 5 * Math.sin(k), 9 + 5 * roll(), 0, 7);
      c.fill();
    }
  }
}

function trees(c: Brush, w: number, roll: () => number, count: number, base: number): void {
  for (let i = 0; i < count; i++) {
    const x = i * w / count + roll() * 6, r = 5 + 6 * roll();
    c.fillStyle = i % 3 ? '#1c4f45' : '#2f6d45';
    c.beginPath();
    c.arc(x, base - r * 0.6, r, 0, 7);
    c.fill();
  }
}

function hills(c: Brush, w: number, h: number): void {
  const roll = dice(5);
  clouds(c, w, roll);
  const ridge = (base: number, swing: number, turns: readonly number[], color: string, lit: string): void => {
    const at = (x: number): number => base - turns.reduce((sum, t, i) => sum + swing / (i + 1) * Math.sin(x / w * Math.PI * 2 * t + i * 2), 0);
    shape(c, color, [[0, h], ...Array.from({ length: 129 }, (_, i): [number, number] => [i * 8, at(i * 8)]), [w, h]]);
    for (let x = 0; x < w; x += 26) {
      const y = at(x), drop = 10 + 14 * roll();
      shape(c, lit, [[x, y + 2], [x + 15, at(x + 15) + 2], [x + 6 + drop, y + drop + 4], [x + drop - 4, y + drop + 4]]);
    }
  };
  ridge(58, 13, [3, 7, 13], '#2b7fa6', '#4ba0b4');
  ridge(74, 9, [4, 9, 17], '#1f6a6e', '#4f9c62');
  trees(c, w, roll, 90, 90);
  c.fillStyle = '#4f8f46';
  c.fillRect(0, 88, w, 40);
}

/** Towers, houses and street trees. The amber of the windows is what stays lit at night. */
function skyline(c: Brush, w: number, h: number): void {
  const roll = dice(17);
  clouds(c, w, roll);
  const row = (step: number, low: number, high: number, tones: readonly (readonly [string, string])[], lit: number): void => {
    for (let x = 0, i = 0; x < w; i++) {
      const wide = Math.min(w - x, step * (0.6 + 0.8 * roll())), top = 90 - low - (high - low) * roll() ** 1.6;
      const [face, side] = tones[i % tones.length];
      c.fillStyle = side;
      c.fillRect(x, top, wide, 90 - top);
      c.fillStyle = face;
      c.fillRect(x, top, wide * 0.68, 90 - top);
      if (i % 4 === 0) c.fillRect(x + wide * 0.3, top - 7, 2, 7);
      for (let y = top + 4; y < 84; y += 6) for (let wx = x + 3; wx < x + wide * 0.62; wx += 5) {
        c.fillStyle = roll() < lit ? '#ffc65a' : side;
        c.fillRect(wx, y, 2.6, 3);
      }
      x += wide;
    }
  };
  row(24, 26, 62, [['#8fb7d6', '#6f9cc4'], ['#a5c6dc', '#7ea9cc']], 0.05);
  row(34, 12, 44, [['#e7d8bd', '#a89f9d'], ['#c98d6c', '#8a5f5c'], ['#9fb0c4', '#66789a'], ['#f0ead9', '#a9b0bb']], 0.22);
  trees(c, w, roll, 38, 92);
  c.fillStyle = '#8b93a3';
  c.fillRect(0, 88, w, 40);
  c.fillStyle = '#b9bfca';
  c.fillRect(0, 88, w, 3);
}

let places: THREE.CanvasTexture | undefined;

/** The countryside above, the city below. Both close on themselves. */
function panorama(): THREE.CanvasTexture {
  if (places) return places;
  const [w, h] = [PANORAMA[0], PANORAMA[1] / 2];
  places = painted(...PANORAMA, c => {
    for (const [i, scene] of [hills, skyline].entries()) {
      c.save();
      c.translate(0, i * h);
      c.beginPath();
      c.rect(0, 0, w, h);
      c.clip();
      const sky = c.createLinearGradient(0, 0, 0, 78);
      sky.addColorStop(0, '#2f93d6');
      sky.addColorStop(1, '#bfe9f4');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      scene(c, w, h);
      c.restore();
    }
  });
  places.wrapS = THREE.RepeatWrapping;
  return places;
}

let sprite: THREE.CanvasTexture | undefined;

/** A car seen from the front. Red is paint, green is lamp and blue is the light bar of the police. */
function carSprite(): THREE.CanvasTexture {
  if (sprite) return sprite;
  sprite = painted(128, 128, c => {
    c.clearRect(0, 0, 128, 128);
    shape(c, '#0000ff', [[42, 6], [86, 6], [88, 18], [40, 18]]);
    shape(c, '#c00000', [[36, 16], [92, 16], [108, 58], [20, 58]]);
    shape(c, '#120000', [[40, 21], [88, 21], [101, 55], [27, 55]]);
    shape(c, '#3a0000', [[40, 21], [58, 21], [40, 55], [27, 55]]);
    shape(c, '#ff0000', [[20, 54], [108, 54], [120, 72], [120, 104], [8, 104], [8, 72]]);
    shape(c, '#900000', [[8, 84], [120, 84], [120, 108], [8, 108]]);
    shape(c, '#100000', [[42, 76], [86, 76], [82, 90], [46, 90]]);
    for (const x of [10, 90]) shape(c, '#00ff00', [[x, 72], [x + 28, 72], [x + 26, 83], [x + 2, 83]]);
    for (const x of [12, 94]) shape(c, '#0a0000', [[x, 106], [x + 22, 106], [x + 20, 126], [x + 2, 126]]);
  });
  sprite.colorSpace = THREE.NoColorSpace;
  sprite.generateMipmaps = false;
  sprite.minFilter = THREE.LinearFilter;
  return sprite;
}

/** A straight road running away behind the car, on a 512 x 128 picture. */
export function rearRoad(c: Brush, [left, right]: readonly [number, number], spread: readonly [number, number], y = 74): void {
  const middle = (left + right) / 2, foot = (spread[0] + spread[1]) / 2;
  shape(c, '#4a5873', [[left, y], [right, y], [spread[1], 128], [spread[0], 128]]);
  shape(c, '#57688a', [[left, y], [middle - 6, y], [foot - 56, 128], [spread[0], 128]]);
  for (const [k, half, tall] of [[0.08, 2, 5], [0.26, 3, 8], [0.52, 5, 14]]) {
    const x = middle + (foot - middle) * k, at = y + 54 * k;
    shape(c, CHALK, [[x - half * 0.8, at], [x + half * 0.8, at], [x + half, at + tall], [x - half, at + tall]]);
  }
  for (const [top, end, s] of [[left, spread[0], 1], [right, spread[1], -1]]) shape(c, CHALK, [[top + s * 3, y + 1], [top + s * 6, y + 1], [end + s * 20, 128], [end + s * 8, 128]]);
}

/** `road` and `frame` paint 512 x 128 see-through layers: the cars behind drive between them. */
export function mirror(road: (c: Brush) => void, frame: (c: Brush) => void, view: MirrorView): Mirror {
  const layers = (c: Brush): void => {
    c.clearRect(0, 0, 512, 256);
    for (const [i, layer] of [road, frame].entries()) {
      c.save();
      c.translate(0, i * 128);
      c.beginPath();
      c.rect(0, 0, 512, 128);
      c.clip();
      layer(c);
      c.restore();
    }
  };
  const front = painted(512, 256, layers);
  const cars = Array.from({ length: REAR_CARS }, () => new THREE.Vector4()), black = new THREE.Color(0, 0, 0);
  const paints = cars.map(() => new THREE.Color()), sirens = cars.map(() => new THREE.Color());
  const uniforms = {
    back: { value: panorama() }, front: { value: front }, sprite: { value: carSprite() },
    turn: { value: 0 }, place: { value: 0 }, dusk: { value: 0 }, night: { value: 0 }, light: { value: new THREE.Color() },
    cars: { value: cars }, paints: { value: paints }, sirens: { value: sirens }, carCount: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      uniform sampler2D back, front, sprite; uniform float turn, place, dusk, night; uniform vec3 light;
      uniform vec4 cars[${REAR_CARS}]; uniform vec3 paints[${REAR_CARS}], sirens[${REAR_CARS}]; uniform int carCount;
      varying vec2 vUv;
      vec2 row(float x, float index) { return vec2(x, 1. - (clamp(vUv.y, .012, .988) + index) * .5); }
      void main() {
        float x = vUv.x * ${view.share.toFixed(3)} + turn;
        vec3 seen = mix(texture2D(back, row(x, 0.)).rgb, texture2D(back, row(x, 1.)).rgb, place);
        vec3 lit = seen * smoothstep(.2, .45, seen.r - seen.b) * place * 2.;
        seen = mix(seen, vec3(1.05, .6, .44) * (.25 + dot(seen, vec3(.3, .5, .2))), .62 * dusk);
        vec4 road = texture2D(front, row(vUv.x, 0.)), frame = texture2D(front, row(vUv.x, 1.));
        seen = mix(seen, road.rgb, road.a);
        lit *= 1. - road.a;
        vec3 flash = vec3(0.);
        for (int i = 0; i < ${REAR_CARS}; i++) {
          vec4 car = cars[i];
          vec2 q = (vUv - vec2(car.x - car.z * .5, car.y - car.w)) / max(car.zw, vec2(.001));
          vec4 body = texture2D(sprite, vec2(q.x, 1. - q.y));
          float police = step(.001, dot(sirens[i], vec3(1.)));
          float cover = i < carCount && all(lessThan(abs(q - .5), vec2(.5))) ? body.a * mix(1. - step(.5, body.b), 1., police) : 0.;
          seen = mix(seen, paints[i] * body.r * body.r + vec3(.012, .016, .026), cover);
          lit = mix(lit, vec3(1.7, 1.5, 1.15) * body.g * mix(.45, 1., night) + sirens[i] * body.b * 2.4, cover);
          if (i < carCount) {
            vec2 off = (vUv - vec2(car.x, car.y - car.w * .92)) / vec2(${(view.wide / view.tall).toFixed(3)}, 1.);
            lit += sirens[i] * 1.5 * exp(-dot(off, off) / (.006 + .09 * car.w * car.w));
            flash += sirens[i] * smoothstep(.02, .3, car.z);
          }
        }
        seen = mix(seen, frame.rgb, frame.a);
        lit *= 1. - frame.a;
        float streak = smoothstep(.02, .0, abs(fract(vUv.x * 1.15 + vUv.y * .3 - .12) - .5) - .045);
        gl_FragColor = vec4((seen + streak * .05) * light + lit * mix(.5, .8, night) + flash * (.09 + .12 * seen), 1.);
      }`,
  });
  const put = (i: number, { at, paint, siren }: RearCar): void => {
    const far = Math.max(2.6, -at.z);
    cars[i].set(view.centre - (at.x - view.x) / far * view.wide, view.horizon + EYE_HEIGHT / far * view.tall, CAR_WIDTH / far * view.wide, CAR_HEIGHT / far * view.tall);
    paints[i].copy(paint);
    sirens[i].copy(siren ?? black);
  };
  return {
    material, repaint: () => repaint(front, layers),
    show: ({ heading, night, sunset, place, behind }) => {
      uniforms.turn.value = 3 * heading / (Math.PI * 2);
      uniforms.place.value = place;
      uniforms.dusk.value = sunset * (1 - night);
      uniforms.night.value = night;
      uniforms.light.value.setRGB(0.95, 0.95, 0.95).lerp(DUSK, sunset).lerp(NIGHTFALL, night);
      uniforms.carCount.value = Math.min(behind.length, REAR_CARS);
      for (let i = 0; i < uniforms.carCount.value; i++) put(i, behind[i]);
    },
  };
}
