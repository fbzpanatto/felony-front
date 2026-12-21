import { Box3, SkinnedMesh } from 'three';
import { installPlayerGlb } from './player-glb';
import { makePlayerPerson } from './player-model';

describe('character GLB mount', () => {
  it('shares only contact geometry and material between empty mounts', () => {
    const person = makePlayerPerson();
    const other = makePlayerPerson().userData.contact;
    const contact = person.userData.contact;
    expect(person.children).toEqual([contact]);
    expect(contact).not.toBe(other);
    expect(contact.geometry).toBe(other.geometry);
    expect(contact.material).toBe(other.material);
  });

  it('shares the painted player mesh resources with independent poses', async () => {
    const actors = [makePlayerPerson(), makePlayerPerson()];
    await Promise.all(actors.map(actor => installPlayerGlb(actor)));
    const [first, second] = actors.map(actor => {
      actor.updateMatrixWorld(true);
      const model = actor.getObjectByName('urban-man')!;
      const bounds = new Box3().setFromObject(model, true);
      expect(bounds.min.y).toBeCloseTo(0, 3);
      expect(bounds.max.y).toBeCloseTo(1.8, 3);
      const meshes = model.getObjectsByProperty('isSkinnedMesh', true);
      expect(meshes.length).toBe(1);
      return meshes[0] as SkinnedMesh;
    });
    expect(first.geometry.index!.count / 3).toBeLessThanOrEqual(1500);
    expect(first.geometry).toBe(second.geometry);
    expect(first.material).toBe(second.material);
    expect(first.skeleton.bones[0]).not.toBe(second.skeleton.bones[0]);
    actors[0].userData.updateModel!(.1, 6, 0);
    const leg = 'mixamorigLeftUpLeg';
    expect(first.skeleton.getBoneByName(leg)!.quaternion.angleTo(
      second.skeleton.getBoneByName(leg)!.quaternion)).toBeGreaterThan(.001);
  });

  for (const character of ['urban-man', 'police-officer'] as const) {
    it(`loads and animates ${character}`, async () => {
      const person = makePlayerPerson();
      await installPlayerGlb(person, character);
      const model = person.getObjectByName(character)!;
      const leg = model.getObjectByName('mixamorigLeftUpLeg')!;
      const idle = leg.quaternion.clone();
      person.userData.updateModel!(0.1, 2, 0);
      expect(leg.quaternion.angleTo(idle)).toBeGreaterThan(0.001);
    });
  }
});
