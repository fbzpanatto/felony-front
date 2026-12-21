import { BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, Object3D, Vector3 } from 'three';
import type { KitCar } from '../../../../models/body-kit';
import { adaptPlayerGlass } from '../../../../models/player-glass';
import { profiles } from './profiles';

type Cut = { back: number; height: number };
type Seats = readonly [front: Cut, rear: Cut];
const cache = new WeakMap<BufferGeometry, Map<KitCar, BufferGeometry>>();

export function bumperSeats(type: KitCar): Seats | undefined {
  if (type === 'kaido' || type === 'fuoco' || type === 'countach' || type === 'charger69') return;
  if (type === 'gol') return [{back:1723,height:535},{back:1585,height:535}];
  const {front,rear} = profiles[type];
  return [
    {back:front[0]+front[1]+49, height:type === 'hatch' ? 388 : front[3]},
    {back:rear[0]+rear[1]+38, height:rear[3]},
  ];
}

// Split crossing triangles at the panel seams. Keep the factory UVs and normals on the retained side.
function cutGeometry(source: BufferGeometry, local: Matrix4, seats: Seats): BufferGeometry {
  const indices = source.getIndex();
  if (!indices) return source;
  const pos = source.getAttribute('position');
  const y: number[] = [], z: number[] = [];
  const point = new Vector3();
  for (let i=0;i<pos.count;i++) {
    point.fromBufferAttribute(pos,i).applyMatrix4(local);
    y.push(point.y*1000);
    z.push(point.z*1000);
  }
  const extra: [number,number,number][] = [];
  const result: number[] = [];
  const split = (polygon: number[], axis: number[], plane: number, sign: number) => {
    const inside: number[] = [], outside: number[] = [];
    let a = polygon[polygon.length-1];
    for (const b of polygon) {
      const da = sign*(axis[a]-plane), db = sign*(axis[b]-plane);
      if (da*db < 0) {
        const t = da/(da-db);
        const i = y.length;
        y.push(y[a]+(y[b]-y[a])*t);
        z.push(z[a]+(z[b]-z[a])*t);
        extra.push([a,b,t]);
        inside.push(i);
        outside.push(i);
      }
      if (db <= 0) inside.push(b);
      if (db >= 0) outside.push(b);
      a = b;
    }
    return [inside,outside];
  };
  const emit = (poly: number[]) => {
    for (let j=2;j<poly.length;j++) result.push(poly[0],poly[j-1],poly[j]);
  };
  let changed = false;
  const [front,rear] = seats;
  for (let i=0;i<indices.count;i+=3) {
    const a=indices.getX(i), b=indices.getX(i+1), c=indices.getX(i+2);
    const low = Math.min(y[a],y[b],y[c]);
    const nose = Math.max(z[a],z[b],z[c]) > front.back && low < front.height;
    const tail = Math.min(z[a],z[b],z[c]) < -rear.back && low < rear.height;
    if (!nose && !tail) {
      result.push(a,b,c);
      continue;
    }
    changed = true;
    let poly = [a,b,c];
    for (const s of [1,-1]) {
      if (s === 1 ? !nose : !tail) continue;
      const {back,height} = s === 1 ? front : rear;
      const [center,end] = split(poly,z,s*back,s);
      if (end.length >= 3) emit(split(end,y,height,1)[1]);
      poly = center;
    }
    emit(poly);
  }
  if (!changed) return source;
  const target = new BufferGeometry();
  for (const [name,attr] of Object.entries(source.attributes)) {
    const n = attr.itemSize;
    const data = new Float32BufferAttribute(y.length*n,n);
    if ('isInterleavedBufferAttribute' in attr || attr.normalized) {
      for (let i=0;i<pos.count;i++) {
        for (let j=0;j<n;j++) data.setComponent(i,j,attr.getComponent(i,j));
      }
    } else data.array.set(attr.array);
    let i = pos.count;
    for (const [a,b,t] of extra) {
      for (let j=0;j<n;j++) {
        const start = data.getComponent(a,j);
        data.setComponent(i,j,start+(data.getComponent(b,j)-start)*t);
      }
      i++;
    }
    target.setAttribute(name,data);
  }
  target.setIndex(result);
  target.userData = {...source.userData};
  return target;
}

export class BumperSwap {
  private readonly stock = new Map<Mesh, BufferGeometry>();

  install(root: Object3D, type: KitCar): void {
    const seats = bumperSeats(type);
    if (!seats) return;
    const body = root.getObjectByName('body');
    if (!(body instanceof Mesh)) return;
    const replace = (mesh: Mesh) => {
      const original = mesh.geometry;
      let variants = cache.get(original);
      if (!variants) cache.set(original,variants = new Map());
      let cut = variants.get(type);
      if (!cut) {
        const local = new Matrix4();
        for (let part: Object3D | null=mesh;part && part!==root;part=part.parent) {
          if (part.matrixAutoUpdate) part.updateMatrix();
          local.premultiply(part.matrix);
        }
        cut = cutGeometry(original,local,seats);
        if (cut !== original) adaptPlayerGlass(original,cut,shell=>cutGeometry(shell,local,seats));
        variants.set(type,cut);
      }
      if (cut === original) return;
      this.stock.set(mesh,original);
      mesh.geometry = cut;
    };
    replace(body);
    for (const lamp of body.children) {
      if (lamp instanceof Mesh && lamp.name.startsWith('glb_lamp_')) replace(lamp);
    }
    const exhaust = root.getObjectByName('exhaust');
    if (exhaust instanceof Mesh) replace(exhaust);
  }

  restore(): void {
    for (const [mesh,geometry] of this.stock) mesh.geometry = geometry;
    this.stock.clear();
  }
}
