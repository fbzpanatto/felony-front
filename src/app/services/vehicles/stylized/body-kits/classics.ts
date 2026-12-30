import { alloy, graphite, recess } from '../gol-kits/surface';
import { carbon, flares, rail, sides, steel, white } from './coachwork';
import { bumper } from './ends';
import { ducktail, sill } from './upper';
import { muscleSpoiler } from './muscle-spoiler';
import type { Shell } from './shell';

export function chevette(p: Shell): void {
  const {street,trim,a,b} = p;
  const h=p.level(208,164);
  flares(p,'rolled',h+45);
  const nose=bumper(p,true,h,'chin',22,p.level(24,42));
  nose.grille(h+76,390,p.level(331,440),p.level(366,458),street?1:2);
  nose.lamps(724,h+124,street?50:69,0xffca50);
  const rear=bumper(p,false,h+47,'bevel',22,14,steel);
  rear.pipes([-754],h+93,52);
  nose.wrap(trim,alloy,[[419,-27],[421,28],[393,32],[388,-22]]);
  rail(p.paint,white,[[-860,b,h+34,129,204],[-520,1028,h+39,94,122],[1069,a,h+16,140,192]]);
  rail(trim,alloy,[[-863,b,h+33,22,176],[-520,1031,h+37,21,91],[1069,a+7,h+15,22,197]]);
  if(!street) ducktail(p,754,61,161);
}

export function pickup(p: Shell): void {
  const {street,trim,a,b} = p;
  const h=p.level(239,195);
  flares(p,'box',h+39);
  const nose=bumper(p,true,h,'square',p.level(16,41),p.level(25,52),steel);
  nose.grille(h+59,469,863,893,p.level(2,4));
  for(const x of [-645,-221,221,645]) trim.across(steel,x-19,x+19,
    [[h+39,2514],[460,2521],[464,2684],[h+39,2701]]);
  const rear=bumper(p,false,h+26,'square',31,19);
  rear.wrap(trim,steel,[[485,-50],[487,12],[412,17],[410,-77]]);
  rear.pipes(street?[-764]:[-825,825],h+84,70);
  rail(trim,carbon,[[-1107,b,h+21,99,265],[-829,1176,h+12,71,183],[820,1176,h+9,76,176],[1026,a,h+14,119,229]]);
  for (const x of [1156,1186]) rail(trim,alloy,[[-925,x,h+7,27,54],[885,x,h+7,28,53]]);
  if(!street) {
    ducktail(p,931,56,122,true,4);
    rail(trim,steel,[[-2453,948,1086,80,97],[-2132,971,1116,66,80],[-832,971,1116,66,80],[-529,946,1082,72,96]]);
  }
}

export function muscle(p: Shell): void {
  const {street,trim,a,b} = p;
  const h=p.level(156,108);
  muscleSpoiler(p);
  flares(p,'touring',h+33,h+33,p.level(41,53));
  const nose=bumper(p,true,h,'chin',p.level(33,66),p.level(47,79));
  nose.grille(h+68,368,780,672,street?2:4,0);
  nose.ports(854,53,h+81,125,-38,0xffa246);
  const rear=bumper(p,false,h+21,'sweep',53,33);
  rear.diffuser(663,p.level(129,179),p.level(3,5));
  if(street) rear.pipes([-763,763],h+98,69);
  rail(p.paint,white,[[-1100,b,h+14,234,359],[-577,1110,h+12,127,213],[1179,a,h+31,170,316]]);
  if(!street) {
    p.exhaust = {tips:[],aim:[1,0,-.45]};
    for(const s of sides) for(const z of [-840,-666]) {
      const x=b-(b-1110)*(z+1100)/523;
      trim.disc(steel,[s*(x-212),h+88,z],78,253,s);
      trim.disc(recess,[s*(x+41),h+88,z],62,6,s);
      p.exhaust.tips.push([s*(x+47)/1000,(h+88)/1000,z/1000,.07]);
    }
  }
}

export function dmc(p: Shell): void {
  const {street,trim,a,b} = p;
  const h=p.level(186,152);
  flares(p,'cut',h+54);
  const nose=bumper(p,true,h,'bevel',p.level(25,52),29,steel);
  const rear=bumper(p,false,h+28,'square',42,24,steel);
  nose.grille(h+48,342,623,628,street?1:3,32,3);
  nose.ports(764,96,h+74,36,0,0xff7938);
  rear.grille(h+96,402,849,791,4,61,6);
  rear.pipes([-779,779],h+85,53);
  for(const end of [nose,rear]) end.wrap(trim,graphite,[[351,-36],[350,22],[319,22],[307,-62]]);
  rail(trim,steel,[[-837,b,h,73,257],[-540,1010,h,62,195],[951,a,h,67,221]]);
  if(!street) {
    const copper=0xc77839;
    rail(trim,copper,[[-836,b+4,h+17,16,68],[-545,1015,h+14,17,88],[951,a+6,h+18,19,78]]);
    nose.wrap(trim,copper,[[h+11,23],[h+13,34],[h+21,34],[h+22,18]]);
    for(const s of sides) for(const x of [382,532]) {
      trim.disc(graphite,[s*x,h+196,-2132],77,-177);
      trim.disc(copper,[s*x,h+196,-2309],58,-6);
      trim.disc(recess,[s*x,h+196,-2315],39,-5);
    }
  }
}

export function tofu(p: Shell, black: boolean): void {
  const {street,trim} = p;
  const h=p.level(159,125);
  flares(p,'rolled',h+26);
  sill(p,h,195,92,166,146,28);
  const nose=bumper(p,true,h,'chin',p.level(19,41),p.level(29,53));
  const rear=bumper(p,false,h+48,'square',25,22);
  nose.grille(h+65,324,423,462,street?2:0);
  nose.ports(654,113,254,62,0,0xffcc56);
  for(const end of [nose,rear]) end.wrap(trim,carbon,[[443,-52],[435,9],[341,14],[331,-54]]);
  rear.pipes([-676],h+82,69);
  ducktail(p,p.level(694,795),p.level(47,94),p.level(165,231),black);
  if(!street) {
    for(const s of sides) trim.across(alloy,s*496,s*506,[[h+23,2308],[h+31,2324],[344,2214],[341,2187]]);
  }
}
