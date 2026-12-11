import { Breakable, Seat } from './breakables';
import { markStaticShadowDirty, STATIC_SHADOW } from '../graphics/shadow-cache';
import * as THREE from 'three';
import { spawnOccluder } from './spawn-occluder';
import { wallSurfaceAlpha } from '../graphics/wall-surface';
import { GraphicsService } from '../graphics.service';
import type { ServiceZone, BusStop, Landmark } from '../city.service';
import { CONFIG } from '../../models/constants';
import { Buckets } from './buckets';
import { LAYER } from './geometry';
import { Lot } from './lot';
import { faceAO, groundAO, isAoBatch } from './box-ao';
import type { MergeEntry } from '../../models/utils';
import type { StationCanopy, StreetLightSource } from '../graphics/station-lights';
import { NIGHT_CITY_BATCHES } from '../graphics/pilot-night';
import { artworkAtlasDemand } from '../graphics/artwork-atlas';
import type { OrganicChunkInspection } from './organic-district-chunks';

export interface PreparoDeChunk {
  key: string;
  cx: number;
  cy: number;
  arms: number;
  bk: Buckets;
  kinds: number[];
  lots: Lot[];
  chunkServices: ServiceZone[];
  chunkStops: BusStop[];
  organic?: { readonly inspection: OrganicChunkInspection; readonly ownedGeos: THREE.BufferGeometry[] };
}


export interface Chunk {
  spawnOccluders?: readonly THREE.Box3[];
  cx: number;
  cy: number;
  group: THREE.Group;
  nightMeshes: THREE.Object3D[];
  stationCanopies: readonly StationCanopy[];
  streetLightSources?: readonly StreetLightSource[];
  ownedGeos: THREE.BufferGeometry[];
  ownedBatches: THREE.BatchedMesh[];
  services: ServiceZone[];
  busStops: BusStop[];
  landmarks: Landmark[];
  detailBatches: { mesh: THREE.BatchedMesh; ids: Uint32Array }[];
  detailVisible: boolean;
}

// Entries with uvRect/uvRectTop/uvScale/autoUV keep the unique-geometry path (colored ones via cache.colored).
// Shared geos need the 'color' attribute in every vertexColors batch (solid/neon/zone/glassStain, facade, paint_*).
function sharable(e: MergeEntry): boolean {
  return !e.uvRect && !e.uvRectTop && !e.autoUV && !e.uvScale;
}

interface ScratchGeos {
  colored?: THREE.BufferGeometry;
  plain?: THREE.BufferGeometry;
  white?: THREE.BufferGeometry;
  ao?: THREE.BufferGeometry;
}

export class ChunkMesh {
  private scene!: THREE.Scene;
  private _scratchGeos = new WeakMap<THREE.BufferGeometry, ScratchGeos>();
  private static readonly _colorCache = new Map<number, THREE.Color>();
  private static readonly _aoVec = new THREE.Vector3();
  private static readonly _aoNormalMatrix = new THREE.Matrix3();

  private static colorOf(hex: number): THREE.Color {
    let c = ChunkMesh._colorCache.get(hex);
    if (!c) { c = new THREE.Color(hex); ChunkMesh._colorCache.set(hex, c); }
    return c;
  }

  /** O canal alfa da cor por instância carrega o desenho da parede: ninguém mais o lê no lote sólido. */
  private static tintOf(hex: number, surface: number | undefined): THREE.Color | THREE.Vector4 {
    const c = ChunkMesh.colorOf(hex);
    if (surface === undefined) return c;
    return new THREE.Vector4(c.r, c.g, c.b, wallSurfaceAlpha(surface));
  }

  private static whiteOf(cache: ScratchGeos, src: THREE.BufferGeometry): THREE.BufferGeometry {
    if (cache.white) return cache.white;
    const white = src.clone();
    const count = white.attributes['position'].count;
    const normals = white.attributes['normal'];
    const colors = new Float32Array(count * 3).fill(1);
    if (normals) {
      for (let i = 0; i < count; i++) {
        const ao = faceAO(normals.getY(i));
        colors[i * 3] = ao;
        colors[i * 3 + 1] = ao;
        colors[i * 3 + 2] = ao;
      }
    }
    white.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    cache.white = white;
    return white;
  }

