import * as THREE from 'three';
import { GameStateService } from '../game-state.service';
import type { ServiceZone, Landmark } from '../city.service';
import { CONFIG } from '../../models/constants';
import { perfBegin, perfEnd } from '../../models/perf-probe';
import { ChunkMesh, Chunk, PreparoDeChunk } from './chunk-mesh';
import type { OrganicChunkFeed } from './organic-district-chunks';

const VIS_R = 2;
// Per-frame CPU slice for preparing/assembling the one chunk in flight (ms). At least one step always runs.
const OBRA_MS = 4;

type Obra =
  | { key: string; montar: false; passos: Generator<void, PreparoDeChunk, void> }
  | { key: string; montar: true; prep: PreparoDeChunk; passos: Generator<void, Chunk, void> | null };

const snapAxis = (c: number, previous: number): number => {
  const m = Math.abs(c);
  return m >= 0.5 ? Math.sign(c) : m < 0.3 ? 0 : previous;
};

class ResidentChunks extends Map<string, Chunk> {
  revision = 0;

  override set(key: string, chunk: Chunk): this {
    if (this.get(key) !== chunk) this.revision++;
    return super.set(key, chunk);
  }

  override delete(key: string): boolean {
    if (!super.delete(key)) return false;
    this.revision++;
    return true;
  }

  override clear(): void {
    if (this.size) this.revision++;
    super.clear();
  }
}

export class ChunkStreaming {
  private scene!: THREE.Scene;
  readonly chunks = new ResidentChunks();
  private disposeQueue: Chunk[] = [];
  private buildQueue: { cx: number; cy: number; key: string }[] = [];

  private readonly _neededKeys = new Set<string>();
  private readonly _queuedKeys = new Set<string>();
  private organicPreview: OrganicChunkFeed | null = null;
  private readonly organicVisible = new Set<string>();
  private lastRebuildState = 0;
  private poolDeChunks = new Map<string, Chunk>();
  private obra: Obra | null = null;
  private ultimoX = 0;
  private ultimoZ = 0;
  private ehNoite = false;

  private lastCcx = NaN;
  private lastCcy = NaN;
  private lastFrenteX = 0;
  private lastFrenteZ = 0;
  private dirX = 0;
  private dirZ = 0;

  private readonly lod: boolean = typeof localStorage === 'undefined' || localStorage.getItem('lod') !== '0';
  private lodCcx = NaN;
  private lodCcy = NaN;
  private lodRaio = -1;
  private readonly filaDetalhe = new Set<Chunk>();

  constructor(
    private gameState: GameStateService,
    private mesh: ChunkMesh,
    private services: ServiceZone[],
    private landmarks: Landmark[],
    private prepararChunk: (cx: number, cy: number, key: string) => Generator<void, PreparoDeChunk, void>,
  ) {}

  setScene(sc: THREE.Scene): void { this.scene = sc; }

  setOrganicPreview(source: OrganicChunkFeed): void {
    this.organicPreview = source;
  }

  /** The scan only runs when the player changes chunk; a feed that gains or loses cells has to ask for another. */
  invalidate(): void {
    this.lastCcx = NaN;
  }

  reset(): void {
    for (const ch of this.chunks.values()) this.disposeChunk(ch);
    this.chunks.clear();
    for (const ch of this.poolDeChunks.values()) this.disposeChunk(ch);
    this.poolDeChunks.clear();
    for (const ch of this.disposeQueue) this.disposeChunk(ch);
    this.disposeQueue.length = 0;
    this.cancelarObra();
    this._queuedKeys.clear();
    this.buildQueue.length = 0;
    this.services.length = 0;
    this.landmarks.length = 0;
    this.lastCcx = NaN;
    this.lastCcy = NaN;
    this.lastFrenteX = 0;
    this.lastFrenteZ = 0;
    this.resetDetalhe();
  }

  private resetDetalhe(): void {
    this.filaDetalhe.clear();
    this.lodCcx = NaN;
    this.lodCcy = NaN;
    this.lodRaio = -1;
  }

  private raioDetalhe(): number {
    const q = this.gameState?.quality();
    if (q === 'LOW') return 0;
    if (q === 'MEDIUM') return 1;
    return 2;
  }

