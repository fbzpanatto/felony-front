import * as T from 'three';
import type { RoadSection } from '../places/real-road/real-road';
import { enamel, Structure, type XYZ } from './circuit/circuit-structure';
import type { MountainRoute } from './mountain/campos-route';
import { sectorGates } from './sectors';

const navy = '#122038', red = '#e32236', white = '#fffaf0', yellow = '#ffd14a';

/** One timing board per third of the sheet. The bottom left corner stays white for plain colours. */
function paint() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center';
  for (let i = 0; i < 3; i++) {
    const x = i * 1024 / 3, w = 1024 / 3;
    ctx.fillStyle = white;
    ctx.fillRect(x,0,w,128);
    ctx.fillStyle = red;
    ctx.fillRect(x+7,7,w-14,114);
    ctx.fillStyle = navy;
    ctx.fillRect(x+7,7,108,114);
    ctx.lineWidth = 9;
    ctx.strokeStyle = yellow;
    ctx.beginPath();
    ctx.arc(x+61,69,34,0,Math.PI*2);
    ctx.moveTo(x+61,46);
    ctx.lineTo(x+61,69);
    ctx.lineTo(x+77,78);
    ctx.stroke();
    ctx.fillStyle = yellow;
    ctx.fillRect(x+52,17,18,11);
    ctx.fillStyle = white;
    ctx.font = 'italic 1000 40px sans-serif';
    ctx.fillText('SETOR',x+182,79,112);
    ctx.fillStyle = yellow;
    ctx.font = 'italic 1000 108px sans-serif';
    ctx.fillText(String(i+1),x+281,103,80);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return enamel(map);
}

let material: T.Material | undefined;
export const sectorPanels = () => material ??= paint();

export function at(s: RoadSection, transverse: number, h: number, forward = 0): XYZ {
  return [s.p.x + s.tz * transverse + s.tx * forward, s.p.y + h, s.p.z - s.tx * transverse + s.tz * forward];
}

function board(batch: Structure, s: RoadSection, d: number, sector: number, ground: (x: number, z: number) => number) {
  const low = 1.25, high = 2.3, dark = 0x122438;
  const a = (m: number, y: number, z = 0) => at(s, d + m, y, z);
  for (const m of [-1.05,1.05]) {
    const [x,,z] = a(m,0,.06);
    const foot = Math.min(0, ground(x,z) - s.p.y) - .3;
    batch.box(...a(m,(foot+high)/2,.06),.1,high-foot,.1,dark);
  }
  batch.face(a(1.4,low,.02),a(-1.4,low,.02),a(-1.4,high,.02),a(1.4,high,.02),dark);
  batch.face(a(1.4,high),a(-1.4,high),a(-1.4,high+.13),a(1.4,high+.13),0xffba26);
  batch.face(a(1.4,low),a(-1.4,low),a(-1.4,high),a(1.4,high),0xffffff,(sector-1)/3,0,sector/3,1);
}

/** Stands a pair of boards, `reach` past the road edge, where a sector ends inside this tile. */
export function sectorTile(tile: T.Group, route: Pick<MountainRoute, 'course' | 'sections'>, spans: readonly number[],
  reach: number, ground: (x: number, z: number) => number): RoadSection[] {
  const { course: { gates }, sections } = route;
  const batch = new Structure(), ends: RoadSection[] = [];
  sectorGates(gates.length).slice(0,-1).forEach((gate, n) => {
    const [x, z] = gates[gate];
    const past = (s: RoadSection) => (x-s.p.x)*s.tx + (z-s.p.z)*s.tz;
    const span = spans.find(i => Math.hypot(x-sections[i].p.x,z-sections[i].p.z) <= 12
      && past(sections[i]) >= 0 && past(sections[i+1]) < 0);
    if (span === undefined) return;
    const s = sections[span];
    for (const side of [-1,1]) board(batch, s, side * (s.radius + reach), n+1, ground);
    ends.push(s);
  });
  if (ends.length) tile.add(batch.mesh(sectorPanels(), 'Placas de setor'));
  return ends;
}