  private static coloredOf(cache: ScratchGeos, src: THREE.BufferGeometry): THREE.BufferGeometry {
    if (cache.colored) return cache.colored;
    const colored = src.clone();
    colored.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colored.attributes['position'].count * 3), 3));
    cache.colored = colored;
    return colored;
  }

  private static plainOf(cache: ScratchGeos, src: THREE.BufferGeometry): THREE.BufferGeometry {
    return cache.plain ??= src.clone();
  }

  // addGeometry keeps the bounds a geometry already carries; without them three rescans the copy per index.
  private static withBounds(geom: THREE.BufferGeometry, src: THREE.BufferGeometry): THREE.BufferGeometry {
    if (!src.boundingBox) src.computeBoundingBox();
    if (!src.boundingSphere) src.computeBoundingSphere();
    geom.boundingBox = src.boundingBox;
    geom.boundingSphere = src.boundingSphere;
    return geom;
  }

  private static aoOf(cache: ScratchGeos, src: THREE.BufferGeometry): THREE.BufferGeometry {
    if (cache.ao) return cache.ao;
    const ao = src.clone();
    const count = ao.attributes['position'].count;
    ao.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    cache.ao = ao;
    return ao;
  }

  private static bakeAO(geom: THREE.BufferGeometry, matrix: THREE.Matrix4): void {
    const position = geom.attributes['position'];
    const normals = geom.attributes['normal'];
    const colorAttr = geom.attributes['color'] as THREE.BufferAttribute;
    const colors = colorAttr.array as Float32Array;
    const v = ChunkMesh._aoVec;
    const nm = ChunkMesh._aoNormalMatrix.getNormalMatrix(matrix);
    for (let i = 0; i < colorAttr.count; i++) {
      let face = 1;
      if (normals) {
        v.fromBufferAttribute(normals, i).applyMatrix3(nm).normalize();
        face = faceAO(v.y);
      }
      v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      const ao = face * groundAO(v.y);
      colors[i * 3] = ao;
      colors[i * 3 + 1] = ao;
      colors[i * 3 + 2] = ao;
    }
    colorAttr.needsUpdate = true;
  }

  constructor(private graphics: GraphicsService, private services: ServiceZone[], private busStops: BusStop[]) {}

  setScene(sc: THREE.Scene): void { this.scene = sc; }

  montarChunk(prep: PreparoDeChunk): Chunk {
    const passos = this.montarPassos(prep);
    for (;;) {
      const r = passos.next();
      if (r.done) return r.value;
    }
  }

  /** Same work as `montarChunk`, yielding between batches; the group only reaches the scene on the last step. */
  *montarPassos(prep: PreparoDeChunk): Generator<void, Chunk, void> {
    const ownedGeos = prep.organic?.ownedGeos ?? [];
    const ownedBatches: THREE.BatchedMesh[] = [];
    if (!prep.organic) return yield* this.assemble(prep, ownedGeos, ownedBatches);
    let mounted = false;
    try {
      const chunk = yield* this.assemble(prep, ownedGeos, ownedBatches);
      mounted = true;
      return chunk;
    } finally {
      if (!mounted) {
        for (const geo of ownedGeos) geo.dispose();
        for (const batch of ownedBatches) batch.dispose();
      }
    }
  }

  private *assemble(prep: PreparoDeChunk, ownedGeos: THREE.BufferGeometry[],
    ownedBatches: THREE.BatchedMesh[]): Generator<void, Chunk, void> {
    const { cx, cy, arms, bk, kinds, lots, chunkServices, chunkStops } = prep;

    const group = new THREE.Group();
    group.position.set(cx * CONFIG.CHUNK, 0, cy * CONFIG.CHUNK);
    group.userData['quadrantes'] = kinds;
    // EXPORTAÇÃO DE DEPURAÇÃO (o instrumento de identidade em tools/perf/city.cjs lê isto).
    // `residential` diz a FUNÇÃO do lote e `yard` a linha do muro de um lote de casa: sem os
    // dois o instrumento não distingue "casa é jardim por desenho" de "grama vazando para a
    // calçada", e um teto de verde único acusa o legítimo (foi por isso que ele era ignorado).
    group.userData['lotes'] = lots.map((l, i) => ({
      x: l.x, z: l.z, w: l.w, facing: l.facing,
      kind: l.kind, builder: kinds[i],
      bounds: l.bounds, taken: l.taken, marks: l.marks,
      residential: l.residential, yard: l.yard,
    }));
    group.userData['solidos'] = bk.solids;
    const breakables = new Map<number, Breakable>();
    for (const [tag, m] of bk.breakMeta) breakables.set(tag, { ...m, parts: [] });
    group.userData['breakables'] = breakables;
    const seatBase = { x: cx * CONFIG.CHUNK, z: cy * CONFIG.CHUNK };
    group.userData['seats'] = bk.seats.map(t => ({
      x: seatBase.x + t.x, z: seatBase.z + t.z, yaw: t.yaw, h: t.h, ax: seatBase.x + t.ax, az: seatBase.z + t.az,
      brk: t.brk && { ...t.brk, x: seatBase.x + t.brk.x, z: seatBase.z + t.brk.z }, occupant: -1,
    } satisfies Seat));

    if (prep.organic) {
      group.userData['organic'] = prep.organic.inspection;
    } else {
      const ground = new THREE.Mesh(this.graphics.geo['roadPlane'], this.graphics.mat[this.graphics.pilotAsphalt()]);
      ground.receiveShadow = true;
      group.add(ground);
    }

    const nightMeshes: THREE.Mesh[] = [];
    const detailBatches: Chunk['detailBatches'] = [];
    const spawnOccluders: THREE.Box3[] = [];
    const foliageBatches = new Map<THREE.BatchedMesh, Uint8Array>();

    for (const [key, list] of bk.b) {
      const info = this.graphics.cityBatch(key);
      const mat = this.graphics.mat[info.key] ?? this.graphics.mat['solid'];
      const isNight = NIGHT_CITY_BATCHES.has(info.key);
      const ao = isAoBatch(info.key) || info.key === 'lampLens';

      let vertexCount = 0;
      let indexCount = 0;
      const counted = new Set<THREE.BufferGeometry>();
      const countedWhite = new Set<THREE.BufferGeometry>();
      for (const e of list) {
        const occluder = spawnOccluder(e, mat, cx * CONFIG.CHUNK, cy * CONFIG.CHUNK);
        if (occluder) spawnOccluders.push(occluder);
        if (sharable(e)) {
          const seen = e.color !== undefined || ao ? countedWhite : counted;
          if (seen.has(e.geo)) continue;
          seen.add(e.geo);
        }
        vertexCount += e.geo.attributes['position'].count;
        indexCount += e.geo.index ? e.geo.index.count : 0;
      }

      if (vertexCount === 0) continue;

      const batchMesh = new THREE.BatchedMesh(list.length, vertexCount, indexCount, mat);
      ownedBatches.push(batchMesh);
      if (prep.organic) {
        batchMesh.userData['organicSupportIds'] = list.flatMap((entry, index) => entry.geo.userData['organicSupport'] === true ? [index] : []);
      }

      // Like the pilot, every surface receives the sun shadow; `info.shadow` only decides who casts one.
      batchMesh.castShadow = info.shadow;
      batchMesh.receiveShadow = !isNight;

      if (isNight) {
        batchMesh.visible = false;
        nightMeshes.push(batchMesh);
      }

      const sharedIds = new Map<THREE.BufferGeometry, number>();
      const sharedWhiteIds = new Map<THREE.BufferGeometry, number>();
      let feitos = 0;
      for (const e of list) {
        if (++feitos % 128 === 0) yield;
        const isSharable = sharable(e);
        const hasColor = e.color !== undefined;
        const useWhite = hasColor || ao;
        const idMap = useWhite ? sharedWhiteIds : sharedIds;
        const reuse = isSharable ? idMap.get(e.geo) : undefined;
        if (reuse !== undefined) {
          const reusedInst = batchMesh.addInstance(reuse);
          batchMesh.setMatrixAt(reusedInst, e.matrix);
          if (e.tag !== undefined) breakables.get(e.tag)?.parts.push({ mesh: batchMesh, id: reusedInst, geo: e.geo, night: isNight });
          if (hasColor) batchMesh.setColorAt(reusedInst, ChunkMesh.tintOf(e.color as number, e.surface));
          continue;
        }
        let cache = this._scratchGeos.get(e.geo);
        if (!cache) {
          cache = {};
          this._scratchGeos.set(e.geo, cache);
        }

        if (isSharable && useWhite) {
          const whiteId = batchMesh.addGeometry(ChunkMesh.withBounds(ChunkMesh.whiteOf(cache, e.geo), e.geo));
          sharedWhiteIds.set(e.geo, whiteId);
          const whiteInst = batchMesh.addInstance(whiteId);
          batchMesh.setMatrixAt(whiteInst, e.matrix);
          if (e.tag !== undefined) breakables.get(e.tag)?.parts.push({ mesh: batchMesh, id: whiteInst, geo: e.geo, night: isNight });
          if (hasColor) batchMesh.setColorAt(whiteInst, ChunkMesh.tintOf(e.color as number, e.surface));
          continue;
        }

        const geom = hasColor ? ChunkMesh.coloredOf(cache, e.geo) : ao ? ChunkMesh.aoOf(cache, e.geo) : isSharable ? e.geo : ChunkMesh.plainOf(cache, e.geo);

        const srcUV = e.geo.attributes['uv'] as THREE.BufferAttribute;
        if (srcUV && geom !== e.geo) {
          const dstUV = geom.attributes['uv'] as THREE.BufferAttribute;
          dstUV.array.set(srcUV.array);
          dstUV.needsUpdate = true;
        }

        if (e.uvRect || e.uvRectTop || e.autoUV || e.uvScale) {
          const uvAttr = geom.attributes['uv'] as THREE.BufferAttribute;
          const uvs = uvAttr.array as Float32Array;
          const normals = geom.attributes['normal']?.array;
          const repetido = !!(e.autoUV || e.uvScale);
          for (let i = 0; i < uvAttr.count; i++) {
            let u = uvs[i * 2];
            let w = uvs[i * 2 + 1];

            if (e.autoUV && normals) {
              const nx = normals[i * 3];
              const ny = normals[i * 3 + 1];
              const texScale = 14.0;
              if (Math.abs(nx) > 0.5) {
                u *= e.autoUV[2] / texScale; w *= e.autoUV[1] / texScale;
              } else if (Math.abs(ny) > 0.5) {
                u *= e.autoUV[0] / texScale; w *= e.autoUV[2] / texScale;
              } else {
                u *= e.autoUV[0] / texScale; w *= e.autoUV[1] / texScale;
              }
            } else if (e.uvScale) {
              u *= e.uvScale[0]; w *= e.uvScale[1];
            }
            const isTopFace = (i >= 12 && i < 18);
            const rect = (isTopFace && e.uvRectTop) ? e.uvRectTop : e.uvRect;
            if (rect) {
              const fu = repetido ? Math.min(1, u) : u;
              const fw = repetido ? Math.min(1, w) : w;
              u = rect[0] + fu * rect[2];
              w = rect[1] + fw * rect[3];
            }
            uvs[i * 2] = u;
            uvs[i * 2 + 1] = w;
          }
          uvAttr.needsUpdate = true;
        }

        if (e.color !== undefined) {
          const colorAttr = geom.attributes['color'] as THREE.BufferAttribute;
          const colorArray = colorAttr.array as Float32Array;
          const c = ChunkMesh.colorOf(e.color);
          const count = colorAttr.count;
          for (let i = 0; i < count; i++) {
            colorArray[i * 3] = c.r;
            colorArray[i * 3 + 1] = c.g;
            colorArray[i * 3 + 2] = c.b;
          }
          colorAttr.needsUpdate = true;
        }

        if (ao && !hasColor) ChunkMesh.bakeAO(geom, e.matrix);

        const geomId = batchMesh.addGeometry(ChunkMesh.withBounds(geom, e.geo));
        if (isSharable) sharedIds.set(e.geo, geomId);
        const instId = batchMesh.addInstance(geomId);
        batchMesh.setMatrixAt(instId, e.matrix);
        if (e.tag !== undefined) breakables.get(e.tag)?.parts.push({ mesh: batchMesh, id: instId, geo: e.geo, night: isNight });
      }

      if (!mat.transparent) {
        batchMesh.perObjectFrustumCulled = false;
        batchMesh.sortObjects = false;
        batchMesh.frustumCulled = true;
        batchMesh.computeBoundingSphere();
        const bs = batchMesh.boundingSphere;
        if (!bs || !isFinite(bs.radius) || bs.radius <= 0) {
          batchMesh.frustumCulled = false;
        }
      }

      const layers = new Uint8Array(list.length);
      for (let i = 0; i < list.length; i++) layers[i] = list[i].layer ?? LAYER.piso;
      batchMesh.userData['layers'] = layers;
      if (prep.organic && list.some(e => e.layer === LAYER.arvore || e.layer === LAYER.tronco)) {
        foliageBatches.set(batchMesh, layers);
      }

      let detalheCount = 0;
      for (let i = 0; i < layers.length; i++) if (layers[i] === LAYER.detalhe) detalheCount++;
      if (detalheCount > 0) {
        const ids = new Uint32Array(detalheCount);
        let w = 0;
        for (let i = 0; i < layers.length; i++) if (layers[i] === LAYER.detalhe) ids[w++] = i;
        detailBatches.push({ mesh: batchMesh, ids });
      }

      group.add(batchMesh);
      yield;
    }

    group.matrixAutoUpdate = false;
    group.updateMatrix();
    group.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    group.updateMatrixWorld(true);
    for (const batch of ownedBatches) {
      const mat = batch.material as THREE.Material;
      if (!mat.transparent) this.graphics.batchCull.attach(batch, artworkAtlasDemand(mat), foliageBatches.get(batch));
    }

    group.userData[STATIC_SHADOW] = true;
    this.scene.add(group);
    this.services.push(...chunkServices);
    this.busStops.push(...chunkStops);
    const stationCanopies = bk.stationCanopies.map((site) => ({ ...site, x: seatBase.x + site.x, z: seatBase.z + site.z }));
    const streetLightSources: StreetLightSource[] = [];
    for (const entry of bk.b.get('lightPool') ?? []) {
      const [, , , , , , , , , , , , x, y, z] = entry.matrix.elements;
      if (y < 2) continue;
      const pole = entry.tag === undefined ? undefined : bk.breakMeta.get(entry.tag);
      streetLightSources.push({
        x: seatBase.x + x, y, z: seatBase.z + z,
        pole: pole && {
          x: seatBase.x + pole.x,
          z: seatBase.z + pole.z,
          ...(pole.entity && { entity: pole.entity }),
        },
      });
    }
    return { cx, cy, group, nightMeshes, stationCanopies, streetLightSources, ownedGeos, ownedBatches, services: chunkServices, busStops: chunkStops, landmarks: [], detailBatches, detailVisible: true, spawnOccluders };
  }

  setDetail(chunk: Chunk, visible: boolean): void {
    if (chunk.detailVisible === visible) return;
    for (const { mesh, ids } of chunk.detailBatches) {
      for (let i = 0; i < ids.length; i++) mesh.setVisibleAt(ids[i], visible);
      markStaticShadowDirty();
    }
    chunk.detailVisible = visible;
  }
}
