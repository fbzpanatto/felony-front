import { Float32BufferAttribute, Uint16BufferAttribute } from 'three';
import { drain } from '../../city/street-pacer';
import { supportAxles } from './axle-support';
import { RoadSurfaceIndex } from './road-surface-index';

describe('road support', () => {
  it('keeps the chosen layer, face and gradients across cell boundaries', () => {
    const positions = new Float32BufferAttribute([
      -4,0,-4, -4,4,4, 4,2,-4,
      -4,6,-4, -4,10,4, 4,8,-4,
    ], 3);
    const indices = new Uint16BufferAttribute([0,1,2, 3,4,5, 3,5,4], 1);
    const lower = new RoadSurfaceIndex(positions, indices);
    const upper = new RoadSurfaceIndex(positions, indices);
    drain(lower.build(i => i === 0));
    drain(upper.build(i => i === 3));
    const hit = { face: -1, gradeX: 0, gradeZ: 0 };
    expect(lower.localHeight(-2,0,hit)).toBe(2.5);
    expect(hit).toEqual({ face: 0, gradeX: .25, gradeZ: .5 });
    expect(upper.localHeight(-2,0,hit)).toBe(8.5);
    expect(hit.face).toBe(1);
    expect(lower.localHeight(0,0)).toBe(3);
    expect(lower.localHeight(1,1,hit)).toBe(-Infinity);
    expect(hit).toEqual({ face: -1, gradeX: 0, gradeZ: 0 });
  });

  it('uses the supplied span and reverses grade without changing height', () => {
    const pose = { pos: { x: 8, y: 20 }, angle: 0, roadY: 0, roadGrade: 0 };
    const ground = { groundY: (x: number, z: number) => x + (z-20)**2 + z/4 };
    supportAxles(ground,pose,4);
    expect(pose.roadY).toBe(17);
    expect(pose.roadGrade).toBe(.25);
    pose.angle = Math.PI;
    supportAxles(ground,pose,4);
    expect(pose.roadY).toBe(17);
    expect(pose.roadGrade).toBe(-.25);
  });

  it('falls back to previous height for the front and resolved front for the rear', () => {
    const pose = { pos: { x: 0, y: 0 }, angle: 0, roadY: 12, roadGrade: 0 };
    supportAxles({ groundY: (_,z) => z < 0 ? 10 : null },pose,2);
    expect(pose.roadY).toBe(11);
    expect(pose.roadGrade).toBe(1);
    supportAxles({ groundY: () => null },pose,2);
    expect(pose.roadY).toBe(11);
    expect(pose.roadGrade).toBe(0);
    supportAxles({ groundY: (_,z) => z > 0 ? 0 : null },pose,2);
    expect(pose.roadY).toBe(0);
    expect(pose.roadGrade).toBe(0);
  });
});
