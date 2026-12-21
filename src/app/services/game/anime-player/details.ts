import { Figure } from './mesh';

export const skin = 0xda9365;
const h = 'Head';

export function head(f: Figure): void {
  f.lathe([[918,1,-9,30,31,h],[850,1,-19,32,34,'Neck'],[800,1,-24,45,40,'Spine2']],6,'plain',skin);
  f.lathe([
    [1000,1,-9,13,15,h,0],[995,1,-8,31,34,h,.042],
    [983,1,-8,45,49,h,.091],[965,1,-6,53,56,h,.186],
    [944,1,-2,55,56,h,.299],[925,1,1,54,54,h,.407],
    [907,1,3,53,53,h,.507],[893,1,6,51,52,h,.588],
    [881,1,10,47,46,h,.657],[870,1,17,39,41,h,.76],
    [862,1,25,28,31,h,.89],[857,1,36,15,16,h,1],
  ],16,'face');
  for(const s of [-1,1]) {
    f.lathe([[932,s*51,-3,6,7,h],[917,s*54,-2,9,10,h],[895,s*51,1,5,6,h]],4,'ear');
  }
}

export function fingers(f: Figure,s: number): void {
  const palm = s>0 ? 'LeftHand' : 'RightHand';
  f.lathe([
    [535,218*s,-5,15,20,palm],[509,225*s,1,16,23,palm],
    [486,235*s,8,15,31,palm],[472,240*s,9,12,30,palm],
  ],6,'palm',0xffffff,s<0);
  for(const [name,x,z,length,r] of [
    ['Index',236,27,50,8],['Middle',241,14,54,8.2],
    ['Ring',243,1,50,7.7],['Pinky',242,-11,40,6.9],
  ] as const) {
    const digit = palm+name;
    f.lathe([
      [483,(x-4)*s,z-2,r*.91,r,digit+'1'],
      [455,(x-1)*s,z+3,r*.94,r*.96,digit+'2'],
      [481-length,(x-11)*s,z+5,r*.73,r*.76,digit+'3'],
    ],4,'finger',0xffffff,s<0,s*.67);
  }
  f.lathe([
    [513,216*s,9,11,12,palm+'Thumb1'],
    [489,213*s,22,10,10,palm+'Thumb2'],
    [462,209*s,32,8,8,palm+'Thumb3'],
  ],5,'finger',0xffffff,s<0,s*.44);
}
