import { paintEntrance } from './town-entrance';
import * as THREE from 'three';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { surface } from '../real-road/road-mesh';
import type { TownPack, TownSpan, TownTile } from './town-pack';

export const TOWN_TEXTURE_PAD = 4;
const PAD = TOWN_TEXTURE_PAD;

// Its blue must not pass red or green: the ground shader reads bluer colours as water.
const UNDER_ASPHALT = '#4a4a4a';
const OVERLAY_KINDS = new Set(['water', 'square', 'stream', 'river']);

export function townTexture(pack: TownPack, tile: TownTile, scale: number, close?: { x: number; z: number; size: number }, overlay = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = (close?.size ?? W + 2 * PAD) * scale;
  canvas.height = (close?.size ?? D + 2 * PAD) * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#83965a';
  if (!overlay) ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  if (close) ctx.translate(close.size / 2 - close.x, close.size / 2 - close.z);
  else ctx.translate(PAD - tile.minX, PAD - tile.minZ);
  ctx.lineJoin = ctx.lineCap = 'round';
  const water = '#4297a5';
  for (const { kind, p } of pack.manifest.features) {
    // The ground shader paints overlay colours flat; parks, pitches and gardens read as neon there and stay grass.
    if (overlay && !OVERLAY_KINDS.has(kind)) continue;
    ctx.beginPath();
    for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i] / 100, p[i + 1] / 100);
    if (kind === 'stream' || kind === 'river') {
      ctx.strokeStyle = overlay ? water : '#476b46';
      ctx.lineWidth = kind === 'river' ? 16 : 6;
      ctx.stroke();
      ctx.strokeStyle = water;
      ctx.lineWidth -= 4;
      ctx.stroke();
    } else {
      if (overlay && kind === 'water') {
        ctx.globalCompositeOperation = 'destination-over';
        ctx.strokeStyle = water;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.fillStyle = kind === 'water' ? water : kind === 'square' ? (pack.campos ? '#d1ba98' : '#8b8a86') : '#55954f';
      ctx.fill();
    }
  }

  if (overlay) {
    // Dead ends and slivers between streets have no asphalt mesh or kerb: their ground takes the asphalt colour.
    if (!pack.campos) for (const s of pack.spans(tile)) {
      ctx.strokeStyle = UNDER_ASPHALT;
      ctx.lineWidth = 2 * Math.min(s.radius, s.endRadius) + 1;
      ctx.beginPath();
      ctx.moveTo(s.x, s.z);
      ctx.lineTo(s.x + s.dx, s.z + s.dz);
      ctx.stroke();
    }
    return canvasTexture(canvas);
  }
  const spans = pack.spans(tile);
  if (close) {
    for (const { i, j } of pack.manifest.tiles) {
      const neighbor = pack.tile(i, j)!;
      if (neighbor === tile || Math.abs(i * W - close.x) > (W + close.size) / 2 ||
          Math.abs(j * D - close.z) > (D + close.size) / 2) continue;
      pack.spans(neighbor).forEach(s => spans.add(s));
    }
  }
  for (const s of spans) if (s.road.level) spans.delete(s);
  function stroke(s: TownSpan, radius: number, color: string): void {
    ctx.beginPath();
    ctx.moveTo(s.x, s.z);
    ctx.lineTo(s.x + s.dx, s.z + s.dz);
    ctx.lineWidth = 2 * radius;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function band(s: TownSpan, radius: number, color: string): void {
    if (s.radius === s.endRadius) return stroke(s, radius, color);
    const end = radius + s.endRadius - s.radius;
    const angle = Math.atan2(s.dz, s.dx);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(s.x, s.z, radius, angle + Math.PI / 2, angle + 1.5 * Math.PI);
    ctx.arc(s.x + s.dx, s.z + s.dz, end, angle - Math.PI / 2, angle + Math.PI / 2);
    ctx.fill();
  }

  for (const s of spans) band(s, s.radius + 2.1, '#605c47');
  for (const s of spans) band(s, s.radius + 1.8, '#a39a8e');
  for (const s of spans) band(s, s.radius + .35, '#82796b');
  for (const s of spans) band(s, s.radius, '#45494a');
  if (scale >= 2) {
    for (const s of spans) {
      if (!s.road.oneWay) band(s, s.radius - .22, '#e7e3d6');
    }
    for (const s of spans) band(s, !s.road.oneWay ? s.radius - .38 : s.radius, '#45494a');
    for (const s of spans) {
      if (s.road.lanes < 2) continue;
      if (!s.road.oneWay) {
        stroke(s, .23, '#f1bf50');
        if (scale >= 4) stroke(s, .07, '#45494a');
        if (s.road.lanes !== 4) continue;
      }
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = s.station % 8;
      ctx.lineWidth = .18;
      ctx.strokeStyle = '#e7e3d6';
      for (const side of s.road.oneWay ? [0] : [-1, 1]) {
        const offset = side * s.laneWidth * Math.sqrt(s.invLengthSq);
        const x = s.x - offset * s.dz, z = s.z + offset * s.dx;
        ctx.beginPath();
        ctx.moveTo(x, z);
        ctx.lineTo(x + s.dx, z + s.dz);
        ctx.stroke();
      }
      ctx.restore();
    }
    for (const s of spans) {
      for (const start of [true, false]) {
        if ((pack.degree.get(start ? s.a : s.b) ?? 0) < 3) continue;
        ctx.beginPath();
        ctx.arc(s.x + (start ? 0 : s.dx), s.z + (start ? 0 : s.dz), start ? s.radius : s.endRadius, 0, 2 * Math.PI);
        ctx.fillStyle = '#45494a';
        ctx.fill();
      }
    }
    if (!tile.i && !tile.j) paintEntrance(ctx, pack, spans);
  }
  return canvasTexture(canvas);
}

function canvasTexture(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function* townSurfaceSteps(pack: TownPack, tile: TownTile, scale: 1 | 2 | 4,
  sample: (x: number, z: number) => number = (x, z) => pack.height(tile, x, z)) {
  const step = 2.5, cols = W / step + 1, rows = D / step + 1;
  const vertices: number[] = [], indices: number[] = [], colors: number[] = [], uv: number[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (!i && j % 6 === 0) yield;
    const x = tile.minX + i * step, z = tile.minZ + j * step;
    const y = sample(x, z);
    vertices.push(x, y, z);
    const tint = .85 + .09 * Math.sin(x / 37 + Math.cos(z / 25)) + .06 * Math.cos(z / 22 + x / 16);
    colors.push(tint, tint, tint);
    uv.push((i * step + PAD) / (W + 2 * PAD), 1 - (j * step + PAD) / (D + 2 * PAD));
    if (!i || !j) continue;
    const n = j * cols + i;
    indices.push(n - cols - 1, n - 1, n, n - cols - 1, n, n - cols);
  }
  const material = new THREE.MeshStandardMaterial({ map: townTexture(pack, tile, scale), vertexColors: true, roughness: 1 });
  const mesh = surface(vertices, indices, colors, material);
  mesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return mesh;
}

export function townSurface(pack: TownPack, tile: TownTile, scale: 1 | 2 | 4) {
  const steps = townSurfaceSteps(pack, tile, scale);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