  private drenarDetalhe(ccx: number, ccy: number, raio: number): void {
    const fila = this.filaDetalhe;
    if (fila.size === 0) return;
    const chunks = this.chunks;
    const lod = this.lod;

    for (const ch of fila) {
      const vivo = chunks.get(`${ch.cx},${ch.cy}`) === ch;
      if (!vivo || ch.detailVisible === ChunkStreaming.detalheDesejado(ch, ccx, ccy, raio, lod)) fila.delete(ch);
    }

    for (let n = 0; n < 2 && fila.size > 0; n++) {
      let alvo: Chunk | null = null;
      let melhor = Infinity;
      for (const ch of fila) {
        if (ch.detailVisible) continue;
        const d = Math.max(Math.abs(ch.cx - ccx), Math.abs(ch.cy - ccy));
        if (d < melhor) { melhor = d; alvo = ch; }
      }
      if (alvo) {
        this.mesh.setDetail(alvo, true);
        fila.delete(alvo);
        continue;
      }
      melhor = -1;
      for (const ch of fila) {
        const d = Math.max(Math.abs(ch.cx - ccx), Math.abs(ch.cy - ccy));
        if (d > melhor) { melhor = d; alvo = ch; }
      }
      if (!alvo) break;
      this.mesh.setDetail(alvo, false);
      fila.delete(alvo);
    }
  }

  private static detalheDesejado(ch: Chunk, ccx: number, ccy: number, raio: number, lod: boolean): boolean {
    return !lod || Math.max(Math.abs(ch.cx - ccx), Math.abs(ch.cy - ccy)) <= raio;
  }

  private paraOPool(key: string, ch: Chunk): void {
    this.poolDeChunks.delete(key);
    this.poolDeChunks.set(key, ch);
    if (this.poolDeChunks.size <= CONFIG.CHUNK_POOL) return;
    const maisAntigo = this.poolDeChunks.keys().next().value as string;
    const velho = this.poolDeChunks.get(maisAntigo)!;
    this.poolDeChunks.delete(maisAntigo);
    this.disposeQueue.push(velho);
  }

  private disposeChunk(ch: Chunk) {
    this.scene.remove(ch.group);
    for (const g of ch.ownedGeos) g.dispose();
    for (const b of ch.ownedBatches || []) b.dispose();
    ChunkStreaming.removeAll(this.services, ch.services);
    ChunkStreaming.removeAll(this.landmarks, ch.landmarks);
  }

  private cancelarObra(): void {
    const obra = this.obra;
    this.obra = null;
    if (!this.organicPreview || !obra) return;
    if (obra.passos) {
      obra.passos.return(undefined as never);
    } else if (obra.montar) {
      for (const geo of obra.prep.organic?.ownedGeos ?? []) geo.dispose();
    }
  }

  private organicSelection(cx: number, cy: number): void {
    const preview = this.organicPreview!;
    const needed = this._neededKeys;
    const visible = this.organicVisible;
    visible.clear();
    for (const key of needed) {
      const cell = preview.cells.get(key)!;
      if (Math.abs(cell.i - cx) <= VIS_R && Math.abs(cell.j - cy) <= VIS_R) visible.add(key);
    }
    for (const key of visible) for (const owner of preview.ownerKeys(key)) visible.add(owner);
    for (const key of visible) needed.add(key);
    for (const key of needed) for (const owner of preview.ownerKeys(key)) needed.add(owner);
    for (const key of needed) {
      if (this.chunks.has(key) || this._queuedKeys.has(key)) continue;
      const { i: cx, j: cy } = preview.cells.get(key)!;
      this.buildQueue.push({ key, cx, cy });
      this._queuedKeys.add(key);
    }
  }

  private prioritizeQueue(ccx: number, ccy: number, dirX: number, dirZ: number): void {
    const queue = this.buildQueue;
    const needed = this._neededKeys;
    const queuedKeys = this._queuedKeys;
    let kept = 0;
    for (const item of queue) {
      if (!needed.has(item.key) || this.chunks.has(item.key)) queuedKeys.delete(item.key);
      else queue[kept++] = item;
    }
    queue.length = kept;
    if (kept < 2) return;
    const ray = new Map<string, number>();
    if (dirX !== 0 || dirZ !== 0) {
      for (let k = 0; k <= VIS_R; k++) {
        const key = `${ccx + k * dirX},${ccy + k * dirZ}`;
        ray.set(key, k);
        for (const owner of this.organicPreview?.ownerKeys(key) ?? []) ray.set(owner, Math.min(ray.get(owner) ?? k, k));
      }
    }
    const rank = (item: { cx: number; cy: number; key: string }): number => {
      const onRay = ray.get(item.key);
      if (onRay !== undefined) return onRay;
      const dx = item.cx - ccx, dy = item.cy - ccy;
      const ahead = ray.size > 0 && dx * dirX + dy * dirZ > 0;
      return (ray.size > 0 ? VIS_R + 1 : 0) + Math.abs(dx) + Math.abs(dy) - (ahead ? 0.5 : 0);
    };
    queue.sort((a, b) => rank(a) - rank(b));
  }

