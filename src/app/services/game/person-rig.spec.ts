import * as THREE from 'three';
import { PERSON_THIGH, PERSON_SHIN, advancePersonPhase, personCycleDistance, personStride } from './person-rig';

describe('person rig', () => {
  it('moves the lifted foot forward and the supporting foot backward', () => {
    const pose = { hip: 0, knee: 0 };
    const footZ = (phase: number): number => {
      personStride(phase, 1.4, pose);
      return -PERSON_THIGH * Math.sin(pose.hip) - PERSON_SHIN * Math.sin(pose.hip + pose.knee);
    };
    expect(footZ(Math.PI / 2 + 0.01)).toBeGreaterThan(footZ(Math.PI / 2 - 0.01));
    expect(footZ(Math.PI * 1.5 + 0.01)).toBeLessThan(footZ(Math.PI * 1.5 - 0.01));
  });

  it('keeps knees anatomical and swings feet on opposite phases', () => {
    const pose = { hip: 0, knee: 0 };
    for (const speed of [0, 0.05, 1.4, 3, 4.6, 6.21]) for (let i = 0; i < 64; i++) {
      personStride(i * Math.PI / 32, speed, pose);
      expect(Number.isFinite(pose.hip)).toBeTrue();
      expect(pose.knee).toBeGreaterThanOrEqual(0);
      expect(pose.knee).toBeLessThan(2.1);
      const down = PERSON_THIGH * Math.cos(pose.hip) + PERSON_SHIN * Math.cos(pose.hip + pose.knee);
      expect(down).toBeGreaterThan(0.35);
      expect(down).toBeLessThanOrEqual(PERSON_THIGH + PERSON_SHIN);
    }
    personStride(0, 1.4, pose);
    const forward = -PERSON_THIGH * Math.sin(pose.hip) - PERSON_SHIN * Math.sin(pose.hip + pose.knee);
    personStride(Math.PI, 1.4, pose);
    const backward = -PERSON_THIGH * Math.sin(pose.hip) - PERSON_SHIN * Math.sin(pose.hip + pose.knee);
    expect(forward).toBeCloseTo(-backward, 6);
    personStride(0, 0, pose);
    expect(pose.knee).toBeLessThan(0.15);
  });

  it('advances by distance independently of frame rate and freezes without movement', () => {
    for (const speed of [0.2, 1.4, 4.6, 6.21]) for (const fps of [30, 60, 144]) {
      let phase = 0.3;
      for (let frame = 0; frame < fps; frame++) phase = advancePersonPhase(phase, speed / fps, speed);
      expect(phase).toBeCloseTo(advancePersonPhase(0.3, speed, speed), 8);
      expect(advancePersonPhase(phase, 0, speed)).toBe(phase);
      expect(advancePersonPhase(phase, 0, 0)).toBe(phase);
    }
  });

});
