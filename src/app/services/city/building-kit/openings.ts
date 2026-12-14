import { withDistanceModel } from '../building-lod';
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

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

class BoxBatch {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];

  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, keep: (side: number) => boolean): this {
    const p = UNIT_BOX.attributes['position'].array, n = UNIT_BOX.attributes['normal'].array, t = UNIT_BOX.attributes['uv'].array;
    for (let side = 0; side < 6; side++) {
      if (!keep(side)) continue;
      const base = this.pos.length / 3;
      for (let v = side * 4; v < side * 4 + 4; v++) {
        this.pos.push(p[v * 3] * sx + x, p[v * 3 + 1] * sy + y, p[v * 3 + 2] * sz + z);
        this.nor.push(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]);
        this.uv.push(t[v * 2], t[v * 2 + 1]);
      }
      this.idx.push(base, base + 2, base + 1, base + 2, base + 3, base + 1);
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

export function windowBox(kind: WindowKind, col: number, cols: number, row: number, rows: number): { u: number; w: number; y0: number; y1: number } {
  const s = WINDOWS[kind];
  return {
    u: -0.5 + (col + 0.5) / cols,
    w: s.w / cols,
    y0: (row + s.sill) / rows,
    y1: (row + s.head) / rows,
  };
}

export function wallPanel(kind: WindowKind, cols: number, rows: number, skip: number = -1, omitBack = false, openCorners = false): THREE.BufferGeometry {
  return cached(`wall-${kind}-${cols}x${rows}-${skip}-${omitBack}-${openCorners}`, () => {
    const s = WINDOWS[kind];
    const parts = new BoxBatch();
    const z = -WALL_T / 2;
    const pier = (1 - s.w) / cols;
    const masonry = (x: number, y: number, width: number, height: number, endFace = -1, betweenPiers = false): BoxBatch =>
      parts.box(x, y, z, width, height, WALL_T, side => side !== endFace && !(betweenPiers && side < 2) && !(omitBack && side === 5));
    for (let i = 0; i <= cols; i++) {
      const edge = i === 0 || i === cols;
      const w = edge ? pier / 2 : pier;
      const u = i === 0 ? -0.5 + w / 2 : i === cols ? 0.5 - w / 2 : -0.5 + i / cols;
      // The adjacent wall panel covers the end cap at a closed corner joint.
      const endFace = openCorners && edge ? (i === 0 ? 1 : 0) : -1;
      masonry(u, 0.5, w, 1, endFace);
    }
    for (let c = 0; c < cols; c++) {
      const { u, w } = windowBox(kind, c, cols, 0, rows);
      for (let r = 0; r <= rows; r++) {
        if (c === skip && r <= 1) continue;
        const y0 = r === 0 ? 0 : (r - 1 + s.head) / rows;
        const y1 = r === rows ? 1 : (r + s.sill) / rows;
        masonry(u, (y0 + y1) / 2, w, y1 - y0, -1, true);
      }
    }
    const wall = parts.build();
    wall.userData['recessDepth'] = WALL_T;
    return wall;
  });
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
const framePanels = new WeakSet<THREE.BufferGeometry>();

export function isFramePanel(geometry: THREE.BufferGeometry): boolean {
  return framePanels.has(geometry);
}

export function framePanel(kind: WindowKind, cols: number, rows: number, skip: number = -1, flatTrim = false): THREE.BufferGeometry {
  const geometry = cached(`frame-${kind}-${cols}x${rows}-${skip}-${flatTrim}`, () => {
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
        plate(f, u - bar / 2, u + bar / 2, y0 + rail, y1 - rail, glassZ);
        if (kind === 'ribbon') {
          for (const t of [-0.25, 0.25]) plate(f, u + t * w - bar / 2, u + t * w + bar / 2, y0 + rail, y1 - rail, glassZ);
          continue;
        }
        const crossY = y0 + (y1 - y0) * (kind === 'tall' || kind === 'arched' ? 0.5 : 0.62);
        plate(f, x0 + bar, x1 - bar, crossY - rail / 2, crossY + rail / 2, glassZ);
        if (flatTrim) {
          plate(f, x0 - bar, x1 + bar, y0 - rail * 1.4, y0, 0.01);
          plate(f, x0 - bar * 0.6, x1 + bar * 0.6, y1, y1 + rail * 1.5, 0.01);
          continue;
        }
        ledge(f, x0 - bar, x1 + bar, y0 - rail * 1.4, y0, 0, 0.13);
        if (kind !== 'arched') ledge(f, x0 - bar * 0.6, x1 + bar * 0.6, y1, y1 + rail * 1.5, 0, 0.07);
      }
    }
    if (kind !== 'ribbon') {
      for (let r = 1; r < rows; r++) ledge(f, -0.5, 0.5, r / rows - rail * 0.5, r / rows + rail * 0.5, 0, 0.04);
    }
    return f.build();
  });
  framePanels.add(geometry);
  return withDistanceModel(geometry, () => {
    const f = new Faces();
    const rail = 0.09 / (FLOOR_H * rows);
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      if (c === skip && r === 0) continue;
      const { u, w, y0, y1 } = windowBox(kind, c, cols, r, rows);
      const bar = 0.045 / (3.3 * cols);
      plate(f, u - bar, u + bar, y0, y1, -WALL_T + 0.09);
      plate(f, u - w / 2, u + w / 2, y0 - rail, y0, 0.01);
      if (kind !== 'arched') plate(f, u - w / 2, u + w / 2, y1, y1 + rail, 0.01);
    }
    return f.build();
  });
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
    const surround = merged([
      block(-(DOOR_W + side) / 2, h / 2, z, side, h, WALL_T),
      block((DOOR_W + side) / 2, h / 2, z, side, h, WALL_T),
      block(0, (h + DOOR_H) / 2, z, DOOR_W, Math.max(0.01, h - DOOR_H), WALL_T),
    ]);
    surround.userData['recessDepth'] = WALL_T;
    return surround;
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
function roomPane(f: Faces, u: number, w: number, y0: number, y1: number, roll: number): void {
  const left = u - w / 2, right = u + w / 2, z = -WALL_T + 0.03;
  f.poly([[left, y0, z], [right, y0, z], [right, y1, z], [left, y1, z]],
    [[roll, 2], [roll, 2], [roll, 3], [roll, 3]]);
}

