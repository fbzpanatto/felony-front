import type { VaultPose } from './vault-pose';
import * as THREE from 'three';
import { PersonGroundWorld, supportHeight } from './person-ground';

export type PlayerPerson = THREE.Group & { userData: {
  contact: THREE.Mesh;
  updateModel?: (dt: number, speed: number, breath: number, strike?: number, vault?: VaultPose) => void;
} };

const personContact = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2).scale(0.41, 1, 0.29);
const contactMaterial = new THREE.MeshBasicMaterial({ color: 0x201c19, transparent: true, opacity: 0.32, depthWrite: false });

export function makePlayerPerson(): PlayerPerson {
  const person = new THREE.Group() as PlayerPerson;
  const contact = new THREE.Mesh(personContact, contactMaterial);
  contact.position.y = 0.025;
  person.add(contact);
  person.userData.contact = contact;
  return person;
}

export function placePlayerOnGround(person: PlayerPerson, world: PersonGroundWorld): void {
  person.position.y = supportHeight(world, person.position.x, person.position.z);
}
