import { portrait } from './portrait';
import { curls } from './curls';
import type { Figure, Row } from './mesh';

export const skin = 0xec9958;
const h = 'Head';

export function head(f: Figure): void {
  f.lathe([
    [899,0,-11,30,38,h,0],
    [879,0,-11,29,35,[h,'Neck',.65],.22],
    [858,0,-13,29,37,'Neck',.43],
    [838,0,-17,34,42,['Neck','Spine2',.55],.62],
    [819,0,-15,49,51,'Spine2',.82],
    [806,0,-18,67,57,'Spine2',1],
  ],16,'neck');
  portrait(f);
  curls(f);
  for (const s of [-1,1]) {
    f.lathe([[928,s*50,-1,3,6,h],[924,s*54,-1,8,10,h],[914,s*55,0,8,11,h],
      [899,s*53,2,7,9,h],[894,s*52,3,4,5,h]],8,'ear',0xffffff,s<0);
  }
}

export function fingers(f: Figure,s: number,wrist: Row): void {
  const palm = s>0 ? 'LeftHand' : 'RightHand';
  f.lathe([
    wrist,
    [510,226*s,0,17,24,palm],
    [492,233*s,6,17,31,palm],
    [479,239*s,7,13,31,palm],
    [470,240*s,7,8,28,palm],
  ],8,'palm',0xffffff,s<0);
  for(const [name,x,z,base,mid,distal,end,r] of [
    ['Index',236,28,478,453,437,425,8.2],
    ['Middle',242,13,476,450,435,422,8.5],
    ['Ring',245,-2,475,450,437,428,7.9],
    ['Pinky',244,-15,473,455,443,433,6.9],
  ] as const) {
    const root = palm+name+'1', bend = palm+name+'2', tip = palm+name+'3';
    f.lathe([
      [base+8,(x-5)*s,z-2,r,r,[palm,root,.18],0],
      [base,x*s,z,r*1.08,r*1.09,[palm,root,.73],.14],
      [mid,(x-2)*s,z+3,r*.97,r*.94,[root,bend,.48],.52],
      [distal,(x-8)*s,z+4,r*.83,r*.84,[bend,tip,.46],.76],
      [end+3,(x-12)*s,z+4,r*.78,r*.79,tip,.9],
      [end,(x-14)*s,z+4,r*.53,r*.59,tip,.97],
    ],6,'finger',0xffffff,s<0,-s*.18);
  }
  const root = palm+'Thumb1', bend = palm+'Thumb2', tip = palm+'Thumb3';
  f.lathe([
    [515,221*s,6,10,11,[palm,root,.22],0],
    [502,217*s,13,13,14,[palm,root,.74],.18],
    [487,212*s,22,11,11,[root,bend,.46],.51],
    [470,209*s,29,9,10,[bend,tip,.54],.76],
    [462,207*s,32,8,9,tip,.9],
    [458,206*s,33,5,6,tip,.97],
  ],8,'finger',0xffffff,s<0,-s*1.34);
}
