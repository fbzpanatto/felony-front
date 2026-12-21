import { graphite } from '../gol-kits/surface';
import { blade, carbon, rail, sides, white } from './coachwork';
import type { Shell } from './shell';

export function countach(p: Shell): void {
  const {paint,trim,street} = p;
  const h = p.level(156,132);
  const z = p.level(2362,2390);
  blade(trim,carbon,[[0,h+17,z,321,73],[470,h+15,z-21,307,75],
    [793,h+9,z-105,277,98],[896,h+7,2076,235,100],[957,h+9,1840,129,92]]);
  blade(trim,carbon,[[0,h+50,-2352,202,18],[189,h+48,-2335,209,21],[221,h+25,-2211,337,97],[542,h+18,-2245,386,110],
      [857,h+24,-2215,336,115],[1033,h+36,-2091,214,115]],-1);
  for (const s of sides) {
    paint.loft(white,[
      [783,2208,2156],[855,2118,2090],[920,2005,1976],[967,1811,1791],
    ].map(([x,f,l])=>[[s*x,h+32,f-192],[s*x,h+22,f],[s*x,319,l],[s*x,316,l-151]]));
    if (street) continue;
    trim.loft(carbon,[[-1022,1106,264],[-872,1092,224],[-582,1059,184],[138,986,161]]
      .map(([z,x,y])=>[[s*(x-69),h+7,z],[s*x,h+7,z],[s*x,y,z],[s*(x-57),y-9,z]]));
    for (let i=0;i<3;i++) {
      const y=h+90+i*32;
      trim.across(graphite,s*532,s*906,[[y,-2128],[y+13,-2128],[y+12,-2249+i*8],[y,-2256+i*8]]);
    }
  }
  rail(paint,white,[[-1059,1113,h+14,143,246],[-751,1080,h+17,89,190],
    [0,990,h+18,74,195],[913,930,h+14,104,215]]);
  rail(trim,carbon,[[-1058,1121,h,22,238],[-770,1092,h,19,214],[921,939,h,22,189]]);
  blade(paint,white,[[941,h+65,-2214,191,170],[1003,h+64,-2164,189,176],
    [1085,h+53,-2016,145,194],[1113,h+56,-1927,90,190]],-1);
}
