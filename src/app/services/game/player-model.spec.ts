import * as THREE from 'three';
import { makePlayerPerson, posePlayerPerson } from './player-model';
import { PERSON_SHIN, advancePersonPhase, personJointGeometry } from './person-rig';

describe('player on-foot model', () => {
  it('matches player travel to the supporting ankle at walking and sprint speeds', () => {
    const person = makePlayerPerson();
    const start = new THREE.Vector3(), foot = new THREE.Vector3();
    for (const speed of [0.2, 1.4, 4.6, 6.21]) for (const yaw of [0, Math.PI / 2, Math.PI]) {
      person.rotation.y = yaw;
      person.position.set(0, 0, 0);
      const phase = Math.PI * 1.5;
      posePlayerPerson(person, phase, speed); person.updateMatrixWorld(true);
      start.set(0, -PERSON_SHIN, 0).applyMatrix4(person.userData.leftKneeGroup.matrixWorld);
      expect(start.y).toBeCloseTo(0.07, 6);
      const distance = 0.04;
      person.position.set(Math.sin(yaw) * distance, 0, Math.cos(yaw) * distance);
      posePlayerPerson(person, advancePersonPhase(phase, distance, speed), speed); person.updateMatrixWorld(true);
      foot.set(0, -PERSON_SHIN, 0).applyMatrix4(person.userData.leftKneeGroup.matrixWorld);
      expect(foot.distanceTo(start)).toBeLessThan(0.00001);
    }
  });

  it('reuses the modern geometry and materials without tinting the shared cache', () => {
    const a = makePlayerPerson(), b = makePlayerPerson();
    const meshes = (person: THREE.Group): THREE.Mesh[] => {
      const result: THREE.Mesh[] = [];
      person.traverse(object => { if (object instanceof THREE.Mesh) result.push(object); });
      return result;
    };
    const first = meshes(a), second = meshes(b);
    const contacts = first.filter(mesh => mesh.material instanceof THREE.MeshBasicMaterial && mesh.material.transparent && !mesh.material.depthWrite);
    expect(contacts.length).toBe(1);
    expect(contacts[0].position.y).toBeGreaterThan(0);
    expect(first.every(mesh => !mesh.castShadow)).toBeTrue();
    let triangles = 0;
    first.forEach((mesh, index) => {
      expect(mesh.geometry).toBe(second[index].geometry);
      expect(mesh.material).toBe(second[index].material);
      triangles += (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
    });
    expect(a.userData.bodyMesh.geometry.hasAttribute('personAppearance')).toBeTrue();
    expect(triangles).toBeLessThanOrEqual(1500);
    expect(personJointGeometry('thigh').getAttribute('color').getX(0)).toBe(1);
    expect(first[0].geometry).not.toBe(personJointGeometry('thigh'));
  });

  it('keeps anatomical joints and forward swing for every player heading', () => {
    const person = makePlayerPerson();
    const foot = new THREE.Vector3(), before = new THREE.Vector3(), forward = new THREE.Vector3();
    const footAt = (phase: number): THREE.Vector3 => {
      posePlayerPerson(person, phase, 1.4);
      person.updateMatrixWorld(true);
      return foot.set(0, -PERSON_SHIN, 0).applyMatrix4(person.userData.leftKneeGroup.matrixWorld);
    };
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      person.rotation.y = yaw;
      forward.set(Math.sin(yaw), 0, Math.cos(yaw));
      before.copy(footAt(Math.PI / 2 - 0.01));
      expect(footAt(Math.PI / 2 + 0.01).sub(before).dot(forward)).toBeGreaterThan(0);
      before.copy(footAt(Math.PI * 1.5 - 0.01));
      expect(footAt(Math.PI * 1.5 + 0.01).sub(before).dot(forward)).toBeLessThan(0);
      expect(person.userData.leftKneeGroup.rotation.x).toBeGreaterThanOrEqual(0);
      expect(person.userData.rightKneeGroup.rotation.x).toBeGreaterThanOrEqual(0);
      expect(person.userData.leftElbowGroup.rotation.x).toBeLessThan(0);
      expect(person.userData.rightElbowGroup.rotation.x).toBeLessThan(0);
    }
  });
});
