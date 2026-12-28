import type * as T from 'three';
import { hash3, mulberry32 } from '../../../models/utils';
import { mountainOrigin } from '../../challenges/mountain/campos-data';
import type { ForestPlanting } from '../campos-town/forest-planting';
import type { RoadRect } from './road-landscape';
import { mappedStone, woodland } from './fafe-land';
import { fafeCopses, fafeRoadside, StoneBatch, wallCourse, type FafeRoad } from './fafe-roadside';

export { fafeMeadow, roadside, woodland } from './fafe-land';

export function fafeLandscape(group: T.Group, road: FafeRoad, rect: RoadRect,
  floor: (x: number, z: number) => number, plants: ForestPlanting | undefined, spans: readonly number[]) {
  const { ix, iz, sizeX, sizeZ } = rect;
  const random = mulberry32(hash3(ix, iz, 226) * 4294967296);
  const inside = (x: number, z: number) => Math.floor(x / sizeX) === ix && Math.floor(z / sizeZ) === iz;
  const data = mappedStone();
  for (const [east, south] of data.stone) {
    const x = mountainOrigin.x + east, z = mountainOrigin.z + south;
    if (!inside(x,z) || road.sample(x,z).offset < 10) continue;
    plants?.granite(x,floor(x,z),z,2.3 + random()*2.5,random()*Math.PI*2);
  }
  const walls = new StoneBatch('Fafe · Muros de granito');
  for (const wall of data.walls) {
    for (let i = 1; i < wall.length; i++) {
      const [east, south] = wall[i-1], dx = wall[i][0] - east, dz = wall[i][1] - south;
      const distance = Math.hypot(dx,dz), n = Math.ceil(distance / 1.1);
      for (let k=0; k<n; k++) {
        const u = (k+.5)/n;
        const x = mountainOrigin.x + east + u*dx, z = mountainOrigin.z + south + u*dz;
        if (!inside(x,z) || road.sample(x,z).offset < 7.7) continue;
        wallCourse(walls, x, floor(x,z), z, Math.atan2(-dz,dx), distance / n, random);
      }
    }
  }
  walls.attach(group);
  if (!plants) return;
  fafeRoadside(group, road, spans, floor, plants);
  fafeCopses(road, rect, floor, plants);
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
