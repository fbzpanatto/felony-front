import * as THREE from 'three';
import { GraphicsService } from '../graphics.service';
import { MergeEntry, hash2 } from '../../models/utils';
import { GREENERY } from '../../models/greenery';
import { SOLIDS } from '../../models/solids';
import { LAYER } from './geometry';
import { KitBudget } from './city-kit';
import { FICUS, OAK, TreeKind, crownGeo, shapeFit, shrubGeo, trunkGeo } from './flora';
import { PILOT_TILE_M } from '../graphics/pilot-art';
import { pilotShrub, pilotTree } from './pilot-flora';
import type { StationCanopy } from '../graphics/station-lights';
import type { BreakableId, BreakableRef } from './breakables';

interface CachedBatch {
  readonly key: string;
  readonly uvRect?: [number, number, number, number];
  readonly color?: number;
  readonly surface?: number;
}

export interface ChunkSolid {
  x: number;
  z: number;
  hw: number;
  hd: number;
  tag?: number;
  yaw?: number;
  lotProtection?: Readonly<{ active: boolean }>;
}

const SHRUB_LEAVES: readonly string[] = ['shrubGreen', 'shrubOlive', 'treeSage'];

export class Buckets {
  b = new Map<string, MergeEntry[]>();

  flora: readonly TreeKind[] = [OAK, FICUS];

  readonly stationCanopies: StationCanopy[] = [];

  readonly solids: ChunkSolid[] = [];

  /** Props derrubáveis em montagem: tudo que entra entre begin/end ganha a mesma `tag`. */
  readonly breakMeta = new Map<number, BreakableRef & { ry: number }>();
  private tag: number | undefined;

  /** Assentos de pedestre (coordenadas locais do chunk); `brk` liga o assento ao prop derrubável. */
  readonly seats: { x: number; z: number; yaw: number; h: number; ax: number; az: number; brk: BreakableRef | null }[] = [];

  layer: number = LAYER.piso;

  /** Porto Norte art: city keys swapped for the pilot materials, shrubs drawn as pilot crowns. */
  remap: Readonly<Record<string, string>> | null = null;
  architecture: ((part: { key: string; geo: THREE.BufferGeometry }) => { key: string; geo: THREE.BufferGeometry; color?: number }) | null = null;

  readonly kit = new KitBudget();

  private static readonly m = new THREE.Matrix4();
  private static readonly p = new THREE.Vector3();
  private static readonly q = new THREE.Quaternion();
  private static readonly s = new THREE.Vector3();
  private static readonly axisY = new THREE.Vector3(0, 1, 0);
  private static readonly e = new THREE.Euler();

  private readonly batchCache = new Map<string, CachedBatch>();
  private readonly geoBox: THREE.BufferGeometry;
  private readonly geoPlane: THREE.BufferGeometry;
  private readonly geoBush: Record<number, THREE.BufferGeometry> = {};
  private readonly geoBushCards: Record<number, THREE.BufferGeometry> = {};

  constructor(private graphics: GraphicsService, readonly proceduralOnly = false, readonly breakableOrigin?: { x: number; z: number }) {
    this.geoBox = graphics.geo['box'];
    this.geoPlane = graphics.geo['plane'];
  }

  private batch(k: string): CachedBatch {
    k = this.remap?.[k] ?? k;
    let c = this.batchCache.get(k);
    if (!c) {
      const info = this.graphics.cityBatch(k);
      c = { key: info.key, uvRect: info.uvRect, color: info.color, surface: info.surface };
      this.batchCache.set(k, c);
    }
    return c;
  }

  /** Chave de lote (merge) em que `k` cai. */
  keyOf(k: string): string {
    return this.batch(k).key;
  }

  private styled(k: string, geo: THREE.BufferGeometry): readonly [CachedBatch, THREE.BufferGeometry] {
    const part = this.architecture?.({ key: k, geo });
    const info = this.batch(part?.key ?? k);
    return [part?.color === undefined ? info : { ...info, color: part.color }, part?.geo ?? geo];
  }

  private pushCached(
    info: CachedBatch,
    geo: THREE.BufferGeometry,
    matrix: THREE.Matrix4,
    uvRect?: [number, number, number, number],
    uvRectTop?: [number, number, number, number],
    uvScale?: [number, number],
    autoUV?: [number, number, number],
    layer = this.layer,
  ): void {
    let arr = this.b.get(info.key);
    if (!arr) {
      arr = [];
      this.b.set(info.key, arr);
    }
    arr.push({
      geo,
      matrix,
      uvRect: uvRect ?? info.uvRect,
      uvRectTop,
      uvScale,
      autoUV,
      color: info.color,
      surface: info.surface,
      layer,
      tag: this.tag,
    });
  }

