import * as T from 'three';
import { enamel } from '../circuit/circuit-structure';

const red = '#e32236', green = '#047258', navy = '#122038', white = '#fffaf0', yellow = '#ffd14a';

function paint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  function stripe(x: number, y: number, width: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(x+width,y);
    ctx.lineTo(x+width-74,y+128);
    ctx.lineTo(x-74,y+128);
    ctx.fill();
  }
  for (const [row, title] of ['FAFE    /    PORTUGAL','FAFE    /    META','RALLY      FAFE','PEDRA SENTADA','PEREIRA','CONFURCO','VILA POUCA'].entries()) {
    const y = row * 128;
    ctx.fillStyle = row === 2 ? red : row >= 3 ? yellow : navy;
    ctx.fillRect(0,y,1024,128);
    stripe(78,y,55,green);
    stripe(143,y,40,red);
    for (let k = 0; k < 3; k++) stripe(918 + 38*k,y,23,row === 2 ? white : row >= 3 ? navy : red);
    ctx.fillStyle = row >= 3 ? navy : white;
    ctx.font = 'italic 1000 101px sans-serif';
    ctx.fillText(title,495,y+101,706);
    if (row === 1) {
      for (let i=0; i<5; i++) for (let j=0; j<4; j++) {
        ctx.fillStyle = (i+j)%2 ? navy : white;
        ctx.fillRect(864+i*32,y+j*32,32,32);
      }
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const panels = enamel(map);
  panels.alphaTest = .48;
  return { panels, solid: enamel() };
}

let materials: ReturnType<typeof paint> | undefined;
export const fafeLivery = () => materials ??= paint();
