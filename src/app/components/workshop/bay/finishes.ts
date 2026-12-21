import * as T from 'three';

type Brush = CanvasRenderingContext2D;
const finishes = new Map<string,T.Mesh>();
const plane = new T.PlaneGeometry();

export function surface(parent: T.Object3D, id: string, width: number, height: number,
                        paint: (ctx: Brush) => void, density = 128): T.Mesh {
  let source = finishes.get(id);
  if (!source) {
    const canvas = document.createElement('canvas');
    canvas.width = width*density;
    canvas.height = height*density;
    const c = canvas.getContext('2d')!;
    c.scale(density,density);
    c.translate(width/2,height/2);
    paint(c);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    source = new T.Mesh(plane,new T.MeshBasicMaterial({map}));
    source.scale.set(width,height,1);
    finishes.set(id,source);
  }
  const mesh = source.clone();
  parent.add(mesh);
  return mesh;
}

function weather(c: Brush, width: number, height: number) {
  let seed = 37;
  const rand = () => (seed = seed*16807 % 2147483647)/2147483647;
  for (let i=0;i<width*height*75;i++) {
    c.fillStyle = i%2 ? '#07152836' : '#ece5d32c';
    c.fillRect((rand()-.5)*width,(rand()-.5)*height,rand()**4*.085+.006,.006+rand()*.014);
  }
}

function haze(c: Brush,x:number,y:number,w:number,h:number,tint:string) {
  c.save();
  c.translate(x,y);
  c.scale(w,h);
  const gradient = c.createRadialGradient(0,0,0,0,0,1);
  gradient.addColorStop(0,tint);
  gradient.addColorStop(1,tint.slice(0,7)+'00');
  c.fillStyle = gradient;
  c.fillRect(-1,-1,2,2);
  c.restore();
}

export function concrete(c: Brush) {
  c.fillStyle = '#1b222f';
  c.fillRect(-8,-8,16,16);
  for (let i=-6;i<=5;i++) for (let j=-6;j<=5;j++) {
    const x = i*1.4, z = j*1.4;
    c.fillStyle = ['#444e5c','#47515f','#454e5a'][Math.abs(i*7+j*5)%3]!;
    c.fillRect(x,z,1.39,1.39);
    c.fillStyle = '#c2d2d033';
    c.fillRect(x,z,1.39,.012);
    c.fillRect(x,z,.012,1.39);
  }
  haze(c,0,0,5.6,4.8,'#8d9fa699');
  for (const side of [-1,1]) {
    c.fillStyle = '#131b28';
    c.fillRect(-1.7,side*3.13-.16,3.4,.32);
    c.fillRect(side*1.67-.045,-3.06,.09,6.12);
    c.fillStyle = '#f3b546';
    c.fillRect(side*1.67-.026,-3.22,.052,6.44);
    c.save();
    c.translate(0,side*3.13);
    c.transform(1,0,-.58,1,0,0);
    for (let i=-6;i<=6;i++) c.fillRect(i*.25-.064,-.13,.129,.26);
    c.restore();
    c.fillStyle = '#d5dbd4';
    for (let i=-2;i<=2;i++) c.fillRect(side*1.83,-.14+i*1.35,.037,.28);
    c.fillStyle = '#1d2733';
    c.fillRect(side*2.65-.12,-2.31,.24,4.62);
    for (let j=0;j<72;j++) {
      c.fillStyle = j%12===0 ? '#a1acb5' : '#626e7d';
      c.fillRect(side*2.65-.115,-2.3+j*.064,.23,.019);
    }
    haze(c,0,side*4.7,7,1.2,'#061121fa');
    haze(c,side*4.55,0,1.5,7,'#071126ea');
    haze(c,side*2.45,side*3.9,1.3,.93,'#090d1caa');
  }
  c.save();
  c.transform(1,-.42,.22,1,0,0);
  for (let i=0;i<5;i++) {
    c.fillStyle = '#aadfff19';
    c.fillRect(-3.2,-2.8+i*1.08,5.55,.99);
  }
  c.restore();
  for (const x of [-.82,.82]) {
    c.fillStyle = '#090e171c';
    for (let i=0;i<6;i++) c.fillRect(x-.15+i*.052,2.9,.036,2.3);
  }
  weather(c,16,16);
}

export function shutter(c: Brush) {
  const sheen = c.createLinearGradient(-2,0,2,0);
  sheen.addColorStop(0,'#283441');
  sheen.addColorStop(.45,'#526275');
  sheen.addColorStop(1,'#283544');
  c.fillStyle = sheen;
  c.fillRect(-2,-2,4,4);
  c.fillStyle = '#bb3940';
  c.fillRect(-2,-.08,4,.44);
  c.fillStyle = '#e57850';
  c.fillRect(-2,.4,4,.06);
  c.save();
  c.transform(1,0,-.22,1,0,0);
  c.fillStyle = '#f3e4cc';
  c.font = '900 1.12px Arial';
  c.textAlign = 'center';
  c.fillText('01',0,.33);
  c.restore();
  for (let i=0;i<23;i++) {
    c.fillStyle = '#0d16288c';
    c.fillRect(-2,-2+i*.18,4,.026);
    c.fillStyle = '#b1d8fe55';
    c.fillRect(-2,-1.971+i*.18,4,.009);
  }
  haze(c,0,2.17,3,.95,'#0b1023dd');
  weather(c,4,4);
}

export function mural(c: Brush) {
  c.fillStyle = '#152336';
  c.fillRect(-2.1,-1,4.2,2);
  haze(c,0,-.9,2.8,1.8,'#5a829ea0');
  c.save();
  c.transform(1,0,-.29,1,0,0);
  for(const side of [-1,1]) {
    c.fillStyle = '#ce2b40';
    c.fillRect(side*2-.64,-.24,1.28,.33);
    c.fillStyle = '#f08b50';
    c.fillRect(side*2-.64,.13,1.28,.06);
  }
  c.textAlign = 'center';
  c.font = '1000 .50px Arial';
  c.fillStyle = '#edf7ff';
  c.fillText('FELONY',0,.17);
  c.fillStyle = '#ffa652';
  c.font = '900 .14px Arial';
  c.fillText('M O T O R   W O R K S',0,.41);
  c.restore();
  weather(c,4.2,2);
}
