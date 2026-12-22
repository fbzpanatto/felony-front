import * as T from 'three';
import { hash2 } from '../../../models/utils';
import { pennant, sign, type EventMaterials } from './circuit-event';
import { Structure, frontage, type XYZ } from './circuit-structure';
import type { CircuitRoute } from './circuit-track';
import { circuitOrigin } from './circuit-track';

const concrete = 0xe2e5df, white = 0xf9fbf7, steel = 0x405368, ink = 0x122839, teal = 0x037e77;
const glass = [0x193953,0x245779,0x245073,0x336989,0x24748c];

function ribbon(body: Structure, width: number, y: number, z: number, h: number) {
  const n = Math.ceil(width/2.5), w = width/n;
  body.box(0,y,z-.3,width,h,.52,ink);
  for (let i=0; i<n; i++) {
    const x = (i-(n-1)/2)*w;
    body.band(x,y,z,w-.09,h-.08,glass[Math.floor(hash2(i,y*31)*glass.length)]);
    body.band(x,y+h*.35,z+.02,w-.12,.18,0x74a5b5);
    if (i%3===0) body.box(x-w*.5,y,z,.095,h,.23,0xafc3c7);
  }
  body.box(0,y-h/2,z,width,.15,.45,concrete);
  body.box(0,y+h/2,z,width,.15,.54,steel);
}

function raceControl(route: CircuitRoute, mats: EventMaterials) {
  const tower = route.pack.scenery.buildings.find(b => b.osm===1262374301)!;
  const { group,width } = frontage(tower.ring[4],tower.ring[3],0,'Torre de controle');
  const body = new Structure(), words = new Structure();
  const h = tower.y+tower.height, depth = 27;
  body.box(0,(h-9)/2,-depth/2-1,width,h+5,depth,0xa5afb1);
  for (let f=0; f<4; f++) {
    const y = h-1.9-f*3.55;
    ribbon(body,width,y,-.25,2.3);
    body.box(0,y+1.43,-depth*.5,width+.8,.62,depth+2,white);
    body.box(0,y+1.04,.82,width+.8,.2,.42,f===0 ? teal : steel);
    for (const side of [-1,1]) {
      body.box(side*width/2,y,-depth/2,width*.02,2.22,depth,0x224361);
      for (let j=1;j<10;j++) body.box(side*(width/2+.34),y,-depth*j/10,.14,2.3,.09,0x9aafb5);
    }
  }
  body.box(0,h,-depth/2,width+1.6,.68,depth+3,white);
  body.box(0,h-.59,1.4,width+1.4,.48,.25,teal);
  body.box(0,h+1.28,-depth*.54,12,2.57,9,0xabbac3);
  body.box(0,h+2.66,-depth*.54,12.5,.24,9.4,white);
  for (const x of [-5,-3,0,3,5]) body.box(x,h+1.38,-depth*.54+4.55,.8,1.33,.12,steel);
  body.box(0,h-7.32,.84,width,1.66,.61,ink);
  sign(words,2,0,h-7.32,1.16,width,1.65);
  for (const x of [-11,-5,1,7]) pennant(body,x,h+.3,0,2.55);
  group.add(body.mesh(mats.solid,'Direção de prova'),words.mesh(mats.numbers,'Interlagos'));
  return group;
}

function pitApron(body: Structure, group: T.Group, width: number, route: CircuitRoute) {
  group.updateMatrix();
  const inverse = group.matrix.clone().invert(), lane = route.pit;
  let previous: T.Vector3 | undefined;
  for (let i=0; i<lane.x.length; i++) {
    const [x,z] = lane.point(i,lane.left[i]);
    const edge = new T.Vector3(x,lane.height(i,lane.left[i])+.006,z).applyMatrix4(inverse);
    if (edge.x < -width/2-2 || edge.x > width/2+2 || edge.z < 0 || edge.z > 8) continue;
    if (previous) {
      const apron = (p: T.Vector3): XYZ => [p.x,.116,1.98];
      const drain = (p: T.Vector3): XYZ => [p.x,p.y+.012,p.z-.15];
      const line = (p: T.Vector3): XYZ => [p.x,p.y,p.z];
      body.face(apron(previous),apron(edge),drain(edge),drain(previous),0x929ea5);
      body.face(drain(previous),drain(edge),line(edge),line(previous),0x465969);
    }
    previous = edge;
  }
}

