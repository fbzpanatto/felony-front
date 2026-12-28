import * as T from 'three';
import { mulberry32 } from '../../../models/utils';
import { vegetationLight } from '../../graphics/vegetation-light';
import type { DriftTrack } from './mountain-tracks';

type Pigment = readonly [number, number, number];
/** `lobed` is the share of maple leaves among the plain oval ones. */
export interface Shed { airborne: number; fallen: number; size: number; lobed: number; pigments: readonly Pigment[] }

export const sheds: Partial<Record<DriftTrack, Shed>> = {
  // Maple, larch and beech in November.
  haruna: { airborne: 340, fallen: 2400, size: .135, lobed: .6, pigments: [[.66, .045, .022], [.84, .2, .025], [.92, .47, .05], [.74, .1, .024]] },
  // Tibouchina petals and a few leaves of the wet forest.
  rastro: { airborne: 150, fallen: 800, size: .11, lobed: 0, pigments: [[.4, .1, .66], [.52, .17, .74], [.17, .36, .07]] },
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

export const leafFragment = `
  varying vec3 vPigment;
  varying vec3 vTilt;
  varying float vBeam;
  varying vec3 vCut;
  ${vegetationLight}
  /** Above zero inside the outline: five pointed lobes for a maple, an oval for the rest, both on a stalk. */
  float outline() {
    vec2 q = vCut.xy, lobe = vec2(q.x, q.y + .22);
    float turn = abs(atan(lobe.x, lobe.y));
    float maple = (1.16 - .2 * turn) * mix(.36, 1., pow(abs(cos(2.7 * turn)), 1.5)) - length(lobe);
    float oval = .58 * (1. - q.y * q.y) - abs(q.x);
    float stalk = min(.06 - abs(q.x), -q.y);
    return max(mix(oval, maple, step(.5, vCut.z)), stalk);
  }
  // Thin blades glow from both sides; two flat tones keep them drawn.
  vec3 leafPaint(float sun) {
    // A leaf only a few pixels wide keeps its whole blade, or it would sparkle.
    if (outline() < -.9 * smoothstep(.12, .4, fwidth(vCut.y))) discard;
    float facing = abs(dot(normalize(vTilt), inkDirection));
    vec3 lit = litVegetation(vPigment, sun * mix(.42, 1., smoothstep(.3, .42, facing)));
    return lit + vPigment * vec3(1.2, 1.05, .8) * vBeam * inkNight;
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
    return [...pigments[Math.floor(dice() * pigments.length)].map(tone => tone * light), Number(dice() < lobed)];
  });
  geometry.setAttribute('pigment', new T.InstancedBufferAttribute(new Float32Array(tones.flat()), 4));
  geometry.instanceCount = count;
  // Left empty so the leaves never widen the bounds of the stage.
  geometry.boundingBox = new T.Box3();
  return geometry;
}
