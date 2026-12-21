import { drain, pacer } from '../../city/street-pacer';
import * as T from 'three';
import { hash3, mulberry32 } from '../../../models/utils';
import { RAIL_OFFSET, type RealRoad } from './real-road';
import { onChunkView } from '../../graphics/chunk-view-cull';
import type { ForestAssets } from '../campos-town/forest-assets';
import { forestFrame } from '../campos-town/forest-frame';

type Floor = (x: number, z: number) => number;
type Plant = { base: T.Vector3; height: number; model: 4 | 6; yaw: number; tone: T.Color; distance: number; fern?: Plant };
const spacing = 4;
const profiles = {
  garden: { fade: 62, range: 85 },
  bank: { fade: 30, range: 44 }
};
const sphere = new T.Sphere();
const patchBox = new T.Box3();
const eye = new T.Vector3();

export class Understory {
  readonly patches = new Map<number, { bounds: T.Box3; plants: Plant[] }>();

  constructor(private readonly floor: Floor, private readonly habitat: keyof typeof profiles = 'garden') {}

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
    const plant: Plant = {base,height,model,yaw,tone,distance:0};
    if (this.habitat === 'bank' && model === 6) {
      const shelter = .5 + .29 * Math.sin(.084*x + .039*z) + .21 * Math.cos(.091*z - .053*x);
      if (shelter > .63 + .22 * warm && dx*dx + dz*dz < .44) {
        plant.fern = {base,height,model:4,yaw,tone:new T.Color(.72+.24*warm,.59,.79),distance:0};
      }
    }
    patch.plants.push(plant);
  }

  attach(root: T.Group, assets: ForestAssets, illustratedBank: boolean | 'anime-only' = false) {
    if (!this.patches.size || !assets.levels || !assets.groundCover) return;
    for (const patch of this.patches.values()) patch.bounds.expandByScalar(2);
    const { fade,range } = profiles[this.habitat];
    const bank = this.habitat === 'bank';
    onChunkView(root,(camera,frustum,offset,focus,_frame,scene,cull) => {
      if (illustratedBank === 'anime-only' && !cull.anime) return;
      const live = forestFrame(scene,assets);
      if (!live) return;
      if (focus) eye.copy(focus);
      else eye.subVectors(camera.position,offset);
      const view = camera.matrixWorldInverse.elements;
      const scale = camera.projectionMatrix.elements[5] * .5;
      const perspective = camera instanceof T.PerspectiveCamera;
      live.sector(offset, illustratedBank === 'anime-only');
      for (const { bounds,plants } of this.patches.values()) {
        if (bounds.distanceToPoint(eye) > range || !frustum.intersectsBox(patchBox.copy(bounds).translate(offset))) continue;
        for (const plant of plants) {
          const squared = eye.distanceToSquared(plant.base);
          if (squared >= range*range) continue;
          sphere.center.copy(plant.base).add(offset);
          sphere.radius = plant.height;
          if (!frustum.intersectsSphere(sphere)) continue;
          const distance = Math.sqrt(squared);
          let coverage = 1-T.MathUtils.smoothstep(distance,fade,range);
          if (bank) {
            const {x,y,z} = sphere.center;
            const depth = perspective ? -(view[2]*x+view[6]*y+view[10]*z+view[14]) : 1;
            // The grass occupies about two thirds of its atlas cell.
            const screenHeight = .66*plant.height*scale/Math.max(.1,depth);
            coverage *= T.MathUtils.smoothstep(screenHeight,.019,.031);
            if (coverage <= .01) continue;
          }
          const visible = cull.pixelArt && plant.fern ? plant.fern : plant;
          visible.distance = distance;
          live.low(visible,coverage,illustratedBank && cull.anime && visible.model === 6);
        }
      }
    });
  }
}

export function bankCover(...args: Parameters<typeof bankCoverSteps>) {
  return drain(bankCoverSteps(...args));
}

export function* bankCoverSteps(road: RealRoad, spans: readonly number[], floor: Floor,
  allowed?: (x: number,z: number) => boolean) {
  const pause = pacer();
  const cover = new Understory(floor,'bank');
  for (const i of spans) {
    if (pause()) yield;
    const a = road.sections[i], b = road.sections[i+1];
    if (a.layout.structure !== 'road' || b.layout.structure !== 'road') continue;
    for (let m = Math.ceil(a.meters/spacing)*spacing; m < b.meters; m+=spacing) {
      for (const side of [-1,1]) {
        const rand = mulberry32(hash3(m,side,184)*4294967296);
        if (rand() < .42) continue;
        const reach = RAIL_OFFSET+1.7+rand()**2*4;
        const scale = .85+rand()*.43;
        const length = 1.25+rand()*1.25;
        const drift = rand()-.5;
        const count = 7+Math.floor(rand()*4);
        for (let j=0; j<count; j++) {
          const u = rand()+rand()-1;
          const along = m-a.meters+u*length;
          const across = side*(a.radius+reach+drift*u+(rand()+rand()-1)*.95);
          const x = a.p.x+a.tz*across+a.tx*along, z = a.p.z-a.tx*across+a.tz*along;
          const size = scale*(.72+rand()*.5)*(1-.42*Math.abs(u));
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
