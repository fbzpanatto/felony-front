import * as THREE from 'three';
import { markStaticShadowDirty } from '../graphics/shadow-cache';
import { CONFIG } from '../../models/constants';
import { SOLIDS } from '../../models/solids';
import { GraphicsService } from '../graphics.service';
import { Breakable, markDestroyed } from './breakables';
import { Signals, type StreetHeadPose } from './signals';
import type { ChunkSolid } from './buckets';
import type { Chunk } from './chunk-mesh';
import type { ChunkStreaming } from './streaming';

interface BuildingBox { bx: number; bz: number; hw: number; hd: number; c?: number; s?: number; g?: number; lotProtection?: ChunkSolid['lotProtection'] }

interface BuildingBound { minX: number; maxX: number; minZ: number; maxZ: number }

interface CollisionBoxes { readonly buildings: BuildingBox[]; readonly bound: BuildingBound }

interface BuildingCollision extends CollisionBoxes {
  readonly movement?: CollisionBoxes & { readonly protection: readonly NonNullable<ChunkSolid['lotProtection']>[] };
}

interface IndexedChunk { readonly chunk: Chunk; readonly order: number }

const protectionActive = (tile: NonNullable<ChunkSolid['lotProtection']>): boolean => tile.active;

interface LoteUserData {
  marks: Array<{ k: string; r: { x: number; z: number; sx: number; sz: number } }>;
  residential?: boolean;
}

const NO_CHUNKS: readonly IndexedChunk[] = [];
const SIGNAL_POLE_HALF = 0.3;
const BRIDGE_MIN_HALF = 1;
const BRIDGE_YAW_EPS = 1e-3;

export class CityCollision {
  private indexedRevision = -1;
  private readonly collisionCells = new Map<string, IndexedChunk[]>();
  private readonly indexedChunks: IndexedChunk[] = [];
  private readonly candidates = new Set<IndexedChunk>();
  private readonly orderedCandidates: IndexedChunk[] = [];

  private pushHit = false;
  private pushPen = 0;
  private pushNx = 0;
  private pushNz = 0;

  constructor(private readonly streaming: ChunkStreaming, private readonly signals: Signals, private readonly graphics: GraphicsService) {}

  collideBuildings(pos: THREE.Vector2, radius: number, out: THREE.Vector2, useLotBoundary = false): THREE.Vector2 | null {
    this.pushReset();
    const px = pos.x, pz = pos.y;

    for (const { chunk } of this.nearbyChunks(px, pz, radius)) {
      const boxes = this.buildingsOf(chunk);
      const { movement } = boxes;
      const { buildings: blds, bound } = useLotBoundary && movement?.protection.every(protectionActive) ? movement : boxes;
      if (px < bound.minX - radius || px > bound.maxX + radius || pz < bound.minZ - radius || pz > bound.maxZ + radius) continue;

      for (let i = 0; i < blds.length; i++) {
        const b = blds[i];
        if (b.g !== undefined && 2 * radius < b.g) continue;
        if (b.c === undefined || b.s === undefined) this.pushOut(b.bx, b.bz, b.hw, b.hd, px, pz, radius);
        else this.pushOutObb(b.bx, b.bz, b.hw, b.hd, b.c, b.s, px, pz, radius);
      }
    }

    return this.pushApply(pos, out);
  }

  private nearbyChunks(x: number, z: number, radius: number): readonly IndexedChunk[] {
    if (this.indexedRevision !== this.streaming.chunks.revision) this.indexChunks();
    const minI = Math.floor((x - radius) / CONFIG.CHUNK), maxI = Math.floor((x + radius) / CONFIG.CHUNK);
    const minJ = Math.floor((z - radius) / CONFIG.CHUNK), maxJ = Math.floor((z + radius) / CONFIG.CHUNK);
    if (minI === maxI && minJ === maxJ) return this.collisionCells.get(`${minI},${minJ}`) ?? NO_CHUNKS;
    const cells = (maxI - minI + 1) * (maxJ - minJ + 1);
    if (!Number.isFinite(cells) || cells > this.collisionCells.size) return this.indexedChunks;

    const candidates = this.candidates;
    candidates.clear();
    for (let i = minI; i <= maxI; i++) for (let j = minJ; j <= maxJ; j++) {
      const cell = this.collisionCells.get(`${i},${j}`);
      if (cell) for (const entry of cell) candidates.add(entry);
    }
    const ordered = this.orderedCandidates;
    ordered.length = 0;
    for (const entry of candidates) ordered.push(entry);
    candidates.clear();
    // Equal penetration keeps the first hit in the original chunk insertion order.
    return ordered.sort((a, b) => a.order - b.order);
  }

