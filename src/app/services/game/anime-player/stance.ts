import * as T from 'three';

export function relaxedStance(rig: T.Group): void {
  const joint = (name: string) => rig.getObjectByName('mixamorig'+name)!;
  function tilt(name: string, pitch: number, yaw: number, roll: number): void {
    const bone = joint(name);
    const parent = bone.parent!.getWorldQuaternion(new T.Quaternion());
    const change = new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,roll,'YXZ'));
    change.multiply(parent).premultiply(parent.invert());
    bone.quaternion.premultiply(change);
  }
  tilt('Spine',0,-.06,-.065);
  tilt('Spine2',.025,-.075,.065);
  tilt('Neck',.04,.115,.03);
  tilt('Head',.018,.15,-.06);
  tilt('LeftShoulder',0,0,-.09);
  tilt('RightShoulder',0,0,-.05);
  tilt('LeftArm',.31,.03,.045);
  tilt('LeftForeArm',-.485,-.18,-.605);
  tilt('LeftHand',.07,.23,-.09);
  tilt('RightArm',.07,0,.325);
  tilt('RightForeArm',-.185,0,-.095);
  tilt('RightHand',.16,0,-.12);
  tilt('RightUpLeg',-.18,.02,-.053);
  tilt('RightLeg',.17,0,0);
  tilt('RightFoot',.01,-.15,.053);
}
