import * as T from 'three';
import { BIKE_LEAN_LIMIT } from '../../../../models/vehicle-suspension';
import { Joint, JOINT_COUNT, SIDE_JOINTS, riderGeometry } from './rider-mesh';
import { suitMaterial } from './rider-suit';

const right = new T.Vector3(1, 0, 0);

export class RaceRider {
  readonly mesh: T.SkinnedMesh;
  private readonly bones = Array.from({ length: JOINT_COUNT }, () => new T.Bone());
  private readonly x = new T.Vector3();
  private readonly y = new T.Vector3();
  private readonly z = new T.Vector3();
  private readonly frame = new T.Matrix4();
  private readonly shoulder = new T.Vector3();
  private readonly hip = new T.Vector3();
  private readonly elbow = new T.Vector3();
  private readonly knee = new T.Vector3();
  private readonly pole = new T.Vector3();
  private readonly steering = new T.Matrix4();
  private readonly inverse = new T.Matrix4();
  private tuck = 0;

  constructor(private readonly body: T.Object3D, private readonly pivot: T.Object3D, paint: number) {
    const mesh = this.mesh = new T.SkinnedMesh(riderGeometry(), suitMaterial(paint));
    mesh.name = 'Superbike · Piloto';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.add(...this.bones);
    mesh.bind(new T.Skeleton(this.bones));
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 1);
    body.add(mesh);
    this.update(0, 0, false, 0);
  }

  update(roll: number, speed: number, braking: boolean, dt: number): void {
    const lean = T.MathUtils.clamp(-roll / BIKE_LEAN_LIMIT, -1, 1);
    const tuck = T.MathUtils.smoothstep(speed, 4, 38) * (braking ? .2 : 1);
    this.tuck += (tuck - this.tuck) * (1 - Math.exp(-6 * dt));
    // The physics roll is scaled for handling. Bank only the rendered bike around the contact line.
    this.body.rotation.z = -Math.atan(lean * .82);

    const torso = this.bones[Joint.Torso], head = this.bones[Joint.Helmet];
    torso.position.set(.071 * lean, .995 - .018 * this.tuck, -.343 - .032 * this.tuck);
    torso.rotation.set(.714 + .28 * this.tuck, .08 * lean, -.16 * lean, 'ZYX');
    head.position.set(0, .645, .04).applyQuaternion(torso.quaternion).add(torso.position);
    head.position.y += .069;
    head.position.z += .023;
    head.rotation.set(.026 + .035 * this.tuck, .36 * lean, .23 * lean, 'ZXY');

    const axis = this.pivot.parent!;
    axis.updateMatrix();
    this.pivot.updateMatrix();
    this.inverse.copy(axis.matrix).invert();
    this.steering.multiplyMatrices(axis.matrix, this.pivot.matrix).multiply(this.inverse);
    this.side(-1, 0, lean, torso);
    this.side(1, SIDE_JOINTS, lean, torso);
  }

  private side(s: number, offset: number, lean: number, torso: T.Bone): void {
    const boot = this.bones[Joint.Boot + offset], glove = this.bones[Joint.Glove + offset];
    const inside = Math.max(0, s * lean);
    boot.position.set(s * .249, .463, -.333);
    boot.rotation.set(.26, s * .105, -.08 * s);
    this.hip.set(s * .125 + torso.position.x, torso.position.y, torso.position.z);
    this.knee.set(s * (.297 + .127 * inside), .688 - .086 * inside, -.012 - .052 * inside);
    this.segment(Joint.Thigh + offset, this.knee, this.hip, .444);
    this.segment(Joint.Shin + offset, boot.position, this.knee, .374);

    glove.position.set(s * .35, .956, .361).applyMatrix4(this.steering);
    glove.quaternion.setFromRotationMatrix(this.steering);
    glove.rotateY(.29 * s);
    this.shoulder.set(s * .192, .46, -.022).applyQuaternion(torso.quaternion).add(torso.position);
    const reach = this.y.subVectors(glove.position, this.shoulder);
    const d = reach.length();
    reach.normalize();
    const along = (.31 ** 2 - .337 ** 2 + d * d) / (2 * d);
    const bend = Math.sqrt(Math.max(0, .31 ** 2 - along * along));
    this.pole.set(s * (.52 + inside * .32), -1, -.85);
    this.pole.addScaledVector(reach, -this.pole.dot(reach)).normalize();
    this.elbow.copy(this.shoulder).addScaledVector(reach, along).addScaledVector(this.pole, bend);
    this.segment(Joint.Arm + offset, this.elbow, this.shoulder, .31);
    this.segment(Joint.Forearm + offset, glove.position, this.elbow, .337);
  }

  private segment(id: number, from: T.Vector3, to: T.Vector3, length: number): void {
    const bone = this.bones[id];
    bone.position.copy(from);
    this.y.subVectors(to, from);
    bone.scale.y = this.y.length() / length;
    this.y.normalize();
    this.z.crossVectors(right, this.y).normalize();
    this.x.crossVectors(this.y, this.z);
    bone.quaternion.setFromRotationMatrix(this.frame.makeBasis(this.x, this.y, this.z));
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.skeleton.dispose();
  }
}
