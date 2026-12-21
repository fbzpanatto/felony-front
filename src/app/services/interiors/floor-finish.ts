import * as T from 'three';
import type { FloorPlan } from './floor-plan';

const resolution = 96;

export function floorFinish(plan: FloorPlan): T.Mesh {
  const { width,depth } = plan;
  const canvas = document.createElement('canvas');
  canvas.width = width*resolution;
  canvas.height = depth*resolution;
  const c = canvas.getContext('2d')!;
  c.translate(canvas.width/2,canvas.height/2);
  c.scale(resolution,resolution);
  let seed = 173;
  const rand = () => (seed = seed*16807 % 2147483647)/2147483647;
  const fill = (color:string,x:number,z:number,w:number,d:number) => {
    c.fillStyle = color;
    c.fillRect(x,z,w,d);
  };
  const frame = (color:string,w:number,d:number,inset:number,line:number) => {
    c.lineWidth = line;
    c.strokeStyle = color;
    c.strokeRect(-w/2+inset,-d/2+inset,w-2*inset,d-2*inset);
  };
  const diamond = (x:number,z:number,size:number,color:string) => {
    c.save();
    c.translate(x,z);
    c.rotate(Math.PI/4);
    fill(color,-size/2,-size/2,size,size);
    c.restore();
  };
  fill('#604039',-width/2,-depth/2,width,depth);
  for (let z=-depth/2;z<depth/2;z+=.25) {
    for (let x=-width/2-rand()*2.5;x<width/2;) {
      const w = 1.4+rand()*1.9;
      const tone = 36+Math.round(rand()*9);
      fill('hsl(24 39% '+tone+'%)',x,z,w-.012,.24);
      fill('#f6c08470',x,z,w,.012);
      for (let i=0;i<14;i++) {
        const start = rand()*.85;
        fill(i%3 ? '#46212c22' : '#ffdfa92b',x+start*w,z+rand()*.23,rand()*(1-start)*w,.006+rand()*.012);
      }
      x += w;
    }
  }
  for (const { finish,color,x,z,w,d } of plan.floors) {
    c.save();
    c.translate(x,z);
    c.beginPath();
    c.rect(-w/2,-d/2,w,d);
    c.clip();
    fill('#'+color.toString(16).padStart(6,'0'),-w/2,-d/2,w,d);
    if (finish==='tile' || finish==='stone') {
      const step = finish==='tile' ? .43 : 1.5;
      for (let i=-w/2;i<w/2;i+=step) for (let j=-d/2;j<d/2;j+=step) {
        fill(rand()>.5 ? '#ffffdc18':'#44344912',i,j,step,step);
        c.strokeStyle = '#46363e55';
        c.lineWidth = .012;
        c.strokeRect(i,j,step,step);
        if (finish==='tile') diamond(i,j,.09,'#365455');
      }
      if (finish==='stone') {
        for (const side of [-1,1]) fill('#dbcba599',side*1.13,-1.42,.06,5.5);
        for (let i=0;i<9;i++) fill('#dbcba599',-1.14+i*.27,-1.48,.16,.06);
      }
    } else {
      frame('#442f34',w,d,.04,.08);
      frame('#f1bb76',w,d,.1,.04);
      frame('#f1bb76',w,d,.24,.02);
      for (let s=-1;s<=1;s+=2) {
        for (let i=-w/2+.2;i<w/2-.18;i+=.16) diamond(i,s*(d/2-.17),.066,'#ffd998');
        for (let i=-d/2+.32;i<d/2-.25;i+=.16) diamond(s*(w/2-.17),i,.066,'#ffd998');
      }
      if (finish==='rug') {
        for (const [size,tint] of [[1.42,'#e8ad62'],[1.33,'#23484c'],[.89,'#cf6847'],[.75,'#622f37']] as const) {
          diamond(0,0,size,tint);
        }
        for (const i of [-1,1]) for (const j of [-1,1]) {
          diamond(.78*i,.84*j,.32,'#482934');
          diamond(.78*i,.84*j,.19,'#ffd59b');
        }
      }
      for (let j=-d/2;j<d/2;j+=.025) fill('#2e19311a',-w/2,j,w,.012);
    }
    c.restore();
  }
  for (const part of [...plan.furniture,...plan.walls]) {
    const { x,z,w,d } = part;
    if (!w) continue;
    const spread = 'model' in part ? .21 : .12;
    for (let i=1;i<=12;i++) {
      const pad = spread*i/12;
      c.fillStyle = '#21142b15';
      c.beginPath();
      c.roundRect(x-w/2-pad,z-d/2-pad,w+pad*2,d+pad*2,pad+.04);
      c.fill();
    }
    c.save();
    c.translate(x-w/2,z-d/2);
    c.transform(1,0,-.18,1,0,0);
    fill('#21193455',0,0,w,d+.14);
    c.restore();
  }
  for (let i=0;i<24;i++) frame('#160e2512',width,depth,i*.017,.036);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const floor = new T.Mesh(new T.PlaneGeometry(width,depth),new T.MeshLambertMaterial({ map }));
  floor.rotation.x = -Math.PI/2;
  return floor;
}
