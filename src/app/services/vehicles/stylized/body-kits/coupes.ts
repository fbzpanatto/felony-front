import { alloy, recess } from '../gol-kits/surface';
import { carbon, flap, flares, rail, sides, white } from './coachwork';
import { bumper } from './ends';
import { canards, ducktail, gills, sill } from './upper';
import type { Shell } from './shell';

export function apex(p: Shell): void {
  const {street,trim,a,b} = p;
  const h=p.level(138,102);
  flares(p,'round',h+19);
  rail(p.paint,white,[[-963,b,h+19,204,271],[-789,b-21,h+9,155,245],[-547,1045,h+8,111,163],
    [-104,1034,h+21,82,158],[519,1036,h+23,81,173],[848,a,h,144,237]]);
  const nose=bumper(p,true,h,'sweep',p.level(21,43),p.level(23,56));
  nose.grille(h+46,338,p.level(392,487),p.level(364,453),0,0,p.level(66,78));
  if(street) nose.lamps(642,244,47,0xffcf48,79);
  else nose.ports(707,103,h+85,122,14);
  const rear=bumper(p,false,h+9,'bevel',p.level(29,57),37);
  rear.pipes(street?[-716]:[-91,91],h+107,79);
  ducktail(p,p.level(708,803),p.level(34,72),p.level(111,174),false,56);
  if(street) return;
  rear.diffuser(644,166,4);
  for(const s of sides) {
    trim.across(carbon,s*(b-177),s*(b-32),[[h+28,-821],[h+154,-842],[h+66,-532],[h+36,-471]]);
  }
}

export function ronin(p: Shell): void {
  const {street,trim,a,b} = p;
  const h=p.level(145,106);
  flares(p,'round',h+31);
  rail(p.paint,white,[[-966,b,h+16,253,315],[-636,b-41,h+7,174,239],[-120,1087,h+8,96,174],
    [502,1061,h+12,104,181],[919,a,h+12,156,228]]);
  const nose=bumper(p,true,h,'chin',p.level(27,58),p.level(25,43));
  nose.grille(h+61,398,p.level(506,594),p.level(426,516),street?0:3,0,52);
  nose.ports(747,84,h+85,132,-15);
  const rear=bumper(p,false,h+18,'cradle',p.level(25,41),42);
  rear.pipes([-658],h+142,p.level(65,79),alloy);
  if(street) return;
  rear.diffuser(485,p.level(115,173),5);
  for(const s of sides) {
    trim.loft(recess,[[-867,b-16,184],[-559,b-40,132],[-239,1089,63]].map(([z,x,k])=>
      [[s*(x-118),h+36,z],[s*x,h+37,z],[s*x,h+k,z],[s*(x-119),h+k,z]]));
  }
}

export function kanjo(p: Shell): void {
  const {street,trim,a,b} = p;
  const h=p.level(148,117);
  flares(p,'touring',h+33);
  rail(p.paint,white,[[-1075,b,h+25,131,219],[-683,1039,h+31,69,142],[498,a-96,h+12,92,238],[862,a,h+10,213,257]]);
  rail(trim,carbon,[[-1065,b+4,h,29,226],[-673,1053,h+9,26,176],[485,a-42,h,24,245],[856,a+11,h,33,265]]);
  const nose=bumper(p,true,h,'bevel',p.level(12,26),p.level(26,48));
  nose.grille(h+48,343,521,483,street?2:0,0,26);
  nose.ports(707,121,h+53,151,63);
  const rear=bumper(p,false,h+24,'bevel',24,26);
  rear.pipes([-668],h+106,76);
  if(street) return;
  gills(p,587,a-4,h+37,3,64,141);
  canards(p,h+52,1,18);
}

export function esprit(p: Shell): void {
  const {street,a,b,trim} = p;
  const h=p.level(153,123);
  flares(p,'rolled',h+32);
  const nose=bumper(p,true,h,'chin',p.level(22,43),p.level(23,47));
  nose.grille(h+65,353,562,471,p.level(1,4),0,13);
  nose.ports(731,123,h+91,street?65:142,-65);
  const rear=bumper(p,false,h+21,'chin',p.level(27,61),56);
  rear.pipes(street?[-673]:[-703,-566],h+109,64);
  rail(p.paint,white,[[-909,b,h+14,177,299],[-733,b-19,h+9,189,259],[-335,1037,h+26,84,223],
    [571,a-73,h+16,132,233],[903,a,h+26,209,264]]);
  rail(trim,carbon,[[-908,b+8,h,26,287],[-331,1046,h+2,24,254],[901,a+8,h,23,279]]);
  if(!street) {
    gills(p,-805,b+1,h+61,3,91,129);
    for(const s of sides) trim.across(alloy,s*462,s*475,
      [[h+26,2372],[h+26,2382],[347,2291],[349,2277]]);
  }
}

export function kansai(p: Shell): void {
  const {street,a} = p;
  const h=p.level(143,114);
  flares(p,'round',h+17);
  sill(p,h,136,73,179,246,44);
  const nose=bumper(p,true,h,'cradle',p.level(19,37),p.level(25,45));
  nose.grille(h+86,386,393,462,street?2:4,31,36);
  nose.lamps(636,h+149,street?50:60,0xeef6ff,91);
  if(!street) nose.lamps(794,h+148,53,0xffca53,105);
  const rear=bumper(p,false,h+15,'bevel',34,33);
  rear.pipes([-721,721],h+110,73);
  if(street) return;
  rear.diffuser(578,161,4);
  gills(p,680,a-31,h+71,3,-59,133);
}

export function rage(p: Shell): void {
  const {street,a,b,trim} = p;
  const h=p.level(145,119);
  flares(p,'cut',h+21);
  rail(trim,carbon,[[-899,b+5,h,182,244],[-435,b-35,h+25,91,261],[317,a-72,h+19,83,232],[833,a+14,h+3,131,235]]);
  rail(p.paint,white,[[-891,b+11,h+75,144,182],[-574,b-29,h+73,88,227],[120,1044,h+38,56,182],[831,a+17,h+88,47,248]]);
  const nose=bumper(p,true,h,'cradle',p.level(23,47),p.level(31,59));
  nose.grille(h+73,361,693,488,street?1:0,71,7);
  nose.ports(786,59,h+33,166,-81);
  const rear=bumper(p,false,h+8,'cradle',72,61);
  rear.diffuser(848,p.level(157,208),p.level(3,5));
  rear.pipes([-88,88],h+162,79);
  for (const s of sides) {
    trim.across(0x40a6cc,s*253,s*382,[[h+43,2198],[h+47,2303],[h+60,2309],[h+65,2206]]);
    if(!street) for(let i=0;i<2;i++) flap(p,s*883,934-Math.abs(i-1)*13,1145+i*94,105,31,-24);
  }
  if(!street) canards(p,h+67,1,18);
}
