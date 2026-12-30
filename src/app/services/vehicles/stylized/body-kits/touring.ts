import { alloy, graphite, recess, red, type Point } from '../gol-kits/surface';
import { carbon, flap, flares, rail, sides, white } from './coachwork';
import { bumper } from './ends';
import { canards, ducktail, gills, sill } from './upper';
import type { Shell } from './shell';

export function sedan(p: Shell): void {
  const {street} = p;
  const h=p.level(162,121);
  flares(p,'rolled',h+32);
  sill(p,h,186,104,148,273,40,street?alloy:graphite);
  const nose=bumper(p,true,h,'sweep',p.level(29,48),p.level(17,31));
  nose.grille(h+54,374,589,513,street?2:4,0,42);
  nose.ports(732,108,h+74,street?49:112,-45);
  nose.ports(728,91,h+65,16,-2,0xcdedff);
  const rear=bumper(p,false,h+26,'bevel',p.level(21,39),31);
  rear.pipes([-727,727],h+106,55);
  if(!street) rear.diffuser(571,154,3);
}

export function taxi(p: Shell): void {
  const {street,a,b,trim} = p;
  const h=p.level(197,169);
  const navy=0x162a54;
  flares(p,'rolled',h+36);
  const nose=bumper(p,true,h,'square',p.level(21,42),36,navy);
  nose.grille(h+59,363,443,519,street?1:3,0,23);
  nose.ports(713,133,h+89,51,0,0xffb52e);
  const rear=bumper(p,false,h+27,'square',32,19,navy);
  rear.pipes(street?[-664]:[-655,655],h+95,54);
  rail(p.paint,white,[[-1023,b,h+23,119,237],[-756,1036,h+9,118,139],[739,1036,h+9,118,151],[1014,a,h+25,95,225]]);
  rail(trim,navy,[[-1023,b,h+3,34,200],[-756,1045,h,39,124],[739,1045,h,39,127],[1014,a,h+4,38,238]]);
  if(!street) {
    ducktail(p,788,53,144);
    for(const s of sides) for(let i=-12;i<12;i++) {
      const z=i*60,y=h+37+(i%2===0?0:42);
      trim.across(navy,s*1012,s*1039,[[y,z],[y+42,z],[y+42,z+60],[y,z+60]]);
    }
  }
}

export function bavarian(p: Shell): void {
  const {street,a,b,trim} = p;
  const h=p.level(155,129);
  flares(p,'touring',h+30);
  rail(p.paint,white,[[-1003,b,h+14,189,249],[-736,b-73,h+12,106,217],[361,1003,h+9,103,186],[991,a,h+23,126,225]]);
  rail(trim,carbon,[[-997,b+7,h,29,205],[-680,b-51,h,29,245],[358,1032,h,26,217],[987,a+21,h,33,312]]);
  const nose=bumper(p,true,h,'bevel',p.level(27,51),p.level(25,48));
  nose.grille(h+54,371,457,476,street?1:3,23,49);
  nose.ports(685,134,h+67,street?129:173,43);
  const rear=bumper(p,false,h+26,'sweep',32,46);
  rear.diffuser(697,p.level(136,176),4);
  rear.pipes([-427,-312,312,427],h+112,52);
  if(!street) gills(p,672,a-19,h+66,2,-41,112);
}

function singleFrame(p: Shell, low: number, lower: number, bars: number, reach: number): void {
  const [,,base,top,center,inner,outer] = p.profile.front;
  const line = Array.from({length:25}, (_,i)=>i/12-1);
  const face = (x: number,y: number,d: number): Point => {
    const t = Math.abs(x)/base;
    const z = t<.4 ? center+(inner-center)*t/.4 : inner+(outer-inner)*(t-.4)/.25;
    return [x,y,z+reach+d];
  };
  p.trim.loft(recess,line.map(u=>{
    const edge = u**8;
    const x = u*531;
    const z = 2164-83*u*u;
    return [
      face(u*lower,low+20*edge,-17),face(u*lower,low+20*edge,14),
      face(u*536,top-43,15),face(x,top+3,-reach+7),
      [x,top+3,z-22],[x,top-38,z-38],
    ];
  }));
  for(let i=1;i<=bars;i++){
    const t=i/(bars+1),y=low+t*(top-46-low);
    p.trim.loft(graphite,line.map(u=>{
      const x=u*(lower+(536-lower)*t-14);
      return [face(x,y-6,10),face(x,y,29),face(x,y+5,29),face(x,y+6,10)];
    }));
  }
}

export function ttrs(p: Shell): void {
  const {street,trim} = p;
  const h=p.level(151,116);
  flares(p,'round',h+26);
  sill(p,h,143,77,101,461,29,street?alloy:carbon);
  const reach=p.level(22,44);
  const nose=bumper(p,true,h,'sweep',reach,p.level(24,46));
  singleFrame(p,h+47,436,street?2:4,reach);
  nose.ports(697,122,h+56,147,39);
  nose.ports(697,113,h+105,16,6,alloy);
  const rear=bumper(p,false,h+17,'sweep',p.level(27,41),27);
  rear.diffuser(515,149,4);
  for(const s of sides) {
    for (const [color,w,z] of [[alloy,124,-2295],[recess,109,-2301]]) {
      trim.loft(color,[z+200,z].map(u=>Array.from({length:20},(_,i)=>[
        s*705+w*Math.cos(i*Math.PI/10),h+117+w*.5*Math.sin(i*Math.PI/10),u,
      ])));
    }
    p.exhaust.tips.push([s*.705,(h+117)/1000,-2.303,.075]);
  }
  if (!street) rear.wrap(trim,carbon,[[h+35,-50],[h+41,21],[h+58,24],[h+62,-31]]);
}

export function cup(p: Shell): void {
  const {street,trim,a,b} = p;
  const h=p.level(142,116);
  flares(p,'touring',h+24);
  rail(trim,carbon,[[-1004,b+21,h,124,296],[-708,b+1,h,69,292],[749,a,h,53,268],[946,a+18,h,163,234]]);
  const reach=p.level(25,51);
  const nose=bumper(p,true,h,'cradle',reach,p.level(34,66));
  singleFrame(p,h+81,461,street?1:2,reach);
  nose.ports(790,149,h+49,214,42);
  const rear=bumper(p,false,h+17,'cradle',66,47);
  rear.diffuser(908,p.level(156,204),p.level(3,5));
  rear.pipes([-781,781],h+128,72);
  canards(p,h+79,p.level(1,2),p.level(14,24));
  if(!street) for(const s of sides) {
    for(let i=0;i<3;i++) flap(p,s*982,849-6*Math.abs(1-i),1179+i*85,137,34,-26);
    trim.across(red,s*503,s*522,[[h+19,2462],[h+21,2476],[393,2296],[389,2264]]);
  }
}
