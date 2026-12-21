import * as T from 'three';

export function poseJoints(rig:T.Object3D) {
  return (name: string, pitch: number, yaw: number, roll: number):void => {
    const bone = rig.getObjectByName('mixamorig'+name)!;
    const parent = bone.parent!.getWorldQuaternion(new T.Quaternion());
    const change = new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,roll,'YXZ'));
    change.multiply(parent).premultiply(parent.invert());
    bone.quaternion.premultiply(change);
  };
}

export function relaxedStance(rig: T.Group): void {
  const tilt=poseJoints(rig);
  tilt('Hips',0,.05,.066);
  tilt('LeftUpLeg',-.045,-.025,-.112);
  tilt('LeftLeg',.065,0,0);
  tilt('LeftFoot',-.0244,.024,.0471);
  tilt('RightUpLeg',-.22,-.08,-.142);
  tilt('RightLeg',.235,0,0);
  tilt('RightFoot',-.0248,-.0835,.0931);
  tilt('Spine',-.026,-.075,-.112);
  tilt('Spine2',-.025,-.06,.014);
  tilt('Neck',.065,.04,.022);
  tilt('Head',.01,.095,.03);
  tilt('LeftShoulder',0,0,-.042);
  tilt('RightShoulder',0,0,-.012);
  tilt('LeftArm',.24,.025,-.068);
  tilt('LeftForeArm',-.42,-.08,-.14);
  tilt('LeftHand',.17,.51,.068);
  tilt('RightArm',.205,0,.164);
  tilt('RightForeArm',-.30,.115,.115);
  tilt('RightHand',.066,-.18,-.038);
  for (const side of ['Left','Right']) {
    const hand = side+'Hand', inward = side==='Left' ? -1 : 1;
    for (const [name,curl] of [['Index',.06],['Middle',.14],['Ring',.23],['Pinky',.31]] as const) {
      tilt(hand+name+'2',curl*.26,0,inward*curl);
      tilt(hand+name+'3',curl*.14,0,inward*curl*.54);
    }
    tilt(hand+'Thumb1',-.085,0,inward*.055);
    tilt(hand+'Thumb3',.22,0,-inward*.09);
  }
}

export function patrolStance(rig:T.Object3D,variant:number):void {
  const tilt=poseJoints(rig);
  const side=[.06,.145,-.026,.117][variant];
  const turn=[.16,-.08,.04,-.22][variant];
  tilt('Spine',[-.008,.06,.102,.016][variant],turn,side);
  tilt('Spine2',0,turn*.36,-side*.48);
  tilt('Head',[-.06,.025,.015,-.044][variant],-turn*1.5,-side*.55);
  tilt('RightArm',.06,-turn*.45,[-.11,-.16,-.075,-.04][variant]);
  tilt('RightForeArm',[-.16,.06,-.25,-.03][variant],0,.08);
  tilt('LeftArm',[.13,.17,-.045,.30][variant],0,[.12,.39,.018,.05][variant]);
  tilt('LeftForeArm',[-.24,-.47,-.11,-.26][variant],0,[-.15,-.94,.027,-.2][variant]);
  tilt('LeftHand',0,.07,[.09,-.075,0,-.02][variant]);
}
