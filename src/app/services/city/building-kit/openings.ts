import * as THREE from 'three';
import { hash2 } from '../../../models/utils';
import { WALL_T, FLOOR_H, cached, block, merged, Faces } from './geometry';

export type WindowKind = 'std' | 'tall' | 'arched' | 'wide' | 'ribbon' | 'square' | 'balconyDoor';

interface WindowShape {
  readonly w: number;
  readonly sill: number;
  readonly head: number;
}

const WINDOWS: Readonly<Record<WindowKind, WindowShape>> = {
  std: { w: 0.58, sill: 0.27, head: 0.84 },
  tall: { w: 0.42, sill: 0.13, head: 0.88 },
  arched: { w: 0.42, sill: 0.13, head: 0.88 },
  wide: { w: 0.76, sill: 0.34, head: 0.82 },
  balconyDoor: { w: 0.66, sill: 0.035, head: 0.85 },
  ribbon: { w: 0.95, sill: 0.3, head: 0.8 },
  square: { w: 0.4, sill: 0.36, head: 0.76 },
};

const CURTAIN_SHARE = 0.34;

export function windowBox(kind: WindowKind, col: number, cols: number, row: number, rows: number): { u: number; w: number; y0: number; y1: number } {
  const s = WINDOWS[kind];
  return {
    u: -0.5 + (col + 0.5) / cols,
    w: s.w / cols,
    y0: (row + s.sill) / rows,
    y1: (row + s.head) / rows,
  };
}

type FacadePanelSource = readonly [WindowKind, number, number, number, boolean, boolean];
const wallSources = new WeakMap<THREE.BufferGeometry, FacadePanelSource>();

export function restyleWall(geometry: THREE.BufferGeometry, profile: FrameProfile): THREE.BufferGeometry {
  if (profile === 'industrial' || profile === 'heritage') return geometry;
  const source = wallSources.get(geometry);
  return source ? wallPanel(...source, profile) : geometry;
}

export function wallPanel(kind: WindowKind, cols: number, rows: number, skip: number = -1, omitBack = false, openCorners = false, profile?: FrameProfile): THREE.BufferGeometry {
  const geometry = cached(`wall-${kind}-${cols}x${rows}-${skip}-${omitBack}-${openCorners}-${profile ?? 'base'}`, () => {
    const s = WINDOWS[kind];
    const parts: THREE.BufferGeometry[] = [];
    const z = -WALL_T / 2;
    const pier = (1 - s.w) / cols;
    const masonry = (x: number, y: number, width: number, height: number, endFace = -1, betweenPiers = false): THREE.BufferGeometry => {
      const panel = block(x, y, z, width, height, WALL_T);
      if (betweenPiers || omitBack || endFace >= 0) {
        const indices = panel.index!.array;
        panel.setIndex(panel.groups.flatMap(({ start, count }, side) =>
          side === endFace || (betweenPiers && side < 2) || (omitBack && side === 5) ? [] : [...indices.slice(start, start + count)]));
        panel.clearGroups();
      }
      return panel;
    };
    for (let i = 0; i <= cols; i++) {
      const edge = i === 0 || i === cols;
      const w = edge ? pier / 2 : pier;
      const u = i === 0 ? -0.5 + w / 2 : i === cols ? 0.5 - w / 2 : -0.5 + i / cols;
      // The adjacent wall panel covers the end cap at a closed corner joint.
      const endFace = openCorners && edge ? (i === 0 ? 1 : 0) : -1;
      if (!profile || edge) parts.push(masonry(u, 0.5, w, 1, endFace));
      else {
        const f = new Faces();
        const l = u - w / 2, r = u + w / 2, lip = w * (profile === 'deco' ? 0.21 : 0.13);
        const bend = profile === 'deco' ? -0.045 : -0.07;
        const line = [[l, 0], [l + lip, bend], [r - lip, bend], [r, 0]] as const;
        for (let j = 0; j < line.length - 1; j++) {
          const [a, az] = line[j], [b, bz] = line[j + 1];
          f.poly([[a, 0, az], [b, 0, bz], [b, 1, bz], [a, 1, az]]);
        }
        f.poly([[l, 0, -WALL_T], [l, 0, 0], [l, 1, 0], [l, 1, -WALL_T]]);
        f.poly([[r, 0, 0], [r, 0, -WALL_T], [r, 1, -WALL_T], [r, 1, 0]]);
        if (!omitBack) f.poly([[l, 1, 0], [r, 1, 0], [r, 1, -WALL_T], [l, 1, -WALL_T]]);
        parts.push(f.build());
      }
    }
    for (let c = 0; c < cols; c++) {
      const { u, w } = windowBox(kind, c, cols, 0, rows);
      for (let r = 0; r <= rows; r++) {
        if (c === skip && r <= 1) continue;
        const y0 = r === 0 ? 0 : (r - 1 + s.head) / rows;
        const y1 = r === rows ? 1 : (r + s.sill) / rows;
        parts.push(masonry(u, (y0 + y1) / 2, w, y1 - y0, -1, true));
      }
    }
    return merged(parts);
  });
  if (!profile && !wallSources.has(geometry)) wallSources.set(geometry, [kind, cols, rows, skip, omitBack, openCorners]);
  return geometry;
}

