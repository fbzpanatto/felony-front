import { alpineSky } from './campos-scenery';
import { Color, DataTexture, FogExp2, LinearFilter, Vector3, MathUtils, RedFormat, RepeatWrapping } from 'three';
import { pixelRidges } from './pixel-sky';
import { mountainOrigin } from '../challenges/mountain/campos-data';
import { renderOrigin } from './render-origin';
import { CAMPOS_TOP } from '../../models/world-descriptor';
import { PILOT_FOG_DENSITY } from '../../models/pilot-daylight';
import { mulberry32 } from '../../models/utils';
import { placeUniforms } from './serra-place';

type SerraHorizon = 'mountains' | 'city' | 'fafe' | 'haruna' | 'rastro';

/** The rally and Campos keep their hour; Haruna gets a low autumn sun and the east wall of Rastro its morning. */
export const mountainHours: Readonly<Record<SerraHorizon, number>> = { mountains: 15, city: 15, fafe: 15, haruna: 16.1, rastro: 10.3 };

export class SerraFog extends FogExp2 {
  /** Only the anime sky tints the haze along the route. */
  follows = true;

  /** `hour` is the one the player chose; without it the place keeps its own. */
  constructor(readonly horizon: SerraHorizon = 'mountains', readonly hour?: number) { super(0xa3bbcf, 0); }

  followRoute(horizon: Color, night: number, x: number, z: number): void {
    if (!this.follows) return;
    if (this.horizon === 'fafe') {
      this.color.copy(horizon);
      this.density = .00045 + .00016 * night;
      return;
    }
    if (this.horizon === 'haruna' || this.horizon === 'rastro') {
      this.color.copy(horizon).lerp(placeUniforms.placeAir.value, .5 * (1 - night));
      return;
    }
    const worldX = x - mountainOrigin.x + CAMPOS_TOP.x;
    const worldZ = z - mountainOrigin.z + CAMPOS_TOP.z;
    camposHaze(this, horizon, mountainWeight(worldX, worldZ), night, worldZ);
    this.density = 0;
  }
}

export function ridgeOrigin(out: Vector3, challenge: boolean): void {
  out.set(renderOrigin.x, -CAMPOS_TOP.y, renderOrigin.z);
  if (challenge) {
    out.x += CAMPOS_TOP.x - mountainOrigin.x;
    out.y = -mountainOrigin.y;
    out.z += CAMPOS_TOP.z - mountainOrigin.z;
  }
}

export function mountainWeight(x: number, z: number): number {
  const dz = z - CAMPOS_TOP.z;
  return 1 - MathUtils.smoothstep(Math.max(Math.abs(x - CAMPOS_TOP.x), -dz, dz - 9000), 5800, 7500);
}

export function camposHaze(fog: FogExp2, horizon: Color, weight: number, night: number, z: number): void {
  fog.color.copy(horizon);
  fog.color.r *= 1 - 0.23 * weight;
  fog.color.g *= 1 - 0.11 * weight;
  const town = 1 - MathUtils.smoothstep(z - CAMPOS_TOP.z, 0, 1200);
  const density = MathUtils.lerp(1.23 + 0.17 * night, 0.72 + 0.23 * night, town);
  fog.density = PILOT_FOG_DENSITY * MathUtils.lerp(1, density, weight);
}

let relief: DataTexture | undefined;

export function ridgeMap(): DataTexture {
  if (relief) return relief;
  const size = 256;
  const random = mulberry32(4839);
  const field = new Float32Array(size * size);
  for (let n = 4; n <= size; n *= 2) {
    const noise = Float32Array.from({ length: n * n }, () => random() - 0.5);
    const scale = n / size;
    const gain = 0.49 ** Math.log2(n / 4);
    for (let y = 0; y < size; y++) {
      const j = Math.floor(y * scale), a = j * n, b = ((j + 1) % n) * n;
      const v = MathUtils.smoothstep(y * scale - j, 0, 1);
      for (let x = 0; x < size; x++) {
        const i = Math.floor(x * scale), k = (i + 1) % n;
        const u = MathUtils.smoothstep(x * scale - i, 0, 1);
        field[y * size + x] += gain * MathUtils.lerp(
          MathUtils.lerp(noise[a + i], noise[a + k], u),
          MathUtils.lerp(noise[b + i], noise[b + k], u), v);
      }
    }
  }
  relief = new DataTexture(Uint8Array.from(field, h => MathUtils.clamp(128 + h * 170, 0, 255)), size, size, RedFormat);
  relief.wrapS = relief.wrapT = RepeatWrapping;
  relief.magFilter = relief.minFilter = LinearFilter;
  relief.needsUpdate = true;
  return relief;
}

let canopy: DataTexture | undefined;

export function canopyMap(): DataTexture {
  if (canopy) return canopy;
  const size = 256;
  const heights = new Uint8Array(size * size);
  const random = mulberry32(31862);
  for (let group = 0; group < 114; group++) {
    const x = random() * size, y = random() * size;
    const spread = 5 + random() * 16;
    for (let tree = 0; tree < 24; tree++) {
      const cx = x + (random() - 0.5) * spread * 2;
      const cy = y + (random() - 0.5) * spread;
      const height = 96 + random() * 159;
      const radius = 1.2 + random() * 2.35;
      for (let j = Math.ceil(cy - radius); j <= cy + radius; j++) {
        for (let i = Math.ceil(cx - radius); i <= cx + radius; i++) {
          const r2 = ((i - cx) ** 2 + (j - cy) ** 2) / (radius * radius);
          if (r2 >= 1) continue;
          const k = ((j + size) % size) * size + (i + size) % size;
          heights[k] = Math.max(heights[k], height * Math.sqrt(1 - r2));
        }
      }
    }
  }
  canopy = new DataTexture(heights, size, size, RedFormat);
  canopy.wrapS = canopy.wrapT = RepeatWrapping;
  canopy.magFilter = canopy.minFilter = LinearFilter;
  canopy.needsUpdate = true;
  return canopy;
}

