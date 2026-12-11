import { mulberry32 } from '../../models/utils';
import { noise } from './tile-utils';

export function drawRoof(ctx: CanvasRenderingContext2D, w: number, h: number, pal: readonly string[], seed: number) {
  const rng = mulberry32(seed ^ 0x5f3a);

  ctx.fillStyle = '#4a4a48';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 400; i++) {
    const v = rng();
    ctx.fillStyle = v > 0.6 ? 'rgba(255,255,255,0.06)' : (v > 0.3 ? 'rgba(0,0,0,0.10)' : 'rgba(60,60,58,0.20)');
    ctx.fillRect(rng() * w, rng() * h, 1.5, 1.5);
  }

  const emendaStep = 22;
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  for (let x = 0; x < w; x += emendaStep) {
    ctx.fillRect(x, 0, 1, h);
  }
  for (let y = 0; y < h; y += emendaStep * 2) {
    ctx.fillRect(0, y, w, 1);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let x = 1; x < w; x += emendaStep) {
    ctx.fillRect(x, 0, 1, h);
  }

  const nBoxes = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < nBoxes; i++) {
    const bx = 8 + rng() * (w - 40);
    const by = 8 + rng() * (h - 40);
    const bw = 14 + rng() * 18;
    const bh = 12 + rng() * 14;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(bx + 2, by + 2, bw, bh);
    ctx.fillStyle = '#5a5a58';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(bx, by, bw, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.fillRect(bx, by + bh - 2, bw, 2);
  }

  if (rng() > 0.4) {
    const cx = 20 + rng() * (w - 60);
    const cy = 20 + rng() * (h - 40);
    const cw = 20 + rng() * 16;
    const ch = 14 + rng() * 10;
    ctx.fillStyle = '#2a3238';
    ctx.fillRect(cx - 1, cy - 1, cw + 2, ch + 2);
    ctx.fillStyle = '#3a4a58';
    ctx.fillRect(cx, cy, cw, ch);
    const g = ctx.createLinearGradient(cx, cy, cx, cy + ch);
    g.addColorStop(0, 'rgba(180,200,220,0.55)');
    g.addColorStop(1, 'rgba(60,80,100,0.10)');
    ctx.fillStyle = g;
    ctx.fillRect(cx, cy, cw, ch);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(cx + cw / 2 - 0.5, cy, 1, ch);
  }

  if (rng() > 0.5) {
    const dx = 30 + rng() * (w - 60);
    const dy = 30 + rng() * (h - 60);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.fillRect(dx - 1, dy - 1, 10, 10);
    ctx.fillStyle = '#6a6a68';
    ctx.fillRect(dx, dy, 8, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(dx, dy, 8, 2);
  }

  noise(ctx, w, h, 60, 0.05, 2);
}

export function drawRoofTile(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#a04a2c';
  ctx.fillRect(0, 0, w, h);

  const rows = 10;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const k = 0.85 + rng() * 0.30;
    ctx.fillStyle = `rgb(${Math.min(255, 160 * k) | 0}, ${Math.min(255, 74 * k) | 0}, ${Math.min(255, 44 * k) | 0})`;
    ctx.fillRect(0, r * rowH, w, rowH - 1);
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(0, r * rowH + rowH - 2, w, 2);
    ctx.fillStyle = 'rgba(255,220,180,0.10)';
    ctx.fillRect(0, r * rowH, w, 1);
  }

  const colStep = 12;
  for (let x = 0; x < w; x += colStep) {
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    ctx.fillRect(x, 0, 1, h);
    ctx.fillStyle = 'rgba(255,220,180,0.08)';
    ctx.fillRect(x + 1, 0, 1, h);
  }

  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = 'rgba(60,50,30,0.15)';
    ctx.fillRect(rng() * w, rng() * h, 8 + rng() * 20, 4 + rng() * 12);
  }
  noise(ctx, w, h, 40, 0.06, 2);
}

export function drawRoofMetal(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#5a5e62';
  ctx.fillRect(0, 0, w, h);

  const rows = 6;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const k = 0.90 + rng() * 0.15;
    ctx.fillStyle = `rgb(${(90 * k) | 0}, ${(94 * k) | 0}, ${(98 * k) | 0})`;
    ctx.fillRect(0, r * rowH, w, rowH - 1);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.fillRect(0, r * rowH + rowH - 1.5, w, 1.5);
  }

  const colStep = 16;
  for (let x = 0; x < w; x += colStep) {
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, 0, 2, h);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.fillRect(x - 1, 0, 1, h);
    ctx.fillRect(x + 2, 0, 1, h);
  }

  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = 'rgba(120,60,30,0.16)';
    ctx.fillRect(rng() * w, rng() * h, 6 + rng() * 14, 3 + rng() * 8);
  }
  noise(ctx, w, h, 50, 0.06, 2);
}

export function drawRoofGreen(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#4a5c3a';
  ctx.fillRect(0, 0, w, h);

  const manchas: [number, number, number, string][] = [
    [0.30, 0.35, 0.28, 'rgba(70,90,55,0.55)'],
    [0.72, 0.60, 0.24, 'rgba(90,105,70,0.45)'],
    [0.55, 0.80, 0.20, 'rgba(60,80,48,0.50)'],
    [0.20, 0.75, 0.22, 'rgba(100,115,80,0.35)'],
  ];
  for (const [cx, cy, r, col] of manchas) {
    const px = cx * w, py = cy * h, rad = r * w;
    const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(rng() * w, rng() * h, 1, 2);
  }
  noise(ctx, w, h, 60, 0.05, 2);
}

