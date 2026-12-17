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

  for (const character of ['urban-man', 'police-officer'] as const) {
    it(`loads and animates the ${character} GLB`, async () => {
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
