import * as T from 'three';
import { AIR, driftingLeaves } from './drifting-leaves';
import { sheds } from './leaf-blades';

const phase = (leaves: ReturnType<typeof driftingLeaves>) =>
  ((leaves.root.material as T.ShaderMaterial).uniforms['place'].value as T.Vector3);

describe('Leaves in the wind', () => {
  it('stay in the world while the car moves through them', () => {
    const leaves = driftingLeaves(sheds.haruna!), place = phase(leaves);
    leaves.advance(0, 48_000, 900, -31_000);
    const before = place.clone();
    leaves.advance(0, 48_009, 901.6, -30_991);
    expect(leaves.root.position.toArray()).toEqual([48_009, 901.6, -30_991]);
    const moved = place.clone().sub(before).multiply(AIR);
    for (const [step, driven, span] of [[moved.x, 9, AIR.x], [moved.y, 1.6, AIR.y], [moved.z, 9, AIR.z]]) {
      const slip = T.MathUtils.euclideanModulo(step + driven + span / 2, span) - span / 2;
      expect(Math.abs(slip)).toBeLessThan(1e-6);
    }
  });

  it('never widen the bounds of the stage', () => {
    const stage = new T.Group(), road = new T.Mesh(new T.BoxGeometry(2, 2, 2));
    road.position.set(5000, 0, 5000);
    stage.add(road, driftingLeaves(sheds.haruna!).root);
    stage.updateMatrixWorld(true);
    expect(new T.Box3().setFromObject(stage).getSize(new T.Vector3()).x).toBeCloseTo(2);
  });
});
