import * as T from 'three';
import { hash3, mulberry32 } from '../../../models/utils';
import { RAIL_OFFSET, type RealRoad } from './real-road';
import { onChunkView } from '../../graphics/chunk-view-cull';
import type { ForestAssets } from '../campos-town/forest-assets';
import { forestFrame } from '../campos-town/forest-frame';

type Floor = (x: number, z: number) => number;
type Plant = { base: T.Vector3; height: number; model: 4 | 6; yaw: number; tone: T.Color; distance: number };
const range = 85;
const sphere = new T.Sphere();
const eye = new T.Vector3();

export class Understory {
  readonly patches = new Map<number, { bounds: T.Box3; plants: Plant[] }>();

  constructor(private readonly floor: Floor) {}

  add(x: number, z: number, height: number, model: 4 | 6) {
    const y = this.floor(x,z);
    const dx = this.floor(x+.5,z)-this.floor(x-.5,z);
    const dz = this.floor(x,z+.5)-this.floor(x,z-.5);
    if (!Number.isFinite(y+dx+dz) || dx*dx+dz*dz > .87) return;
    const key = Math.floor(x/24)*65536+Math.floor(z/24);
    let patch = this.patches.get(key);
    if (!patch) {
      patch = { bounds: new T.Box3(), plants: [] };
      this.patches.set(key,patch);
    }
    const yaw = hash3(x*50,z*50,73)*Math.PI*2;
    const warm = hash3(x*3,z*3,17);
    const tone = model === 4 ? new T.Color(.78+.38*warm,.39+.2*warm,.71)
      : new T.Color(.49+.4*warm,.61+.16*warm,.94);
    // Both GLBs have empty space below the roots in their normalized bounds.
    const base = new T.Vector3(x,y-height*.22,z);
    patch.bounds.expandByPoint(base);
    patch.plants.push({base,height,model,yaw,tone,distance:0});
  }

  attach(root: T.Group, assets: ForestAssets) {
    if (!this.patches.size || !assets.levels || !assets.groundCover) return;
    for (const patch of this.patches.values()) patch.bounds.expandByScalar(2);
    onChunkView(root,(camera,frustum,offset,focus,_frame,scene) => {
      const live = forestFrame(scene,assets);
      if (!live) return;
      if (focus) eye.copy(focus);
      else eye.subVectors(camera.position,offset);
      live.sector(offset);
      for (const { bounds,plants } of this.patches.values()) {
        if (bounds.distanceToPoint(eye) > range) continue;
        for (const plant of plants) {
          const distance = eye.distanceTo(plant.base);
          if (distance >= range) continue;
          sphere.center.copy(plant.base).add(offset);
          sphere.radius = plant.height;
          if (!frustum.intersectsSphere(sphere)) continue;
          plant.distance = distance;
          live.low(plant,1-T.MathUtils.smoothstep(distance,62,range));
        }
      }
    });
  }
}

export function bankCover(road: RealRoad, spans: readonly number[], floor: Floor,
  allowed?: (x: number,z: number) => boolean) {
  const cover = new Understory(floor);
  for (const i of spans) {
    const a = road.sections[i], b = road.sections[i+1];
    if (a.layout.structure !== 'road' || b.layout.structure !== 'road') continue;
    for (let m = Math.ceil(a.meters/4)*4; m < b.meters; m+=4) {
      for (const side of [-1,1]) {
        const rand = mulberry32(hash3(m,side,184)*4294967296);
        if (rand() < .35) continue;
        const reach = RAIL_OFFSET+1.5+rand()**2*5;
        const scale = .55+rand()*.52;
        for (let j=0; j<7; j++) {
          const along = m-a.meters+(rand()-.5)*5;
          const across = side*(a.radius+reach+(rand()-.5)*2.3);
          const x = a.p.x+a.tz*across+a.tx*along, z = a.p.z-a.tx*across+a.tz*along;
          const size = scale*(.48+rand()*.82);
          if (allowed && !allowed(x,z)) continue;
          const near = road.sample(x,z);
          const gap = near.offset-near.radius;
          if (gap < RAIL_OFFSET+.86 || gap > 10 || near.structure !== 'road' || near.cut > .55) continue;
          cover.add(x,z,size*1.32,6);
        }
      }
    }
  }
  return cover;
}
