import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, type Texture } from 'three';
import { mulberry32 } from '../../models/utils';

/** Bolts painted once, side by side. Each strike picks from them, turned either way. */
const KINDS = 4, WIDE = 384, TALL = 1024;
/** Part of the drawing under the horizon, so a bolt also reaches the bottom of a valley. */
const BELOW = .12;

type Pen = (x0: number, y0: number, x1: number, y1: number, width: number, light: number) => void;

/**
 * One arm of a bolt, y from 0 at the cloud to 1 on the ground. It falls almost straight, broken into short crooked pieces, and thin arms leave it
 * all the way down. They hang down and outwards and die out in the air.
 */
function arm(draw: Pen, random: () => number, x: number, y: number, lean: number, length: number, width: number, light: number, depth: number): void {
  const piece = depth ? .007 : .0095, end = Math.min(1 + BELOW, y + length), from = y;
  let kink = depth ? lean * 1.5 : 0, slow = 0;
  while (y < end) {
    const left = depth ? 1 - (y - from) / length : 1;
    slow += (.5 * (random() - .5) - slow) * .12;
    kink += (2.3 * (random() - .5) + lean + slow - kink) * .55;
    const down = piece * (.5 + random()), x1 = x + down * kink, y1 = y + down;
    draw(x, y, x1, y1, width * (.35 + .65 * left), light * (depth ? left ** .7 : .85 + .3 * random()));
    if (depth < 3 && random() < (depth ? .08 : .2 * (1.1 - y))) {
      const side = random() < .5 ? -1 : 1, reach = (depth ? .45 * length : .07 + .26 * random() ** 2) * (.5 + random());
      arm(draw, random, x1, y1, side * (.2 + .6 * random()) + .3 * lean, reach, Math.max(1, width * .3), light * (.22 + .4 * random() ** 2), depth + 1);
    }
    x = x1;
    y = y1;
  }
}

function canvas(width: number, height: number): CanvasRenderingContext2D {
  const page = document.createElement('canvas');
  page.width = width;
  page.height = height;
  const pen = page.getContext('2d');
  if (!pen) throw new Error('No 2D canvas for the lightning');
  return pen;
}

/** Red holds the channel, green the glow of the wet air around it. */
export function paintBolts(): Texture {
  const width = KINDS * WIDE, line = canvas(width, TALL);
  line.fillStyle = '#000';
  line.fillRect(0, 0, width, TALL);
  line.lineCap = 'round';
  line.globalCompositeOperation = 'lighter';
  for (let kind = 0; kind < KINDS; kind++) {
    const random = mulberry32(977 + 31 * kind), unit = TALL / (1 + BELOW);
    line.save();
    line.beginPath();
    line.rect(kind * WIDE + 1, 0, WIDE - 2, TALL);
    line.clip();
    arm((x0, y0, x1, y1, thick, light) => {
      line.strokeStyle = `rgba(255,255,255,${Math.min(1, light)})`;
      line.lineWidth = thick;
      line.beginPath();
      line.moveTo((kind + .5) * WIDE + x0 * unit, y0 * unit);
      line.lineTo((kind + .5) * WIDE + x1 * unit, y1 * unit);
      line.stroke();
    }, random, .1 * (random() - .5), -.02, .12 * (random() - .5), 1 + BELOW, 6, 1, 0);
    line.restore();
  }
  // Drawing it small and large again blurs it, in every browser.
  const page = canvas(width, TALL);
  page.imageSmoothingQuality = 'high';
  for (const [shrink, strength] of [[6, .85], [22, 1]] as const) {
    const small = canvas(Math.round(width / shrink), Math.round(TALL / shrink));
    small.imageSmoothingQuality = 'high';
    small.drawImage(line.canvas, 0, 0, small.canvas.width, small.canvas.height);
    page.globalCompositeOperation = 'lighter';
    page.globalAlpha = strength;
    page.drawImage(small.canvas, 0, 0, width, TALL);
  }
  page.globalAlpha = 1;
  tint(page, '#0f0');
  tint(line, '#f00');
  page.globalCompositeOperation = 'lighter';
  page.drawImage(line.canvas, 0, 0);
  const map = new CanvasTexture(page.canvas);
  map.colorSpace = NoColorSpace;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  return map;
}

function tint(pen: CanvasRenderingContext2D, color: string): void {
  pen.globalCompositeOperation = 'multiply';
  pen.fillStyle = color;
  pen.fillRect(0, 0, pen.canvas.width, pen.canvas.height);
}

/** Needs `hash`, `pixel` and `bolt`: bearing, height as a slope, dice, strength. Up to three strikes come down together. */
export const BOLT_GLSL = `
uniform sampler2D bolts;
vec3 boltAt(vec3 way, float cover, float heap) {
  float turn = (mod(atan(way.x, way.z) - bolt.x + 3.14159, 6.28318) - 3.14159) / bolt.y, rise = way.y / (length(way.xz) * bolt.y);
  if (rise > 1.6 || abs(turn) > 1.8) return vec3(0.);
  vec3 light = vec3(0.);
  for (float k = 0.; k < 3.; k++) {
    vec2 dice = vec2(hash(vec2(k, bolt.z + 3.)), hash(vec2(k + 5., bolt.z + 11.)));
    float power = k < 1. ? 1. : step(.24 + .14 * k, dice.x) * (.4 + .5 * dice.y);
    if (power <= 0.) continue;
    float size = k < 1. ? 1. : .8 + .3 * dice.y, at = k < 1. ? 0. : (k < 2. ? 1. : -1.) * (.3 + .6 * fract(dice.x * 7.)) * (mod(bolt.z, 2.) < 1. ? 1. : -1.);
    float x = (turn - at) / size, y = rise / size, u = x * (dice.y > .5 ? 1. : -1.) / ${(WIDE / TALL * (1 + BELOW)).toFixed(4)} + .5, v = (y + ${BELOW}) / ${1 + BELOW};
    // The cloud burns where the bolt leaves it, and the light breaks out through the gaps.
    light += vec3(1., .98, .6) * power * power * (k < 1. ? 3.2 : 1.5) * exp(-(x * x * 20. + (y - .9) * (y - .9) * 46.) * (.4 + 3. * smoothstep(.24, .58, heap))) * (1. - .98 * cover);
    if (u < 0. || u > 1. || v < 0. || v > 1.) continue;
    float lod = max(0., log2(pixel * ${(TALL / (1 + BELOW)).toFixed(1)} / (bolt.y * size)) - .5);
    // An arm that reaches the edge of its drawing fades there, or it would end in a straight cut.
    vec2 drawn = smoothstep(0., .08, u) * smoothstep(1., .92, u) * textureLod(bolts, vec2((floor(${KINDS}. * fract(dice.x * 3.7 + bolt.z * .31)) + u) / ${KINDS}., v), lod).rg;
    // Dark cloud hangs in front of the upper part.
    light += power * (1. - cover * smoothstep(.55, .85, y)) * (1. - smoothstep(.93, 1., y)) * (vec3(13., 12.8, 6.5) * drawn.r + (k < 1. ? 1.5 : 1.) * vec3(1.5, 1.58, .95) * drawn.g);
  }
  return light * bolt.w;
}
`;
