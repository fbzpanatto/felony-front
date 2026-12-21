import * as T from 'three';
import { Figure, type Skin } from './mesh';
import { head, fingers, skin } from './details';

function shirt(f: Figure): void {
  const chest = 'Spine2', hip = 'Hips';
  f.lathe([
    [835,1,-18,38,39,chest],[816,1,-20,76,59,chest],[799,1,-20,116,73,chest],
    [748,1,-17,124,84,chest],[677,1,-16,112,76,['Spine1',chest,.6]],
    [577,1,-11,107,76,'Spine'],
    [497,1,-12,122,94,hip],
  ],12,'shirt');
}

function jacket(f: Figure): void {
  const chest = 'Spine2', hip = 'Hips';
  f.lathe([
    [838,1,-19,45,43,chest],[816,1,-19,98,66,chest],
    [792,1,-19,133,82,chest],[750,1,-17,136,96,chest],
    [688,1,-15,120,86,['Spine1',chest,.6]],[594,1,-12,111,79,'Spine'],
    [540,1,-9,117,88,hip],[509,1,-9,113,86,hip],
  ],10,'coat');
  f.lathe([
    [857,1,-25,52,46,chest],[835,1,-25,55,50,chest],[810,1,-25,71,59,chest],
  ],8,'collar');
}

function arm(f: Figure, s: number, coat: boolean): void {
  const side = s>0 ? 'Left' : 'Right';
  const arm = side+'Arm', fore = side+'ForeArm';
  const join: Skin = [arm,fore,.48];
  if (coat) f.lathe([
    [805,100*s,-21,25,43,[arm,'Spine2',.52]],[780,117*s,-24,46,51,arm],
    [731,134*s,-25,46,49,arm],[650,163*s,-26,42,42,join],
    [554,211*s,-8,33,33,fore],
    [510,227*s,-4,25,26,fore],
  ],8,'sleeve',0xffffff,s<0);
  else {
    f.lathe([
      [803,98*s,-22,18,36,[arm,'Spine2',.65]],[783,110*s,-24,38,45,arm],
      [683,146*s,-24,45,51,arm],
    ],8,'cotton',0xffffff,s<0);
    f.lathe([
      [715,138*s,-27,33,34,arm],
      [652,164*s,-28,26,28,join],[620,178*s,-22,30,31,fore],
      [535,217*s,-6,17,19,fore],[513,225*s,-3,16,18,[fore,side+'Hand',.65]],
    ],7,'plain',skin);
  }
  fingers(f,s);
}

function leg(f: Figure,s: number): void {
  const side = s>0 ? 'Left' : 'Right';
  const thigh = side+'UpLeg', calf = side+'Leg', shoe = side+'Foot';
  f.lathe([
    [549,43*s,-11,48,52,['Hips',thigh,.16]],[466,55*s,-11,64,69,['Hips',thigh,.36]],
    [327,74*s,-12,56,59,thigh],
    [291,77*s,-10,57,58,[thigh,calf,.55]],[257,79*s,-17,49,53,calf],
    [117,87*s,-32,50,52,calf],
    [85,90*s,-31,47,48,[calf,shoe,.45]],
  ],8,'denim',0xffffff,s<0);
  f.lathe([
    [110,90*s,-34,36,39,shoe],
    [79,91*s,-29,40,42,shoe],
    [46,102*s,7,50,96,shoe],
    [22,102*s,7,53,97,shoe],[5,102*s,7,52,97,shoe],
  ],8,'sneaker',0xffffff,s<0,s*.17);
}

export function runner(rig: T.Group, material: T.Material, coat: boolean): T.SkinnedMesh {
  const f = new Figure(rig);
  head(f);
  if(coat) jacket(f);
  else shirt(f);
  for (const s of [-1,1]) {
    arm(f,s,coat);
    leg(f,s);
  }
  rig.updateMatrixWorld(true);
  const mesh = new T.SkinnedMesh(f.build(),material);
  mesh.bind(new T.Skeleton(f.bones));
  rig.add(mesh);
  return mesh;
}