  private refreshOrganicVisibility(): void {
    for (const [key, chunk] of this.chunks) {
      chunk.group.visible = this.organicVisible.has(key) && (chunk.group.visible || this.organicPreview!.ownerKeys(key).every(owner => this.chunks.has(owner)));
    }
  }

  private static removeAll<T>(arr: T[], items: readonly T[]): void {
    for (const it of items) {
      const i = arr.indexOf(it);
      if (i < 0) continue;
      for (let k = i; k < arr.length - 1; k++) arr[k] = arr[k + 1];
      arr.pop();
    }
  }

  update(px: number, pz: number, travel?: { readonly x: number; readonly z: number } | null) {
    if (this.gameState && this.gameState.forceRebuild() !== this.lastRebuildState) {
      this.lastRebuildState = this.gameState.forceRebuild();
      for (const ch of this.chunks.values()) this.disposeChunk(ch);
      for (const ch of this.disposeQueue) this.disposeChunk(ch);
      for (const ch of this.poolDeChunks.values()) this.disposeChunk(ch);
      this.poolDeChunks.clear();
      this.cancelarObra();
      this.disposeQueue.length = 0;
      this.chunks.clear();
      this.services.length = 0;
      this.buildQueue.length = 0;
      this._queuedKeys.clear();
      this.lastCcx = NaN;
      this.lastCcy = NaN;
      this.lastFrenteX = 0;
      this.lastFrenteZ = 0;
      this.resetDetalhe();
    }

    const ccx = Math.round(px / CONFIG.CHUNK);
    const ccy = Math.round(pz / CONFIG.CHUNK);
    const R = CONFIG.VIEW_RADIUS;

    const andouX = px - this.ultimoX;
    const andouZ = pz - this.ultimoZ;
    const frenteX = Math.abs(andouX) > 1 ? Math.sign(andouX) : 0;
    const frenteZ = Math.abs(andouZ) > 1 ? Math.sign(andouZ) : 0;
    this.ultimoX = px;
    this.ultimoZ = pz;

    const legacy = travel === undefined;
    this.dirX = travel ? snapAxis(travel.x, this.dirX) : 0;
    this.dirZ = travel ? snapAxis(travel.z, this.dirZ) : 0;
    const shiftX = legacy ? frenteX : this.dirX;
    const shiftZ = legacy ? frenteZ : this.dirZ;

    const needsRescan = ccx !== this.lastCcx || ccy !== this.lastCcy
      || shiftX !== this.lastFrenteX || shiftZ !== this.lastFrenteZ;

    const raioLod = this.raioDetalhe();
    if (ccx !== this.lodCcx || ccy !== this.lodCcy || raioLod !== this.lodRaio) {
      this.lodCcx = ccx;
      this.lodCcy = ccy;
      this.lodRaio = raioLod;
      for (const ch of this.chunks.values()) this.filaDetalhe.add(ch);
    }

    const chunks = this.chunks;
    const needed = this._neededKeys;
    const queuedKeys = this._queuedKeys;
    const buildQueue = this.buildQueue;

    if (needsRescan) {
      this.lastCcx = ccx;
      this.lastCcy = ccy;
      this.lastFrenteX = shiftX;
      this.lastFrenteZ = shiftZ;

      needed.clear();
      const sx = legacy ? Math.max(0, frenteX) : this.dirX;
      const sz = legacy ? Math.max(0, frenteZ) : this.dirZ;
      const xLo = -R + sx;
      const xHi = R + sx;
      const zLo = -R + sz;
      const zHi = R + sz;

      for (let dx = xLo; dx <= xHi; dx++) {
        const bx = ccx + dx;
        for (let dy = zLo; dy <= zHi; dy++) {
          const by = ccy + dy;
          const key = `${bx},${by}`;
          if (this.organicPreview && !this.organicPreview.cells.has(key)) continue;
          needed.add(key);
          if (!this.organicPreview && !chunks.has(key) && !queuedKeys.has(key)) {
            buildQueue.push({ cx: bx, cy: by, key });
            queuedKeys.add(key);
          }
        }
      }

      if (this.organicPreview) this.organicSelection(ccx, ccy);

      for (const [key, ch] of chunks) {
        if (!needed.has(key)) {
          chunks.delete(key);
          this.scene.remove(ch.group);
          if (this.organicPreview) this.disposeQueue.push(ch);
          else this.paraOPool(key, ch);
          continue;
        }
        ch.group.visible = Math.abs(ch.cx - ccx) <= VIS_R && Math.abs(ch.cy - ccy) <= VIS_R;
      }
      if (this.organicPreview) this.refreshOrganicVisibility();
      this.prioritizeQueue(ccx, ccy, legacy ? 0 : this.dirX, legacy ? 0 : this.dirZ);
    }

    let disposeBudget = 1;
    while (disposeBudget-- > 0 && this.disposeQueue.length) {
      const _pd = perfBegin();
      this.disposeChunk(this.disposeQueue.shift()!);
      perfEnd('city.disposeChunk', _pd);
    }

    const limite = performance.now() + OBRA_MS;
    if (this.obra && !needed.has(this.obra.key)) this.cancelarObra();
    if (this.obra) {
      this.avancarObra(this.obra, limite, ccx, ccy);
    } else {
      let budget = CONFIG.CHUNKS_PER_FRAME;
      while (budget > 0 && buildQueue.length) {
        const item = buildQueue.shift()!;
        queuedKeys.delete(item.key);
        if (chunks.has(item.key) || !needed.has(item.key)) continue;
        budget--;

        const guardado = this.poolDeChunks.get(item.key);
        if (guardado) {
          this.poolDeChunks.delete(item.key);
          this.scene.add(guardado.group);
          guardado.group.visible = Math.abs(guardado.cx - ccx) <= VIS_R && Math.abs(guardado.cy - ccy) <= VIS_R;
          this.aplicarNoite(guardado);
          chunks.set(item.key, guardado);
          if (this.organicPreview) this.refreshOrganicVisibility();
          this.filaDetalhe.add(guardado);
          continue;
        }

        this.obra = { key: item.key, montar: false, passos: this.prepararChunk(item.cx, item.cy, item.key) };
        this.avancarObra(this.obra, limite, ccx, ccy);
        break;
      }
    }

    this.drenarDetalhe(ccx, ccy, raioLod);
  }

