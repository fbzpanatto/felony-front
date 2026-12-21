import { alloy, graphite } from '../gol-kits/surface';
import { carbon, flares, rail, scoop, sides, white } from './coachwork';
import { bumper } from './ends';
import { extractors, sill } from './upper';
import type { Shell } from './shell';

function guards(p: Shell, color: number, length: number): void {
  for(const s of sides) for(const [z,x] of [[p.frontZ,p.a],[-p.profile.rear[0]-p.profile.rear[1]-47,p.b]]) {
    p.trim.across(color,s*(x-247),s*(x+6),[[length,z-69],[length,z-49],[328,z+3],[326,z-27]]);
  }
}

export function delta(p: Shell): void {
  const {street,trim,a,b} = p;
  const h=p.level(198,164);
  flares(p,'box',h+17);
  const nose=bumper(p,true,h,'square',p.level(29,54),31);
  nose.grille(h+54,397,357,357,3);
  nose.ports(634,133,h+66,101,0,0xffcf75);
  const rear=bumper(p,false,h+28,'square',31,18);
  rear.pipes([-620,-513],h+92,49);
  rail(p.paint,white,[[-910,b,h,166,237],[-785,b-13,h,134,229],[743,a-23,h,131,244],[903,a,h,162,248]]);
  if(!street) {
    guards(p,0xb5242e,96);
    trim.across(graphite,-493,493,[[405,2031],[404,2252],[515,2240],[548,2022]]);
    nose.lamps(132,568,101,0xf7f5e6,132);
    nose.lamps(362,561,93,0xffe591,134);
  }
}

export function escort(p: Shell): void {
  const {street} = p;
  const h=p.level(169,144);
  flares(p,'rolled',h+24);
  sill(p,h,156,66,116,362,14);
  const nose=bumper(p,true,h,'sweep',p.level(26,58),p.level(27,45));
  nose.grille(h+54,407,p.level(402,492),p.level(442,435),street?2:5,0,31);
  nose.lamps(673,h+139,p.level(53,69),0xf3f5f0,95);
  const rear=bumper(p,false,h+35,'sweep',41,21);
  rear.pipes([-694],h+104,street?58:79);
  if(!street) {
    guards(p,carbon,113);
    extractors(p,414,93,2,false);
  }
}

export function shogun(p: Shell, black: boolean): void {
  const {street,a,b,trim} = p;
  const h=p.level(155,118);
  flares(p,'touring',h+29);
  rail(p.paint,white,[[-1033,b,h+11,205,243],[-594,b-22,h+26,99,163],[562,a-37,h+21,87,194],[948,a,h+8,159,246]]);
  rail(trim,carbon,[[-1022,b+16,h,29,261],[-630,b,h+6,24,180],[949,a+9,h,24,242]]);
  const nose=bumper(p,true,h,'chin',p.level(26,58),p.level(32,56));
  nose.grille(h+66,412,539,506,street?2:4);
  nose.ports(688,94,h+62,129,54);
  const rear=bumper(p,false,h+21,'cradle',32,38);
  rear.pipes([-705],h+133,street?74:91,alloy);
  if(street) return;
  rear.diffuser(502,193,4);
  scoop(p,0,966,1457,219,52,344,black);
}