function plate(f: Faces, x0: number, x1: number, y0: number, y1: number, z: number): void {
  f.poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]);
}

function ledge(f: Faces, x0: number, x1: number, y0: number, y1: number, zBack: number, zFront: number): void {
  plate(f, x0, x1, y0, y1, zFront);
  f.poly([[x0, y1, zFront], [x1, y1, zFront], [x1, y1, zBack], [x0, y1, zBack]]);
  f.poly([[x0, y0, zBack], [x0, y0, zFront], [x0, y1, zFront], [x0, y1, zBack]]);
  f.poly([[x1, y0, zFront], [x1, y0, zBack], [x1, y1, zBack], [x1, y1, zFront]]);
}

/** Moldura completa em uma peça só: aro, travessa, peitoril, verga e a faixa entre andares. */
export type FrameProfile = 'deco' | 'modern' | 'industrial' | 'heritage';
const frameSources = new WeakMap<THREE.BufferGeometry, readonly [WindowKind, number, number, number, boolean]>();

export function restyleFrame(geometry: THREE.BufferGeometry, profile: FrameProfile): THREE.BufferGeometry {
  const source = frameSources.get(geometry);
  return source ? framePanel(source[0], source[1], source[2], source[3], profile, source[4]) : geometry;
}

export function framePanel(kind: WindowKind, cols: number, rows: number, skip: number = -1, profile?: FrameProfile, flatTrim = false): THREE.BufferGeometry {
  const geometry = cached(`frame-${kind}-${cols}x${rows}-${skip}-${profile ?? 'base'}-${flatTrim}`, () => {
    const f = new Faces();
    const bar = 0.07 / (3.3 * cols);
    const rail = 0.07 / (FLOOR_H * rows);
    const glassZ = -WALL_T + 0.09;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (c === skip && r === 0) continue;
        const { u, w, y0, y1 } = windowBox(kind, c, cols, r, rows);
        const x0 = u - w / 2, x1 = u + w / 2;
        plate(f, x0, x1, y0, y0 + rail, glassZ);
        plate(f, x0, x1, y1 - rail, y1, glassZ);
        plate(f, x0, x0 + bar, y0 + rail, y1 - rail, glassZ);
        plate(f, x1 - bar, x1, y0 + rail, y1 - rail, glassZ);
        const mullion = u - (profile === 'modern' ? w * 0.18 : 0);
        const mullionWidth = bar * (profile === 'deco' ? 2.4 : profile === 'industrial' ? 1.45 : 1);
        plate(f, mullion - mullionWidth / 2, mullion + mullionWidth / 2, y0 + rail, y1 - rail, glassZ);
        if (kind === 'ribbon') {
          for (const t of [-0.25, 0.25]) plate(f, u + t * w - bar / 2, u + t * w + bar / 2, y0 + rail, y1 - rail, glassZ);
          continue;
        }
        const cross = profile === 'deco' ? 0.76 : profile === 'industrial' ? 0.31
          : profile === 'heritage' || kind === 'tall' || kind === 'arched' ? 0.5 : 0.62;
        const crossY = y0 + (y1 - y0) * cross;
        plate(f, x0 + bar, x1 - bar, crossY - rail / 2, crossY + rail / 2, glassZ);
        if (flatTrim) {
          plate(f, x0 - bar, x1 + bar, y0 - rail * 1.4, y0, 0.01);
          plate(f, x0 - bar * 0.6, x1 + bar * 0.6, y1, y1 + rail * 1.5, 0.01);
          continue;
        }
        ledge(f, x0 - bar, x1 + bar, y0 - rail * 1.4, y0, 0, 0.13);
        if (kind !== 'arched') ledge(f, x0 - bar * 0.6, x1 + bar * 0.6, y1, y1 + rail * 1.5, 0, profile === 'modern' ? 0.034 : 0.07);
      }
    }
    if (kind !== 'ribbon') {
      for (let r = 1; r < rows; r++) ledge(f, -0.5, 0.5, r / rows - rail * 0.5, r / rows + rail * 0.5, 0, 0.04);
    }
    return f.build();
  });
  if (!profile && !frameSources.has(geometry)) frameSources.set(geometry, [kind, cols, rows, skip, flatTrim]);
  return geometry;
}