  beginBreakable(x: number, z: number, ry: number, entity?: BreakableId): void {
    this.tag = this.breakMeta.size + 1;
    this.breakMeta.set(this.tag, { x, z, ry, ...(entity && { entity }) });
  }

  endBreakable(): void {
    this.tag = undefined;
  }

  add(
    k: string,
    geo: THREE.BufferGeometry,
    matrix: THREE.Matrix4,
    uvRect?: [number, number, number, number],
    uvRectTop?: [number, number, number, number],
    uvScale?: [number, number],
    autoUV?: [number, number, number],
    color?: number,
  ): void {
    const [info, geometry] = this.styled(k, geo);
    this.pushCached(color === undefined ? info : { ...info, color }, geometry, matrix.clone(), uvRect, uvRectTop, uvScale, autoUV);
  }

  addOwnedPart(part: MergeEntry & { readonly key: string }): void {
    const { key, geo, matrix, uvRect, uvRectTop, uvScale, autoUV, color, layer } = part;
    const [info, geometry] = this.styled(key, geo);
    this.pushCached(color === undefined ? info : { ...info, color }, geometry, matrix, uvRect, uvRectTop, uvScale, autoUV, layer);
  }

  in(layer: number, fn: () => void): void {
    const prev = this.layer;
    this.layer = layer;
    fn();
    this.layer = prev;
  }

  slab(k: string, geo: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
    this.geo(k, geo, x, y, z, sx, sy, sz, 0, Buckets.tiled(this.keyOf(k), sx, sz));
  }

  box(k: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number = 0, autoUV?: boolean, uvScale?: [number, number]): void {
    Buckets.m.compose(
      Buckets.p.set(x, y, z),
      Buckets.q.setFromAxisAngle(Buckets.axisY, ry),
      Buckets.s.set(sx, sy, sz),
    );
    const [info, geometry] = this.styled(k, this.geoBox);
    const scale = uvScale ?? Buckets.tiled(info.key, sx, sz);
    this.pushCached(info, geometry, Buckets.m.clone(), undefined, undefined, scale, autoUV ? [sx, sy, sz] : undefined);
  }

  tiltedBox(k: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number, pitch: number): void {
    Buckets.m.compose(
      Buckets.p.set(x, y, z),
      Buckets.q.setFromEuler(Buckets.e.set(0, ry, pitch, 'YXZ')),
      Buckets.s.set(sx, sy, sz),
    );
    const [info, geometry] = this.styled(k, this.geoBox);
    this.pushCached(info, geometry, Buckets.m.clone(), undefined, undefined, Buckets.tiled(info.key, sx, sz));
  }

  boxUV(k: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number = 0, uvScale?: [number, number], uvRect?: [number, number, number, number]): void {
    Buckets.m.compose(
      Buckets.p.set(x, y, z),
      Buckets.q.setFromAxisAngle(Buckets.axisY, ry),
      Buckets.s.set(sx, sy, sz),
    );
    const [info, geometry] = this.styled(k, this.geoBox);
    this.pushCached(info, geometry, Buckets.m.clone(), uvRect, undefined, uvScale);
  }

  acUnit(x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
    this.box('concrete', x, y + sy / 2, z, sx, sy, sz);
  }

  /** `uvScale` repete a textura do material (RepeatWrapping) `uvScale[0] x uvScale[1]` vezes
   *  na peça — é o que mantém a telha do mesmo tamanho em telhado grande e pequeno. */
  geo(k: string, geo: THREE.BufferGeometry, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number = 0, uvScale?: [number, number]): void {
    Buckets.m.compose(
      Buckets.p.set(x, y, z),
      Buckets.q.setFromAxisAngle(Buckets.axisY, ry),
      Buckets.s.set(sx, sy, sz),
    );
    const [info, geometry] = this.styled(k, geo);
    this.pushCached(info, geometry, Buckets.m.clone(), undefined, undefined, uvScale);
  }

  cornerSlab(k: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, cx: number, cz: number, r: number, uvScale?: [number, number]): void {
    Buckets.m.compose(
      Buckets.p.set(x, y, z),
      Buckets.q.setFromAxisAngle(Buckets.axisY, 0),
      Buckets.s.set(1, 1, 1),
    );
    const info = this.batch(k);
    const scale = uvScale ?? Buckets.tiled(info.key, sx, sz);
    this.pushCached(info, this.graphics.cornerSlab(sx, sy, sz, cx, cz, r), Buckets.m.clone(), undefined, undefined, scale);
  }

