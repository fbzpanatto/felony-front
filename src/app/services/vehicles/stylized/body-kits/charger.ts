import type { Tip } from '../../car-rears';
import { alloy, recess, type Point } from '../gol-kits/surface';
import { archWidth } from './profiles';
import { blade, carbon, exhaust, flares, rail, sides, steel, white } from './coachwork';
import type { Shell } from './shell';

function sidePipes(p: Shell, x: number): void {
  p.exhaust = {tips:sides.map((s): Tip=>[s*(x+71)/1000,.227,-.729,.064]),aim:[.82,0,-.57]};
  for(const s of sides) {
    const contour = (u: number,y: number,z:number,bend: number,r:number):Point[] =>
      Array.from({length:16},(_,i)=>{
        const a=i*Math.PI/8;
        return [s*(u+r*Math.cos(a)*Math.cos(bend)),y+r*Math.sin(a),z-r*Math.cos(a)*Math.sin(bend)];
      });
    const tube = (u: number,z:number,d:number,r:number) => contour(u,227,z,d,r);
    p.trim.loft(steel,[tube(1030,1134,0,48),tube(x,911,0,62),tube(x,-602,0,62),
      tube(x+40,-684,.69,62),tube(x+56,-719,1.18,62)]);
    p.trim.loft(alloy,[tube(x+38,-706,1.18,64),tube(x+69,-728,1.18,64)]);
    p.trim.loft(recess,[tube(x+69,-728,1.18,53),tube(x+71,-729,1.18,53)]);
    for(const z of [-555,691]) p.trim.loft(carbon,[tube(x,z,0,68),tube(x,z+26,0,68)]);
  }
}

export function charger(p: Shell): void {
  const {street,paint,trim,profile,kit} = p;
  const a=archWidth(profile,kit,true), b=archWidth(profile,kit,false);
  const h=street ? 224 : 177;
  flares(p,'rolled',249,224);
  blade(paint,white,[[0,h+23,2425,230,366-h],[660,h+17,2405,238,368-h],
    [978,h+28,2370,256,357-h],[a-65,h+40,2222,196,292-h]]);
  blade(trim,carbon,[[0,h,2508,218,29],[658,h-12,2540,206,45],
    [1040,h-25,2531,248,69],[a-35,h+25,2190,133,39]]);
  if (!street) {
    trim.across(recess,-625,625,[[h+29,2417],[337,2417],[331,2441],[h+33,2441]]);
    for (const s of sides) for(const x of [74,292,510]) {
      trim.across(steel,s*x-5,s*x+5,[[h+33,2441],[325,2441],[323,2453],[h+33,2450]]);
    }
    sidePipes(p,1151);
  }
  rail(paint,white,[[-1000,b-36,249,121,235],[-789,1154,237,98,143],[865,1149,232,99,121],[1210,a-16,232,127,198]]);
  if(street) rail(trim,alloy,[[-992,1172,243,26,85],[1200,1172,238,26,85]]);
  blade(paint,white,[[0,h+32,-2418,293,330-h],[862,h+28,-2417,264,342-h],
    [b-84,h+64,-2210,230,309-h]],-1);
  if (street) for(const s of sides) exhaust(p,744*s,237,-2528,72);
  const rise = street ? 39 : 75;
  const w = b*(street ? .76 : .84);
  paint.loft(white,[-1,-.82,0,.82,1].map(u=>{
    const y = 952-25*u*u;
    return [[y-52,-2160],[y+7,-2200],[y+rise,-2470],[y+rise-18,-2512],[y-44,-2370]]
      .map(([v,z])=>[w*u,v,z+63*u*u]);
  }));
  if(!street) for (const s of sides) {
    trim.across(steel,s*799,s*814,[[965,-2190],[970,-2166],[950+rise,-2440],[951+rise,-2461]]);
  }
}
