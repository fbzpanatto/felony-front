import * as T from 'three';
import { Figure, type Skin, type Row } from './mesh';
import { head, fingers, skin } from './details';
import { expressionShapes } from './acting';

function shirt(f: Figure): void {
  const chest = 'Spine2', hip = 'Hips';
  f.lathe([
    [835,1,-18,38,39,chest],[813,1,-20,74,59,chest],[795,1,-20,111,73,chest],
    [748,1,-17,119,84,chest],[677,1,-16,111,76,['Spine1',chest,.6]],
    [577,1,-11,107,76,'Spine'],
    [497,1,-12,122,94,hip],
  ],12,'shirt');
}

function jacket(f: Figure): void {
  const chest = 'Spine2', hip = 'Hips';
  f.lathe([
    [839,0,-17,43,55,chest],[816,0,-18,93,71,chest],
    [795,0,-19,126,81,chest],[750,0,-17,130,94,chest],
    [688,1,-15,117,85,['Spine1',chest,.6]],[594,1,-12,111,79,'Spine'],
    [540,1,-9,117,88,hip],[509,1,-9,113,86,hip],
  ],18,'coat');
  f.surface('collar',16,2,(i,j) => {
    const a = .88+(Math.PI-.88)*i/8;
    const x = Math.sin(a), z = Math.cos(a);
    const y = [846,833,809][j] - 18*Math.max(0,z) + 5*Math.max(0,-z);
    const r = [42,49,68][j];
    return {point:new T.Vector3(r*x,y,r*z-17),normal:new T.Vector3(x,.2,z).normalize(),
      bone:chest,u:i/16,v:j/2};
  });
  for (const s of [-1,1]) {
    f.surface('lapel',4,5,(i,j) => {
      const column = s>0 ? i-1 : 3-i;
      const u = T.MathUtils.clamp(column,0,2)/2;
      const k = Math.min(j,4);
      const x = [[29,35,41],[28,40,52],[26,44,65],[27,49,72],[28,49,77]][k][u*2];
      const y = [[836,842,839],[824,831,826],[809,815,809],[795,805,796],[779,796,787]][k][u*2];
      const z = [[8,3,-9],[29,28,23],[51,50,40],[61,59,49],[65,64,53]][k][u*2];
      const fold = column===3 ? 1 : column===-1 ? -1 : 0;
      const inset = Math.abs(fold);
      const point = new T.Vector3(s*x,y-inset*12,z-inset*17-(j===5 ? 19 : 0));
      const normal = new T.Vector3(s*(.22+fold),.65-inset,.75-inset).normalize();
      return {point,normal,bone:chest,u,v:k/4};
    });
  }
}

function arm(f: Figure, s: number, coat: boolean): void {
  const side = s>0 ? 'Left' : 'Right';
  const arm = side+'Arm', fore = side+'ForeArm';
  const join: Skin = [arm,fore,.48];
  if (coat) {
    f.lathe([
      [810,92*s,-21,18,35,[arm,'Spine2',.65]],[795,107*s,-22,33,45,[arm,'Spine2',.32]],
      [775,115*s,-24,41,51,arm],
      [713,138*s,-25,40,46,arm],[685,151*s,-25,45,49,arm],
      [672,155*s,-25,38,42,join],[651,162*s,-26,46,49,join],
      [636,170*s,-25,37,38,join],[610,183*s,-21,36,37,fore],
    ],10,'sleeve',0xffffff,s<0);
  } else {
    f.lathe([
      [799,94*s,-22,18,36,[arm,'Spine2',.65]],[777,107*s,-24,36,44,arm],
      [683,143*s,-24,43,50,arm],
    ],8,'cotton',0xffffff,s<0);
  }
  const upper: Row[] = coat ? [[638,170*s,-27,29,30,join]] : [[715,138*s,-27,33,34,arm],[652,164*s,-28,26,28,join]];
  const wrist: Row = [523,222*s,-4,16,20,[fore,side+'Hand',.48]];
  f.lathe([
    ...upper,
    [610,183*s,-21,29,30,fore],
    [576,198*s,-15,26,28,fore],
    [543,214*s,-8,19,21,fore],
    wrist,
  ],8,'plain',skin);
  fingers(f,s,wrist);
}

function leg(f: Figure,s: number): void {
  const side = s>0 ? 'Left' : 'Right';
  const thigh = side+'UpLeg', calf = side+'Leg', shoe = side+'Foot';
  f.lathe([
    [549,43*s,-11,56,62,['Hips',thigh,.16]],[466,55*s,-11,61,68,['Hips',thigh,.36]],
    [327,74*s,-12,56,59,thigh],
    [291,77*s,-10,57,58,[thigh,calf,.55]],[257,79*s,-17,49,53,calf],
    [151,86*s,-30,45,50,calf],[124,87*s,-31,51,53,calf],
    [111,88*s,-32,46,48,calf],[101,89*s,-32,51,53,calf],
    [85,90*s,-31,47,48,[calf,shoe,.45]],
  ],10,'denim',0xffffff,s<0);
  f.lathe([
    [110,90*s,-34,36,39,shoe],
    [79,91*s,-29,40,42,shoe],
    [46,102*s,7,41,87,shoe],
    [19,102*s,7,44,89,shoe],[5,102*s,7,43,89,shoe],
  ],10,'sneaker',0xffffff,s<0,s*.17);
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
  const geometry=f.build();
  expressionShapes(geometry);
  const mesh = new T.SkinnedMesh(geometry,material);
  mesh.bind(new T.Skeleton(f.bones));
  rig.add(mesh);
  return mesh;
}
