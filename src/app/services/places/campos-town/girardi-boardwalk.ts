import * as T from 'three';
import { parkBatch, type ParkSection } from './park-lod';
import { walk, walkPoint, type WalkSpan } from './girardi-walk';
import type { TownTile } from './town-pack';
import type { TownBarriers } from './town-walls';
import type { Item } from './furniture-plan';

const crest = [
  [1680,-1470.86,7.15], [1690,-1474.56,6.68], [1710,-1480.86,5.87],
  [1730,-1486.26,5.45], [1750,-1490.76,5.23], [1780,-1496.46,4.84],
  [1790,-1498.36,4.66], [1810,-1501.96,3.75], [1820,-1503.76,3.17],
  [1840,-1507.36,2.4], [1860,-1510.96,2.06],
].map(([x,z,y]) => ({x,z,y}));

const finish = new T.MeshStandardMaterial({ roughness: .93 });
const beam = new T.BoxGeometry();
type Place = (item: Item, x: number, y: number, z: number, yaw: number) => void;

export function boardwalk(root: T.Group, tile: TownTile, walls: TownBarriers,
                          floor: (x: number,z: number) => number, place: Place) {
  const matrices: T.Matrix4[] = [], colors: number[] = [];
  const sections: ParkSection[] = [];
  function timber(span: WalkSpan, from: number, to: number, offset: number, width: number,
                  rise: number, depth: number, color: number) {
    const p = walkPoint(span,(from+to)/2,offset);
    const dx = (span.b.x-span.a.x)*(to-from), dz = (span.b.z-span.a.z)*(to-from);
    const dy = (span.b.y-span.a.y)*(to-from);
    matrices.push(new T.Matrix4().set(
      dx,0,span.bridge ? -width : 0,p.x,
      dy,depth,0,p.y+rise-depth/2,
      dz,0,span.bridge ? 0 : width,p.z,
      0,0,0,1
    ));
    colors.push(color);
  }
  function railing(span: WalkSpan, from: number, to: number, side: number) {
    const offset = side*(span.width/2-.09);
    const p = walkPoint(span,from,offset), q = walkPoint(span,to,offset);
    walls.add(p.x,p.z,q.x,q.z);
    timber(span,from,to,offset,.14,1.02,.12,0x986134);
    timber(span,from,to,offset,.08,.52,.08,0x513729);
    const n = Math.ceil(Math.hypot(q.x-p.x,q.z-p.z)/2.4);
    for (let i=0; i<=n; i++) {
      if (i === n && to === 1 && !span.bridge && span.b.x !== 1850) continue;
      const t = from + (to-from)*i/n;
      const at = walkPoint(span,t,offset);
      const foot = at.y - floor(at.x,at.z);
      const length = !span.bridge || i%4 === 0 ? Math.max(1.35,foot+1.35) : 1.35;
      const half = .085 / (span.bridge ? span.b.z-span.a.z : span.b.x-span.a.x);
      timber(span,t-half,t+half,offset,.17,1,length,0x5b3929);
    }
  }
  if (tile.i === 4) {
    for (let i=1; i<crest.length; i++) {
      const a = crest[i-1], b = crest[i], n = (b.x-a.x)/2;
      const span = { a, b, bridge:false, width:.62 };
      timber(span,0,1,.45,1.16,.04,3.95,0x504e46);
      timber(span,0,1,.38,1.42,.21,.22,0xafa898);
      const start = matrices.length;
      for (let k=0; k<n; k++) {
        const t = k/n;
        for (let j=0; j<4; j++) {
          const tone = [0x897f71,0x746e64,0x93897b,0x817e75][(i+k*3+j*7)%4];
          timber(span,t,(k+.99)/n,-.1,.26,-j*.92,.9,tone);
        }
      }
      const split = matrices.length;
      timber(span,0,1,-.1,.26,0,3.66,0x81796c);
      sections.push({start,split,end: matrices.length});
      railing(span,0,1,1);
    }
  }
  for (const span of walk) {
    const {a,b,width,bridge} = span;
    if (a.x < tile.minX || a.x >= tile.minX+480) continue;
    const planks = Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.38);
    timber(span,0,1,0,width,-.074,.22,0x533728);
    for (let first=0; first<planks; first+=26) {
      const start = matrices.length, last = Math.min(first+26,planks);
      for (let i=first; i<last; i++) {
        timber(span,i/planks,(i+.97)/planks,0,width,0,.08,[0xb98252,0xad7348,0xb57c50,0xc18d5d][i%4]);
      }
      const split = matrices.length;
      timber(span,first/planks,last/planks,0,width,0,.08,0xb57c4e);
      sections.push({start,split,end: matrices.length});
    }
    if (bridge) {
      railing(span,1.28/(b.z-a.z),1,-1);
      railing(span,.44/(b.z-a.z),1,1);
      continue;
    }
    timber(span,0,1,-1.67,.16,-.18,.57,0x594335);
    railing(span,a.x===1641 ? 1.5/(b.x-a.x) : 0,b.x===1641 ? 1-1.5/(b.x-a.x) : 1,1);
    const yaw = Math.atan2(a.z-b.z,b.x-a.x);
    function item(name: Item, at: number, offset: number, rotation = 0) {
      const p = walkPoint(span,at,offset);
      place(name,p.x,p.y-.015,p.z,yaw+rotation);
    }
    if ([1606,1632,1650,1680,1700,1720,1740,1760,1780,1800,1820,1840].includes(a.x)) {
      item('lampiao-da-praca',.22,1.32);
    }
    if ([1614,1650,1690,1720,1750,1790,1830].includes(a.x)) {
      item('banco-serrano',.55,-1.22);
      item('floreira-hortensias',.8,-1.15);
    }
    if (a.x===1710 || a.x===1750) item('pergolado-com-trepadeira',.55,0);
    if (a.x===1623 || a.x===1760) item('binoculo-de-mirante',.66,1.15);
    if (a.x===1641) item('mapa-do-parque',.59,-1.38);
    if (a.x===1730) item('bebedouro-de-parque',.54,-1.26);
  }
  parkBatch(root,'Campos · Passeio do vale',[beam],finish,matrices,80,colors,{sections});
}