export function drawRoofGravel(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#8a8884';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 800; i++) {
    const v = rng();
    ctx.fillStyle = v > 0.6 ? 'rgba(255,255,255,0.14)' : (v > 0.3 ? 'rgba(0,0,0,0.10)' : 'rgba(120,120,115,0.18)');
    ctx.fillRect(rng() * w, rng() * h, 1.5, 1.5);
  }

  const clarab = [
    [0.20, 0.24, 0.24, 0.16],
    [0.62, 0.18, 0.20, 0.14],
    [0.30, 0.62, 0.22, 0.16],
    [0.68, 0.68, 0.20, 0.18],
  ];
  for (const [cx, cy, cw, ch] of clarab) {
    const x = cx * w - (cw * w) / 2;
    const y = cy * h - (ch * h) / 2;
    const sw = cw * w, sh = ch * h;
    ctx.fillStyle = '#3a3e42';
    ctx.fillRect(x - 2, y - 2, sw + 4, sh + 4);
    ctx.fillStyle = '#3a4a58';
    ctx.fillRect(x, y, sw, sh);
    const g = ctx.createLinearGradient(x, y, x, y + sh);
    g.addColorStop(0, 'rgba(180,200,220,0.55)');
    g.addColorStop(0.5, 'rgba(140,160,180,0.20)');
    g.addColorStop(1, 'rgba(60,80,100,0.05)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, sw, sh);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x + sw / 2 - 0.5, y, 1, sh);
  }
  noise(ctx, w, h, 40, 0.05, 2);
}

export function drawFacadeMasp(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#1a2028';
  ctx.fillRect(0, 0, w, h);

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(140,160,180,0.16)');
  g.addColorStop(0.5, 'rgba(60,80,100,0.06)');
  g.addColorStop(1, 'rgba(20,30,40,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const colStep = 10;
  for (let x = 0; x < w; x += colStep) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x, 0, 1, h);
    ctx.fillStyle = 'rgba(200,210,220,0.10)';
    ctx.fillRect(x + 1, 0, 1, h);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, h / 2, w, 1);

  noise(ctx, w, h, 30, 0.03, 2);
}

export function drawSidewalkTile(ctx: CanvasRenderingContext2D, S: number) {
  ctx.fillStyle = '#b3ada1'; ctx.fillRect(0, 0, S, S);
  const n = 4, step = S / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = Math.random();
      ctx.fillStyle = v > 0.65 ? 'rgba(255,255,255,0.055)' : v > 0.35 ? 'rgba(0,0,0,0.040)' : 'rgba(100,90,70,0.025)';
      ctx.fillRect(i * step + 1, j * step + 1, step - 2, step - 2);
    }
  }
  ctx.strokeStyle = `rgba(60,55,45,0.42)`; ctx.lineWidth = 1.5;
  for (let i = 0; i <= n; i++) {
    const p = i * step;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
  for (let i = 0; i <= n; i++) {
    const p = i * step + 1.5;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
  }
  noise(ctx, S, S, 600, 0.045, 2);
}


export function drawApronTile(ctx: CanvasRenderingContext2D, S: number) {
  // Base background: clean architectural graphite / slate
  ctx.fillStyle = '#7a7166';
  ctx.fillRect(0, 0, S, S);

  const n = 8;
  const step = S / n;
  const joint = 2;

  // Deterministic PRNG for consistent seamless texture
  let seed = 42891;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Draw individual architectural stone pavers
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = i * step;
      const y = j * step;
      const w = step - joint;
      const h = step - joint;

      // Subtle tonal variation between slabs (-10 to +10)
      const tone = Math.floor((rand() - 0.5) * 22);
      const warm = rand() > 0.82 ? 14 : 0;
      const r = Math.max(0, Math.min(255, 158 + tone + warm));
      const g = Math.max(0, Math.min(255, 146 + tone + warm * 0.3));
      const b = Math.max(0, Math.min(255, 131 + tone - warm * 0.4));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x + joint, y + joint, w, h);

      // Subtle directional lighting gradient on each slab for depth
      const grad = ctx.createLinearGradient(x + joint, y + joint, x + joint + w, y + joint + h);
      grad.addColorStop(0, 'rgba(255,255,255,0.07)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.09)');
      ctx.fillStyle = grad;
      ctx.fillRect(x + joint, y + joint, w, h);

      // Top-left bevel highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(x + joint, y + joint, w, 1.5);
      ctx.fillRect(x + joint, y + joint, 1.5, h);

      // Bottom-right bevel shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.10)';
      ctx.fillRect(x + joint, y + joint + h - 1.5, w, 1.5);
      ctx.fillRect(x + joint + w - 1.5, y + joint, 1.5, h);
    }
  }

  // Dark grout/joint lines between pavers
  ctx.strokeStyle = '#6b6156';
  ctx.lineWidth = joint;
  for (let i = 0; i <= n; i++) {
    const p = Math.round(i * step);
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
  }

  // Fine granite / washed aggregate grain
  const speckCount = Math.round(S * S * 0.03);
  for (let k = 0; k < speckCount; k++) {
    const px = rand() * S;
    const py = rand() * S;
    const isLight = rand() > 0.55;
    ctx.fillStyle = isLight ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(px, py, 1.2, 1.2);
  }
}

export function drawGrassTile(ctx: CanvasRenderingContext2D, S: number) {
  ctx.fillStyle = '#44702c';
  ctx.fillRect(0, 0, S, S);

  const manchas: [number, number, number, number][] = [
    [S * 0.32, S * 0.38, S * 0.55, 0.04],
    [S * 0.74, S * 0.70, S * 0.45, -0.04],
  ];
  for (const [cx, cy, r, k] of manchas) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, k > 0 ? `rgba(255,255,255,${k})` : `rgba(0,0,0,${-k})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }

  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.040)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(Math.random() * S, Math.random() * S, 1, 2);
  }
}
