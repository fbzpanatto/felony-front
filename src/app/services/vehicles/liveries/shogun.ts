import * as THREE from 'three';
import { ATLAS_SIZE, AtlasCell, CELLS } from '../stylized/shogun/livery';

const YELLOW = '#f4cc1c';
const NUMERAL_FONT = '"Times New Roman", Georgia, serif';
const LETTER_FONT = '"Arial Black", Impact, Arial, sans-serif';
const NUMERAL_STRETCH = 1.3;
const NUMERAL_WEIGHT = 0.05;

interface Numeral {
  char: string;
  x: number;
  y: number;
  size: number;
}

const NUMERALS_LEFT: readonly Numeral[] = [
  { char: '0', x: 0.43, y: 0.86, size: 0.72 },
  { char: '0', x: 0.655, y: 0.68, size: 0.58 },
  { char: '2', x: 0.865, y: 0.52, size: 0.47 },
];

const NUMERALS_RIGHT: readonly Numeral[] = [
  { char: '0', x: 0.135, y: 0.52, size: 0.47 },
  { char: '0', x: 0.345, y: 0.68, size: 0.58 },
  { char: '2', x: 0.57, y: 0.86, size: 0.72 },
];

function drawCrescent(ctx: CanvasRenderingContext2D, cell: AtlasCell, flip: boolean): void {
  ctx.save();
  ctx.translate(cell.x + (flip ? cell.w : 0), cell.y);
  ctx.scale(flip ? -cell.w : cell.w, cell.h);
  ctx.beginPath();
  ctx.moveTo(0.386, 0.98);
  ctx.bezierCurveTo(0.2, 0.99, 0.03, 0.9, 0, 0.71);
  ctx.bezierCurveTo(0.02, 0.52, 0.12, 0.38, 0.23, 0.30);
  ctx.bezierCurveTo(0.20, 0.44, 0.19, 0.60, 0.23, 0.74);
  ctx.bezierCurveTo(0.26, 0.84, 0.32, 0.92, 0.386, 0.98);
  ctx.closePath();
  ctx.moveTo(0.25, 0.26);
  ctx.bezierCurveTo(0.38, 0.12, 0.65, 0.05, 0.94, 0.0);
  ctx.bezierCurveTo(0.72, 0.13, 0.47, 0.22, 0.31, 0.42);
  ctx.bezierCurveTo(0.28, 0.44, 0.23, 0.34, 0.25, 0.26);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Traço por cima do preenchimento: a fonte serifada do sistema é fina demais para ler de longe. */
function drawNumeral(ctx: CanvasRenderingContext2D, cell: AtlasCell, n: Numeral): void {
  const size = Math.round(cell.h * n.size);
  ctx.save();
  ctx.translate(cell.x + cell.w * n.x, cell.y + cell.h * n.y);
  ctx.scale(NUMERAL_STRETCH, 1);
  ctx.font = `bold ${size}px ${NUMERAL_FONT}`;
  ctx.lineWidth = size * NUMERAL_WEIGHT;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = YELLOW;
  ctx.strokeText(n.char, 0, 0);
  ctx.fillText(n.char, 0, 0);
  ctx.restore();
}

/** Crescente amarelo, numeral fictício da ficha (#002) e nome do carro. */
function drawEmblem(ctx: CanvasRenderingContext2D, cell: AtlasCell, flip: boolean): void {
  ctx.fillStyle = YELLOW;
  drawCrescent(ctx, cell, flip);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (const n of flip ? NUMERALS_RIGHT : NUMERALS_LEFT) {
    drawNumeral(ctx, cell, n);
  }
  ctx.font = `bold ${Math.round(cell.h * 0.13)}px ${LETTER_FONT}`;
  ctx.fillText('SHOGUN', cell.x + cell.w * (flip ? 0.41 : 0.59), cell.y + cell.h * 0.995);
}

function drawCentered(ctx: CanvasRenderingContext2D, cell: AtlasCell, text: string, color: string, size: number): void {
  ctx.fillStyle = color;
  ctx.font = `bold ${Math.round(cell.h * size)}px ${LETTER_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cell.x + cell.w / 2, cell.y + cell.h * 0.54, cell.w * 0.96);
}

function drawTrunk(ctx: CanvasRenderingContext2D, cell: AtlasCell): void {
  ctx.fillStyle = YELLOW;
  drawCrescent(ctx, { x: cell.x, y: cell.y, w: cell.w, h: cell.h * 0.86 }, false);
  ctx.font = `bold ${Math.round(cell.h * 0.24)}px ${LETTER_FONT}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('SHOGUN', cell.x + cell.w * 0.99, cell.y + cell.h * 0.97);
}

function drawRallyPlate(ctx: CanvasRenderingContext2D, cell: AtlasCell): void {
  ctx.fillStyle = '#c8141c';
  ctx.fillRect(cell.x + 4, cell.y + 4, cell.w - 8, cell.h - 8);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.strokeRect(cell.x + 14, cell.y + 14, cell.w - 28, cell.h - 28);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(cell.x + cell.w / 2, cell.y + cell.h / 2, cell.w * 0.14, cell.h * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
  drawCentered(ctx, cell, '6', '#111318', 0.56);
}

function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#1b2f7a';
  ctx.fillRect(x, y, w, h);
  const saltire = (color: string, width: number): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h);
    ctx.moveTo(x + w, y);
    ctx.lineTo(x, y + h);
    ctx.stroke();
  };
  saltire('#ffffff', h * 0.2);
  saltire('#c8141c', h * 0.08);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + w * 0.42, y, w * 0.16, h);
  ctx.fillRect(x, y + h * 0.36, w, h * 0.28);
  ctx.fillStyle = '#c8141c';
  ctx.fillRect(x + w * 0.46, y, w * 0.08, h);
  ctx.fillRect(x, y + h * 0.42, w, h * 0.16);
  ctx.restore();
}

function drawQuarter(ctx: CanvasRenderingContext2D, cell: AtlasCell): void {
  drawFlag(ctx, cell.x + cell.w * 0.3, cell.y + 6, cell.w * 0.4, cell.h * 0.46);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${Math.round(cell.h * 0.34)}px ${LETTER_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('GRID', cell.x + cell.w / 2, cell.y + cell.h * 0.92, cell.w * 0.9);
}

export function generateShogunTexture(): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  drawEmblem(ctx, CELLS.doorLeft, false);
  drawEmblem(ctx, CELLS.doorRight, true);
  drawEmblem(ctx, CELLS.fenderLeft, false);
  drawEmblem(ctx, CELLS.fenderRight, true);
  drawEmblem(ctx, CELLS.hood, false);
  drawTrunk(ctx, CELLS.trunk);
  drawCentered(ctx, CELLS.band, 'SHOGUN', YELLOW, 0.72);
  drawCentered(ctx, CELLS.plate, 'SGN 002', '#111318', 0.72);
  drawRallyPlate(ctx, CELLS.rally);
  drawQuarter(ctx, CELLS.quarter);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.05,
    roughness: 0.34,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
}
