import * as THREE from 'three';
import { Pt, SIDES, Vec3 } from '../types';
import { Carve, PartBin, addBox, addChamfer, profileTopAt } from '../kit';
import { C, GLASS_TINT } from '../passenger/materials';
import { roundedSlab } from '../passenger/shell';
import { sidePanel } from '../passenger/draw';
import { addCurvedPane, addPillar, addSideWindow, crownedRows } from '../passenger/glass';
import { tumblehomeCarve as kitTumblehome } from '../passenger/carves';
import { ClassicDims } from './dims';

const PANE_OFF = 0.008;
const FRAME_OFF = 0.003;
const FRAME_W = 0.028;
const PANE_ROWS = 4;
const PANE_COLS = 10;
const DEFAULT_WINDOW_RADIUS = 0.05;
const DEFAULT_RUBBER = 0.012;
const DEFAULT_GAP = 0.016;

/** Para-brisa ou vidro traseiro: linha no perfil lateral, largura em cada ponta e curvatura. */
export interface ScreenSpec {
  from: Pt;
  to: Pt;
  halfFrom: number;
  halfTo: number;
  crown?: number;
  tint?: number;
  outside: Vec3;
}

export interface PillarSpec {
  from: Pt;
  to: Pt;
  /** largura vista de lado */
  width: number;
  color?: number;
  depth?: number;
}

export interface MirrorSpec {
  z: number;
  y: number;
  x: number;
  size: Vec3;
}

export interface GreenhouseConfig {
  beltY: number;
  /** base do bloco da cabine, escondida dentro da carroceria */
  floorY: number;
  cabHW: number;
  bevel: number;
  tumblehome: number;
  /** altura do teto menos a cintura */
  roofSpan: number;
  profile(d: ClassicDims): Pt[];
  windows(d: ClassicDims, profile: readonly Pt[]): Pt[][];
  screens(d: ClassicDims): ScreenSpec[];
  pillars?(d: ClassicDims, profile: readonly Pt[]): PillarSpec[];
  windowRadius?: number;
  rubber?: number;
  windowGap?: number;
  details?(body: PartBin, trim: PartBin, glass: PartBin, d: ClassicDims, outerX: number): void;
  mirrors?(d: ClassicDims): MirrorSpec[];
}

export function greenhouseTumblehome(cfg: GreenhouseConfig): Carve {
  return kitTumblehome({ beltY: cfg.beltY, roofSpan: cfg.roofSpan, inward: cfg.tumblehome });
}

function cabinSlab(profile: readonly Pt[], cfg: GreenhouseConfig): THREE.BufferGeometry {
  const slab = roundedSlab(profile, 2 * cfg.cabHW, cfg.bevel);
  const pos = slab.getAttribute('position');
  const nor = slab.getAttribute('normal');
  const lean = (cfg.cabHW * cfg.tumblehome) / cfg.roofSpan;
  const norm = Math.hypot(1, lean);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (Math.abs(x) < cfg.cabHW - 1e-6 || pos.getY(i) > cfg.beltY) continue;
    // Igual à normal do flank depois do tumblehome: o slab creased misturaria com o leque do assoalho.
    nor.setXYZ(i, Math.sign(x) / norm, lean / norm, 0);
  }
  return slab;
}

function addScreens(trim: PartBin, glass: PartBin, cfg: GreenhouseConfig, d: ClassicDims): void {
  for (const s of cfg.screens(d)) {
    const frame = crownedRows({
      from: s.from, to: s.to,
      halfWidthFrom: s.halfFrom + FRAME_W, halfWidthTo: s.halfTo + FRAME_W,
      crown: 0, rows: PANE_ROWS, cols: PANE_COLS,
    });
    addCurvedPane(trim, C.rubber, frame, FRAME_OFF, s.outside);
    const pane = crownedRows({
      from: s.from, to: s.to,
      halfWidthFrom: s.halfFrom, halfWidthTo: s.halfTo,
      crown: s.crown ?? 0.02, rows: PANE_ROWS, cols: PANE_COLS,
    });
    addCurvedPane(glass, s.tint ?? GLASS_TINT.screen, pane, PANE_OFF, s.outside);
  }
}

function addSideGlass(trim: PartBin, glass: PartBin, cfg: GreenhouseConfig, d: ClassicDims, profile: readonly Pt[]): void {
  const gap = cfg.windowGap ?? DEFAULT_GAP;
  const outerX = cfg.cabHW + gap;
  const radius = cfg.windowRadius ?? DEFAULT_WINDOW_RADIUS;
  const rubber = cfg.rubber ?? DEFAULT_RUBBER;
  for (const outline of cfg.windows(d, profile)) {
    addSideWindow(trim, glass, outline, { outerX, radius, rubber, frameColor: C.rubber });
  }
  for (const p of cfg.pillars?.(d, profile) ?? []) {
    addPillar(trim, p.color ?? C.pillar, p.from, p.to, p.width, p.depth ?? 0.03, outerX);
  }
}

function addMirrors(body: PartBin, trim: PartBin, cfg: GreenhouseConfig, d: ClassicDims): void {
  for (const m of cfg.mirrors?.(d) ?? []) {
    const [sx, sy, sz] = m.size;
    for (const side of SIDES) {
      addChamfer(body, C.paint, [side * m.x, m.y, m.z], [sx, sy, sz], Math.min(sx, sy, sz) * 0.34);
      addBox(trim, C.mirrorFace, [side * m.x, m.y, m.z - sz / 2 - 0.004], [sx * 0.82, sy * 0.7, 0.006]);
      addBox(body, C.paint, [side * (cfg.cabHW + 0.02), m.y - sy * 0.2, m.z + sz * 0.12], [0.10, 0.035, sz * 0.5]);
    }
  }
}

/** Bloco da cabine + vidros + pilares + espelhos. `skip` é o carve que a cabine não deve receber (o crown). */
export function addClassicCabin(
  body: PartBin,
  trim: PartBin,
  glass: PartBin,
  d: ClassicDims,
  cfg: GreenhouseConfig,
  skip?: Carve,
): readonly Pt[] {
  const profile = cfg.profile(d);
  body.add(cabinSlab(profile, cfg), C.paint, skip);
  addScreens(trim, glass, cfg, d);
  addSideGlass(trim, glass, cfg, d, profile);
  addMirrors(body, trim, cfg, d);
  cfg.details?.(body, trim, glass, d, cfg.cabHW + (cfg.windowGap ?? DEFAULT_GAP));
  return profile;
}

/** Maçaneta embutida num bolsão escuro, como nos rigs de referência. */
export function addHandle(trim: PartBin, side: number, outerX: number, z0: number, z1: number, y0: number, y1: number): void {
  sidePanel(trim, C.handle, side, outerX, 0.02, z0, z1, y0, y1);
  sidePanel(trim, C.handleBar, side, outerX + 0.004, 0.012, z0 + 0.02, z1 - 0.02, y0 + 0.012, y1 - 0.012);
}

export function roofTop(profile: readonly Pt[], z: number): number {
  return profileTopAt(profile, z);
}

export { GLASS_TINT };
