import * as THREE from 'three';
import { hash2 } from '../../../models/utils';
import type { Rect } from '../geometry';
import { RooftopLayout } from '../rooftop-layout';

export interface ShopSink {
  readonly proceduralOnly?: boolean;
  slab?(k: string, geo: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number): void;
  box(k: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): void;
  geo(k: string, geo: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number): void;
}

const visibleSlabs = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

export function visibleGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  return visibleSlabs.get(geo) ?? geo;
}

function slabGeometry(sides: readonly number[]): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry();
  const full = box.clone();
  box.clearGroups();
  box.setIndex(Array.from(box.index!.array).filter((_, i) => sides.includes(Math.floor(i / 6))));
  // Parcel selection depends on the closed model's budget. Strip sealed faces only on upload.
  visibleSlabs.set(full, box);
  return full;
}

const enclosedDeck = slabGeometry([2, 3]);
const supportedBase = slabGeometry([0, 1, 2, 4, 5]);

export class Placer {
  readonly w: number;
  readonly d: number;
  readonly roof: RooftopLayout;

  constructor(
    private readonly sink: ShopSink,
    private readonly r: Rect,
    private readonly onZ: boolean,
    private readonly dir: number,
    private readonly seed: number,
  ) {
    this.w = onZ ? r.sx : r.sz;
    this.d = onZ ? r.sz : r.sx;
    this.roof = new RooftopLayout(this.w, this.d);
  }

  get proceduralOnly(): boolean { return this.sink.proceduralOnly === true; }

  roll(salt: number): number {
    return hash2(this.seed * 7 + salt, salt * 13 + 5);
  }

  pick<T>(list: readonly T[], salt: number): T {
    return list[Math.floor(this.roll(salt) * list.length) % list.length];
  }

  /** Borda de trás na câmera iso: a única onde o que é baixo não fica atrás do parapeito. */
  farEdges(salt: number): readonly [readonly [number, number], readonly [number, number]] {
    const side = [-1, 0] as const;
    const rear = [0, -this.dir] as const;
    return this.roll(salt) < 0.5 ? [side, rear] : [rear, side];
  }

  private x(u: number, v: number): number {
    return this.r.x + (this.onZ ? u : this.dir * v);
  }

  private z(u: number, v: number): number {
    return this.r.z + (this.onZ ? this.dir * v : u);
  }

  box(k: string, u: number, y: number, v: number, su: number, sy: number, sv: number): void {
    this.sink.box(k, this.x(u, v), y, this.z(u, v), this.onZ ? su : sv, sy, this.onZ ? sv : su);
  }

  slab(k: string, u: number, y: number, v: number, su: number, sy: number, sv: number, cover: 'edges' | 'bottom'): void {
    if (!this.sink.slab) return this.box(k, u, y, v, su, sy, sv);
    const shape = cover === 'edges' ? enclosedDeck : supportedBase;
    this.sink.slab(k, shape, this.x(u, v), y, this.z(u, v), this.onZ ? su : sv, sy, this.onZ ? sv : su);
  }

  /** Sign of +u in a front-face (nv = 1) piece's local x: the facing turn mirrors it on half the lots. */
  get frontSign(): number {
    return this.onZ ? this.dir : -this.dir;
  }

  private facing(nu: number, nv: number): number {
    return this.onZ ? Math.atan2(nu, nv * this.dir) : Math.atan2(nv * this.dir, nu);
  }

  piece(k: string, g: THREE.BufferGeometry, u: number, y: number, v: number, su: number, sy: number, sv: number, nu: number, nv: number): void {
    this.sink.geo(k, g, this.x(u, v), y, this.z(u, v), su, sy, sv, this.facing(nu, nv));
  }
}
