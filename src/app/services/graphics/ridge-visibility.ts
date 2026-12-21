import { MathUtils, Vector2, type DataTexture, type Vector3, type Vector4 } from 'three';
import { canopyMap, ridgeMap } from './campos-atmosphere';

const { clamp, lerp, smoothstep } = MathUtils;
const far = new Vector2(), mid = new Vector2(), near = new Vector2();

// Sample the same repeating, bilinear R8 fields as reflectedHorizon, once per light.
function sample(map: DataTexture, u: number, v: number): number {
  const { width, height, data } = map.image;
  if (!data) return 0;
  const x = u * width - .5, y = v * height - .5;
  const i = Math.floor(x), j = Math.floor(y);
  const a = i & (width - 1), b = (i + 1) & (width - 1);
  const c = (j & (height - 1)) * width, d = ((j + 1) & (height - 1)) * width;
  return lerp(lerp(data[c + a], data[c + b], x - i), lerp(data[d + a], data[d + b], x - i), y - j) / 255;
}

function bearing(out: Vector2, x: number, z: number, sx: number, sz: number): void {
  const along = sx * x + sz * z;
  const t = Math.sqrt(Math.max(0, 1 - sx * sx - sz * sz + along * along)) - along;
  out.set(sx + x * t, sz + z * t);
}

function summit(d: Vector2, x: number, z: number, width: number): number {
  return clamp(1 - (1 - d.x * x - d.y * z) / width, 0, 1) ** 2;
}

function serraTop(dir: Vector4, x: number, y: number, z: number): number {
  const gx = (x - 1800) * .001, gz = (z + 39200) * .001;
  const altitude = clamp((y + 280) * .001, -.72, .54);
  const length = Math.max(Math.hypot(dir.x, dir.z), .001);
  const dx = dir.x / length, dz = dir.z / length;
  bearing(far, dx, dz, gx * .022, gz * .022);
  bearing(mid, dx, dz, gx * .032, gz * .032);
  bearing(near, dx, dz, gx * .043, gz * .043);
  const map = ridgeMap();
  const back = .177 + .067 * summit(far, .362, .932, .09)
    + .036 * summit(far, -.999, .044, .297) + .049 * summit(far, .39, -.921, .46)
    + .059 * (sample(map, far.x * 1.21, far.y * 1.21) - .5) - .032 * altitude;
  const middle = .125 + .126 * summit(mid, .749, .663, .14) + .058 * summit(mid, .211, .977, .085)
    + .056 * summit(mid, -.193, .981, .063) + .083 * summit(mid, -.891, -.454, .28)
    + .085 * summit(mid, .836, -.549, .255) + .029 * (sample(map, mid.x * 1.77, mid.y * 1.77) - .5) - .048 * altitude;
  const shoulder = .278 - .353 * Math.sqrt(.004 + 2 * (1 - near.x * .86 - near.y * .51));
  const high = .261 - .34 * Math.sqrt(.004 + 2 * (1 - near.x * .946 - near.y * .324));
  const low = .168 - 2.08 * (1 + near.x * .148 - near.y * .989);
  const front = .101 + .106 * summit(near, -.625, -.781, .36) + .061 * summit(near, .63, -.777, .277);
  const shift = .021 * (sample(map, near.x * 1.6, near.y * 1.6) - .5) - .056 * altitude;
  const forest = .034 + .091 * summit(near, .936, .352, .18) + .059 * summit(near, -.37, .929, .14)
    + .063 * sample(map, near.x * .98, near.y * .98) - .055 * altitude
    + .009 * sample(canopyMap(), near.x * 3.2, near.y * 3.2);
  return Math.max(back, middle, Math.max(shoulder, high, low, front) + shift, forest);
}

function camposTop(dir: Vector4, height: number): number {
  const y = clamp(height / 2900, -.047, .08);
  const map = ridgeMap();
  const x = 2.714 + dir.x * .36, z = -16.83 + dir.z * .36;
  const grove = sample(map, x * 32, z * 32);
  const crest = sample(map, x * 3.1, z * 3.1) * .075 - .018 + (grove - .5) * .011;
  return Math.max(
    .055 + .099 * sample(map, 2.714 + dir.x * 2.14, -16.83 + dir.z * 2.14) - .47 * y,
    .018 + .11 * sample(map, 2.714 + dir.x * 1.27, -16.83 + dir.z * 1.27) - .79 * y,
    -.028 + .134 * sample(map, 2.714 + dir.x * .68, -16.83 + dir.z * .68) - 1.47 * y,
    crest + sample(canopyMap(), x * 8.8, z * 8.8) * (.006 + .009 * grove) - y / .36,
  );
}

export function ridgeVisibility(dir: Vector4, camera: Vector3, origin: Vector3, campos: number, serra: number): number {
  if (dir.y > .48 || (campos <= 0 && serra <= 0)) return 1;
  const height = camera.y + origin.y;
  let visible = 1;
  if (campos > 0 && serra < 1 && dir.y < .242) {
    const top = camposTop(dir, height);
    visible = lerp(1, smoothstep(dir.y, top - .012, top + .012), campos);
  }
  if (serra <= 0) return visible;
  const top = serraTop(dir, camera.x + origin.x, height, camera.z + origin.z);
  return lerp(visible, smoothstep(dir.y, top - .012, top + .012), serra);
}
