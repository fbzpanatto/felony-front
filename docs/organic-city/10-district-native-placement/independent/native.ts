import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { Box } from './geometry';

export interface Point3 {x:number; y:number; z:number}
export interface Bounds3 extends Box {minY:number; maxY:number}
interface Attribute { count: number; getX(index:number):number; getY(index:number):number; getZ(index:number):number }
interface ReplayPart {
  key: string;
  geo: { getAttribute(name:string): Attribute | undefined; getIndex(): Attribute | null };
  matrix: { elements: readonly number[] };
}

function world(x:number,y:number,z:number,matrix:readonly number[]):Point3 {
  return {
    x:matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12],
    y:matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13],
    z:matrix[2]*x+matrix[6]*y+matrix[10]*z+matrix[14],
  };
}

export function boundsOf(parts:readonly ReplayPart[]) {
  const result: Bounds3 = {minX:Infinity,minY:Infinity,minZ:Infinity,maxX:-Infinity,maxY:-Infinity,maxZ:-Infinity};
  let vertices = 0;
  for (const {geo,matrix} of parts) {
    const position = geo.getAttribute('position');
    assert(position?.count);
    for (let i=0;i<position.count;i++) {
      const {x,y,z} = world(position.getX(i),position.getY(i),position.getZ(i),matrix.elements);
      assert(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
      result.minX = Math.min(result.minX,x); result.maxX = Math.max(result.maxX,x);
      result.minY = Math.min(result.minY,y); result.maxY = Math.max(result.maxY,y);
      result.minZ = Math.min(result.minZ,z); result.maxZ = Math.max(result.maxZ,z);
      vertices++;
    }
  }
  assert(vertices>0);
  return {bounds:result,vertices};
}

export function signature(parts:readonly ReplayPart[]) {
  const hash=createHash('sha256');
  for(const {key,geo,matrix} of parts) {
    hash.update(JSON.stringify([key,matrix.elements]));
    for(const channel of ['position','normal','uv','color']) {
      const attribute=geo.getAttribute(channel);
      if(!attribute) continue;
      hash.update(channel+attribute.count);
      for(let i=0;i<attribute.count;i++) {
        hash.update(JSON.stringify(channel==='uv' ? [attribute.getX(i),attribute.getY(i)] : [attribute.getX(i),attribute.getY(i),attribute.getZ(i)]));
      }
    }
    const index=geo.getIndex();
    if(index) for(let i=0;i<index.count;i++) hash.update(index.getX(i)+',');
  }
  return hash.digest('hex');
}