  cornerCurb(k: string, x: number, y: number, z: number, rOut: number, cT: number, cH: number, ry: number): void {
    Buckets.m.compose(
      Buckets.p.set(x, y, z),
      Buckets.q.setFromAxisAngle(Buckets.axisY, ry),
      Buckets.s.set(1, 1, 1),
    );
    this.pushCached(this.batch(k), this.graphics.cornerCurbArc(rOut, cT, cH), Buckets.m.clone());
  }

  solid(x: number, z: number, sx: number, sz: number): void {
    if (!SOLIDS) return;
    this.solids.push({ x, z, hw: sx, hd: sz, tag: this.tag });
  }

  private static tiled(key: string, sx: number, sz: number): [number, number] | undefined {
    if (key === 'apron') return [sx / 4.0, sz / 4.0];
    const m = PILOT_TILE_M[key];
    return m ? [sx / m, sz / m] : undefined;
  }

  private pickOf<T>(list: readonly T[], x: number, z: number, salt: number): T {
    return list[Math.floor(hash2(Math.round(x * 10) + salt, Math.round(z * 10) - salt * 3) * list.length) % list.length];
  }

  tree(variant: number, x: number, y: number, z: number, trunkH: number, crownSx: number, crownSy: number, ry: number): void {
    this.plant(this.pickOf(this.flora, x, z, 211), variant, x, y, z, trunkH, crownSx, crownSy, ry);
  }

  /** Espécie escolhida por quem planta: o salgueiro da beira do lago não sai do sorteio da rua. */
  plant(kind: TreeKind, variant: number, x: number, y: number, z: number, trunkH: number, crownSx: number, crownSy: number, ry: number): void {
    if (this.remap) return pilotTree(this, kind, x, y, z, trunkH, crownSx, crownSy, ry);
    const fit = shapeFit(kind.shape);
    const width = crownSx * fit.width, height = crownSy * fit.height;
    const stem = trunkH * fit.trunk;
    const girth = Math.max(0.9, crownSx * 0.8);
    const cy = y + stem - 0.12 * crownSy + 0.42 * height;
    const lean = kind.shape === 'palm' ? 0.3 * girth : 0;
    const cx = x + lean * Math.cos(ry), cz = z - lean * Math.sin(ry);
    this.quad('pilotContact', x, y + 0.012, z, width, width);
    this.in(LAYER.tronco, () => this.geo(kind.bark, trunkGeo(kind.shape), x, y, z, girth, stem, girth, ry));
    this.in(LAYER.arvore, () => this.geo(this.pickOf(kind.leaves, x, z, 59), crownGeo(kind.shape, variant), cx, cy, cz, width, height, width, ry));
  }

  bush(variant: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number): void {
    if (this.remap) { pilotShrub(this, x, y, z, Math.max(0.6, Math.min(1.4, (sx + sz) / 2.4))); return; }
    if (GREENERY) {
      this.geo(this.pickOf(SHRUB_LEAVES, x, z, 83), shrubGeo(variant), x, y, z, 1.3 * sx, sy, 1.3 * sz, ry);
      return;
    }
    Buckets.m.compose(
      Buckets.p.set(x, y, z),
      Buckets.q.setFromAxisAngle(Buckets.axisY, ry),
      Buckets.s.set(sx, sy, sz),
    );
    const mat = Buckets.m.clone();
    let bush = this.geoBush[variant];
    if (!bush) {
      bush = this.graphics.geo['bush' + variant];
      this.geoBush[variant] = bush;
    }
    let cards = this.geoBushCards[variant];
    if (!cards) {
      cards = this.graphics.geo['bushCards' + variant];
      this.geoBushCards[variant] = cards;
    }
    this.pushCached(this.batch('foliage'), bush, mat);
    this.pushCached(this.batch('foliageCard'), cards, mat);
  }

  quad(k: string, x: number, y: number, z: number, sx: number, sz: number, ry: number = 0): void {
    Buckets.m.compose(
      Buckets.p.set(x, y, z),
      Buckets.q.setFromAxisAngle(Buckets.axisY, ry),
      Buckets.s.set(sx, 1, sz),
    );
    const info = this.batch(k);
    this.pushCached(info, this.geoPlane, Buckets.m.clone(), undefined, undefined, Buckets.tiled(info.key, sx, sz));
  }
}
