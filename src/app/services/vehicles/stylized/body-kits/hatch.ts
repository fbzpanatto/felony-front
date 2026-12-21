import { MathUtils, type BufferGeometry } from 'three';
import { graphite, recess, type Point } from '../gol-kits/surface';
import { blade, carbon, flares, rail, sides, white } from './coachwork';
import { bumper } from './ends';
import type { Shell } from './shell';

type Slice = [x: number, bottom: number, top: number];

// Linear paint weights sampled from the hatch GLB atlas relative to its neutral silver.
export function shadeHatchPaint(geometry: BufferGeometry): void {
  const positions = geometry.getAttribute('position');
  const colors = geometry.getAttribute('color');
  for (let i = 0; i < positions.count; i++) {
    const z = Math.abs(positions.getZ(i));
    const y = positions.getY(i);
    const arch = MathUtils.smoothstep(z,.8,1.14) * (1-MathUtils.smoothstep(z,1.68,1.96));
    const bumper = MathUtils.smoothstep(z,1.68,2.12) * MathUtils.smoothstep(y,.25,.42);
    const weight = y > 1 ? .58 : .58 + .04*arch - .04*bumper;
    colors.setXYZ(i,weight,weight,weight);
  }
}

function front(p: Shell, h: number): void {
  const {a,trim,paint,street} = p;
  const reach = p.level(11,31);
  const lip = p.level(12,31);
  const opening: Slice[] = street
    ? [[0,244,336],[250,245,338],[449,251,343],[563,258,345],[604,267,343],[625,289,328],[632,307,307]]
    : [[0,201,357],[228,203,357],[402,209,357],[492,218,355],[525,258,350],[541,306,340],[546,327,327]];
  const depth = (x: number) => {
    const u = x/800;
    return 2250 + reach - 110*u*u - 155*u**4;
  };
  const edge = opening.at(-1)!;
  const cheek = [edge[0]+24,677,740,799,851,893].map((x):Slice=>[x,286,286]);
  const half = [...opening,...cheek].map(([x,lo,hi])=>[x,lo,hi,depth(x)]);
  half.push([a-43,287,287,1830],[a-13,287,287,1748],[a,287,287,1652]);
  const sections = [...half.slice(1).reverse().map(([x,...v])=>[-x,...v]),...half];
  const sill = h+21;
  const mouth = (x: number) => Math.min(1,Math.max(0,(edge[0]+24-Math.abs(x))/24));
  const wrap = (x: number,y: number,z: number,offset: number): Point => {
    const turn = Math.max(0,(Math.abs(x)-893)/(a-893))*Math.PI/2;
    return [x+Math.sign(x)*offset*Math.sin(turn),y,z+offset*Math.cos(turn)];
  };
  paint.loft(white,sections.map(([x,,y,z])=>[
    wrap(x,395,z,-182),wrap(x,395,z,-reach-21),wrap(x,378,z,-2),
    wrap(x,y+9,z,2),wrap(x,y,z,2-mouth(x)*10),wrap(x,y,z,-56),
  ]));
  paint.loft(white,sections.map(([x,y,,z])=>[
    wrap(x,y,z,-56),wrap(x,y,z,2-mouth(x)*10),wrap(x,y-10,z,2),
    wrap(x,sill+14,z,5),wrap(x,sill,z,-3),wrap(x,sill,z,-167),
  ]));
  trim.loft(carbon,sections.map(([x,,,z])=>{
    const d=lip*Math.min(1,Math.max(0,(887-Math.abs(x))/227));
    return [[x*.89,h+8,1639],wrap(x,h,z,d),wrap(x,sill,z,d+3),[x*.89,h+23,1639]];
  }));
  const cut = (x: number,y: number,d: number): Point => [x,y,depth(x)+d];
  const throat = sections.filter(([x])=>Math.abs(x)<=edge[0]);
  trim.loft(recess,throat.map(([x,lo,hi])=>[
    cut(x,lo,-47),cut(x,lo,-34),cut(x,hi,-34),cut(x,hi,-47),
  ]));
  const bars = street ? [290] : [249,305];
  for (const y of bars) {
    const width = street ? 619 : 477+(y-217)*.43;
    trim.loft(graphite,[-1,-.85,-.66,-.34,0,.34,.66,.85,1].map(t=>[
      cut(width*t,y-6,-37),cut(width*t,y,-10),cut(width*t,y+6,-10),cut(width*t,y+7,-37),
    ]));
  }
  if (street) return;
  for(const s of sides) {
    const corner = (x: number,y: number,d: number) => cut(s*x,y,d);
    for(const [r,d,color] of [[75,17,carbon],[53,23,0x727983],[41,30,0xd2dfea]]) {
      trim.loft(color,[-6,d].map(z=>Array.from({length:20},(_,i)=>{
        const angle=i*Math.PI/10;
        return corner(708+r*Math.cos(angle),277+r*Math.sin(angle),z);
      })));
    }
  }
}

export function hatch(p: Shell): void {
  const {street,a,b} = p;
  const h=p.level(172,138);
  flares(p,'round',h+41,h+28,p.level(32,47));
  rail(p.paint,white,[[-1119,b,h+15,131,205],[-926,b-29,h+25,126,193],[613,945,h+13,110,147],[873,a,h+9,166,244]]);
  front(p,h);
  const rear=bumper(p,false,h+18,'bevel',27,33);
  rear.pipes(street?[-594]:[-64,64],h+103,57);
  if(!street) rear.diffuser(539,161,4);
  const z=p.level(-1871,-1985);
  blade(p.paint,white,[[0,1425,z,473,74],
    [485,1400,z+34,487,77],[656,1341,z+95,459,96]],-1);
}
