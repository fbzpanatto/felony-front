import * as T from 'three';
import { pennant, type EventMaterials } from './circuit-event';
import { circuitOrigin, type CircuitRoute } from './circuit-track';
import { frontage, Structure } from './circuit-structure';
import type { CircuitGround } from './circuit-ground';

type Stand = ReturnType<typeof frontage> & { depth: number; high: number };

function tribune(stand: Stand, mats: EventMaterials) {
  const { group, width, depth, high } = stand;
  const body = new Structure(), crowd = new Structure(), panels = new Structure();
  const cream = 0xf1eee3, steel = 0x35485d, white = 0xf7fbfc, rim = 0x1d4675;
  const base = Math.max(1.75, high - depth*.62 - 6.2);
  const rows = Math.floor((depth-1.8)/.86), run = (depth-1.8)/rows;
  const step = Math.min(.52,(high-base-4.5)/rows);
  const spans = Math.max(2, Math.round(width/13)), bay = width/spans;
  const back = base+rows*step;
  body.box(0,(base-6)/2,-depth/2,width,base+6,depth,0x9ba2a0);
  if (base > 4) {
    const deck = base-1.3;
    body.box(0,deck,.15,width,.35,.66,cream);
    body.box(0,deck-3.16,.15,width,.34,.7,cream);
    body.box(0,deck-3.46,.14,width,.26,.52,0x0c867d);
    for (let i=0; i<spans*4; i++) {
      const x = (i+.5)*bay/4-width/2;
      body.band(x,deck-1.6,.075,bay/4-.08,2.9,i%3===0 ? 0x325e7b : 0x184160);
      body.band(x,deck-.86,.085,bay/4-.08,.16,0x649db4);
      body.box(x-bay/8,deck/2,.12,i%4===0 ? .44 : .09,deck,.4,cream);
    }
    for (const x of [-width/2,width/2]) {
      body.box(x,deck-1.58,-depth/2,.13,2.94,depth,0x214868);
      for (const y of [deck,deck-3.16]) body.box(x,y,-depth/2,.5,.34,depth,cream);
      for (let k=0;k<6;k++) body.box(x,deck/2,-depth*(k+.5)/6,.4,deck,.25,cream);
    }
  }
  body.box(0,base-.45,-.01,width,.9,.42,rim);
  body.box(0,base+.05,-.01,width,.16,.43,cream);
  body.box(0,base+1.12,-.14,width,.11,.11,steel);
  body.box(0,(back+base)/2,-depth+.24,width,back-base,.48,0x627182);
  for (let i=0; i<rows; i++) {
    const y = base+step*i, z = -.88-run*i;
    body.box(0,(y+base)/2,z,width,y-base+.18,run,0x63697b);
    body.box(0,y+.08,z,width,.11,run,0xb7bbb8);
    for (let j=0; j<spans; j++) {
      const x = (j-(spans-1)/2)*bay;
      const v = ((i*5+j)%8)/8;
      crowd.band(x,y+.73,z-.06,bay-1.16,1.25,0xffffff,0,v+.001,(bay-1.16)/34,v+.124);
    }
  }
  panels.band(0,base-.5,.22,width,.93,0xffffff,0,0,Math.round(width/30),1);
  const eave = high-.26, rear = high-1.68, reach = depth+1.25;
  body.box(0,rear-.76,-depth+.16,width,1.72,.32,steel);
  body.box(0,(rear+eave)/2,-depth/2+.625,width+.6,.32,reach,white,eave-rear);
  body.box(0,eave-.2,1.25,width+.72,.54,.32,cream);
  body.box(0,eave-.51,1.25,width+.72,.13,.34,rim);
  body.box(0,eave-.64,1.25,width+.72,.1,.32,0xffc538);
  for (let k=1; k<6; k++) {
    const t = k/6;
    body.box(0,rear+(eave-rear)*t+.17,t*reach-depth,width,.035,.12,0xc5ced0);
  }
  for (let i=0; i<=spans; i++) {
    const x = (i-spans/2)*(width-.54)/spans;
    for (const z of [-depth+.52,-1.28]) {
      const h = z < -2 ? rear : eave-.23;
      body.box(x,(h+base)/2,z,.26,h-base,.31,cream);
    }
    body.box(x,base+.57,-.14,.1,1.12,.1,steel);
    body.box(x,(rear+eave)/2-.45,-depth/2+.625,.39,.53,reach,steel,eave-rear);
    body.box(x,rear-1.74,-depth/2,.19,.2,depth,0x8496a2,.74);
    const n = Math.round(depth/2);
    for (let k=0; k<n; k++) {
      const t = (k+.5)/n;
      body.box(x,rear-1.1+t,-depth+t*depth,.12,.16,depth/n,cream,(k%2 ? 1 : -1)*(1.25+.54*t));
    }
    if (i===spans || width<58) continue;
    for (let k=1; k<4; k++) body.box(x+bay*k/4,(rear+eave)/2+.19,-depth/2+.625,.09,.095,reach,0xccd4d3,eave-rear);
    if (i%2===0) pennant(body,x+1,eave,1,1.68);
  }
  for (const x of [-width/2,width/2]) {
    body.box(x,base+(back-base)/2+.42,-depth/2,.2,.78,depth,cream,base-back);
    body.box(x,base+(back-base)/2+1,-depth/2,.08,.12,depth,steel,base-back);
  }
  group.add(body.mesh(mats.solid,'Cobertura e arquibancada'),crowd.mesh(mats.spectators,'Torcida'),panels.mesh(mats.panels,'Faixa'));
  return group;
}

export function grandstands(route: CircuitRoute, ground: CircuitGround, mats: EventMaterials) {
  const stands = new T.Group();
  stands.name = 'Arquibancadas';
  for (const { ring, y, height, osm } of route.pack.track.stands) {
    const [first, last] = osm === 138420844 ? [1,2] : [0,1];
    const a=ring[last], b=ring[first];
    const front = frontage(a,b,y,'Tribuna '+osm);
    const depth = Math.max(...ring.map(([x,z]) => Math.abs((x-a[0])*(b[1]-a[1])-(z-a[1])*(b[0]-a[0]))/front.width));
    stands.add(tribune({ ...front, high: height, depth },mats));
  }
  for (const [start,end,offset,depth,high,name] of [
    [3880,3978,20,15,13,'Arquibancada A · Norte'], [3982,4048,21,15,13,'Arquibancada A · Curva'],
    [4056,4120,18,15,13,'Arquibancada A · Sul'], [4128,4254,15,16,14,'Reta dos boxes'],
    [3276,3304,44,15,13,'Junção'], [3328,3388,40,15,13,'Saída da Junção'],
  ] as const) {
    const point = (s: number) => {
      const [x,z] = route.track.point(Math.round(s/route.pack.track.step),-offset);
      return [x-circuitOrigin.x,z-circuitOrigin.z];
    };
    const a=point(end), b=point(start);
    const y = Math.max(...[a,b].map(([x,z]) => ground.height(x+circuitOrigin.x,z+circuitOrigin.z))) - circuitOrigin.y;
    stands.add(tribune({ ...frontage(a,b,y,name), high, depth },mats));
  }
  return stands;
}
