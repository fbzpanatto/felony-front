import * as T from 'three';
import { hash2, mergeGeos, type MergeEntry } from '../../../models/utils';
import { buildPersonBodyGeometry } from '../../game/person-geometry';
import { PERSON_HIP, PERSON_THIGH, PERSON_UPPER_ARM, personJointGeometry } from '../../game/person-rig';
import { furniture, type Site } from './furniture-plan';
import { parkBatch } from './park-lod';
import type { TownPack } from './town-pack';

const finish = new T.MeshStandardMaterial({ vertexColors: true });
const colors = [0xfbb984,0x8dbbfc,0xf099a1,0xe3e2dd,0x8bdbad];
let customer: T.BufferGeometry;

function waitingPose() {
  const body = buildPersonBodyGeometry(undefined,undefined,undefined,0,'street');
  const parts: MergeEntry[] = [{ geo: body, matrix: new T.Matrix4() }];
  for (const side of [-1,1]) {
    const hip = side*.095, shoulder = side*.21;
    parts.push(
      { geo: personJointGeometry('thigh'), matrix: new T.Matrix4().makeTranslation(hip,PERSON_HIP,0), color: 0x263650 },
      { geo: personJointGeometry('shin'), matrix: new T.Matrix4().makeTranslation(hip,PERSON_HIP-PERSON_THIGH,0), color: 0x263650 },
      { geo: personJointGeometry('upperArm'), matrix: new T.Matrix4().makeTranslation(shoulder,1.04,0) },
      { geo: personJointGeometry('forearm'), matrix: new T.Matrix4().makeRotationX(side>0 ? -.65 : -.12).setPosition(shoulder,1.04-PERSON_UPPER_ARM,0), color: 0xeab087 },
    );
  }
  const pose = mergeGeos(parts);
  pose.getAttribute('color').array.set(body.getAttribute('color').array);
  pose.computeBoundingSphere();
  return pose;
}

export function customers(root: T.Group, pack: TownPack, sites: readonly Site[], floor: (x: number,z: number) => number) {
  const spots: T.Matrix4[] = [], shirts: number[] = [];
  for (const { item,x,z,yaw } of sites) {
    const bus = item === 'abrigo-de-onibus';
    if (!bus && item !== 'banca-de-revistas' && item !== 'barraca-de-frutas' && item !== 'carrinho-de-sorvete') continue;
    const roll = hash2(z,x);
    if (roll < .24) continue;
    const depth = furniture[item][2]+.56;
    const a = x+Math.sin(yaw)*depth, b = z+Math.cos(yaw)*depth;
    if (pack.clearance(a,b,5,true)<1.8 || Math.abs(floor(a,b)-floor(x,z))>.13) continue;
    const angle = yaw+(bus ? 0 : Math.PI)+roll-.6;
    spots.push(new T.Matrix4().makeRotationY(angle).setPosition(a,floor(a,b),b));
    shirts.push(colors[Math.floor(hash2(x,z)*colors.length)]);
  }
  if (!spots.length) return;
  customer ??= waitingPose();
  parkBatch(root,'Campos · Comércio e paradas',[customer],finish,spots,45,shirts);
}
