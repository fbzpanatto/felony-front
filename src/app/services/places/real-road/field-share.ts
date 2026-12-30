import { MathUtils, Vector3 } from 'three';

const { smoothstep } = MathUtils;

export const FIELD_RANGE = 96;
const FULL = 14;
/** A tuft shrinks away over this margin, so none of them pops. */
export const FADE = 1.14;
/** Share of the tufts that still stands at a distance. The shader repeats it, so a block sends only what can show. */
export function fieldShare(far: number): number {
  const past = Math.max(0, far - FULL) / 15;
  return (1 - smoothstep(far, 66, FIELD_RANGE)) / (1 + past * Math.sqrt(past));
}
export const fieldShareInk = `
  float fieldShare(float far) {
    float past = max(0.,far - ${FULL}.) / 15.;
    return (1. - smoothstep(66.,${FIELD_RANGE}.,far)) / (1. + past * sqrt(past));
  }
`;
/** Past this stretch a tuft keeps only its first blades, so a far block can leave the others out. */
export const FAR_BLADES = 4;
export const THIN_FROM = 24;
export const THIN_TO = 40;
export const fieldEye = { value: new Vector3() };