export const camposPeaks = `
    // Translating a noise slice with the car reshapes the ridges instead of moving them.
    vec3 eye = vec3(2.714, (cameraPosition.y + skyOrigin.y) / 2900.0, -16.83);
    vec3 elevation = vec3(
      texture2D(ridgeMap, eye.xz + dir.xz * 2.14).r,
      texture2D(ridgeMap, eye.xz + dir.xz * 1.27).r,
      texture2D(ridgeMap, eye.xz + dir.xz * 0.68).r);
    vec3 peaks = vec3(0.055,0.018,-0.028) + elevation * vec3(0.099,0.11,0.134)
      - clamp(eye.y, -0.047, 0.08) * vec3(0.47,0.79,1.47);
`;

export const camposFoothill = `
    vec2 foothill = eye.xz + dir.xz * 0.36;
    float crest = texture2D(ridgeMap, foothill * 3.1).r * 0.075 - 0.018;
    float grove = texture2D(ridgeMap, foothill * 32.0).r;
    crest += (grove - 0.5) * 0.011;
    vec2 treeline = foothill * 8.8;
    float crown = texture2D(canopyMap, treeline).r;
    float canopyHeight = crown * (0.006 + 0.009 * grove);
`;

export const mountainHorizon = `
  ${alpineSky}
  vec3 openSky = col;
  if (serraAnime < 1. && ridgeStrength > 0.0 && h < 0.23) {
    ${camposPeaks}
    vec3 bands = smoothstep(vec3(h - 0.0022), vec3(h + 0.0022), peaks);
    float warmth = az * sunLow * sunVis;
    vec3 air = mix(hazeColor, sunColor, 0.21 * warmth);
    vec3 slope = mix(vec3(0.035,0.083,0.14), vec3(0.004,0.009,0.025), night);
    vec3 depth = vec3(0.30,0.54,0.75) - vec3(0.13,0.21,0.29)
      * smoothstep(vec3(0.),vec3(0.11),peaks-h);
    vec2 side = vec2(-dir.z, dir.x);
    float light = dot(side, sunN.xz) * dayF * sunVis;
    vec2 ridge = eye.xz + dir.xz * 0.68;
    float fold = texture2D(ridgeMap, ridge * 4.5 + dir.xz * (peaks.z-h) * 1.8).r - 0.5;
    depth += vec3(0.08,0.15,0.24) * fold;
    float shade = mix(0., depth.x, bands.r);
    shade = mix(shade, depth.y, bands.g);
    shade = mix(shade, depth.z, bands.b);
    vec3 mountains = mix(air, slope, shade);
    mountains += sunColor * warmth * pow(sd, 32.0) * (1.0 - bands.b) * 0.14;

    if (camposAnime > 0.) {
      float facet = smoothstep(-.09,.13,fold + .17*light);
      vec3 back = mix(vec3(.208,.442,.68),vec3(.3,.55,.735),facet);
      vec3 middle = mix(vec3(.073,.21,.316),vec3(.138,.34,.427),facet);
      vec3 flank = mix(vec3(.032,.136,.166),vec3(.107,.26,.152),facet);
      vec3 hillside = mix(mix(back,middle,bands.g),flank,bands.b);
      float veil = smoothstep(.01,.087,mix(mix(peaks.x,peaks.y,bands.g),peaks.z,bands.b) - h);
      float clearDay = camposAnime * dayF * (1. - twilight(sunN.y));
      mountains = mix(mountains,mix(hillside,air,.24 * veil),clearDay * .94);
    }
    ${pixelRidges}
    ${camposFoothill}
    float localHeight = h + clamp(eye.y, -0.047, 0.08) / 0.36;
    float nearBand = smoothstep(localHeight - 0.0014, localHeight + 0.0014, crest + canopyHeight);
    if (nearBand > 0.0) {
      float drop = max(0.0, crest - localHeight);
      vec2 flank = foothill * 9.0 - dir.xz * drop * 4.0;
      float ravine = texture2D(ridgeMap, flank).r;
      float facing = ravine - texture2D(ridgeMap, flank + side * 0.027).r;
      float sunlit = clamp(0.45 + facing * light * 3.0 + (ravine - 0.5) * 0.85, 0.0, 1.0);
      vec3 forest = mix(vec3(0.014,0.047,0.056),vec3(0.137,0.199,0.085),sunlit);
      float copse = texture2D(canopyMap, treeline - dir.xz * drop * 5.5).r;
      float foliage = smoothstep(0.035, 0.55, copse) * (1.0 - smoothstep(0.036, 0.085, drop));
      vec3 leaves = mix(vec3(0.009,0.026,0.024), vec3(0.066,0.105,0.038), copse * sunlit);
      forest = mix(forest, leaves, foliage);
      forest = mix(vec3(0.003,0.007,0.016), forest * (0.8 + 0.4 * grove), dayF);
      float veil = 0.21 + 0.48 * smoothstep(0.0, 0.091, drop);
      mountains = mix(mountains, mix(forest, air, veil * (1.0 - 0.19 * foliage)), nearBand);
    }
    mountains = mix(mountains, hazeColor, smoothstep(0.02, 0.17, -h));
    ridgeCover = ridgeStrength * max(max(bands.r, bands.g), max(bands.b, nearBand));
    col = mix(col, mountains, ridgeCover);
  }
  if (serraAnime > 0. && h < .33) {
    col = mix(col, serraHorizon(openSky,dir,h,az,sunN,sunVis),serraAnime);
  }
`;
