import { fenceFinish } from './fence-finish';
import { Understory } from '../real-road/understory';
import { hash3, mulberry32 } from '../../../models/utils';
import type { TownPack } from './town-pack';
import { roadView } from '../real-road/road-view';
import * as T from 'three';
import { buildings, type Lot } from './town-lots';
import type { TownBarriers } from './town-walls';

const block = new T.BoxGeometry();
const matrix = new T.Matrix4();
const color = new T.Color();

export function frontages(group: T.Group, lots: readonly Lot[], floor: (x: number, z: number) => number, walls: TownBarriers, pack: Pick<TownPack,'clearance'>) {
  const homes = lots.filter(lot => !lot.interior && ['wood', 'stone'].includes(buildings[lot.type].frontage));
  if (!homes.length) return;
  const mesh = new T.InstancedMesh(block, fenceFinish, homes.length * 20);
  mesh.name = 'Campos · Frontages';
  mesh.receiveShadow = true;
  mesh.count = 0;
  const garden = new Understory(floor);
  for (const { x,z,fx,fz,type,size } of homes) {
    const wood = buildings[type].frontage === 'wood';
    const stone = wood ? 0x9c8973 : 0x978f83;
    const timber = type === 'chale-alpino' ? 0x70462e : 0x85634c;
    const front = type === 'pousada-enxaimel' ? 11 : 10;
    const point = (u: number) => {
      const a = x + fx*front + fz*u, b = z + fz*front - fx*u;
      return new T.Vector3(a,floor(a,b),b);
    };
    function part(a: T.Vector3, b: T.Vector3, height: number, depth: number, lift: number, tint: number) {
      matrix.set(b.x-a.x, 0, fx*depth, (a.x+b.x)/2,
        b.y-a.y, height, 0, (a.y+b.y)/2 + lift,
        b.z-a.z, 0, fz*depth, (a.z+b.z)/2, 0,0,0,1);
      mesh.setMatrixAt(mesh.count,matrix);
      mesh.setColorAt(mesh.count++,color.setHex(tint));
    }
    for (const side of [-1,1]) {
      const rand = mulberry32(hash3(x,z,side)*4294967296);
      if (rand() > .22) {
        const garage = side < 0 && (type === 'casa-serrana' || type === 'casa-araucaria');
        const center = garage ? 7.5 : 4.5+rand()*2.6;
        for (let i=0; i<6; i++) {
          const u = side*(center+(rand()-.5)*(garage ? 1 : 2.6));
          const d = front-.9-rand()*.85;
          const a = x+fx*d+fz*u, b = z+fz*d-fx*u;
          if (d < buildings[type].front*size+.85 || pack.clearance(a,b,3) < 3) continue;
          const width = .84+.78*rand();
          garden.add(a,b,width,4);
        }
      }
      const start = side < 0 ? -8.6 : 2.6;
      const points = [point(start),point(start+3),point(start+6)];
      for (let i = 0; i < 2; i++) {
        const a = points[i], b = points[i+1];
        if (Math.abs(a.y-b.y) > 1.05) continue;
        const height = wood ? .83 : .74;
        walls.add(a.x,a.z,b.x,b.z,true,a.y+height,b.y+height);
        part(a,b,wood ? .64 : 1.05,.28,wood ? -.08 : .125,stone);
        if (wood) {
          part(a,b,.13,.11,.44,timber);
          part(a,b,.14,.11,.76,timber);
        } else part(a,b,.09,.34,.695,0xc7b9a2);
      }
      for (let i = 0; i < 3; i++) {
        const p = points[i];
        if (!points.some((q,j) => Math.abs(i-j) === 1 && Math.abs(p.y-q.y) <= 1.05)) continue;
        const a = p.clone().addScaledVector(new T.Vector3(fz,0,-fx),-.17);
        const b = p.clone().addScaledVector(new T.Vector3(fz,0,-fx),.17);
        part(a,b,1.18,.37,.36,stone);
      }
    }
  }
  if (mesh.count) {
    roadView(group, mesh, true);
    group.add(mesh);
  }
  return garden;
}
