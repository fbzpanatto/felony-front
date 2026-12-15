import * as T from 'three';

export interface VaultPose {
  reach: number;
  tuck: number;
  lean: number;
  grip: number;
  hand: T.Vector3;
}

const q = new T.Quaternion(), parent = new T.Quaternion();
const a = new T.Vector3(), b = new T.Vector3(), delta = new T.Vector3();
const shoulder = new T.Vector3(), elbow = new T.Vector3(), wrist = new T.Vector3();
const target = new T.Vector3(), axis = new T.Vector3(), pole = new T.Vector3();

function aim(joint: T.Object3D, child: T.Object3D, to: T.Vector3, weight: number) {
  joint.getWorldPosition(a);
  child.getWorldPosition(b);
  q.setFromUnitVectors(b.sub(a).normalize(), delta.subVectors(to,a).normalize());
  joint.parent!.getWorldQuaternion(parent);
  q.multiply(parent).premultiply(parent.invert()).multiply(joint.quaternion);
  joint.quaternion.slerp(q, weight);
}

export function vaultRig(model: T.Object3D, baseY: number) {
  const bone = (name: string) => model.getObjectByName('mixamorig'+name)!;
  const arm = bone('LeftArm'), forearm = bone('LeftForeArm'), hand = bone('LeftHand');
  const hips = bone('Hips'), fingers = bone('LeftHandMiddle2');
  const joints = ['LeftUpLeg','RightUpLeg','LeftLeg','RightLeg','RightArm','RightForeArm'].map(bone);
  const spine = bone('Spine'), neck = bone('Neck');
  const animated = [...joints, arm, forearm, hand, spine, neck];
  const gait = animated.map(j => j.quaternion.clone());
  const pivot = new T.Vector3();
  const xAxis = new T.Vector3(1,0,0);
  const angles = [-1.06, -1.48, 1.6, 1.26, -.94, -.58];
  const sideAxis = new T.Vector3(0,0,1);
  let active = false;
  return (pose?: VaultPose) => {
    if (!pose && !active) return;
    if (!pose) {
      active = false;
      model.rotation.set(0,0,0);
      model.position.set(0,baseY,0);
      animated.forEach((j,i) => j.quaternion.copy(gait[i]));
      return;
    }
    active = true;
    animated.forEach((j,i) => gait[i].copy(j.quaternion));
    const { tuck, lean, grip } = pose;
    model.rotation.set(.21*tuck, -.24*lean, -1.08*lean, 'YXZ');
    pivot.copy(hips.position).multiply(model.scale);
    model.position.copy(pivot).addScaledVector(a.copy(pivot).applyQuaternion(model.quaternion),-1);
    model.position.y += baseY;
    joints.forEach((joint,i) => {
      joint.parent!.getWorldQuaternion(parent);
      axis.copy(xAxis).applyQuaternion(model.getWorldQuaternion(q)).applyQuaternion(parent.invert());
      joint.quaternion.premultiply(q.setFromAxisAngle(axis,angles[i]*tuck));
      if (i < 2) {
        axis.copy(sideAxis).applyQuaternion(model.getWorldQuaternion(q)).applyQuaternion(parent);
        joint.quaternion.premultiply(q.setFromAxisAngle(axis,(i ? -.34 : -.64)*lean));
      }
    });
    if (pose.reach) {
      spine.parent!.getWorldQuaternion(parent);
      axis.copy(xAxis).applyQuaternion(model.getWorldQuaternion(q)).applyQuaternion(parent.invert());
      spine.quaternion.premultiply(q.setFromAxisAngle(axis,.39*pose.reach));
      neck.parent!.getWorldQuaternion(parent);
      axis.copy(xAxis).applyQuaternion(model.getWorldQuaternion(q)).applyQuaternion(parent.invert());
      neck.quaternion.premultiply(q.setFromAxisAngle(axis,-.48*pose.reach));
    }
    if (!grip) return;
    arm.getWorldPosition(shoulder);
    forearm.getWorldPosition(elbow);
    hand.getWorldPosition(wrist);
    const upper = shoulder.distanceTo(elbow), lower = elbow.distanceTo(wrist);
    target.copy(pose.hand);
    model.parent!.localToWorld(target);
    axis.subVectors(target,shoulder);
    const length = T.MathUtils.clamp(axis.length(), Math.abs(upper-lower)+.001, upper+lower-.001);
    axis.normalize();
    const along = (upper*upper - lower*lower + length*length)/(2*length);
    pole.set(1,.1,-.7).applyQuaternion(model.parent!.getWorldQuaternion(q));
    pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    elbow.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,upper*upper-along*along)));
    aim(arm,forearm,elbow,grip);
    aim(forearm,hand,target,grip);
    hand.getWorldPosition(target);
    target.add(pole.set(.12,-.035,.02).applyQuaternion(model.parent!.getWorldQuaternion(q)));
    aim(hand,fingers,target,grip);
  };
}