  private indexChunks(): void {
    this.collisionCells.clear();
    this.indexedChunks.length = 0;
    this.orderedCandidates.length = 0;
    for (const chunk of this.streaming.chunks.values()) {
      const entry = { chunk, order: this.indexedChunks.length };
      this.indexedChunks.push(entry);
      const { bound } = this.buildingsOf(chunk);
      const x = chunk.cx * CONFIG.CHUNK, z = chunk.cy * CONFIG.CHUNK;
      const props = chunk.group.userData['breakables'] as Map<number, Breakable> | undefined;
      const solids = chunk.group.userData['solidos'] as ChunkSolid[] | undefined;
      const propRange = props && solids?.some(solid => solid.tag !== undefined) ? CONFIG.CHUNK : -Infinity;
      const minI = Math.floor(Math.min(bound.minX, x - propRange) / CONFIG.CHUNK);
      const maxI = Math.floor(Math.max(bound.maxX, x + propRange) / CONFIG.CHUNK);
      const minJ = Math.floor(Math.min(bound.minZ, z - propRange) / CONFIG.CHUNK);
      const maxJ = Math.floor(Math.max(bound.maxZ, z + propRange) / CONFIG.CHUNK);
      for (let i = minI; i <= maxI; i++) for (let j = minJ; j <= maxJ; j++) {
        const key = `${i},${j}`;
        const cell = this.collisionCells.get(key);
        if (cell) cell.push(entry);
        else this.collisionCells.set(key, [entry]);
      }
    }
    this.indexedRevision = this.streaming.chunks.revision;
  }

  private buildingsOf(chunk: Chunk): BuildingCollision {
    const data = chunk.group.userData;
    const cached = data['buildingCollision'] as BuildingCollision | undefined;
    if (cached) return cached;
    const blds: BuildingBox[] = [];
    const ox = chunk.cx * CONFIG.CHUNK;
    const oz = chunk.cy * CONFIG.CHUNK;
    const lotes = chunk.group.userData['lotes'] as LoteUserData[] | undefined;
    if (lotes) {
      for (let l = 0; l < lotes.length; l++) {
        const marks = lotes[l].marks;
        for (let m = 0; m < marks.length; m++) {
          const mark = marks[m];
          if (mark.k !== '@pegada') continue;
          blds.push({
            bx: ox + mark.r.x,
            bz: oz + mark.r.z,
            hw: mark.r.sx / 2,
            hd: mark.r.sz / 2,
          });
        }
      }
    }
    const solidos = SOLIDS ? chunk.group.userData['solidos'] as ChunkSolid[] | undefined : undefined;
    if (solidos) {
      for (let s = 0; s < solidos.length; s++) {
        const sol = solidos[s];
        const box: BuildingBox = { bx: ox + sol.x, bz: oz + sol.z, hw: sol.hw, hd: sol.hd };
        if (sol.yaw !== undefined) { box.c = Math.cos(sol.yaw); box.s = Math.sin(sol.yaw); }
        if (sol.tag === undefined && sol.lotProtection) box.lotProtection = sol.lotProtection;
        blds.push(box);
      }
    }
    this.addBridges(blds);
    const bound = this.boundOf(blds);
    const protections = new Set<NonNullable<ChunkSolid['lotProtection']>>();
    for (const box of blds) if (box.lotProtection) protections.add(box.lotProtection);
    let collision: BuildingCollision = { buildings: blds, bound };
    if (protections.size > 0) {
      const movement = blds.filter(box => !box.lotProtection);
      collision = { ...collision, movement: { buildings: movement, bound: this.boundOf(movement), protection: [...protections] } };
    }
    data['buildingCollision'] = collision;
    return collision;
  }