  // Preparation and assembly never share a frame: a finished preparation starts assembling on the next update.
  private avancarObra(obra: Obra, limite: number, ccx: number, ccy: number): void {
    const _p = perfBegin();
    if (obra.montar) {
      obra.passos ??= this.mesh.montarPassos(obra.prep);
      const montado = ChunkStreaming.avancar(obra.passos, limite);
      if (montado) {
        this.obra = null;
        this.registrar(obra.key, montado, ccx, ccy);
      }
    } else {
      const prep = ChunkStreaming.avancar(obra.passos, limite);
      if (prep) this.obra = { key: obra.key, montar: true, prep, passos: null };
    }
    perfEnd(obra.montar ? 'city.buildChunk' : 'city.prepararChunk', _p);
  }

  private static avancar<T>(passos: Generator<void, T, void>, limite: number): T | null {
    for (;;) {
      const r = passos.next();
      if (r.done) return r.value;
      if (performance.now() >= limite) return null;
    }
  }

  private registrar(key: string, montado: Chunk, ccx: number, ccy: number): void {
    montado.group.visible = Math.abs(montado.cx - ccx) <= VIS_R && Math.abs(montado.cy - ccy) <= VIS_R;
    this.aplicarNoite(montado);
    this.chunks.set(key, montado);
    if (this.organicPreview) this.refreshOrganicVisibility();
    this.filaDetalhe.add(montado);
  }

  setNight(isNight: boolean) {
    this.ehNoite = isNight;
    for (const ch of this.chunks.values()) this.aplicarNoite(ch);
  }

  private aplicarNoite(ch: Chunk): void {
    for (const m of ch.nightMeshes) m.visible = this.ehNoite;
  }
}
