import { Box3, SkinnedMesh, Vector3 } from 'three';
import { installPlayerGlb } from './player-glb';
import { makePlayerPerson } from './player-model';
import { patrol } from './anime-player/cast';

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
    expect(first.geometry.index!.count / 3).toBeLessThanOrEqual(6400);
    for (const field of ['position','normal','uv','skinWeight']) {
      expect(first.geometry.getAttribute(field).array.every(Number.isFinite)).withContext(field).toBeTrue();
    }
    expect(first.geometry.getAttribute('uv').array.every(v => v>=0 && v<=1)).toBeTrue();
    expect(first.geometry).toBe(second.geometry);
    expect(first.material).toBe(second.material);
    expect(first.skeleton.bones[0]).not.toBe(second.skeleton.bones[0]);
    actors[0].userData.updateModel!(.1, 6, 0);
    const leg = 'mixamorigLeftUpLeg';
    expect(first.skeleton.getBoneByName(leg)!.quaternion.angleTo(
      second.skeleton.getBoneByName(leg)!.quaternion)).toBeGreaterThan(.001);
  });

  it('keeps both soles on the ground at rest', async () => {
    const person = makePlayerPerson();
    await installPlayerGlb(person);
    person.updateMatrixWorld(true);
    const model = person.getObjectByName('urban-man')!;
    const mesh = model.getObjectsByProperty('isSkinnedMesh', true)[0] as SkinnedMesh;
    const indices = mesh.geometry.getAttribute('skinIndex');
    const point = new Vector3();
    for (const side of ['Left','Right']) {
      const foot = mesh.skeleton.getBoneByName('mixamorig'+side+'Foot')!;
      const id = mesh.skeleton.bones.indexOf(foot);
      let lowest = Infinity;
      for (let i = 0; i < indices.count; i++) {
        if (indices.getX(i) !== id) continue;
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
        lowest = Math.min(lowest, point.y);
      }
      expect(lowest).withContext(side).toBeCloseTo(0, 3);
    }
  });

  it('animates eyelids per actor without lifting the feet during a breath', async () => {
    const player=makePlayerPerson(), other=makePlayerPerson();
    await Promise.all([installPlayerGlb(player),installPlayerGlb(other)]);
    const mesh=(root: typeof player)=>root.getObjectsByProperty('isSkinnedMesh',true)[0] as SkinnedMesh;
    const face=mesh(player);
    const eye=face.morphTargetDictionary!['blink'];
    player.userData.updateModel!(2.52,0,.005);
    player.updateMatrixWorld(true);
    expect(face.morphTargetInfluences![eye]).toBeGreaterThan(.95);
    expect(mesh(other).morphTargetInfluences![eye]).toBe(0);
    expect(new Box3().setFromObject(face,true).min.y).toBeCloseTo(0,3);
    player.userData.updateModel!(.18,0,0);
    expect(face.morphTargetInfluences![eye]).toBe(0);
  });

  it('shares a compact officer mesh and swings forward at contact', async () => {
    const team=patrol.map(()=>makePlayerPerson());
    await Promise.all(team.map((person,i)=>installPlayerGlb(person,'police-officer',i)));
    const [first,second]=team.map(p=>p.getObjectsByProperty('isSkinnedMesh',true)[0] as SkinnedMesh);
    expect(first.geometry).toBe(second.geometry);
    expect(first.material).not.toBe(second.material);
    expect(first.geometry.index!.count/3).toBeLessThanOrEqual(1500);
    for(const [i,person] of team.entries()) {
      person.updateMatrixWorld(true);
      const actor=person.getObjectsByProperty('isSkinnedMesh',true)[0] as SkinnedMesh;
      const bounds=new Box3().setFromObject(actor,true);
      expect(actor.geometry).toBe(first.geometry);
      expect(bounds.min.y).toBeCloseTo(0,3);
      expect(Math.abs(bounds.max.y-patrol[i].height)).withContext(patrol[i].name).toBeLessThan(.002);
      person.userData.updateModel!(.18,5,0);
      person.userData.updateModel!(.016,0,0,.4);
      const hand=person.getObjectByName('mixamorigRightHand')!;
      expect(hand.getWorldPosition(new Vector3()).z).toBeGreaterThan(.4);
      for(const profile of patrol.slice(1)) {
        const shape=actor.morphTargetDictionary![profile.name];
        expect(actor.morphTargetInfluences![shape]).toBe(Number(patrol[i]===profile));
      }
    }
    team[0].userData.updateModel!(.016,0,0,.4);
    const hand=team[0].getObjectByName('mixamorigRightHand')!;
    expect(hand.getWorldPosition(new Vector3()).z).toBeGreaterThan(.4);
    team[0].userData.updateModel!(.016,0,0);
    expect(hand.getWorldPosition(new Vector3()).z).toBeLessThan(.2);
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
