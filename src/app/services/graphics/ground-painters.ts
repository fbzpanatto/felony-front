import { noise } from './tile-utils';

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
