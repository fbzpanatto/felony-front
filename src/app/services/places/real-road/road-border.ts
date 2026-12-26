import { Color, MathUtils } from 'three';
import { RAIL_OFFSET, type RoadSection } from './real-road';

export interface EdgePaint {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

export interface StripCut {
  from: number;
  to: number;
  close?: 'start' | 'end';
  wall?: Color;
}

export type Strip = (a: number, b: number, c: number, d: number, color: Color, lift: number, top: number, reverse: boolean, endLift?: number, endTop?: number, endColor?: Color, cut?: StripCut) => void;
export const kerb = new Color(0xc2bcb0);
export const kerbFace = new Color(0x928579);
export const walk = new Color(0xb1a89a);
const startWalk = new Color(), endWalk = new Color();
const base = new Color(0x77746e);
const cement = new Color(0xa6a59f);
const coping = new Color(0xc5c3b8);

export interface StreetHeights {
  level?: (x: number, z: number, near?: number) => number;
  flatWalk?: boolean;
  /** Sections whose own height is final. */
  settled?: (section: RoadSection) => boolean;
  /** Kerbs come as whole lines, and a parapet closes where its line starts and ends. */
  lines?: boolean;
}

/** Street height at an offset of a section. A flat walk keeps the height of its kerb. */
export function streetHeight(s: RoadSection, offset: number, streets?: StreetHeights): number {
  const edge = s.radius + RAIL_OFFSET;
  if (!streets?.level || Math.abs(offset) > edge + 1.5 || streets.settled?.(s)) return s.p.y;
  const at = streets.flatWalk ? MathUtils.clamp(offset,-edge,edge) : offset;
  return streets.level(s.p.x + s.tz*at, s.p.z - s.tx*at, s.p.y);
}

export function bridgeBarrier(a: RoadSection, b: RoadSection, side: number, strip: Strip) {
  const x = side * (a.radius + RAIL_OFFSET), z = side * (b.radius + RAIL_OFFSET);
  const outer = side * .44;
  strip(x,x,z,z,base,-.04,.23,side < 0);
  strip(x,x+side*.18,z,z+side*.18,cement,.23,.55,side < 0);
  strip(x+side*.18,x+side*.23,z+side*.18,z+side*.23,cement,.55,1,side < 0);
  strip(x+side*.23,x+outer,z+side*.23,z+outer,coping,1,1,side < 0);
  strip(x+outer,x+outer,z+outer,z+outer,base,1,-.85,side < 0);
}

export interface WalkAccess {
  weight(s: RoadSection, side: -1 | 1, surface?: Color): number;
  floor(x: number, z: number): number;
  /** Carries the wall below the walk down to the ground at its own foot. */
  footed?: boolean;
}

function bankBase(s: RoadSection, edge: number, side: -1 | 1, access?: WalkAccess): number {
  if (!access || s.layout.structure !== 'road') return -1.1;
  // Project the mid-slope drop to the foot of the bank to block grazing light.
  const d = edge + side * 12, foot = edge + side * .4;
  const drop = Math.min(-1.1, 2 * (access.floor(s.p.x + d*s.tz, s.p.z - d*s.tx) - s.p.y));
  return access.footed ? Math.min(drop, access.floor(s.p.x + foot*s.tz, s.p.z - foot*s.tx) - s.p.y - .4) : drop;
}

export function sidewalk(a: RoadSection, b: RoadSection, side: -1 | 1, strip: Strip,
                         width: (s: RoadSection, side: -1 | 1) => number,
                         parapet?: (x: number, z: number) => number, access?: WalkAccess, ends: readonly ('start' | 'end')[] = []) {
  const x = side * (a.radius + RAIL_OFFSET), z = side * (b.radius + RAIL_OFFSET);
  const u = x + side * width(a,side), v = z + side * width(b,side);
  const lip = side * .19;
  const h = parapet?.(a.p.x + x*a.tz, a.p.z - x*a.tx) ?? 0;
  const k = parapet?.(b.p.x + z*b.tz, b.p.z - z*b.tx) ?? 0;
  startWalk.setRGB(-1,0,0);
  endWalk.setRGB(-1,0,0);
  const wa = h ? 0 : access?.weight(a,side,startWalk) ?? 0;
  const wb = k ? 0 : access?.weight(b,side,endWalk) ?? 0;
  const ca = .16 - .105*wa, cb = .16 - .105*wb;
  const ya = .135 - .075*wa, yb = .135 - .075*wb;
  strip(x,x,z,z,kerbFace,0,ca,side < 0,0,cb);
  strip(x,x+lip,z,z+lip,kerb,ca,ca,side < 0,cb,cb);
  const apron = wa > 0 || wb > 0;
  strip(x+lip,u,z+lip,v,apron ? startWalk : walk,ca,ya,side < 0,cb,yb,apron ? endWalk : walk);

  // Only extend the walk inside the gate. The curb easing spans a wider area.
  const insideA = startWalk.b > .5, insideB = endWalk.b > .5;
  if (access && (insideA || insideB)) {
    const endA = u + side*2.65, endB = v + side*2.65;
    const lowA = access.floor(a.p.x+a.tz*endA,a.p.z-a.tx*endA)-a.p.y-.045;
    const lowB = access.floor(b.p.x+b.tz*endB,b.p.z-b.tx*endB)-b.p.y-.045;
    let ramp: StripCut | undefined;
    if (insideA !== insideB) {
      const t = (.5-startWalk.b)/(endWalk.b-startWalk.b);
      ramp = insideA ? { from: 0, to: t } : { from: t, to: 1 };
      const rest = insideA ? { from: t, to: 1 } : { from: 0, to: t };
      if (rest.to > rest.from) strip(u,u,v,v,base,ya,-1.1,side < 0,yb,-1.1,base,rest);
    }
    strip(endA,endA,endB,endB,base,lowA,-1.1,side < 0,lowB,-1.1,base,ramp);
    if (ramp) {
      ramp.wall = base;
      ramp.close = insideA ? 'end' : 'start';
    }
    strip(u,endA,v,endB,startWalk,ya,lowA,side < 0,yb,lowB,endWalk,ramp);
  } else {
    strip(u,u,v,v,base,ya,bankBase(a,u,side,access),side < 0,yb,bankBase(b,v,side,access));
  }
  if (!h && !k) return;
  const rail = side * .24;
  strip(x,x,z,z,cement,.16,.16+h,side < 0,.16,.16+k);
  strip(x,x+rail,z,z+rail,coping,.16+h,.16+h,side < 0,.16+k,.16+k);
  strip(x+rail,x+rail,z+rail,z+rail,base,.16+h,.15,side < 0,.16+k,.15);
  for (const close of ends) {
    const at = close === 'start' ? 0 : 1, cut: StripCut = { from: at, to: at, close, wall: cement };
    if (!(at ? k : h)) continue;
    strip(x,x+rail,z,z+rail,coping,.16+h,.16+h,side < 0,.16+k,.16+k,coping,cut);
    strip(x+rail,u,z+rail,v,walk,ya,ya,side < 0,yb,yb,walk,cut);
  }
}
