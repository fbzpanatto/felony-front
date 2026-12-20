import { walkHeight } from './girardi-walk';
import type { TownPack, TownTile } from './town-pack';
import * as T from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { parkBatch, type ParkSection } from './park-lod';
import { hash2 } from '../../../models/utils';
import type { TownWater } from './town-water';
import type { ForestPlanting } from './forest-planting';
import type { RoadRect } from '../real-road/road-landscape';

type Floor = (x: number, z: number) => number;
const foliage = [new T.IcosahedronGeometry(1,0), new T.OctahedronGeometry(1,0)].map(geometry => {
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  const indexed = mergeVertices(geometry);
  indexed.computeVertexNormals();
  return indexed;
});
const finish = new T.MeshStandardMaterial({ roughness: .94, flatShading: true });
const greens = [0x345e31, 0x4f7838, 0x668747, 0x395c33];
const blooms = [0xb3a6ee, 0x849cdd, 0xe8e2ec, 0x727cc9];
const rocks = [0x867b68, 0x948c7f, 0x6d675a, 0x797569];

export function gardenBeds(root: T.Group, plaza: boolean, floor: Floor, water: TownWater, chaves = false, valley?: { tile: TownTile; pack: TownPack }) {
  const sections: ParkSection[] = [];
  const distant: number[] = [];
  const items: T.Matrix4[] = [];
  const colors: number[] = [];
  const scale = new T.Vector3();
  function tuft(x: number, y: number, z: number, width: number, height: number, depth: number, color: number, keep = true) {
    if (valley && keep) distant.push(items.length);
    items.push(new T.Matrix4().makeRotationY(x*7+z).scale(scale.set(width,height,depth)).setPosition(x,y,z));
    colors.push(color);
  }

  function bush(x: number, z: number, size: number, flowers: boolean) {
    const y = floor(x,z), seed = hash2(Math.round(x*70),Math.round(z*42));
    tuft(x,y+size*.25,z,size,size*.68,size*.92,greens[Math.floor(seed*4)]);
    if (!flowers) return;
    for (let k = 0; k < 5; k++) {
      const angle = k*2.4+seed*4, r = size*Math.sqrt(k)*.36;
      const u = x+Math.cos(angle)*r, v = z+Math.sin(angle)*r;
      tuft(u,y+size*(.94-.08*k),v,size*.29,size*.265,size*.29,blooms[(k+Math.floor(seed*9))%4],k === 1 || k === 3);
    }
  }

  if (valley) {
    const {tile,pack} = valley;
    let start = 0;
    function finishStrip() {
      const split = items.length;
      if (start === split) return;
      for (const index of distant) {
        const item = items[index];
        const scale = blooms.includes(colors[index]) ? Math.min(1.3,.259/item.getMaxScaleOnAxis()) : 1;
        items.push(scale > 1 ? item.clone().scale(new T.Vector3(scale,scale,scale)) : item);
        colors.push(colors[index]);
      }
      distant.length = 0;
      sections.push({start,split,end: items.length});
      start = items.length;
    }
    for (let i=Math.max(1592,tile.minX); i<Math.min(1900,tile.minX+480); i++) {
      if (i%8 === 0) finishStrip();
      const z0 = -1496 - (i-1748)*.18;
      for (let j=Math.floor(z0-15); j<z0+43; j++) {
        const seed = hash2(i,j);
        if (seed < .49) continue;
        const x = i+seed, z = j+hash2(j,i);
        const sample = water.sample(x,z);
        if (!sample?.park || sample.edge < -.8 || sample.edge > 11 ||
            walkHeight(x,z) !== undefined || pack.clearance(x,z,5) < 2.9 || pack.onTerrace(x,z)) continue;
        const y = floor(x,z);
        if (y < sample.level-.38 || y > sample.level+9) continue;
        if (sample.edge < .5 || seed > .87) {
          const r = .32 + hash2(i+12,j)*.73;
          tuft(x,y-.13,z,r,r*.89,r*.84,rocks[(i-j)%4]);
        } else {
          bush(x,z,.44+hash2(j+3,i)*.53,seed>.79);
        }
      }
    }
    finishStrip();
  } else if (chaves) {
    for (let k=0;k<38;k++) {
      const r = 2.85 + .18*Math.sin(k*4), a = k*2.4;
      bush(2004+r*Math.cos(a),-2474+r*Math.sin(a),.44+hash2(k,7)*.2,true);
    }
    for (const side of [-1,1]) for (const row of [-1,1]) {
      for (let k=0;k<16;k++) {
        const a = .34+k*.06;
        bush(2004+side*9.75*Math.cos(a),-2474+row*9.75*Math.sin(a),.56+hash2(k,8)*.25,k%3!==0);
      }
    }
  } else if (plaza) {
    for (let k=0;k<108;k++) {
      const a = k*Math.PI/54, r = 9.55+hash2(k,7)*.42;
      const u = r*Math.sin(a), v = r*Math.cos(a);
      if (Math.abs(u-v)<3.1 || (v>0 && Math.abs(u)<2.1) || (v>8.2 && u>-5)) continue;
      bush(1439+u,-1116+v,.53+hash2(k,8)*.37,k%3!==0);
    }
  } else {
    for (let k=0;k<36;k++) {
      const x = 4217+k*.79;
      if (k%11<3) continue;
      if (Math.abs(x-4231)>2 && Math.abs(x-4235.5)>1.9) bush(x,-3599.45,.52+hash2(k,3)*.23,k%3===0);
      if (Math.abs(x-4226.5)<2.1 || Math.abs(x-4235.5)<1.9 || Math.abs(x-4239)<2.2) continue;
      bush(x,-3594.55,.45+hash2(k,4)*.29,k%4===0);
    }
    const surface = water.sample(4203,-3597)?.level;
    if (surface === undefined) return;
    for (let i=0;i<142;i++) for (let j=0;j<69;j++) {
      const x = 4090+i+hash2(i,j), z = -3625+j+hash2(j,i);
      const rise = floor(x,z)-surface;
      if (rise < -.15 || rise > 1.5 || (x>4210 && Math.abs(z+3597)<2.5)) continue;
      const edge = water.sample(x,z)?.edge;
      if (edge === undefined || edge>5 || edge< -1.2) continue;
      const seed = hash2(i+17,j+29);
      if (rise<.48) {
        const r = .29+.59*seed;
        tuft(x,surface+rise-.09,z,r,r*.67,r*.86,rocks[(i+3*j)%4]);
      } else if (seed>.54) {
        bush(x,z,.28+seed*.51,seed>.92);
      }
    }
  }
  parkBatch(root,plaza ? 'Campos · Hortênsias' : 'Campos · Margens',foliage,finish,items,42,colors,{sections});
}

