import * as THREE from 'three';
import { BUS_LIVERY_COLORS } from '../../../models/vehicle-liveries';

const COLS = 128;
const ROWS = 14;
const PITCH = 4;
const GREETING_MS = 2600;
const DEST_MS = 4200;

const PLACES = ['TERM. VILA SORRISO', 'JD. DAS FLORES', 'CENTRO', 'RODOVIÁRIA', 'AEROPORTO', 'PORTO NORTE', 'PQ. DOS SONHOS', 'TERM. PENHASCO',
  'VILA NOVA ALEGRE', 'ZONA SUL', 'ZONA LESTE', 'SHOPPING PLANALTO', 'HOSPITAL CENTRAL', 'UNIVERSIDADE', 'PRAÇA DA FONTE', 'ESTAÇÃO DA LUZ-ZINHA',
  'JD. ATRASÍLIA', 'CIDADE ALTA', 'ORLA', 'BAIRRO DO SOSSEGO', 'DISTRITO INDUSTRIAL', 'TERM. BARRA FUNDA-DA'];

const greetings = new Map<string, THREE.CanvasTexture>();
const destinations = new Map<number, THREE.CanvasTexture>();
const materials = new Map<number, THREE.MeshBasicMaterial>();
let showGreeting = true;
let greetingKey = 'BOM DIA';
let lastPhase = -1;

function ledTexture(text: string): THREE.CanvasTexture {
  const small = document.createElement('canvas');
  small.width = COLS;
  small.height = ROWS;
  const sctx = small.getContext('2d', { willReadFrequently: true })!;
  let px = 12;
  for (; px > 6; px--) {
    sctx.font = `bold ${px}px sans-serif`;
    if (sctx.measureText(text).width <= COLS - 6) break;
  }
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillStyle = '#fff';
  sctx.fillText(text, COLS / 2, ROWS / 2 + 1);
  const data = sctx.getImageData(0, 0, COLS, ROWS).data;

  const canvas = document.createElement('canvas');
  canvas.width = COLS * PITCH;
  canvas.height = ROWS * PITCH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#050403';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const on = data[(y * COLS + x) * 4 + 3] > 110;
      ctx.fillStyle = on ? '#ffb020' : '#1a1208';
      ctx.beginPath();
      ctx.arc(x * PITCH + PITCH / 2, y * PITCH + PITCH / 2, PITCH * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function greetingTexture(): THREE.CanvasTexture {
  let t = greetings.get(greetingKey);
  if (!t) { t = ledTexture(greetingKey); greetings.set(greetingKey, t); }
  return t;
}

export function busLineLabel(liveryId: number): string {
  const n = 100 + ((liveryId * 37 + 11) % 900);
  return `${n} ${PLACES[(liveryId * 7 + 3) % PLACES.length]}`;
}

function destinationTexture(liveryId: number): THREE.CanvasTexture {
  let t = destinations.get(liveryId);
  if (!t) { t = ledTexture(busLineLabel(liveryId)); destinations.set(liveryId, t); }
  return t;
}

export function busSignMaterial(liveryId: number): THREE.MeshBasicMaterial {
  const id = liveryId % BUS_LIVERY_COLORS.length;
  let m = materials.get(id);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ map: showGreeting ? greetingTexture() : destinationTexture(id), toneMapped: false });
    materials.set(id, m);
  }
  return m;
}

function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return 'BOM DIA';
  if (hour >= 12 && hour < 18) return 'BOA TARDE';
  return 'BOA NOITE';
}

export function updateBusSigns(hour: number, nowMs: number): void {
  const cycle = GREETING_MS + DEST_MS;
  const t = nowMs % cycle;
  const wantGreeting = t < GREETING_MS;
  const key = greetingFor(hour);
  const phase = (wantGreeting ? 1 : 0) + (key === greetingKey ? 0 : 2);
  if (phase === lastPhase && key === greetingKey && wantGreeting === showGreeting) return;
  lastPhase = phase;
  greetingKey = key;
  showGreeting = wantGreeting;
  for (const [id, m] of materials) m.map = wantGreeting ? greetingTexture() : destinationTexture(id);
}
