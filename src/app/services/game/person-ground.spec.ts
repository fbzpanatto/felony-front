import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { makePlayerPerson, posePlayerPerson } from '../game/player-model';
import { advancePersonPhase, personJointGeometry, personStride } from './person-rig';

const world = { isOnRoad: (_x: number, z: number, margin = 0): boolean => z < -margin };
// The approved flat-ground walk sinks the rigid toe this deep at heel strike; curbs must not clip deeper.
const FLAT_TOE_DIP = 0.09;
const vertex = new THREE.Vector3();

function clearance(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): number {
  const positions = geometry.getAttribute('position');
  let minimum = Infinity;
  for (let i = 0; i < positions.count; i++) {
    vertex.fromBufferAttribute(positions, i).applyMatrix4(matrix);
    const floor = vertex.z < -0.02 ? 0 : CONFIG.SIDEWALK_H + (vertex.z < 0.28 ? 0.03 : 0);
    minimum = Math.min(minimum, vertex.y - floor);
  }
  return minimum;
}

describe('person curb support', () => {
  it('keeps the flat-ground stride upright, identical to the ungrounded walk', () => {
    const flat = { hip: 0, knee: 0 }, grounded = { hip: 0, knee: 0 };
    for (const speed of [0.5, 1.4, 6.1]) for (let phase = 0; phase < Math.PI * 2; phase += Math.PI / 8) {
      personStride(phase, speed, flat);
      personStride(phase, speed, grounded, 0);
      expect(grounded.hip).toBeCloseTo(flat.hip, 9);
      expect(grounded.knee).toBeCloseTo(flat.knee, 9);
    }
  });

  it('keeps a sole in contact when stopped on the road, curb or sidewalk, including after a run', () => {
    const person = makePlayerPerson();
    for (const yaw of [0, Math.PI / 4, Math.PI / 2, Math.PI]) for (const z of [-0.6, -0.3, -0.18, 0, 0.3, 0.6, 1]) {
      person.position.set(0, 0, z);
      person.rotation.y = yaw;
      posePlayerPerson(person, Math.PI / 2, 6.1, world);
      posePlayerPerson(person, Math.PI / 2, 0, world);
      person.updateMatrixWorld(true);
      let minimum = Infinity;
      for (const knee of [person.userData.leftKneeGroup, person.userData.rightKneeGroup]) {
        const shoe = knee.children[0] as THREE.Mesh;
        minimum = Math.min(minimum, clearance(shoe.geometry, shoe.matrixWorld));
      }
      expect(minimum).withContext(`yaw=${yaw}, z=${z}`).toBeCloseTo(0, 6);
    }
  });

  it('clears the curb with both legs while walking, sprinting and slowing down in either direction', () => {
    const person = makePlayerPerson();
    let minimum = Infinity;
    for (const speed of [0.2, 1.4, 6.1]) for (const yaw of [0, Math.PI / 4, Math.PI / 2, Math.PI]) {
      person.rotation.y = yaw;
      for (let phase = 0; phase < Math.PI * 2; phase += Math.PI / 4) for (let z = -0.8; z <= 1; z += 0.04) {
        person.position.set(0, 0, z);
        posePlayerPerson(person, phase, speed, world);
        person.updateMatrixWorld(true);
        for (const leg of [person.userData.leftLegGroup, person.userData.rightLegGroup]) leg.traverse(object => {
          if (object instanceof THREE.Mesh) minimum = Math.min(minimum, clearance(object.geometry, object.matrixWorld));
        });
      }
    }
    expect(minimum).toBeGreaterThan(-FLAT_TOE_DIP);
  });

  it('raises and lowers the body continuously during curb crossings at different frame rates', () => {
    const person = makePlayerPerson();
    for (const fps of [30, 60, 144]) for (const direction of [-1, 1]) {
      person.rotation.y = direction > 0 ? 0 : Math.PI;
      let phase = 0, previous = NaN;
      for (let distance = 0; distance < 2.5; distance += 1.4 / fps) {
        person.position.z = (-1.25 + distance) * direction;
        phase = advancePersonPhase(phase, 1.4 / fps, 1.4);
        posePlayerPerson(person, phase, 1.4, world);
        if (Number.isFinite(previous)) expect(Math.abs(person.position.y - previous)).toBeLessThan(0.14);
        previous = person.position.y;
      }
    }
  });
});