export function girardiTrees(plants: ForestPlanting, floor: Floor) {
  const gaps = [[2456, -2269], [2473, -2300], [2493, -2335]] as const;
  for (const [x,z] of gaps) {
    for (const side of [-1,1]) {
      const a = x + side*6, b = z + side*3;
      if (plants.trees.some(tree => !tree.low && (tree.base.x-a)**2 + (tree.base.z-b)**2 < 16)) continue;
      plants.treeAt(side > 0 ? 2 : 0, a, floor(a,b)-.17, b, x, side > 0 ? 6 : 9);
    }
  }
}

export function parkTrees(plants: ForestPlanting, rect: RoadRect, floor: Floor, plaza: boolean, chaves = false) {
  const layout = chaves ? [
    [1984,-2482,9], [1992,-2483,7], [1986,-2465,8], [1993,-2467,6],
    [2016,-2482,8], [2026,-2481,10], [2036,-2480,7], [2042,-2467.5,8],
    [2016,-2466,7], [2025,-2467,9], [2035,-2468,6],
  ] : plaza ? [
    [1427,-1118,9], [1435,-1128,12], [1444,-1128,8], [1451,-1120,10], [1429,-1109,7],
  ] : [
    [4227,-3604,6], [4236,-3590,9], [4199,-3577,7], [4193,-3576,9], [4188,-3575,7],
    [4179,-3572,10], [4165,-3569,8], [4156,-3567,11], [4142,-3563,9], [4120,-3557,7],
    [4171,-3612,6], [4162,-3613,8], [4154,-3613,6], [4143,-3621,7],
    [4162,-3628,8], [4175,-3629,11], [4181,-3627,6], [4196,-3629,9], [4204,-3628,6], [4211,-3630,9],
  ];
  layout.forEach(([x,z,h],i) => {
    if (Math.floor(x/rect.sizeX)!==rect.ix || Math.floor(z/rect.sizeZ)!==rect.iz) return;
    plants.treeAt(i%3===0 ? 2 : i%3===1 ? 0 : 1,x,floor(x,z)-.17,z,i*2.4,h);
  });
}

export function creekTrees(plants: ForestPlanting, rect: RoadRect, floor: Floor, pack: TownPack, water: TownWater) {
  for (let i=0; i<42; i++) {
    const x = 1597 + i*7 + 2*hash2(i,44);
    const z0 = -1496 - (x-1748)*.18;
    if (Math.abs(x-1641) < 4 || Math.floor(x/rect.sizeX) !== rect.ix) continue;
    for (let j=0; j<38; j++) {
      const z = z0+j;
      const sample = water.sample(x,z);
      if (!sample?.park || sample.edge < 1.6 + hash2(i,7)*1.3 || sample.edge > 9) continue;
      if (pack.clearance(x,z,7) < 3.2 || pack.onTerrace(x,z) || walkHeight(x,z) !== undefined) continue;
      if (Math.floor(z/rect.sizeZ) === rect.iz && !plants.trees.some(t => Math.hypot(t.base.x-x,t.base.z-z) < 3)) {
        plants.treeAt(i%4===0 ? 0 : i%3===0 ? 2 : 1,x,floor(x,z)-.36,z,i*1.7,5+6*hash2(i,4));
      }
      break;
    }
  }
}
