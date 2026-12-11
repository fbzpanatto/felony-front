export interface FacadeTilePainter {
  readonly cols: number;
  readonly rows: number;
  readonly draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  readonly glow: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  readonly rough: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

export interface FacadeBand {
  readonly floors: number;
  readonly cols: number;
  readonly winW: number;
  readonly winH: number;
  readonly padY: number;
}

export interface BandGeom {
  readonly fh: number;
  readonly cw: number;
  readonly winW: number;
  readonly winH: number;
  readonly padX: number;
  readonly padY: number;
}

export type FacadeSurface = 'plaster' | 'brick' | 'corrugated' | 'curtain';
export type FacadeFeature = 'piers' | 'ribbons' | 'ledges' | 'cornice' | 'dentils' | 'fireEscape' | 'azulejo' | 'rust' | 'patches';
export type WindowFeature = 'shutters' | 'acUnits' | 'awnings';
export type FacadePass = 'day' | 'glow' | 'rough';

export interface FacadeSpec {
  readonly id: string;
  readonly family: string;
  readonly band: FacadeBand;
  readonly surface: FacadeSurface;
  readonly features: readonly FacadeFeature[];
  readonly windows: readonly WindowFeature[];
  readonly litProb: number;
  readonly roughBase: number;
  readonly roughGlass: number;
  /** Moldura da janela em METROS (era px solto; px(spec.frame) convertia 2 px em 2 m). */
  readonly frame: number;
  readonly mullions: 'none' | 'v' | 'both';
}

export const SPECS: readonly FacadeSpec[] = [
  {
    id: 'office',
    family: 'office',
    band: { floors: 4, cols: 6, winW: 0.90, winH: 0.40, padY: 0.32 },
    surface: 'plaster',
    features: ['piers', 'ribbons', 'ledges', 'cornice'],
    windows: [],
    litProb: 0.34, roughBase: 190, roughGlass: 16, frame: 0.18, mullions: 'v',
  },
  {
    id: 'glasstower',
    family: 'glasstower',
    band: { floors: 5, cols: 6, winW: 0.98, winH: 0.60, padY: 0.16 },
    surface: 'curtain',
    features: ['ribbons', 'ledges'],
    windows: [],
    litProb: 0.42, roughBase: 120, roughGlass: 10, frame: 0.1, mullions: 'both',
  },
  {
    id: 'warehouse',
    family: 'warehouse',
    band: { floors: 3, cols: 5, winW: 0.74, winH: 0.26, padY: 0.16 },
    surface: 'corrugated',
    features: ['ledges', 'rust', 'patches'],
    windows: [],
    litProb: 0.24, roughBase: 200, roughGlass: 30, frame: 0.18, mullions: 'v',
  },
  {
    id: 'deco',
    family: 'deco',
    band: { floors: 5, cols: 5, winW: 0.40, winH: 0.48, padY: 0.24 },
    surface: 'plaster',
    features: ['piers', 'ledges', 'cornice', 'dentils'],
    windows: [],
    litProb: 0.46, roughBase: 185, roughGlass: 18, frame: 0.18, mullions: 'v',
  },
  {
    id: 'tenement',
    family: 'tenement',
    band: { floors: 6, cols: 4, winW: 0.46, winH: 0.58, padY: 0.16 },
    surface: 'brick',
    features: ['patches', 'fireEscape', 'cornice'],
    windows: ['acUnits'],
    litProb: 0.72, roughBase: 205, roughGlass: 22, frame: 0.1, mullions: 'v',
  },
  {
    id: 'rowhouse',
    family: 'rowhouse',
    band: { floors: 3, cols: 6, winW: 0.52, winH: 0.44, padY: 0.28 },
    surface: 'plaster',
    features: ['ledges', 'cornice', 'dentils'],
    windows: ['shutters'],
    litProb: 0.66, roughBase: 200, roughGlass: 20, frame: 0.18, mullions: 'v',
  },
  {
    id: 'veranda',
    family: 'veranda',
    band: { floors: 4, cols: 3, winW: 0.62, winH: 0.56, padY: 0.22 },
    surface: 'plaster',
    features: ['azulejo', 'ledges', 'cornice'],
    windows: [],
    litProb: 0.70, roughBase: 195, roughGlass: 18, frame: 0.18, mullions: 'both',
  },
  {
    id: 'shuttered',
    family: 'shuttered',
    band: { floors: 3, cols: 4, winW: 0.38, winH: 0.50, padY: 0.26 },
    surface: 'plaster',
    features: ['ledges', 'cornice'],
    windows: ['shutters'],
    litProb: 0.60, roughBase: 200, roughGlass: 24, frame: 0.18, mullions: 'v',
  },
  {
    id: 'shoplow',
    family: 'shoplow',
    band: { floors: 2, cols: 3, winW: 0.78, winH: 0.50, padY: 0.22 },
    surface: 'plaster',
    features: ['ledges', 'cornice'],
    windows: ['awnings'],
    litProb: 0.62, roughBase: 195, roughGlass: 20, frame: 0.18, mullions: 'both',
  },
];

export function unit(seed: number, i: number): number {
  let n = (seed ^ Math.imul(i + 1, 2654435761)) >>> 0;
  n = Math.imul(n ^ (n >>> 15), 2246822519) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 3266489917) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function bandGeom(w: number, h: number, b: FacadeBand): BandGeom {
  const fh = h / b.floors;
  const cw = w / b.cols;
  const winW = cw * b.winW;
  const winH = fh * b.winH;
  return { fh, cw, winW, winH, padX: (cw - winW) / 2, padY: fh * b.padY };
}

/**
 * Percorre TODOS os vãos da grade: nenhuma janela é omitida. Prédio de verdade tem a
 * grade completa; a variação fica na cor do vidro (dia) e em quais acendem (noite), que
 * é o que `unit(seed, idx)` sorteia por vão — nunca a ausência dele.
 */
export function eachWindow(
  w: number, h: number, b: FacadeBand, seed: number,
  cb: (x: number, y: number, ww: number, wh: number, r: number, idx: number) => void,
): void {
  const g = bandGeom(w, h, b);
  for (let f = 0; f < b.floors; f++) {
    for (let c = 0; c < b.cols; c++) {
      const idx = f * b.cols + c;
      cb(c * g.cw + g.padX, f * g.fh + g.padY, g.winW, g.winH, unit(seed, idx), idx);
    }
  }
}
