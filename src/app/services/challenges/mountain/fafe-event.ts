import * as T from 'three';
import { Structure, type XYZ } from '../circuit/circuit-structure';
import type { RoadSection } from '../../places/real-road/real-road';
import { FAFE_VERGE } from './fafe-contact';
import { FafeTape } from './fafe-tape';
import { spectatorZones } from './fafe-spectators';
import { fafeLivery } from './fafe-livery';
import type { MountainRoute } from './campos-route';
import { sectorGates } from '../rally-sectors';
import { onChunkView } from '../../graphics/chunk-view-cull';

const red = 0xe82338, white = 0xfff8df, navy = 0x122438, amber = 0xffba26;

function at(s: RoadSection, transverse: number, h: number, forward = 0): XYZ {
  return [s.p.x + s.tz * transverse + s.tx * forward, s.p.y + h, s.p.z - s.tx * transverse + s.tz * forward];
}

function gate(tile: T.Group, s: RoadSection, finish: boolean) {
  const frame = new Structure(), panel = new Structure();
  const { panels, solid } = fafeLivery();
  const width = s.radius + FAFE_VERGE + .53;
  for (const side of [-1,1]) {
    const x = width * side;
    frame.box(x,1.85,0,.69,5.1,1.15,navy);
    frame.box(x,1.05,.01,.77,3.5,1.18,finish ? red : 0x087a55);
    for (let j=0;j<3;j++) frame.box(x,3+j*.26,0,.73,.12,1.24,white);
    frame.box(x,.26,0,1.02,1.6,1.46,navy);
  }
  frame.box(0,4.72,0,width*2+1.06,1.37,1.35,navy);
  frame.box(0,4.08,0,width*2+.95,.085,1.43,red);
  const v = finish ? .75 : .875;
  panel.band(0,4.77,.685,width*2+.82,1.16,0xffffff,0,v+.002,1,v+.123);
  const arch = new T.Group();
  arch.position.copy(s.p);
  arch.rotation.y = Math.atan2(-s.tx,-s.tz);
  arch.add(frame.mesh(solid,'Fafe · Pórtico'), panel.mesh(panels, finish ? 'Meta' : 'Largada'));
  tile.add(arch);
  onChunkView(tile, camera => arch.visible = !(camera instanceof T.OrthographicCamera));
}

function chevron(batch: Structure, s: RoadSection, side: number) {
  const d = side * (s.radius + FAFE_VERGE + .68);
  const a = (x: number,y: number,z = 0) => at(s, d + side*x, y, z);
  batch.box(...a(0,.45,.13),.105,2.1,.105,navy);
  batch.face(a(-.64,.92),a(.64,.92),a(.64,1.96),a(-.64,1.96),amber);
  for (const y of [.99,1.89]) batch.face(a(.51,y,-.016),a(.03,y,-.016),a(-.49,1.44,-.016),a(-.01,1.44,-.016),navy);
}

function pennant(batch: Structure, s: RoadSection, d: number, base: number) {
  const side = Math.sign(d);
  const a = (m: number,y: number) => at(s,d+side*m,base+y,m*.38);
  batch.box(...a(0,1.5),.065,4.8,.065,0xe9e5d5);
  batch.face(a(0,2.7),a(.72,2.58),a(.72,3.78),a(0,3.9),0x008552);
  batch.face(a(.72,2.58),a(1.86,2.71),a(1.86,3.91),a(.72,3.78),red);
  batch.face(a(.48,3.2),a(.72,2.93),a(.97,3.2),a(.72,3.47),0xffcc24);
}

function sectorBoards(poles: Structure, boards: Structure, route: MountainRoute, s: RoadSection, sector: number) {
  for (const side of [-1,1]) {
    const d = side * 7.9, low = 1.25, high = 2.3;
    const a = (m: number, y: number, z = 0) => at(s, d + m, y, z);
    for (const m of [-1.05,1.05]) {
      const [x,,z] = a(m,0,.06);
      const foot = Math.min(0, route.terrainHeight(x,z) - s.p.y) - .3;
      poles.box(...a(m,(foot+high)/2,.06),.1,high-foot,.1,navy);
    }
    poles.face(a(1.4,low,.02),a(-1.4,low,.02),a(-1.4,high,.02),a(1.4,high,.02),navy);
    poles.face(a(1.4,high),a(-1.4,high),a(-1.4,high+.13),a(1.4,high+.13),amber);
    boards.face(a(1.4,low),a(-1.4,low),a(-1.4,high),a(1.4,high),0xffffff,(sector-1)/3,0,sector/3,.125);
    const [x,,z] = at(s,side*9.8,0);
    pennant(poles,s,side*9.8,route.terrainHeight(x,z)-s.p.y);
  }
}