function garages(route: CircuitRoute, mats: EventMaterials) {
  const pit = route.pack.scenery.buildings.find(b => b.osm===33779114)!;
  const { group,width } = frontage(pit.ring[2],pit.ring[3],pit.y,'Boxes');
  const body = new Structure(), signs = new Structure(), ads = new Structure();
  const h = pit.height, doors = 42, bay = width/doors, depth = 52;
  body.box(0,(h-7)/2,-depth/2-1.5,width,h+5,depth-3,0xb2bac3);
  body.box(0,.011,.14,width,.21,3.68,0x98a0a2);
  pitApron(body,group,width,route);
  body.box(0,2.34,-2.06,width,4.76,2,0x111d30);
  for (let i=0;i<doors;i++) {
    const x = (i-(doors-1)/2)*bay, n = doors-1-i;
    const accent = [0x149089,0x1864a4,0xf3ba28,0xb83142,0x254f87][Math.floor(i/3)%5];
    body.box(x-bay/2,2.2,-.37,.56,4.59,.88,concrete);
    body.box(x-bay/2,.54,.09,.57,1.11,.1,accent);
    body.band(x-bay/2,.45,.15,.12,.85,white);
    body.box(x-bay/2,.125,1.05,.09,.014,1.8,white);
    body.box(x,h+.03,-6,.085,.16,13.64,0xa9babc,.42);
    body.box(x,4.28,-.1,bay,.86,.48,accent);
    if (hash2(i,14)<.52) {
      body.box(x,1.94,-.76,bay-.56,3.84,.18,0x81949c);
      for(let j=1;j<10;j++) body.band(x,j*.39,-.65,bay-.57,.048,steel);
    } else {
      body.band(x,3.58,-.94,bay-.7,.13,0xffeba8);
      body.band(x,1.51,-1.03,bay-.75,.33,accent);
      for (const side of [-1,1]) {
        body.box(x+side*2,.52,-.68,.93,1.14,.9,steel);
        body.box(x+side*2,1.09,-.68,.95,.14,.95,accent);
      }
    }
    const u = n%16/16, v = .5-Math.floor(n/16)/8;
    signs.band(x,4.28,.16,1.06,.86,white,u+.001,v-.124,u+.0615,v-.001);
    body.box(x+bay*.32,6.05,-.23,.26,2.95,1,concrete);
    if (i%3===0) {
      body.box(x,h+.35,-depth*.76,7,.87,3.55,0x919aa3);
      body.box(x,h+.83,-depth*.76,7.34,.17,3.84,white);
      body.box(x,h+.32,-depth*.76+1.79,5,.54,.14,steel);
    }
  }
  for (const y of [4.91,8.56,11.87]) {
    body.box(0,y,-6.8,width+.8,.42,17.6,concrete);
    body.box(0,y-.18,1.87,width+.88,.13,.38,ink);
  }
  ribbon(body,width,6.7,-.34,2.83);
  ribbon(body,width,10.16,-.54,2.59);
  body.box(0,8.35,1.91,width+.75,1.06,.42,teal);
  ads.band(0,8.35,2.14,width+.7,1.03,white,0,0,8,1);
  body.box(0,h-.25,-depth/2+1,width+.8,.62,depth+3,white);
  body.box(0,h-.4,2.57,width+.8,.71,.18,0x234461);
  body.box(0,h-.86,2.57,width+.8,.16,.18,0xf8c242);
  for (let j=0;j<6;j++) {
    const x = width*((j+.5)/6-.5);
    body.box(x,h+.13,-8,width/6-.15,.46,14,0xe8e9e0,.42);
    for (const z of [-12,-6]) {
      body.box(x,h+.58,z,27,.32,1.55,0x7d96a9);
      body.box(x,h+.76,z,26.8,.12,1.27,0xabc3d0);
      for(let k=-4;k<=4;k++) body.box(x+k*3,h+.84,z,.11,.11,1.39,white);
    }
    body.box(x,h+.42,-18,width/6-.25,.92,2.8,0x70909e);
    body.box(x,h+1,-18,width/6,.22,3.2,concrete);
    pennant(body,x-8,h+.34,0,1.48);
  }
  body.box(0,h-1.03,2.73,51,2.18,.31,ink);
  sign(signs,0,0,h-1.03,2.9,51,2.18);
  group.add(body.mesh(mats.solid,'Garagens e paddock'),signs.mesh(mats.numbers,'Numeração'),ads.mesh(mats.panels,'Painéis'));
  return group;
}

function startLights(route: CircuitRoute, mats: EventMaterials) {
  const track = route.track, data = route.pack.track;
  const i = Math.round(data.start/data.step);
  const a = track.point(i,(data.walls.left[i] ?? data.left[i])+1.1);
  const b = track.point(i,-(data.walls.right[i] ?? data.right[i])-1.1);
  const local = ([x,z]: readonly number[]) => [x-circuitOrigin.x,z-circuitOrigin.z];
  const { group,width } = frontage(local(a),local(b),data.y[i],'Pórtico de largada');
  const frame = new Structure(), panels = new Structure();
  for (const x of [-width/2,width/2]) {
    frame.box(x,3.5,0,.55,10,1.15,steel);
    frame.box(x,4.3,.58,.35,6,.18,0x9eb7b9);
  }
  frame.box(0,8,0,width+.98,1.68,1.5,ink);
  frame.box(0,8.88,0,width+1,.15,1.66,white);
  sign(panels,2,0,8,.77,width+.91,1.66);
  frame.box(0,6.43,0,3.64,1.42,.64,0x0d1320);
  for (let k=-2;k<=2;k++) for (const y of [6.13,6.72]) {
    frame.box(k*.67,y,.39,.51,.51,.19,steel);
    frame.box(k*.67,y,.51,.38,.38,.1,0x6f1c25);
  }
  group.add(frame.mesh(mats.solid,'Semáforo'),panels.mesh(mats.numbers,'Faixa de largada'));
  return group;
}

export function paddock(route: CircuitRoute, mats: EventMaterials) {
  const group = new T.Group();
  group.name = 'Paddock';
  group.add(garages(route,mats),raceControl(route,mats),startLights(route,mats));
  return group;
}
