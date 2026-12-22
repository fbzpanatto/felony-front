import * as T from 'three';
import { hash3, mulberry32 } from '../../../models/utils';
import { mountainOrigin } from '../../challenges/mountain/campos-data';
import type { ForestPlanting } from '../campos-town/forest-planting';
import type { RealRoad } from './real-road';
import type { RoadRect } from './road-landscape';
import { mappedStone, woodland } from './fafe-land';

export { fafeMeadow, roadside, woodland } from './fafe-land';

const block = new T.BoxGeometry();
const granite = new T.MeshStandardMaterial({ roughness: 1 });

export function fafeLandscape(group: T.Group, road: RealRoad & { stage?: { jump: number } }, rect: RoadRect,
  floor: (x: number, z: number) => number, plants?: ForestPlanting) {
  const { ix, iz, sizeX, sizeZ } = rect;
  const random = mulberry32(hash3(ix, iz, 226) * 4294967296);
  const inside = (x: number, z: number) => Math.floor(x / sizeX) === ix && Math.floor(z / sizeZ) === iz;
  const data = mappedStone();
  for (const [east, south] of data.stone) {
    const x = mountainOrigin.x + east, z = mountainOrigin.z + south;
    if (!inside(x,z) || road.sample(x,z).offset < 10) continue;
    plants?.granite(x,floor(x,z),z,2.3 + random()*2.5,random()*Math.PI*2);
  }
  const matrices: number[] = [], colors: number[] = [];
  const transform = new T.Object3D(), color = new T.Color();
  for (const wall of data.walls) {
    for (let i = 1; i < wall.length; i++) {
      const [east, south] = wall[i-1], dx = wall[i][0] - east, dz = wall[i][1] - south;
      const distance = Math.hypot(dx,dz), n = Math.ceil(distance / 1.1);
      transform.rotation.y = Math.atan2(-dz,dx);
      for (let k=0; k<n; k++) {
        const u = (k+.5)/n;
        const x = mountainOrigin.x + east + u*dx, z = mountainOrigin.z + south + u*dz;
        if (!inside(x,z) || road.sample(x,z).offset < 7.7) continue;
        const y = floor(x,z);
        for (let row=0; row<3; row++) {
          transform.position.set(x,y+row*.32,z);
          transform.scale.set(distance/n*1.02,row ? .32+random()*.05 : .64,.49+random()*.2);
          transform.updateMatrix();
          transform.matrix.toArray(matrices,matrices.length);
          color.setHex(random() < .5 ? 0x928579 : 0xb6aa98).toArray(colors,colors.length);
        }
      }
    }
  }
  if (matrices.length) {
    const mesh = new T.InstancedMesh(block, granite, matrices.length / 16);
    mesh.name = 'Fafe · Muros de granito';
    mesh.instanceMatrix.array.set(matrices);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(colors),3);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (!plants) return;
  for (let i=0; i<24; i++) for (let j=0; j<24; j++) {
    const x = (ix + (i+random())/24)*sizeX, z = (iz + (j+random())/24)*sizeZ;
    if (woodland(x,z)) continue;
    const near = road.sample(x,z);
    const spectators = road.stage && Math.abs(near.along - road.stage.jump) < 65;
    if (near.offset < (spectators ? 15 : 9)) continue;
    const patch = .42 + .24*Math.sin(x/13 + z/17) + .25*Math.sin(z/7 - x/16);
    if (random() > patch) continue;
    const size = .39 + random()*.47, yaw = random()*Math.PI*2;
    if (random() < .17) plants.granite(x,floor(x,z),z,1.4+random()*1.7,yaw);
    else plants.low(x,floor(x,z),z,size,yaw);
  }
}
