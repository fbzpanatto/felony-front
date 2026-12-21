import type { Group } from 'three';
import { poseJoints } from '../../src/app/services/game/anime-player/stance';
import type { civilians } from '../../src/app/services/game/anime-player/cast';

type Civilian = typeof civilians[number]['name'];
type Arm = [lift:number,spread:number,bend:number,inward:number,twist:number];
type Pose = {
  lean:number; turn:number; shoulder:number; glance:number; nod:number;
  left:Arm; right:Arm; swing:number;
};
function pose(lean:number,turn:number,shoulder:number,glance:number,nod:number,left:Arm,right:Arm,swing:number):Pose {
  return {lean,turn,shoulder,glance,nod,left,right,swing};
}

const hip:Arm=[.17,.41,-.45,.97,-.28];
const loose:Arm=[.035,.04,-.11,.015,-.05];
const behind:Arm=[.48,.06,-.32,.49,.35];
const pocket:Arm=[.18,.16,-.63,.47,.12];
const folded:Arm=[-.17,.00,-.57,.99,.16];
const poses:Record<Civilian,Pose>={
  Rui:   pose(.02, .11, .052,-.18,-.06,loose,pocket,1.07),
  Lia:   pose(.03,-.18, .15, .24, .02,hip,loose,.84),
  Bento: pose(-.08,.13, .071,-.25, .04,[.08,.08,-.22,.17,0],loose,.67),
  Joana: pose(-.04,.09,-.012,-.12,-.02,loose,[.06,.43,-.65,.88,-.1],.92),
  Ivo:   pose(.10,-.09, .11, .18, .065,behind,behind,.71),
  Nina:  pose(.04, .13, .12,-.22, .025,folded,[-.125,.02,-.56,1.04,-.14],.75),
  Caio:  pose(-.06,-.04,.024, .01,-.07,[.1,.1,-.24,.13,0],[.1,.12,-.25,.15,0],1.15),
  Yara:  pose(.04, .17, .14,-.19,-.04,[.13,.29,-.45,.72,-.19],[.06,-.055,-.12,.04,.15],1.09),
  Davi:  pose(.14, .06, .02,-.07,-.05,[.51,.08,-.21,.46,.15],behind,.62),
  Marta: pose(.07,-.19, .135,.26, .03,loose,pocket,.74),
  Leo:   pose(.11, .15,-.021,-.14,-.05,[.14,.15,-.65,.65,.12],[.14,.15,-.65,.65,.12],1.16),
  Clara: pose(.0, -.14, .1, .21,-.07,behind,loose,.81),
};

export function waitingPose(rig:Group,name:Civilian):void {
  const {lean,turn,shoulder,glance,nod,left,right}=poses[name];
  const tilt=poseJoints(rig);
  tilt('Spine',lean,turn,shoulder);
  tilt('Spine2',-.012,turn*.27,-shoulder*.48);
  tilt('Head',nod,glance,-shoulder*.52+nod*.33);
  function arm(side:string,s:number,[lift,spread,bend,inward,twist]:Arm):void {
    tilt(side+'Arm',lift,0,s*spread);
    tilt(side+'ForeArm',bend,0,-s*inward);
    tilt(side+'Hand',-.03,s*twist,s*inward*.22);
  }
  arm('Left',1,left);
  arm('Right',-1,right);
}

export function swingWeight(name:Civilian,progress:number):number {
  return (poses[name].swing-1)*Math.cos(progress*2*Math.PI);
}
