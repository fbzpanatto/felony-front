import { SIDES } from '../types';
import { PartBin, sideDisc } from '../kit';
import { C } from '../passenger/materials';
import { addBrake, addSpokes, addTireBase } from '../classic/wheel';

const FACE_X = 0.38;
const RIM_R = 0.645;

/** Roda turbina do DeLorean: face plana com aletas curtas e copa polida. */
export function drawDmcWheel(bin: PartBin): void {
  addTireBase(bin, { rimR: RIM_R, halfWidth: 0.5 });
  addBrake(bin, FACE_X, 0.42, 0.14);
  for (const side of SIDES) {
    bin.add(sideDisc(0.36, 26, side, FACE_X - 0.01, 0, 0), C.rim);
  }
  addSpokes(bin, {
    count: 9, faceX: FACE_X + 0.01, innerR: 0.33, outerR: RIM_R - 0.02,
    width: 0.075, depth: 0.045, color: C.hub, taper: 0.9, offset: Math.PI / 9,
  });
  for (const side of SIDES) {
    bin.add(sideDisc(0.12, 18, side, FACE_X + 0.05, 0, 0), C.trimRing);
    bin.add(sideDisc(0.055, 14, side, FACE_X + 0.07, 0, 0), C.hub);
  }
}