export function panePanel(kind: WindowKind, cols: number, rows: number, mask: number, share: number, skip: number = -1): THREE.BufferGeometry | null {
  return cached(`pane-${kind}-${cols}x${rows}-m${mask}-s${share}-${skip}`, () => {
    const f = new Faces();
    let lit = false;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (c === skip && r === 0) continue;
        if (hash2(c * 17 + mask * 53 + 3, r * 29 + cols * 7 + rows) >= share) continue;
        const { u, w, y0, y1 } = windowBox(kind, c, cols, r, rows);
        roomPane(f, u, w, y0, y1, hash2(c * 13 + mask * 7 + 1, r * 31 + cols * 3 + 5));
        lit = true;
      }
    }
    return lit ? f.build() : null;
  });
}

const SHUTTER_SLATS = 5;

function louvredLeaf(parts: BoxBatch, f: Faces, cx: number, leaf: number, y0: number, y1: number, slats: number, upperView: boolean): void {
  const stile = leaf * 0.14;
  for (const s of [-1, 1]) {
    parts.box(cx + s * (leaf - stile) / 2, (y0 + y1) / 2, 0.05, stile, y1 - y0, 0.06,
      side => side !== 5 && (!upperView || side !== 3));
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
  const full = cached(`wshutter-${kind}-${cols}x${rows}-${skip}-${slats}-${upperView}`, () => {
    const parts = new BoxBatch();
    const f = new Faces();
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (c === skip && r === 0) continue;
        const { u, w, y0, y1 } = windowBox(kind, c, cols, r, rows);
        const leaf = w * 0.42;
        for (const s of [-1, 1]) louvredLeaf(parts, f, u + s * (w / 2 + leaf / 2), leaf, y0, y1, slats, upperView);
      }
    }
    return merged([parts.build(), f.build()]);
  });
  return withDistanceModel(full, () => {
    const f = new Faces();
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      if (c === skip && r === 0) continue;
      const { u, w, y0, y1 } = windowBox(kind, c, cols, r, rows);
      for (const side of [-1, 1]) {
        const center = u + side * w * 0.71;
        plate(f, center - w * 0.21, center + w * 0.21, y0, y1, 0.05);
      }
    }
    return f.build();
  });
}

const ARCH_STEPS = 6;

function archFill(f: Faces, cx: number, half: number, spring: number, crown: number, top: number, depth: number, steps = ARCH_STEPS): void {
  for (let i = 0; i < steps; i++) {
    const a = Math.PI * (1 - i / steps), b = Math.PI * (1 - (i + 1) / steps);
    const ax = cx + half * Math.cos(a), bx = cx + half * Math.cos(b);
    const ay = spring + (crown - spring) * Math.sin(a), by = spring + (crown - spring) * Math.sin(b);
    if (by === top) f.poly([[ax, ay, 0], [bx, by, 0], [ax, top, 0]]);
    else if (ay === top) f.poly([[ax, ay, 0], [bx, by, 0], [bx, top, 0]]);
    else f.poly([[ax, ay, 0], [bx, by, 0], [bx, top, 0], [ax, top, 0]]);
    f.poly([[bx, by, -depth], [bx, by, 0], [ax, ay, 0], [ax, ay, -depth]]);
  }
}

export function arcadePanel(n: number): THREE.BufferGeometry {
  const draw = (steps: number): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [];
    const bay = 1 / n;
    const pier = bay * 0.2;
    const f = new Faces();
    for (let i = 0; i <= n; i++) {
      const w = i === 0 || i === n ? pier / 2 : pier;
      const u = i === 0 ? -0.5 + w / 2 : i === n ? 0.5 - w / 2 : -0.5 + i * bay;
      parts.push(block(u, 0.5, -WALL_T / 2, w, 1, WALL_T));
    }
    for (let i = 0; i < n; i++) archFill(f, -0.5 + (i + 0.5) * bay, (bay - pier) / 2, 0.6, 0.92, 1, WALL_T, steps);
    parts.push(f.build());
    return merged(parts);
  };
  return withDistanceModel(cached(`arcade-${n}`, () => draw(ARCH_STEPS)), () => draw(4));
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