export function curtainPanel(kind: WindowKind, cols: number, rows: number, mask: number, skip: number = -1): THREE.BufferGeometry | null {
  return cached(`curtain-${kind}-${cols}x${rows}-m${mask}-${skip}`, () => {
    const hung: [number, number][] = [];
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (c === skip && r === 0) continue;
        if (hash2(c * 23 + mask * 41 + 7, r * 31 + cols * 5 + rows) < CURTAIN_SHARE) hung.push([c, r]);
      }
    }
    if (hung.length === 0) return null;
    const f = new Faces();
    for (const [c, r] of hung) {
      const { u, w, y0, y1 } = windowBox(kind, c, cols, r, rows);
      const drop = (y1 - y0) * (0.38 + 0.4 * hash2(c + mask, r + 3));
      const open = 0.34 + 0.2 * hash2(r + mask, c + 9);
      for (const s of [-1, 1]) {
        const a = u + s * w * 0.5, b = u + s * w * (0.5 - open);
        plate(f, Math.min(a, b), Math.max(a, b), y1 - drop, y1, -WALL_T + 0.03);
      }
    }
    return f.build();
  });
}

const DOOR_W = 1.26;

const DOOR_H = 2.3;

/** Fecha o vão da baía da porta: sem isso sobra um retângulo preto em volta e acima dela. */
export function doorSurround(holeW: number, holeH: number): THREE.BufferGeometry {
  const w = Math.round(holeW * 20) / 20, h = Math.round(holeH * 20) / 20;
  return cached(`doorWall-${w}x${h}`, () => {
    const side = Math.max(0.01, (w - DOOR_W) / 2);
    const z = -WALL_T / 2;
    return merged([
      block(-(DOOR_W + side) / 2, h / 2, z, side, h, WALL_T),
      block((DOOR_W + side) / 2, h / 2, z, side, h, WALL_T),
      block(0, (h + DOOR_H) / 2, z, DOOR_W, Math.max(0.01, h - DOOR_H), WALL_T),
    ]);
  });
}

export function doorFrame(): THREE.BufferGeometry {
  return cached('doorFrame', () => {
    const t = 0.1;
    return merged([
      block(-(DOOR_W - t) / 2, DOOR_H / 2, 0.02, t, DOOR_H, 0.12),
      block((DOOR_W - t) / 2, DOOR_H / 2, 0.02, t, DOOR_H, 0.12),
      block(0, DOOR_H - t / 2, 0.02, DOOR_W, t, 0.12),
      block(0, DOOR_H + 0.05, 0.08, DOOR_W + 0.28, 0.08, 0.24),
      block(0, -0.05, 0.2, DOOR_W + 0.36, 0.14, 0.6),
    ]);
  });
}

export function doorLeaf(): THREE.BufferGeometry {
  return cached('doorLeaf', () => {
    const w = DOOR_W - 0.2, h = DOOR_H - 0.46;
    const parts: THREE.BufferGeometry[] = [block(0, h / 2, -0.14, w, h, 0.05)];
    for (const y of [0.5, 1.28]) parts.push(block(0, y, -0.11, w * 0.66, y < 1 ? 0.62 : 0.64, 0.02));
    return merged(parts);
  });
}

export function doorMetal(): THREE.BufferGeometry {
  return cached('doorMetal', () => {
    const w = DOOR_W - 0.2;
    return merged([block(w * 0.38, 1.02, -0.09, 0.05, 0.16, 0.04), block(0, 0.82, -0.1, 0.3, 0.05, 0.02)]);
  });
}

export function doorLight(): THREE.BufferGeometry {
  return cached('doorLight', () => block(0, DOOR_H - 0.28, -0.14, DOOR_W - 0.2, 0.26, 0.03));
}

/** Tags a lit pane for the night shader: uv.x is its room roll, uv.y starts at 2 and carries the pane height. */
function roomPane(g: THREE.BufferGeometry, roll: number): THREE.BufferGeometry {
  const uv = g.attributes['uv'];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, roll, 2 + uv.getY(i));
  return g;
}

export function panePanel(kind: WindowKind, cols: number, rows: number, mask: number, share: number, skip: number = -1): THREE.BufferGeometry | null {
  return cached(`pane-${kind}-${cols}x${rows}-m${mask}-s${share}-${skip}`, () => {
    const lit: [number, number][] = [];
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (c === skip && r === 0) continue;
        if (hash2(c * 17 + mask * 53 + 3, r * 29 + cols * 7 + rows) < share) lit.push([c, r]);
      }
    }
    if (lit.length === 0) return null;
    return merged(lit.map(([c, r]) => {
      const { u, w, y0, y1 } = windowBox(kind, c, cols, r, rows);
      return roomPane(block(u, (y0 + y1) / 2, -WALL_T + 0.015, w, y1 - y0, 0.03), hash2(c * 13 + mask * 7 + 1, r * 31 + cols * 3 + 5));
    }));
  });
}

