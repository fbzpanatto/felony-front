import type { VaultPose } from './vault-pose';
import * as THREE from 'three';
import { buildPersonBodyGeometry } from './person-geometry';
import { PERSON_HIP, PERSON_THIGH, PERSON_UPPER_ARM, PersonJointPart, personHipDrop, personJointGeometry, personStride } from './person-rig';
import { PersonGroundWorld, personGroundPose } from './person-ground';

export type PlayerPerson = THREE.Group & { userData: {
  leftLegGroup: THREE.Group; rightLegGroup: THREE.Group;
  leftKneeGroup: THREE.Group; rightKneeGroup: THREE.Group;
  leftArmGroup: THREE.Group; rightArmGroup: THREE.Group;
  leftElbowGroup: THREE.Group; rightElbowGroup: THREE.Group;
  bodyGroup: THREE.Group; bodyMesh: THREE.Mesh;
  contact: THREE.Mesh;
  updateModel?: (dt: number, speed: number, breath: number, strike?: number, vault?: VaultPose) => void;
} };

const personContact = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2).scale(0.41, 1, 0.29);
const contactMaterial = new THREE.MeshBasicMaterial({ color: 0x201c19, transparent: true, opacity: 0.32, depthWrite: false });

const jacketColor = 0x3b6998;
const pantsColor = 0x222836;
const limbCache = new Map<PersonJointPart, THREE.BufferGeometry>();
let bodyGeometry: THREE.BufferGeometry | undefined;
let material: THREE.MeshStandardMaterial | undefined;
const stride = { hip: 0, knee: 0 };
const ground = { y: 0, left: 0, right: 0 };

function playerLimb(part: PersonJointPart): THREE.BufferGeometry {
  const cached = limbCache.get(part);
  if (cached) return cached;
  const geometry = personJointGeometry(part).clone();
  const colors = geometry.getAttribute('color');
  const regions = geometry.getAttribute('personAppearance');
  const clothing = new THREE.Color(part === 'thigh' || part === 'shin' ? pantsColor : jacketColor);
  const skin = new THREE.Color(0xebaa82);
  for (let i = 0; i < colors.count; i++) {
    const tint = regions.getX(i) === 1 ? skin
      : Math.min(colors.getX(i), colors.getY(i), colors.getZ(i)) > 0.95 ? clothing : null;
    if (tint) colors.setXYZ(i, tint.r, tint.g, tint.b);
  }
  limbCache.set(part, geometry);
  return geometry;
}

function shadowedMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function makeLimb(
  x: number, y: number, jointY: number,
  upperGeo: THREE.BufferGeometry, lowerGeo: THREE.BufferGeometry, mat: THREE.Material
): { root: THREE.Group; joint: THREE.Group } {
  const root = new THREE.Group();
  root.position.set(x, y, 0);
  const upper = shadowedMesh(upperGeo, mat);
  const joint = new THREE.Group();
  joint.position.set(0, jointY, 0);
  joint.add(shadowedMesh(lowerGeo, mat));
  root.add(upper, joint);
  return { root, joint };
}

export function makePlayerPerson(): PlayerPerson {
  const g = new THREE.Group() as PlayerPerson;
  const thighGeo = playerLimb('thigh');
  const shinGeo = playerLimb('shin');
  const upperArmGeo = playerLimb('upperArm');
  const forearmGeo = playerLimb('forearm');
  const bodyGeo = bodyGeometry ??= buildPersonBodyGeometry(undefined, jacketColor, pantsColor, 0, 'street');

  const mat = material ??= new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.02,
    flatShading: false
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, PERSON_HIP, 0);

  const bodyMesh = shadowedMesh(bodyGeo, mat);
  bodyMesh.position.set(0, -PERSON_HIP, 0);
  bodyGroup.add(bodyMesh);

  const { root: leftArmGroup, joint: leftElbowGroup } = makeLimb(-0.205, 1.09 - PERSON_HIP, -PERSON_UPPER_ARM, upperArmGeo, forearmGeo, mat);
  bodyGroup.add(leftArmGroup);
  const { root: rightArmGroup, joint: rightElbowGroup } = makeLimb(0.205, 1.09 - PERSON_HIP, -PERSON_UPPER_ARM, upperArmGeo, forearmGeo, mat);
  bodyGroup.add(rightArmGroup);

  const { root: leftLegGroup, joint: leftKneeGroup } = makeLimb(-0.088, PERSON_HIP, -PERSON_THIGH, thighGeo, shinGeo, mat);
  const { root: rightLegGroup, joint: rightKneeGroup } = makeLimb(0.088, PERSON_HIP, -PERSON_THIGH, thighGeo, shinGeo, mat);

  g.add(leftLegGroup, rightLegGroup, bodyGroup);
  const contact = new THREE.Mesh(personContact, contactMaterial);
  contact.position.y = 0.025;
  g.add(contact);
  g.userData = {
    contact,
    leftLegGroup,
    rightLegGroup,
    leftKneeGroup,
    rightKneeGroup,
    leftArmGroup,
    rightArmGroup,
    leftElbowGroup,
    rightElbowGroup,
    bodyGroup,
    bodyMesh
  };
  return g;
}

export function posePlayerPerson(person: PlayerPerson, phase: number, speed: number, world?: PersonGroundWorld): void {
  ground.left = ground.right = 0;
  if (world) {
    personGroundPose(world, person.position.x, person.position.z, person.rotation.y, phase, speed,
      0, 1, 0.088, ground);
    person.position.y = ground.y;
  }
  const rig = person.userData;
  const amount = Math.min(1, Math.max(0, speed) / 1.4);
  const hipY = PERSON_HIP - personHipDrop(phase, speed);
  rig.bodyGroup.position.y = hipY;
  rig.leftLegGroup.position.y = hipY;
  rig.rightLegGroup.position.y = hipY;
  personStride(phase, speed, stride, world ? ground.left : undefined);
  rig.leftLegGroup.rotation.x = stride.hip;
  rig.leftKneeGroup.rotation.x = stride.knee;
  personStride(phase + Math.PI, speed, stride, world ? ground.right : undefined);
  rig.rightLegGroup.rotation.x = stride.hip;
  rig.rightKneeGroup.rotation.x = stride.knee;
  const swing = -Math.cos(phase) * 0.25 * amount;
  rig.leftArmGroup.rotation.x = swing;
  rig.rightArmGroup.rotation.x = -swing;
  rig.leftElbowGroup.rotation.x = -0.18 - 0.22 * amount * Math.max(0, Math.cos(phase));
  rig.rightElbowGroup.rotation.x = -0.18 - 0.22 * amount * Math.max(0, -Math.cos(phase));
  rig.bodyGroup.rotation.set(0.025 * amount, Math.cos(phase) * 0.035 * amount, Math.sin(phase) * 0.012 * amount, 'YXZ');
}
