import { alloy, graphite, recess, type Surface, type Point } from '../gol-kits/surface';
import { archWidth } from './profiles';
import type { Shell } from './shell';

export const white = 0xffffff;
export const carbon = 0x191d24;
export const steel = 0x707982;
export const sides = [-1,1] as const;
type Station = [x: number, y: number, z: number, depth: number, thickness: number];

export function blade(batch: Surface, color: number, stations: Station[], dir=1): void {
  for (const s of sides) batch.loft(color,stations.map(([x,y,z,d,h])=>[
    [s*x,y+3,z-dir*d],[s*x,y,z-dir*6],[s*x,y+6,z],[s*x,y+h,z-dir*7],[s*x,y+h+1,z-dir*d],
  ]));
}

type Rib = [z: number, x: number, y: number, height: number, inset: number];

export function rail(batch: Surface, color: number, ribs: Rib[]): void {
  for (const s of sides) batch.loft(color,ribs.map(([z,x,y,h,d])=>[
    [s*(x-d),y+h,z],[s*(x-14),y+h,z],[s*x,y+h*.70,z],[s*(x-3),y+7,z],[s*(x-d),y,z],
  ]));
}

export function exhaust(p: Shell, x: number, y: number, z: number, r: number, metal=alloy): void {
  p.trim.disc(graphite,[x,y,z+211],r+4,-192);
  p.trim.disc(metal,[x,y,z+19],r,-23);
  p.trim.disc(recess,[x,y,z-4],r-8,-3);
  p.exhaust.tips.push([x/1000,y/1000,(z-7)/1000,r/1000]);
}

export function scoop(p: Shell, x: number, y: number, z: number, width: number, h: number, length: number, dark=false): void {
  (dark ? p.trim : p.paint).loft(dark ? carbon : white,[[0,.92,.04],[.32,1,.7],[.86,.9,1],[1,.88,.96]].map(([t,w,r])=>
    [[-1.2,-74],[-1,h*r*.8],[-.86,h*r],[.86,h*r],[1,h*r*.8],[1.2,-74]]
      .map(([a,v])=>[x+a*w*width,y+v,z-(1-t)*length])));
  p.trim.across(recess,x-width*.72,x+width*.72,[[y-6,z-10],[y+h*.78,z-10],[y+h*.76,z+4],[y,z+4]]);
}

export function flap(p: Shell, x: number, y: number, z: number, w: number, fall: number, drop: number): void {
  p.trim.loft(carbon,[-1,-.8,.8,1].map(u=>[
    [x+w*u,y-28,z-34],[x+w*u,y+fall,z-35],[x+w*u,y+fall+drop,z+19],[x+w*u,y-39,z+23],
  ]));
}

export function fins(p: Shell, xs: number[], floor: number, z: number, h: number): void {
  for (const x of xs) for (const s of sides) {
    p.trim.across(carbon,s*x-7,s*x+7,[[floor+14,z+365],[floor,z],[floor+h,z+64],[floor+h+10,z+301]]);
  }
}

type Shoulder = 'cut' | 'rolled' | 'round' | 'touring' | 'box';

export function flares(p: Shell, shape: Shoulder, height: number, frontHeight=height, span=p.level(33,54)): void {
  const { profile } = p;
  for (const front of [true,false]) {
    const [hub,r,base] = front ? profile.front : profile.rear;
    const color = front ? p.livery?.frontArch : p.livery?.rearArch;
    const endY = front ? frontHeight : height;
    const w = archWidth(profile,p.kit,front);
    const at = (a: number,u: number,depth: number): Point => {
      const ang = Math.min(Math.PI,Math.max(0,a));
      const c = Math.cos(ang), t = Math.sin(ang);
      const round = shape==='round' || shape==='rolled';
      const s = round ? 0 : shape==='touring' ? .09 : .18;
      const x = w-depth;
      const dz = c*(r+(front ? 49 : 38)+u*span)*(1+s*t*t);
      const y = ang===a ? r+t*(r+34+u*span*(round ? .74 : .83))*(1+s*c*c) : endY;
      return [x,y,(front ? hub : -hub)+dz];
    };
    const corners = shape==='cut' ? [0,.42,.99,1.32,1.82,2.16,2.78,Math.PI]
      : shape==='box' ? [0,.43,.83,1.12,1.57,2.02,2.31,2.72,Math.PI]
      : Array.from({length:29},(_,i)=>Math.PI*i/28);
    const path = [-1,...corners,4];
    const profileX = shape==='rolled' ? [[0,18],[.11,3],[.22,0],[.47,9],[.75,31],[1,w-base+22]]
      : shape==='cut' ? [[0,14],[.1,0],[.67,0],[1,w-base+25]]
      : [[0,9],[.13,0],[.37,3],[.62,18],[1,w-base+33]];
    for (const s of sides) {
      const point = (a:number,u:number,d:number):Point => {
        const [x,y,z] = at(a,u,d);
        return [s*x,y,z];
      };
      p.paint.loft(color ?? white,path.map(a=>[point(a,0,w-base+108),...profileX.map(([u,d])=>point(a,u,d)),point(a,1,w-base+140)]));
      if (shape==='cut') p.trim.loft(carbon,path.map(a=>[
        point(a,-.045,w-base+45),point(a,-.045,10),point(a,.015,6),point(a,.015,w-base+45),
      ]));
    }
  }
}
