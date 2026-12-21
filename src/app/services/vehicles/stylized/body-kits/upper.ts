import { graphite, recess, type Point } from '../gol-kits/surface';
import { blade, carbon, flap, rail, sides, white } from './coachwork';
import type { Shell } from './shell';

export function ducktail(p: Shell,half: number,rise: number,reach: number,black=false,curve=35): void {
  const [z,y] = p.profile.spoiler!;
  (black ? p.trim : p.paint).loft(black ? carbon : white,[-1,-.7,0,.7,1].map(u=>{
    const base = y-curve*u*u;
    return [[-105,82],[0,49],[rise,-reach],[rise-21,-reach-14],[-89,-85]]
      .map(([h,v])=>[half*u,base+h,-z+v+63*u*u]);
  }));
}

export function extractors(p: Shell, center: number, half: number, count: number, dark: boolean): void {
  const [start,...h] = p.profile.hood;
  for(const s of sides) {
    (dark?p.trim:p.paint).loft(dark?carbon:white,h.map((y,i)=>
      [[-half-31,-97],[-half,26],[half,24],[half+33,-123]].map(([dx,dy]):Point=>
        [s*(center+dx),y+dy,start+i*150])));
    for(let i=1;i<=count;i++) {
      const t=4*i/(count+1), a=Math.floor(t);
      const y=h[a]+(t-a)*(h[a+1]-h[a])+27;
      const z=start+t*150;
      p.trim.across(recess,s*(center-half),s*(center+half),[[y-27,z-45],[y+9,z-43],[y-1,z+49],[y-38,z+49]]);
      flap(p,s*center,y,z,half+4,29,-26);
    }
  }
}

export function canards(p: Shell, y: number, amount: number, span: number,color=graphite): void {
  const [hub,r,base,,,,outer,edge] = p.profile.front;
  for(let i=0;i<amount;i++) {
    const h=y+i*73;
    blade(p.trim,color,[[base*.70,h,outer+110,175,14],[base*.92,h+52,edge+102,222,15],
      [p.a+span-i*15,h+120,Math.max(edge-152,hub+r+165),107,18]]);
  }
}

export function gills(p: Shell, z: number, x: number, y: number, n: number, slope: number, height: number): void {
  for(let i=0;i<n;i++) for(const s of sides) {
    const u=z+i*75;
    p.trim.across(carbon,s*(x-118),s*(x+i*6),[[y,u],[y+height,u+slope],[y+height,u+slope+39],[y,u+38]]);
  }
}

export function sill(p: Shell,h: number,rear: number,mid: number,front: number,peak: number,inset: number,trim=carbon): void {
  const {a,b,rearZ:r,frontZ:f,profile} = p;
  const waist = profile.sill[2]+inset;
  rail(p.paint,p.livery?.sill ?? white,[[r-6,b,h+14,rear,256],[r+peak,b-25,h+12,mid+14,264],
    [80,waist,h+17,mid,165],[f-174,a-44,h+16,mid+20,223],[f+5,a,h+14,front,216]]);
  rail(p.trim,trim,[[r,b+9,h,22,244],[r+peak,b-22,h,25,267],[80,waist+9,h,26,174],[f,a+5,h,27,242]]);
}
