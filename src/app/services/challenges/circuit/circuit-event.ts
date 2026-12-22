import * as T from 'three';
import { mulberry32 } from '../../../models/utils';
import { enamel, Structure } from './circuit-structure';
import { circuitBanners } from './circuit-livery';

function canvas(width: number, height: number) {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  return image.getContext('2d')!;
}

function paint(ctx: CanvasRenderingContext2D) {
  const map = new T.CanvasTexture(ctx.canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  map.wrapS = T.RepeatWrapping;
  return enamel(map);
}

function spectators() {
  const ctx = canvas(2048,512), random = mulberry32(138420844);
  const jerseys = ['#2273cb','#ffdb37','#fff4cd','#118863','#fc5042','#102957','#ffc933','#90c3ec'];
  const skin = ['#db9c75','#915745','#ffcc9d','#b5724e'];
  const pick = (colors: string[]) => colors[Math.floor(random()*colors.length)];
  for (let row=0; row<8; row++) for (let i=0; i<64; i++) {
    const x = i*32+16, y = row*64+63;
    ctx.fillStyle = pick(['#186496','#569cc2','#18507a']);
    ctx.fillRect(x-14,y-18,28,18);
    if (random()<.1) continue;
    const t = random()*8;
    ctx.fillStyle = '#152440';
    ctx.fillRect(x-9,y-51+t,18,22);
    ctx.fillStyle = pick(skin);
    ctx.fillRect(x-7,y-46+t,14,15);
    const shirt = pick(jerseys);
    ctx.fillStyle = shirt;
    ctx.fillRect(x-11,y-30+t,22,30-t);
    ctx.fillRect(x-14,y-27+t,28,10);
    ctx.fillStyle = '#ffffff66';
    ctx.fillRect(x-11,y-30+t,17,3);
    if (random()>.44) {
      ctx.fillStyle = pick(jerseys);
      ctx.fillRect(x-9,y-52+t,18,7);
      ctx.fillRect(x-9,y-46+t,21,3);
    }
    if (random()>.88) {
      ctx.fillStyle = shirt;
      ctx.fillRect(x+10,y-56,5,33);
    }
  }
  const material = paint(ctx);
  material.alphaTest = .42;
  return material;
}

const signs = ['AUTÓDROMO JOSÉ CARLOS PACE', 'SÃO PAULO', 'INTERLAGOS', 'BRASIL'];
function lettering() {
  const ctx = canvas(2048,1024);
  ctx.textAlign = 'center';
  for (const [i,line] of signs.entries()) {
    ctx.fillStyle = ['#174270','#055f58','#123568','#156263'][i];
    ctx.fillRect(0,i*128,2048,128);
    ctx.fillStyle = '#fffef6';
    ctx.font = 'italic 900 106px sans-serif';
    ctx.fillText(line,1024,i*128+102,1900);
    ctx.fillStyle = '#ffd833';
    ctx.fillRect(0,i*128+121,2048,7);
    for (const side of [0,1]) for (let j=0; j<5; j++) {
      ctx.fillStyle = j===4 ? '#fddc2d' : '#18c997';
      ctx.beginPath();
      const u = side*1800+j*36;
      ctx.moveTo(u,i*128+120);
      ctx.lineTo(u+80,i*128);
      ctx.lineTo(u+104,i*128);
      ctx.lineTo(u+24,i*128+120);
      ctx.fill();
    }
  }
  ctx.font = 'italic 900 103px sans-serif';
  for (let i=0; i<64; i++) {
    const x = i%16*128, y = 512+128*Math.floor(i/16);
    ctx.fillStyle = '#12233d';
    ctx.fillRect(x,y,128,128);
    ctx.fillStyle = '#ffde3c';
    ctx.fillText(String(i+1).padStart(2,'0'),x+64,y+101,120);
  }
  return paint(ctx);
}

export function eventMaterials() {
  return { solid: enamel(), panels: circuitBanners(), spectators: spectators(), numbers: lettering() };
}

export type EventMaterials = ReturnType<typeof eventMaterials>;

export function sign(batch: Structure, line: number, x: number, y: number, z: number, w: number, h: number) {
  batch.band(x,y,z,w,h,0xffffff,0,1-(line+1)/8+.001,1,1-line/8-.001);
}

export function pennant(batch: Structure, x: number, y: number, z: number, size: number) {
  batch.box(x,y+size*1.25,z,.055,2.5*size,.055,0xc0cccf);
  const low = y+1.5*size, high = low+size, mid = (low+high)/2;
  const r = x+1.48*size;
  batch.face([x,low,z],[r,low-.12,z+.3],[r,high-.12,z+.3],[x,high,z],0x00ae5d);
  batch.face([x+.1,mid,z+.05],[(x+r)/2,low+.012,z+.18],[r-.1,mid-.12,z+.33],[(x+r)/2,high-.13,z+.18],0xffdf27);
  batch.band((x+r)/2,mid-.06,z+.28,size*.4,size*.39,0x154493);
}