export function buildJumpBanks(route: MountainRoute) {
  const base = route.terrainHeight, jump = route.stage!.jump;
  route.terrainHeight = (x, z, near = route.sample(x,z)) => {
    const y = base(x,z,near), d = near.offset;
    if (d < 6 || d > 34 || Math.abs(near.along - jump) > 92) return y;
    const rise = T.MathUtils.smoothstep(d, 6, 13) * (1 - T.MathUtils.smoothstep(d, 13, 34));
    const bank = 1 - T.MathUtils.smoothstep(Math.abs(near.along - jump), 35, 92);
    return y + rise * bank * (2.35 + .52 * Math.sin(x*.34 + z*.17));
  };
}

export function rallyTile(tile: T.Group, route: MountainRoute, spans: number[]) {
  const stage = route.stage;
  if (!stage) return;
  const { panels, solid } = fafeLivery();
  const edge = new Structure(), banners = new Structure(), tape = new FafeTape();
  const sections = route.sections, finish = sections.at(-1)!.meters;
  const zones = spectatorZones(route);
  const warnings = [stage.jump, stage.pereira, stage.confurco[0], stage.vila[0]];
  const gates = route.course.gates;
  const sectors = sectorGates(gates.length).slice(0,-1).map(gate => gates[gate]);
  let signs = false;
  for (const i of spans) {
    const s = sections[i], next = sections[i+1], m = s.meters;
    if (m >= finish || i === 0) continue;
    if (m <= 10 && next.meters > 10) gate(tile,s,false);
    if (next.meters === finish) gate(tile,next,true);
    const before = sections[Math.max(0,i-7)], after = sections[Math.min(sections.length-1,i+7)];
    const turn = before.tz * after.tx - before.tx * after.tz;
    const festival = zones.some(point => Math.abs(point-m)<68);
    const beat = (spacing: number) => Math.floor(m/spacing) !== Math.floor(next.meters/spacing);
    for (const side of [-1,1]) {
      const outside = turn * side < -.31;
      tape.add(edge,s,next,side,festival,outside);
      if (outside && beat(7)) chevron(edge,s,side);
      if (!festival) continue;
      if (beat(24)) {
        const reach = side * 9.8;
        const [x,,z] = at(s,reach,0);
        if (route.sample(x,z).offset>6) pennant(edge,s,reach,route.terrainHeight(x,z)-s.p.y);
      }
      if (beat(15)) {
        const a = sections[Math.min(i+5,sections.length-1)], v = .625, b = side * (s.radius + FAFE_VERGE + .1);
        if (a.meters-m < 4 || Math.abs(turn) > .54) continue;
        banners.face(at(s,b,-.17),at(a,b,-.17),at(a,b,.72),at(s,b,.72),0xffffff,side < 0 ? 1 : 0,v+.004,side < 0 ? 0 : 1,v+.121);
        signs = true;
      }
    }
    sectors.forEach(([x,z], n) => {
      const reach = (x-s.p.x)*s.tx + (z-s.p.z)*s.tz;
      if (Math.hypot(x-s.p.x,z-s.p.z) > 12 || reach < 0 || (x-next.p.x)*next.tx + (z-next.p.z)*next.tz >= 0) return;
      sectorBoards(edge,banners,route,s,n+1);
      signs = true;
    });
    warnings.forEach((station,row) => {
      if (station - 74 < m || station - 74 >= next.meters) return;
      const d = -8.3, u = 1 - (row + 4)/8;
      for (const x of [-1.6,1.6]) edge.box(...at(s,d+x,.45),.1,2.35,.1,navy);
      banners.face(at(s,d+2.3,1.02),at(s,d-2.3,1.02),at(s,d-2.3,1.96),at(s,d+2.3,1.96),0xffffff,0,u+.002,1,u+.123);
      signs = true;
    });
  }
  tape.attach(tile, edge, solid);
  if (signs) tile.add(banners.mesh(panels, 'Fafe · Sinalização'));
}
