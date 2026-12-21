import * as T from 'three';
import { Figure, type Row, type Skin } from '../../src/app/services/game/anime-player/mesh';
import { portrait } from '../../src/app/services/game/anime-player/portrait';
import { civilians, patrol } from '../../src/app/services/game/anime-player/cast';
import { builds, sculpt, type Build } from './cast-forms';
import { cap, hair } from './cast-hair';

export { civilians, patrol };
const white = 0xffffff, head = 'Head', chest = 'Spine2';
export const batonPitch = .45;

function crown(f:Figure,police:boolean,name:string,b:Build):void {
  portrait(f,true);
  const n=b.neck;
  f.lathe([[900,0,-10,n,n+7,head],[862,0,-13,n,n+6,'Neck'],
    [838,0,-15,n+5,n+12,['Neck',chest,.5]],[808,0,-17,n+31,n+25,chest]],8,'neck');
  for (const s of [-1,1]) {
    f.lathe([[928,50*s,0,5,7,head],[915,55*s,1,9,11,head],[894,51*s,2,5,6,head]],5,'ear',white,s<0);
  }
  if (police) cap(f,name);
  else hair(f,name);
}

function torso(f: Figure, police: boolean, b:Build): void {
  const {neck,shoulder,waist,depth,hip,hem}=b;
  const full=waist>b.chest*.87;
  f.lathe([[838,0,-17,neck+13,neck+21,chest],[797,0,-18,shoulder,depth*.84,chest],
    [750,1,-16,b.chest,depth,chest],[669,1,full?-6:-14,waist+(full?1:7),depth*(full?1.02:.79),['Spine1',chest,.47]],
    [592,1,-11,waist+(hip-waist)*.36,depth*.88,'Spine'],[hem,1,-11,hip,depth*.55+hip*.37,'Hips']],12,'coat');
  if (police) {
    f.lathe([[580,1,-11,waist+(hip-waist)*.41+6,depth*.92+5,['Spine','Hips',.64]],
      [544,1,-11,hip+1,depth*.6+hip*.34+4,'Hips']],10,'lapel');
  }
}

function limbs(f: Figure, s: number, police: boolean, b:Build, name:string): void {
  const muscle=b.arm, leg=b.leg, shoulder=b.shoulder-121;
  const offset=(b.waist-109)*.49;
  const cuff=['Yara','Joana','Leo'].includes(name)?714:['Lia','Nina','Marta','Ivo','Davi','Caio'].includes(name)?646:679;
  const cut=['Yara','Lia','Reis','Ivo','Costa'].includes(name)?.82:['Marta','Bento','Nina'].includes(name)?1.12:1;
  const side = s>0 ? 'Left' : 'Right';
  const arm = side+'Arm', fore = side+'ForeArm', hand = side+'Hand';
  const join: Skin = [arm,fore,.48];
  const sleeve=['Caio','Lia','Nina','Ivo','Marta'].includes(name);
  const wrist: Row = [524,222*s,-4,Math.max(16,17*muscle),Math.max(19,22*muscle),[fore,hand,.5]];
  const elbow=(166+offset)*s;
  const cuffX=(149+offset+(679-cuff)*.38)*s;
  const radius=sleeve?37:44;
  f.lathe([[810,(94+shoulder*.75)*s,-20,21*muscle,37*muscle,[arm,chest,.56]],[777,(115+shoulder)*s,-24,43*muscle,50*muscle,arm],
    [cuff,cuffX,-25,radius*muscle,(radius+2)*muscle,cuff<648?join:arm]],7,'sleeve',white,s<0);
  const rootX=115+shoulder+(Math.abs(cuffX)-115-shoulder)*36/(777-cuff);
  const upper=Math.max(28,31*muscle);
  f.lathe([[741,rootX*s,-25,upper,upper+3,arm],[648,elbow,-25,upper,upper+1,join],
    [609,(184+offset*.7)*s,-21,(sleeve?38:31)*muscle,33*muscle,fore],wrist],6,'plain',white,s<0);
  const closed = police && s<0;
  f.lathe([wrist,[486,235*s,6,17,32,hand],[469,240*s,7,11,30,hand]],6,'palm',white,s<0);
  for (const [i,z] of [27,13,-1,-14].entries()) {
    const x = [236,242,245,244][i];
    if (closed) {
      f.lathe([[479,x*s,z,10,9,hand],[458,-237,z+2,11,8,hand],
        [445,-221,z+4,12,7,hand]],4,'palm',white,true);
    } else {
      f.lathe([[479,x*s,z,9,9,hand],[452,(x-4)*s,z+2,8,8,hand],
        [[424,421,427,432][i],(x-17)*s,z+4,6,6,hand]],4,'finger',white,s<0);
    }
  }
  f.lathe([[507,217*s,11,11,12,hand],[486,212*s,23,11,11,hand],[460,208*s,31,7,8,hand]],4,'finger',white,s<0);
  if (closed) {
    const axis = new T.Vector3(1,0,0), grip = new T.Vector3(-220,466,0);
    f.surface('shirt',7,3,(i,j) => {
      const a = i/7*Math.PI*2, r = [1,11,11,1][j], z = [-75,-72,264,268][j];
      return {point:new T.Vector3(Math.sin(a)*r,Math.cos(a)*r,z).applyAxisAngle(axis,batonPitch).add(grip),
        normal:new T.Vector3(Math.sin(a),Math.cos(a),0).applyAxisAngle(axis,batonPitch),u:i/7,v:j/3,bone:hand};
    });
  }
  const thigh = side+'UpLeg', calf = side+'Leg', shoe = side+'Foot';
  f.lathe([[Math.max(548,b.hem+15),.35*b.hip*s,-11,b.hip*.46,leg*54,['Hips',thigh,.18]],[461,b.hip*.45*s,-11,60*leg,65*leg,['Hips',thigh,.4]],
    [320,76*s,-12,55*leg,58*leg,thigh],[279,78*s,-14,54*leg*cut,55*leg*cut,[thigh,calf,.63]],
    [206,84*s,-23,47*leg*cut,51*leg*cut,calf],[120,88*s,-31,52*leg*cut,55*leg*cut,calf],[86,90*s,-31,46*cut,48*cut,[calf,shoe,.46]]],8,'denim',white,s<0);
  f.lathe([[108,90*s,-33,37,41,shoe],[69,92*s,-27,42,48,shoe],
    [36,102*s,7,43,89,shoe],[5,102*s,7,44,90,shoe]],8,'sneaker',white,s<0,s*.17);
}

export function supportingMesh(rig: T.Group, police: boolean, style=0): T.SkinnedMesh {
  const f = new Figure(rig);
  const name=(police?patrol:civilians)[style].name, b=builds[name];
  crown(f,police,name,b);
  torso(f,police,b);
  for(const s of [-1,1]) limbs(f,s,police,b,name);
  const mesh = new T.SkinnedMesh(f.build(),new T.MeshStandardMaterial());
  sculpt(mesh.geometry,name);
  rig.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(f.bones));
  rig.add(mesh);
  return mesh;
}
