import * as T from 'three';
import { mulberry32 } from '../../../models/utils';
import { vegetationLight } from '../../graphics/vegetation-light';
import type { DriftTrack } from './mountain-tracks';

type Pigment = readonly [number, number, number];
/** `airborne` leaves are a rare accent, because the owner wants the eye on the heaps by the rails. `fallen` ones share the stretch of road around the car. `lobed` is the share of maple leaves among the plain oval ones. */
export interface Shed { airborne: number; fallen: number; size: number; lobed: number; pigments: readonly Pigment[] }

export const sheds: Partial<Record<DriftTrack, Shed>> = {
  // Maple, larch and beech in November.
  haruna: { airborne: 100, fallen: 4200, size: .135, lobed: .6, pigments: [[.66, .045, .022], [.84, .2, .025], [.92, .47, .05], [.74, .1, .024]] },
  // Tibouchina petals and a few leaves of the wet forest.
  rastro: { airborne: 45, fallen: 1300, size: .11, lobed: 0, pigments: [[.4, .1, .66], [.52, .17, .74], [.17, .36, .07]] },
};

/** Which way the car points, for its headlights. The leaves are placed in metres from the car. */
export const heading = { value: new T.Vector2(0, 1) };

export const leafVertex = `
  attribute vec4 pigment;
  uniform vec2 heading;
  varying vec3 vPigment;
  varying vec3 vTilt;
  varying float vBeam;
  varying vec3 vCut;
  float headlight(vec3 at) {
    float ahead = dot(at.xz, heading), aside = abs(dot(at.xz, vec2(heading.y, -heading.x)));
    return smoothstep(1.8, 3.6, ahead) * (1. - smoothstep(9., 36., ahead))
      * (1. - smoothstep(.5, 1., aside / (1.3 + .34 * ahead))) * (1. - smoothstep(1.2, 3.4, at.y));
  }
  void dress(vec3 at, vec3 tilt) {
    vPigment = pigment.rgb;
    vCut = vec3(position.xz, pigment.a);
    vTilt = tilt;
    vBeam = headlight(at);
  }
`;

/** The finish of a blade: veins, a darker rim, dry spots and a pale back, all with drawn edges. */
export const leafFragment = `
  varying vec3 vPigment;
  varying vec3 vTilt;
  varying float vBeam;
  varying vec3 vCut;
  ${vegetationLight}

  float speck(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    vec4 n = fract(sin(vec4(0., 1., 57., 58.) + dot(i, vec2(1., 57.))) * 43758.5453);
    return mix(mix(n.x, n.y, f.x), mix(n.z, n.w, f.x), f.y);
  }

  /** One pointed, toothed lobe: how far inside it the point is, then its distance from the vein and along it. */
  vec3 lobe(vec2 p, vec2 way, float tip) {
    float along = dot(p, way), side = abs(p.x * way.y - p.y * way.x);
    float breadth = min(.13 + .42 * along, .5 * (tip - along)) + .13 * (.4 - fract(along * 3.1)) * smoothstep(.02, .4, tip - along);
    return vec3(breadth - side, side, along);
  }

  vec3 leafPaint(float sun) {
    vec2 q = vCut.xy, base = vec2(abs(q.x), q.y + .34);
    float maple = step(1., vCut.z), seed = fract(vCut.z), pixel = fwidth(q.y);

    // Above zero inside the outline: five lobes for a maple, an oval for the rest, both on a stalk.
    vec3 star = lobe(base, vec2(0., 1.), 1.3);
    vec3 other = lobe(base, vec2(.83, .56), 1.1);
    if (other.x > star.x) star = other;
    other = lobe(base, vec2(.94, -.34), .74);
    if (other.x > star.x) star = other;
    float oval = .58 * (1. - q.y * q.y) - abs(q.x) + .03 * (.5 - fract(q.y * 6.)) * (1. - q.y * q.y);
    float blade = mix(oval, star.x, maple);
    // A leaf only a few pixels wide keeps its whole blade, or it would sparkle.
    if (max(blade, min(.06 - abs(q.x), -q.y)) < -.9 * smoothstep(.12, .4, pixel)) discard;

    // One main vein runs to each lobe and thinner ones branch from it.
    float side = mix(abs(q.x), star.y, maple);
    float along = mix(q.y, star.z, maple) - .8 * side;
    float branch = abs(fract(along * 3.6 + seed) - .5) / 3.6;
    float main = 1. - smoothstep(.022, .022 + 1.5 * pixel, side);
    float thin = (1. - smoothstep(.008, .008 + 1.5 * pixel, branch)) * step(.03, blade);
    float rim = 1. - smoothstep(.05, .05 + 1.5 * pixel + .03, blade);
    float dry = speck(q * 2.6 + seed * 91.) + .35 * speck(q * 7. + seed * 47.) + .22 * rim;
    float spot = smoothstep(.93, .97 + pixel, dry);
    float core = 1. - smoothstep(.1, .42, side + .25 * speck(q * 4. + seed * 23.));

    vec3 paint = vPigment * mix(1., .84, step(0., q.x));
    paint = mix(paint, paint * vec3(1.12, 1.5, 1.2) + vec3(.05, .035, .004), .55 * core);
    paint = mix(paint, vPigment * vec3(.5, .34, .4), .75 * rim);
    paint = mix(paint, vPigment * vec3(.34, .2, .16) + vec3(.02, .009, .004), .8 * spot);
    paint = mix(paint, vPigment * vec3(1.05, 1.35, 1.1) + vec3(.16, .11, .035), max(.8 * main, .38 * thin));
    // The back is a little duller.
    paint = mix(paint, vec3(dot(paint, vec3(.3, .4, .1))) * vec3(1.1, .95, .7) + .6 * paint, gl_FrontFacing ? 0. : .22);
    paint = mix(paint, vPigment, smoothstep(.05, .2, pixel));

    // Thin blades glow from both sides; two flat tones keep them drawn.
    float facing = abs(dot(normalize(vTilt), inkDirection));
    vec3 lit = litVegetation(paint, sun * mix(.42, 1., smoothstep(.3, .42, facing)));
    return lit + paint * vec3(1.2, 1.05, .8) * vBeam * inkNight;
  }
`;

export function blades(count: number, { pigments, lobed }: Shed): T.InstancedBufferGeometry {
  const geometry = new T.InstancedBufferGeometry();
  // Two halves folded along the midrib. The fragment shader cuts the outline.
  const halves = [[-1, .3, -1], [0, 0, -1], [1, .3, -1], [-1, .3, 1], [0, 0, 1], [1, .3, 1]];
  geometry.setAttribute('position', new T.Float32BufferAttribute(halves.flat(), 3));
  geometry.setIndex([0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5]);
  geometry.computeVertexNormals();
  const dice = mulberry32(3391);
  const tones = Array.from({ length: count }, () => {
    const light = .8 + .4 * dice();
    return [...pigments[Math.floor(dice() * pigments.length)].map(tone => tone * light), Number(dice() < lobed) + .05 + .9 * dice()];
  });
  // The fourth value is 1 for a maple, plus a fraction that varies the finish.
  geometry.setAttribute('pigment', new T.InstancedBufferAttribute(new Float32Array(tones.flat()), 4));
  geometry.instanceCount = count;
  // Left empty so the leaves never widen the bounds of the stage.
  geometry.boundingBox = new T.Box3();
  return geometry;
}