const SHUTTER_SLATS = 7;

function louvredLeaf(parts: THREE.BufferGeometry[], f: Faces, cx: number, leaf: number, y0: number, y1: number, slats: number, upperView: boolean): void {
  const stile = leaf * 0.14;
  for (const s of [-1, 1]) {
    const frame = block(cx + s * (leaf - stile) / 2, (y0 + y1) / 2, 0.05, stile, y1 - y0, 0.06);
    if (upperView) {
      const normal = frame.getAttribute('normal');
      const visible = Array.from(frame.getIndex()!.array).filter(vertex => normal.getY(vertex) >= 0 && normal.getZ(vertex) >= 0);
      frame.setIndex(visible);
    }
    parts.push(frame);
  }
  const x0 = cx - leaf / 2 + stile, x1 = cx + leaf / 2 - stile;
  f.poly([[x0, y0, 0.03], [x1, y0, 0.03], [x1, y1, 0.03], [x0, y1, 0.03]]);
  const pitch = (y1 - y0) / slats;
  for (let k = 0; k < slats; k++) {
    const b = y0 + k * pitch + pitch * 0.12, t = y0 + (k + 1) * pitch;
    f.poly([[x0, b, 0.075], [x1, b, 0.075], [x1, t, 0.035], [x0, t, 0.035]]);
    if (!upperView) f.poly([[x0, b, 0.035], [x1, b, 0.035], [x1, b, 0.075], [x0, b, 0.075]]);
  }
}

export function shutterPanel(kind: WindowKind, cols: number, rows: number, skip: number = -1, slats = SHUTTER_SLATS, upperView = false): THREE.BufferGeometry {
  return cached(`wshutter-${kind}-${cols}x${rows}-${skip}-${slats}-${upperView}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const f = new Faces();
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (c === skip && r === 0) continue;
        const { u, w, y0, y1 } = windowBox(kind, c, cols, r, rows);
        const leaf = w * 0.42;
        for (const s of [-1, 1]) louvredLeaf(parts, f, u + s * (w / 2 + leaf / 2), leaf, y0, y1, slats, upperView);
      }
    }
    parts.push(f.build());
    return merged(parts);
  });
}

const ARCH_STEPS = 6;

function archFill(f: Faces, cx: number, half: number, spring: number, crown: number, top: number, depth: number, steps = ARCH_STEPS): void {
  for (let i = 0; i < steps; i++) {
    const a = Math.PI * (1 - i / steps), b = Math.PI * (1 - (i + 1) / steps);
    const ax = cx + half * Math.cos(a), bx = cx + half * Math.cos(b);
    const ay = spring + (crown - spring) * Math.sin(a), by = spring + (crown - spring) * Math.sin(b);
    f.poly([[ax, ay, 0], [bx, by, 0], [bx, top, 0], [ax, top, 0]]);
    f.poly([[bx, by, -depth], [bx, by, 0], [ax, ay, 0], [ax, ay, -depth]]);
  }
}

export function arcadePanel(n: number): THREE.BufferGeometry {
  return cached(`arcade-${n}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const bay = 1 / n;
    const pier = bay * 0.2;
    const f = new Faces();
    for (let i = 0; i <= n; i++) {
      const w = i === 0 || i === n ? pier / 2 : pier;
      const u = i === 0 ? -0.5 + w / 2 : i === n ? 0.5 - w / 2 : -0.5 + i * bay;
      parts.push(block(u, 0.5, -WALL_T / 2, w, 1, WALL_T));
    }
    for (let i = 0; i < n; i++) archFill(f, -0.5 + (i + 0.5) * bay, (bay - pier) / 2, 0.6, 0.92, 1, WALL_T);
    parts.push(f.build());
    return merged(parts);
  });
}

export function archHeadPanel(kind: WindowKind, cols: number, rows: number, skip: number = -1, steps = ARCH_STEPS): THREE.BufferGeometry {
  return cached(`archhead-${kind}-${cols}x${rows}-${skip}-${steps}`, () => {
    const f = new Faces();
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (c === skip && r === 0) continue;
        const { u, w, y0, y1 } = windowBox(kind, c, cols, r, rows);
        const rise = (y1 - y0) * 0.26;
        archFill(f, u, w / 2, y1 - rise, y1, y1, 0.14, steps);
      }
    }
    return f.build();
  });
}