  private boundOf(blds: BuildingBox[]): BuildingBound {
    const bound = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const b of blds) {
      const ex = b.c === undefined || b.s === undefined ? b.hw : Math.hypot(b.hw, b.hd);
      const ez = b.c === undefined || b.s === undefined ? b.hd : ex;
      if (b.bx - ex < bound.minX) bound.minX = b.bx - ex;
      if (b.bx + ex > bound.maxX) bound.maxX = b.bx + ex;
      if (b.bz - ez < bound.minZ) bound.minZ = b.bz - ez;
      if (b.bz + ez > bound.maxZ) bound.maxZ = b.bz + ez;
    }
    return bound;
  }

  // shortcut: bridges are per chunk and same-yaw only; rows across chunk edges or curved rows keep a notch — merge across chunks if playtest shows it.
  private addBridges(blds: BuildingBox[]): void {
    if (CONFIG.WALL_BRIDGE_GAP <= 0) return;
    const n = blds.length;
    for (let i = 0; i < n; i++) {
      const a = blds[i];
      if (Math.min(a.hw, a.hd) < BRIDGE_MIN_HALF) continue;
      for (let j = i + 1; j < n; j++) {
        const b = blds[j];
        if (Math.min(b.hw, b.hd) < BRIDGE_MIN_HALF) continue;
        this.bridgeBetween(blds, a, b);
      }
    }
  }

  private bridgeBetween(blds: BuildingBox[], a: BuildingBox, b: BuildingBox): void {
    const rotated = a.c !== undefined && a.s !== undefined;
    if (rotated !== (b.c !== undefined && b.s !== undefined)) return;
    const c = a.c ?? 1, s = a.s ?? 0;
    if (Math.abs((b.c ?? 1) - c) >= BRIDGE_YAW_EPS || Math.abs((b.s ?? 0) - s) >= BRIDGE_YAW_EPS) return;

    const dx = b.bx - a.bx, dz = b.bz - a.bz;
    const lx = c * dx - s * dz, lz = s * dx + c * dz;
    const maxGap = CONFIG.WALL_BRIDGE_GAP;
    const gx = Math.abs(lx) - a.hw - b.hw;
    const gz = Math.abs(lz) - a.hd - b.hd;
    const loZ = Math.max(-a.hd, lz - b.hd), hiZ = Math.min(a.hd, lz + b.hd);
    const loX = Math.max(-a.hw, lx - b.hw), hiX = Math.min(a.hw, lx + b.hw);

    let cx: number, cz: number, hw: number, hd: number, g: number;
    if (gx > 0 && gx <= maxGap && hiZ > loZ) {
      cx = Math.sign(lx) * (a.hw + gx / 2); cz = (loZ + hiZ) / 2; hw = gx / 2; hd = (hiZ - loZ) / 2; g = gx;
    } else if (gz > 0 && gz <= maxGap && hiX > loX) {
      cx = (loX + hiX) / 2; cz = Math.sign(lz) * (a.hd + gz / 2); hw = (hiX - loX) / 2; hd = gz / 2; g = gz;
    } else return;

    const bx = a.bx + c * cx + s * cz, bz = a.bz - s * cx + c * cz;
    blds.push(rotated ? { bx, bz, hw, hd, c, s, g } : { bx, bz, hw, hd, g });
  }

  /**
   * Postes de luz e semáforos que o carro toca acima de PROP_BREAK_SPEED caem e saem da colisão.
   * Devolve quantos caíram; abaixo da velocidade nada muda e a colisão comum segura o carro.
   */
  smashProps(pos: THREE.Vector2, radius: number, vel: THREE.Vector2): number {
    const speed = Math.hypot(vel.x, vel.y);
    if (!SOLIDS || speed < CONFIG.PROP_BREAK_SPEED) return 0;
    const px = pos.x, pz = pos.y;
    let count = 0;
    for (const { chunk } of this.nearbyChunks(px, pz, 0)) {
      const ox = chunk.cx * CONFIG.CHUNK, oz = chunk.cy * CONFIG.CHUNK;
      if (Math.abs(px - ox) > CONFIG.CHUNK || Math.abs(pz - oz) > CONFIG.CHUNK) continue;
      const solidos = chunk.group.userData['solidos'] as ChunkSolid[] | undefined;
      const breakables = chunk.group.userData['breakables'] as Map<number, Breakable> | undefined;
      if (!solidos || !breakables) continue;
      for (let s = solidos.length - 1; s >= 0; s--) {
        const sol = solidos[s];
        if (sol.tag === undefined) continue;
        const dx = px - ox - sol.x, dz = pz - oz - sol.z;
        const lx = sol.yaw === undefined ? dx : Math.cos(sol.yaw) * dx - Math.sin(sol.yaw) * dz;
        const lz = sol.yaw === undefined ? dz : Math.sin(sol.yaw) * dx + Math.cos(sol.yaw) * dz;
        if (Math.abs(lx) > radius + sol.hw || Math.abs(lz) > radius + sol.hd) continue;
        const prop = breakables.get(sol.tag);
        solidos.splice(s, 1);
        chunk.group.userData['buildingCollision'] = undefined;
        if (!prop) continue;
        markDestroyed(ox + prop.x, oz + prop.z, prop.entity);
        this.toppleLamp(prop, ox, oz, vel, speed);
        count++;
      }
    }
    const ci = Math.round(px / CONFIG.CHUNK), cj = Math.round(pz / CONFIG.CHUNK);
    this.visitStreetPoles(ci, cj, pose => {
      if (Math.abs(px - pose.pole.x) > radius + SIGNAL_POLE_HALF || Math.abs(pz - pose.pole.z) > radius + SIGNAL_POLE_HALF) return;
      this.signals.toppleStreet(pose, vel.x, vel.y, speed);
      count++;
    });
    return count;
  }

  private toppleLamp(prop: Breakable, ox: number, oz: number, vel: THREE.Vector2, speed: number): void {
    const meshes: THREE.Object3D[] = [];
    const owned: THREE.Material[] = [];
    const m = new THREE.Matrix4(), inv = new THREE.Matrix4().makeTranslation(-prop.x, 0, -prop.z);
    const tint = new THREE.Color();
    for (const part of prop.parts) {
      part.mesh.setVisibleAt(part.id, false);
      markStaticShadowDirty();
      if (part.night) continue;
      const mat = (part.mesh.material as THREE.MeshStandardMaterial).clone();
      mat.vertexColors = false;
      if ((part.mesh as unknown as { _colorsTexture: unknown })._colorsTexture) {
        part.mesh.getColorAt(part.id, tint);
        mat.color.multiply(tint);
      }
      owned.push(mat);
      const mesh = new THREE.Mesh(part.geo, mat);
      mesh.castShadow = true;
      part.mesh.getMatrixAt(part.id, m);
      mesh.applyMatrix4(m.premultiply(inv));
      meshes.push(mesh);
    }
    this.graphics.fallingProps.spawn(meshes, ox + prop.x, 0, oz + prop.z, vel.x, vel.y, speed, owned);
  }

  collideSignals(pos: THREE.Vector2, radius: number, out: THREE.Vector2): THREE.Vector2 | null {
    if (!SOLIDS) return null;
    this.pushReset();
    const px = pos.x, pz = pos.y;
    const ci = Math.round(px / CONFIG.CHUNK), cj = Math.round(pz / CONFIG.CHUNK);
    this.visitStreetPoles(ci, cj, ({ pole }) => this.pushOut(pole.x, pole.z, SIGNAL_POLE_HALF, SIGNAL_POLE_HALF, px, pz, radius));
    return this.pushApply(pos, out);
  }

  private visitStreetPoles(i: number, j: number, visit: (pose: StreetHeadPose) => void): void {
    for (let x = i - 1; x <= i + 1; x++) for (let z = j - 1; z <= j + 1; z++) {
      const poses = this.signals.streetPolesAt(x, z);
      if (!poses) continue;
      for (const pose of poses) if (!pose.destroyed) visit(pose);
    }
  }

  private pushReset(): void {
    this.pushHit = false;
    this.pushPen = 0;
    this.pushNx = 0;
    this.pushNz = 0;
  }

  private pushApply(pos: THREE.Vector2, out: THREE.Vector2): THREE.Vector2 | null {
    if (!this.pushHit) return null;
    pos.x += this.pushNx * this.pushPen;
    pos.y += this.pushNz * this.pushPen;
    out.set(this.pushNx, this.pushNz);
    return out;
  }

  private pushOutObb(bx: number, bz: number, hw: number, hd: number, c: number, s: number, px: number, pz: number, radius: number): void {
    const dx = px - bx, dz = pz - bz;
    const before = this.pushPen;
    this.pushOut(0, 0, hw, hd, c * dx - s * dz, s * dx + c * dz, radius);
    if (this.pushPen === before) return;
    const lx = this.pushNx, lz = this.pushNz;
    this.pushNx = c * lx + s * lz;
    this.pushNz = -s * lx + c * lz;
  }

  private pushOut(bx: number, bz: number, hw: number, hd: number, px: number, pz: number, radius: number): void {
    const closestX = bx - hw > px ? bx - hw : (bx + hw < px ? bx + hw : px);
    const closestZ = bz - hd > pz ? bz - hd : (bz + hd < pz ? bz + hd : pz);
    const distX = px - closestX;
    const distZ = pz - closestZ;
    const dist2 = distX * distX + distZ * distZ;
    if (dist2 >= radius * radius) return;

    let nx = 0, nz = 0, pen = 0;
    if (dist2 > 1e-6) {
      const d = Math.sqrt(dist2);
      nx = distX / d;
      nz = distZ / d;
      pen = radius - d;
    } else {
      const toLeft = px - (bx - hw);
      const toRight = (bx + hw) - px;
      const toTop = pz - (bz - hd);
      const toBottom = (bz + hd) - pz;
      const min = Math.min(toLeft, toRight, toTop, toBottom);
      if (min === toLeft) { nx = -1; nz = 0; }
      else if (min === toRight) { nx = 1; nz = 0; }
      else if (min === toTop) { nx = 0; nz = -1; }
      else { nx = 0; nz = 1; }
      pen = radius + min;
    }
    if (pen > this.pushPen) {
      this.pushPen = pen;
      this.pushNx = nx;
      this.pushNz = nz;
      this.pushHit = true;
    }
  }
}
