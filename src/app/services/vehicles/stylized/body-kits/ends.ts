import { alloy, graphite, recess, type Point, type Surface } from '../gol-kits/surface';
import { carbon, exhaust, sides, white } from './coachwork';
import type { Shell } from './shell';

type Contour = 'square' | 'chin' | 'cradle' | 'sweep' | 'bevel';

export function bumper(p: Shell, front: boolean, floor: number, shape: Contour, extension: number, lip: number, trimColor=carbon) {
  const {profile,paint,trim} = p;
  const sign = front ? 1 : -1;
  const [hub,r,base,top,center,inner,outer,edge] = front ? profile.front : profile.rear;
  const width = front ? p.a : p.b;
  const back = hub+r+(front ? 49 : 38);
  const corner = edge+extension;
  const curve = front ? profile.frontCurve : undefined;
  const stations = curve
    ? [[0,center],[.2,curve.depths[0]],[.4,inner],[.525,curve.depths[1]],[.65,outer],[.74,curve.depths[2]],[.82,edge]]
    : [[0,center],[.4,inner],[.65,outer],[.82,edge]];
  const depth = (x: number): number => {
    const t = Math.abs(x)/base;
    let i = 0;
    while (i<stations.length-2 && t>stations[i+1][0]) i++;
    const [a,h] = stations[i], [b,k] = stations[i+1];
    return h+(k-h)*(t-a)/(b-a)+extension;
  };
  const face = (x: number,y: number,d: number): Point => [x,y,sign*(depth(x)+d)];
  const [turn,shoulderDepth,side] = curve?.returns ?? (shape==='square' ? [31,85,152] : [79,187,296]);
  const wrap = (batch: Surface,color: number,section: number[][],bottom=false,solid=false) => {
    const half = [
      ...stations.map(([u,z])=>[u*base,z+extension,0,1]),
      [base*.92,Math.max(back+92,corner-turn),.41,.79],
      [width-31,Math.max(back+60,corner-shoulderDepth),.87,.48],
      [width,Math.max(back+32,corner-side),1,0],
      [width,back,1,0],
    ];
    const path = [...half.slice(1).reverse().map(([x,z,nx,nz])=>[-x,z,-nx,nz]),...half];
    batch.loft(color,path.map(([x,z,nx,nz])=>section.map(([y,d],index):Point=>{
      const t = Math.min(1,Math.abs(x)/base);
      const rise = shape==='cradle' ? 43*(1-t*t) : shape==='sweep' ? 38*t*t : 0;
      const lift = bottom ? rise : rise*(top-y)/(top-floor);
      if (solid && (index===0 || index===section.length-1)) {
        return [x*.86,y+lift,sign*(back-8)];
      }
      const delta = d>0 ? d*(1-.88*Math.abs(nx)) : d;
      return [x+nx*delta,y+lift,sign*(z+nz*delta)];
    })));
  };
  const k = shape==='chin' ? 39 : shape==='bevel' ? -23 : 6;
  const shoulder = curve
    ? [[top+1,-extension-5],[top-25,-extension+1],[top-84,-extension*.37],[top-140,0]]
    : [[top+1,-extension-9],[top-5,-extension*.74],[top-30,-extension*.28],[top-59,0]];
  wrap(paint,front ? white : p.livery?.rear ?? white,[[top+1,0],...shoulder,
    [floor+75,-9],[floor+32,k],[floor+15,k-7],[floor+15,-134],[floor+25,0]],false,true);
  wrap(trim,trimColor,[[floor+19,0],[floor+29,lip-9],[floor+18,lip],[floor,lip-2],[floor+6,0]],true,true);

  function grille(low: number,high: number,lower: number,upper: number,bars=0,split=0,round=12): void {
    const n=16;
    for (const s of (split ? sides : [1])) {
      const cut = (i: number)=>round*(1-Math.sqrt(Math.max(0,1-Math.pow(i*2/n-1,6))));
      const spans=Array.from({length:n+1},(_,i)=>i);
      const x=(i:number,w:number)=>s*(split ? split+(w-split)*i/n : w*(2*i/n-1));
      trim.loft(recess,spans.map(i=>[
        face(x(i,lower),low+cut(i),-19),face(x(i,lower),low+cut(i),18),
        face(x(i,upper),high-cut(i),18),face(x(i,upper),high-cut(i),-19),
      ]));
      for(let i=1;i<=bars;i++) {
        const t=i/(bars+1), y=low+(high-low)*t,w=lower+(upper-lower)*t;
        trim.loft(graphite,spans.map(j=>{
          const u=x(j,w*.97);
          return [face(u,y-5,14),face(u,y,29),face(u,y+5,29),face(u,y+6,14)];
        }));
      }
    }
  }

  function ports(x: number,w: number,y: number,h: number,lean=0,color=recess): void {
    for(const s of sides) trim.loft(color,[-1,-.85,0,.85,1].map(u=>{
      const a=s*(x+w*u), b=a+s*lean, cut=Math.abs(u)===1 ? Math.min(13,h*.13) : 0;
      return [face(a,y+cut,-15),face(a,y+cut,21),face(b,y+h-cut,21),face(b,y+h-cut,-15)];
    }));
  }

  function lamps(x: number,y: number,r: number,color=0xffe5a0,offset=66): void {
    for (const s of sides) {
      trim.disc(graphite,face(s*x,y,-60),r+13,offset+60);
      trim.disc(alloy,face(s*x,y,offset),r,6);
      trim.disc(color,face(s*x,y,offset+6),r-9,4);
    }
  }

  function pipes(xs: number[],y: number,r: number,metal=alloy): void {
    for (const x of xs) exhaust(p,x,y,-depth(x)-Math.max(76,lip+13),r,metal);
  }

  function diffuser(w: number,height: number,count: number): void {
    grille(floor+21,floor+height,w,w*.76);
    for(let i=0;i<count;i++) {
      const x = w*.61*((2*i)/(count-1)-1), z = depth(x);
      trim.across(carbon,x-8,x+8,[[floor-7,-z+141],[floor+1,-z-lip-29],[floor+height-16,-z-26],[floor+height-3,-z+72]]);
    }
  }
  return {grille,ports,lamps,wrap,pipes,diffuser};
}
