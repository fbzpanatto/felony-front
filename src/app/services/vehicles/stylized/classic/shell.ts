import { Pt } from '../types';
import { PartBin } from '../kit';
import { WheelArch, WheelArchStyle } from '../arches';
import { C } from '../passenger/materials';
import { addBodySides, addSkirt } from '../passenger/shell';
import { CapFrame, EndCap, capGeometry } from '../passenger/cap';
import { BumperOptions, addBumper } from '../passenger/bumper';
import { ClassicDims } from './dims';

export interface SkirtConfig {
  lift: number;
  height: number;
  thick: number;
  color: number;
  strip: number;
}

/** Tudo o que a carroceria de um carro `classic` precisa: perfil, tampas e acabamento. */
export interface ClassicShellConfig {
  /** Perfil lateral fechado, aresta inferior primeiro (traseira -> dianteira). */
  profile(d: ClassicDims): Pt[];
  frontCap(d: ClassicDims): EndCap;
  rearCap(d: ClassicDims): EndCap;
  /** Ponto do perfil colado à costura dianteira (o segundo ponto do capô). */
  frontInner(d: ClassicDims): Pt;
  /** Ponto do perfil colado à costura traseira (o penúltimo ponto da tampa). */
  rearInner(d: ClassicDims): Pt;
  archStyle: WheelArchStyle;
  bodyBevel: number;
  coreBevel: number;
  coreSteps: number;
  sideSteps: number;
  bumpers?: { front?: BumperOptions; rear?: BumperOptions };
  skirt?: SkirtConfig | null;
  details?(body: PartBin, trim: PartBin, d: ClassicDims, arches: readonly WheelArch[]): void;
}

export function classicFrame(d: ClassicDims, bevel: number): CapFrame {
  return { shellX: d.shellX, bottom: d.bottom, bevel };
}

/**
 * Fecha a carroceria: laterais cortadas pelos arcos, tampas superelípticas, saias
 * e para-choques volumétricos que acompanham o plano das tampas.
 */
export function addClassicBody(
  body: PartBin,
  trim: PartBin,
  d: ClassicDims,
  arches: readonly WheelArch[],
  cfg: ClassicShellConfig,
): void {
  addBodySides(body, trim, cfg.profile(d), arches, cfg.archStyle, {
    shellX: d.shellX,
    bottomY: d.bottom,
    coreBevel: cfg.coreBevel,
    sideBevel: cfg.bodyBevel,
    paint: C.paint,
    archDark: C.arch,
    coreSteps: cfg.coreSteps,
    sideSteps: cfg.sideSteps,
  });

  const frame = classicFrame(d, cfg.bodyBevel);
  const front = cfg.frontCap(d);
  const rear = cfg.rearCap(d);
  body.add(capGeometry(frame, front, cfg.frontInner(d)), C.paint);
  body.add(capGeometry(frame, rear, cfg.rearInner(d)), C.paint);

  for (const [cap, options] of [[front, cfg.bumpers?.front], [rear, cfg.bumpers?.rear]] as const) {
    if (!options) continue;
    const bumper = new PartBin();
    addBumper(bumper, frame, cap, arches, options);
    body.add(bumper.build(), options.color);
  }

  if (cfg.skirt) {
    const frontArch = arches.filter((a) => a.side === 1 && a.z > 0).sort((a, b) => b.z - a.z)[0];
    const rearArch = arches.filter((a) => a.side === 1 && a.z < 0).sort((a, b) => a.z - b.z)[0];
    addSkirt(trim, arches, cfg.archStyle, {
      outerX: d.shellX + cfg.skirt.lift,
      bottomY: d.bottom,
      zLo: rearArch ? rearArch.z + rearArch.rx + cfg.archStyle.lipBottom : -d.rearStart + 0.1,
      zHi: frontArch ? frontArch.z - frontArch.rx - cfg.archStyle.lipBottom : d.frontStart - 0.1,
      height: cfg.skirt.height,
      thick: cfg.skirt.thick,
      color: cfg.skirt.color,
      stripColor: cfg.skirt.strip,
    });
  }

  cfg.details?.(body, trim, d, arches);
}
