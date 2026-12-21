import { alloy, graphite } from '../gol-kits/surface';
import { blade, carbon, exhaust, rail, sides, white } from './coachwork';
import type { Shell } from './shell';

export function kaido(p: Shell, stripes: boolean): void {
  const {paint,trim,street} = p;
  const h = p.level(191,166);
  const accent = stripes ? 0x21429f : graphite;
  const nose = p.level(2462,2490);
  blade(trim,carbon,[[0,h,nose,332,224-h],[533,h,nose-25,344,224-h],[817,h+2,nose-129,339,228-h],
    [988,h+14,2053,302,226-h],[1026,h+25,1816,130,221-h]]);
  for (const s of sides) {
    paint.loft(white,[[525,2367],[764,2292],[969,2094],[1024,1817]].map(([x,z],i) => [
      [s*(x-142),h+17,z-155],[s*x,h+17,z],[s*x,254+i*11,z-14],[s*(x-122),267+i*14,z-170],
    ]));
  }
  const sill = p.level(123,106);
  rail(trim,accent,[[-984,1055,sill+7,26,166],[-790,1056,sill,26,142],[531,1056,sill,25,129],[856,1049,sill+5,29,184]]);
  rail(paint,white,[[-980,1042,sill+27,63,183],[-726,1035,sill+23,43,161],[550,1035,sill+21,35,139],[851,1037,sill+26,60,172]]);
  blade(trim,carbon,[[0,h+31,-2229,369,103],[557,h+19,-2268,378,124],
    [842,h+6,-2223,332,120],[1038,h+12,-2012,218,94]],-1);
  exhaust(p,-681,h+78,-2410,p.level(64,78),alloy);
  if (street) return;
  trim.across(graphite,-385,385,[[292,2181],[292,2216],[411,2216],[411,2181]]);
  for (let y=308;y<406;y+=22) {
    trim.across(0x7b8794,-363,363,[[y,2210],[y,2228],[y+7,2228],[y+7,2210]]);
  }
  for (const s of sides) {
    bladeCorner(p,s,accent,h);
  }
}

function bladeCorner(p: Shell, s: number, color: number, h: number): void {
  p.trim.loft(color,[[817,2340],[939,2180],[1036,1955],[1046,1740]].map(([x,z],i) => [
    [s*(x-106),h+9,z-119],[s*x,h+9+i*4,z],[s*x,h+26+i*13,z],[s*(x-92),h+23,z-107],
  ]));
}
