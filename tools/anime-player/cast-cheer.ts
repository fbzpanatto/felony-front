import type { Group } from 'three';
import { poseJoints } from '../../src/app/services/game/anime-player/stance';

type Arm = [pitch: number, elbow: number, sweep: number, inward: number, wrist: number, roll?: number];

const loose: Arm = [-.16, -.36, .03, .24, .07];
const low: Arm = [-1.04, -1.27, .11, .16, .05];
const pump: Arm = [-1.86, -.94, .14, .16, -.15];
const high: Arm = [-2.71, -.26, .17, -.19, -.15];
const inside: Arm = [-2.48, -.39, -.02, .14, -.31, .39];
const outside: Arm = [-2.11, -.38, .35, -.24, .23, -.51];
const apart: Arm = [-1.02, -.98, .04, .16, -.32];
const meet: Arm = [-1.06, -.73, -.06, .87, .06];

type Gesture = [left: Arm, right: Arm, lean: number, roll: number, turn: number];
export const cheers: Record<string, Gesture> = {
  gather: [low, low, .12, -.04, .04],
  pump: [pump, pump, .014, .035, -.06],
  reach: [high, high, -.064, -.016, .02],
  leftIn: [inside, loose, .015, .106, .14],
  leftOut: [outside, loose, -.02, -.11, -.06],
  rightIn: [loose, inside, .02, -.109, -.06],
  rightOut: [loose, outside, -.033, .09, .18],
  clapOpen: [apart, apart, -.02, .047, .04],
  clapShut: [meet, meet, .075, -.02, -.02],
  lead: [high, low, -.035, .045, -.13],
  reply: [low, high, -.02, -.038, .14],
};

export function cheerPose(rig: Group, name: string) {
  const tilt = poseJoints(rig);
  const [left, right, lean, roll, turn] = cheers[name];
  tilt('Spine', lean, turn, roll);
  tilt('Head', -.04 - lean * .72, -turn * .65, -roll * .57);
  function raise(side: string, s: number, [pitch, elbow, sweep, inward, wrist, twist = 0]: Arm) {
    tilt(side + 'Arm', pitch, 0, 0);
    tilt(side + 'Arm', 0, 0, -s*sweep);
    tilt(side + 'ForeArm', elbow, -s*inward, 0);
    if (twist) tilt(side + 'ForeArm', 0, 0, twist*s);
    tilt(side + 'Hand', -.07, s*wrist, -s*wrist*.65);
  }
  raise('Left', 1, left);
  raise('Right', -1, right);
}
