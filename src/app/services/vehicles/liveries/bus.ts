import * as THREE from 'three';
import { BUS_PARODIES, BusParody, ParodyStyle } from '../../../models/bus-parodies';

// Flank safe box (1024 px space): arches cut y >= 100 and the +side door spans u 369-480 and the roof vent starts near u 830, so marks live above the arches between them.
const SAFE_X0 = 490;
const SAFE_X1 = 820;
const SAFE_Y0 = 2;
const SAFE_Y1 = 98;

function liveryMaterial(canvas: HTMLCanvasElement): THREE.MeshStandardMaterial {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.05,
    roughness: 0.3,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
}

function fitAboveArches(src: HTMLCanvasElement, index: number): HTMLCanvasElement {
  const { width, height } = src;
  const data = src.getContext('2d')!.getImageData(0, 0, width, height).data;
  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 13) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const s = Math.min(1, (SAFE_X1 - SAFE_X0) / w, (SAFE_Y1 - SAFE_Y0) / h);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const octx = out.getContext('2d')!;
  octx.save();
  octx.scale(2, 2);
  paintBody(octx, ...ORIGINAL_PAINT[index]);
  octx.restore();
  if (maxX >= 0) octx.drawImage(src, minX, minY, w, h, SAFE_X0 + (SAFE_X1 - SAFE_X0 - w * s) / 2, SAFE_Y0, w * s, h * s);
  return out;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: string, maxPx: number, maxW: number): void {
  for (let px = maxPx; px >= 8; px--) {
    ctx.font = `${weight} ${px}px sans-serif`;
    if (ctx.measureText(text).width <= maxW) return;
  }
}

function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}

const ORIGINAL_PAINT: readonly (readonly [ParodyStyle, string, string])[] = [
  [0, '#d91414', '#e2e7f0'],
  [1, '#111318', '#88ff00'],
  [2, '#ffffff', '#111318'],
  [0, '#c8102e', '#00205b'],
  [1, '#0d274c', '#005b9e'],
  [3, '#abb5c4', '#ffffff'],
  [0, '#d91414', '#eef1f6'],
];

function paintBody(ctx: CanvasRenderingContext2D, style: ParodyStyle, c2: string, c3: string): void {
  const W = 512;
  ctx.fillStyle = c2;
  ctx.strokeStyle = c3;
  ctx.lineWidth = 5;
  if (style === 0) {
    ctx.beginPath(); ctx.moveTo(0, 98); ctx.lineTo(W, 60); ctx.lineTo(W, 128); ctx.lineTo(0, 128); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 88); ctx.lineTo(W, 50); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 78); ctx.lineTo(W, 40); ctx.lineWidth = 2; ctx.stroke();
  } else if (style === 1) {
    ctx.beginPath(); ctx.moveTo(0, 84);
    ctx.bezierCurveTo(120, 56, 250, 112, 380, 80); ctx.bezierCurveTo(440, 66, 480, 70, W, 76);
    ctx.lineTo(W, 128); ctx.lineTo(0, 128); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 74);
    ctx.bezierCurveTo(120, 46, 250, 102, 380, 70); ctx.bezierCurveTo(440, 56, 480, 60, W, 66); ctx.stroke();
  } else if (style === 2) {
    ctx.fillRect(0, 88, W, 40);
    ctx.fillStyle = c3; ctx.fillRect(0, 80, W, 5); ctx.fillRect(0, 72, W, 2);
    ctx.fillStyle = c2; ctx.fillRect(0, 56, 20, 72); ctx.fillRect(W - 20, 56, 20, 72);
  } else {
    ctx.fillRect(0, 76, W, 52);
    ctx.fillStyle = c3;
    for (let x = -30; x < W; x += 46) {
      ctx.beginPath(); ctx.moveTo(x + 30, 76); ctx.lineTo(x + 46, 76); ctx.lineTo(x + 16, 128); ctx.lineTo(x, 128); ctx.closePath(); ctx.fill();
    }
    ctx.fillRect(0, 70, W, 3);
  }
  const g = ctx.createLinearGradient(0, 40, 0, 128);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 40, W, 88);
}

function drawParody(p: BusParody): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  paintBody(ctx, p.style, p.c2, p.c3);
  const cx = 327;
  ctx.fillStyle = isLight(p.c1) ? '#111318' : '#ffffff';
  ctx.textAlign = 'center';
  fitFont(ctx, p.name.toUpperCase(), '900', 26, 160);
  ctx.fillText(p.name.toUpperCase(), cx, 28);
  ctx.fillStyle = isLight(p.c1) ? p.c2 : p.c3;
  fitFont(ctx, p.tag, 'bold', 12, 160);
  ctx.fillText(p.tag, cx, 44);
  return liveryMaterial(canvas);
}

function drawOriginal(liveryId: number): THREE.MeshStandardMaterial | undefined {
  switch (liveryId) {
    // --- Livery 0: EMTU SP Intermunicipal (Azul & Prata / Vermelho) ---
    case 0: {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;

      ctx.clearRect(0, 0, 1024, 256);

      // Faixa Prata/Cinza
      ctx.fillStyle = '#e2e7f0';
      ctx.fillRect(0, 80, 500, 176);

      // Listras Diagonais Vermelha e Azul
      ctx.fillStyle = '#d91414';
      ctx.beginPath();
      ctx.moveTo(320, 80);
      ctx.lineTo(380, 80);
      ctx.lineTo(310, 256);
      ctx.lineTo(250, 256);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#1b3fb6';
      ctx.beginPath();
      ctx.moveTo(390, 80);
      ctx.lineTo(460, 80);
      ctx.lineTo(390, 256);
      ctx.lineTo(320, 256);
      ctx.closePath();
      ctx.fill();

      // Textos METROPOLITANO EMTU
      ctx.fillStyle = '#d91414';
      ctx.font = '900 28px sans-serif';
      ctx.fillText('METROPOLITANO', 50, 130);

      ctx.fillStyle = '#1b3fb6';
      ctx.font = '900 52px sans-serif';
      ctx.fillText('EMTU', 50, 185);

      ctx.fillStyle = '#334155';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('BR MOBILIDADE', 240, 185);

      // Ícone Acessibilidade ♿
      ctx.fillStyle = '#1b3fb6';
      ctx.fillRect(450, 120, 36, 36);
      ctx.fillStyle = '#eef1f6';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('♿', 468, 148);

      return liveryMaterial(fitAboveArches(canvas, 0));
    }

    // --- Livery 1: SPTrans EcoElétrico (Verde Elétrico & Preto) ---
    case 1: {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;

      ctx.clearRect(0, 0, 1024, 256);

      // Fita Amarela de Carregamento Elétrico Curva (#ffaa00)
      ctx.strokeStyle = '#ffaa00';
      ctx.lineWidth = 26;
      ctx.beginPath();
      ctx.moveTo(300, 0);
      ctx.bezierCurveTo(380, 80, 240, 180, 340, 256);
      ctx.stroke();

      // Tomada Elétrica
      ctx.fillStyle = '#ffaa00';
      ctx.beginPath();
      ctx.arc(340, 240, 22, 0, Math.PI * 2);
      ctx.fill();

      // Textos EcoElétricos
      ctx.fillStyle = '#eef1f6';
      ctx.font = '900 32px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('ÔNIBUS 100% ELÉTRICO', 360, 50);

      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('+ PROTEÇÃO AMBIENTAL', 380, 110);
      ctx.fillText('+ SAÚDE', 380, 160);

      // Ícone Bateria ⚡ 100%
      ctx.fillStyle = '#00e652';
      ctx.fillRect(800, 60, 120, 60);
      ctx.fillStyle = '#eef1f6';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚡ 100%', 860, 96);

      // Prefixo Frota: 3 1796
      ctx.fillStyle = '#eef1f6';
      ctx.font = '900 40px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('3 1796', 50, 180);

      return liveryMaterial(fitAboveArches(canvas, 1));
    }

    // --- Livery 2: SPTrans Zonal Penha (Amarelo / Branco - Zona Leste) ---
    case 2: {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;

      ctx.clearRect(0, 0, 1024, 256);

      // Faixa Amarela Zonal SPTrans (#ffb400)
      ctx.fillStyle = '#ffb400';
      ctx.fillRect(0, 0, 280, 256);

      // Logo SPTrans & Prefeitura de São Paulo
      ctx.fillStyle = '#111318';
      ctx.font = '900 36px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('SPTrans', 320, 70);

      ctx.fillStyle = '#d91414';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('PREFEITURA DE SÃO PAULO', 320, 105);

      ctx.fillStyle = '#334155';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('Zona Leste - Linha 3457', 320, 140);

      // Ícone Acessibilidade ♿
      ctx.fillStyle = '#0055ff';
      ctx.fillRect(320, 160, 40, 40);
      ctx.fillStyle = '#eef1f6';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('♿', 340, 190);

      // Prefixo Frota: 3 9893
      ctx.fillStyle = '#111318';
      ctx.font = '900 48px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('3 9893', 140, 140);

      return liveryMaterial(fitAboveArches(canvas, 2));
    }

    // --- Livery 3: Limousine Carioca (Rio de Janeiro - Vermelho / Azul Marinho / Branco) ---
    case 3: {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;

      ctx.clearRect(0, 0, 1024, 256);

      // Faixa Azul Marinho (#00205b) na linha da cintura
      ctx.fillStyle = '#00205b';
      ctx.fillRect(0, 150, 1024, 30);

      // Saia Vermelha (#c8102e)
      ctx.fillStyle = '#c8102e';
      ctx.fillRect(0, 180, 1024, 76);

      // Texto Principal "Limousine Carioca"
      ctx.fillStyle = '#00205b';
      ctx.font = '900 48px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('Limousine Carioca', 960, 110);

      // Prefixo Frota: RJ 129.058
      ctx.fillStyle = '#00205b';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('RJ 129.058', 120, 110);

      // Modelo: Campione 3.25
      ctx.font = 'bold 18px sans-serif';
      ctx.fillStyle = '#64748b';
      ctx.fillText('Campione 3.25', 120, 138);

      // Ícone Acessibilidade ♿
      ctx.fillStyle = '#00205b';
      ctx.fillRect(60, 95, 36, 36);
      ctx.fillStyle = '#eef1f6';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('♿', 78, 123);

      return liveryMaterial(fitAboveArches(canvas, 3));
    }

    // --- Livery 4: Santa Rita Turismo (Ônibus Rodoviário / Turismo - Prata Metálico & Azul Real) ---
    case 4: {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;

      ctx.clearRect(0, 0, 1024, 256);

      // Onda Curva Dinâmica em Azul Marinho Profundo (#0d274c) nas portas/laterais
      ctx.fillStyle = '#0d274c';
      ctx.beginPath();
      ctx.moveTo(340, 120);
      ctx.bezierCurveTo(520, 120, 720, 80, 940, 80);
      ctx.lineTo(1024, 80);
      ctx.lineTo(1024, 210);
      ctx.bezierCurveTo(780, 245, 520, 245, 340, 210);
      ctx.closePath();
      ctx.fill();

      // Tom Azul Real Secundário (#005b9e) no topo da onda
      ctx.fillStyle = '#005b9e';
      ctx.beginPath();
      ctx.moveTo(400, 120);
      ctx.bezierCurveTo(580, 120, 780, 85, 980, 85);
      ctx.lineTo(1024, 85);
      ctx.lineTo(1024, 130);
      ctx.bezierCurveTo(780, 130, 580, 155, 400, 155);
      ctx.closePath();
      ctx.fill();

      // Texto Principal Serifado Elegante: "SANTA RITA TURISMO" em Branco Puro
      ctx.fillStyle = '#eef1f6';
      ctx.font = '900 46px "Times New Roman", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('SANTA RITA TURISMO', 680, 168);

      // Prefixo da Viatura/Frota em Itálico Azul Real: 91090
      ctx.fillStyle = '#005b9e';
      ctx.font = 'italic bold 34px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('91090', 350, 125);

      // Detalhe de Arco Metálico de Prata na Traseira (Estilo Marcopolo G7)
      ctx.fillStyle = '#abb5c4';
      ctx.beginPath();
      ctx.moveTo(880, 120);
      ctx.lineTo(920, 120);
      ctx.lineTo(900, 220);
      ctx.lineTo(860, 220);
      ctx.closePath();
      ctx.fill();

      // Selo de Registro Cadastral ANTT / Artesp na Lateral Dianteira
      ctx.fillStyle = '#eef1f6';
      ctx.fillRect(350, 195, 34, 24);
      ctx.fillStyle = '#005b9e';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ANTT', 367, 211);

      return liveryMaterial(fitAboveArches(canvas, 4));
    }

    // --- Livery 5: ITT Transporte / ITT Turismo (Laranja Vibrante & Prata Metálico) ---
    case 5: {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;

      ctx.clearRect(0, 0, 1024, 256);

      // Faixa Superior Prata Metálica em Arco Curvo (Estilo Marcopolo G7 Boomerang)
      ctx.fillStyle = '#d0d8e4';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(1024, 0);
      ctx.lineTo(1024, 40);
      ctx.bezierCurveTo(700, 40, 400, 90, 260, 160);
      ctx.lineTo(0, 160);
      ctx.closePath();
      ctx.fill();

      // Logo Circular / Globo "itt" em Branco
      const gx = 620;
      const gy = 145;
      ctx.fillStyle = '#eef1f6';
      ctx.beginPath();
      ctx.arc(gx, gy, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff6600'; // Recorte interno do logo ITT
      ctx.beginPath();
      ctx.arc(gx + 4, gy - 6, 32, 0, Math.PI * 2);
      ctx.fill();

      // Texto Principal "itt" em Letras Minúsculas Negrito Gigante (#ffffff)
      ctx.fillStyle = '#eef1f6';
      ctx.font = '900 110px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('itt', 680, 175);

      // Prefixo da Frota: 50001 (Branco no painel traseiro)
      ctx.font = '900 36px sans-serif';
      ctx.fillText('50001', 890, 135);

      // Subtítulo / Website: itt transporte.com.br
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('itt transporte.com.br', 885, 160);

      // Selos Regulatórios (ARTESP / EMBRATUR) na parte dianteira inferior
      ctx.fillStyle = '#eef1f6';
      ctx.fillRect(360, 190, 36, 26);
      ctx.fillStyle = '#005b9e';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ARTESP', 378, 206);

      return liveryMaterial(fitAboveArches(canvas, 5));
    }

    // --- Livery 6: Viação MIMO (Ônibus Rodoviário / Fretamento - Grafite, Vermelho & Oval "Viação MIMO") ---
    case 6: {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 256;
      const ctx = canvas.getContext('2d')!;

      ctx.clearRect(0, 0, 1024, 256);

      // Faixa Superior Curva Branca no Teto/Coluna (Estilo Marcopolo G7)
      ctx.fillStyle = '#eef1f6';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(1024, 0);
      ctx.lineTo(1024, 50);
      ctx.bezierCurveTo(700, 50, 450, 110, 300, 160);
      ctx.lineTo(0, 160);
      ctx.closePath();
      ctx.fill();

      // Ondulação Vermelha (#c8102e) Sob o Cinto de Janelas
      ctx.fillStyle = '#c8102e';
      ctx.beginPath();
      ctx.moveTo(0, 160);
      ctx.bezierCurveTo(300, 160, 550, 140, 1024, 180);
      ctx.lineTo(1024, 205);
      ctx.bezierCurveTo(550, 165, 300, 185, 0, 185);
      ctx.closePath();
      ctx.fill();

      // Grande Emblema Oval da "Viação MIMO" (Oval Branco com Arco Vermelho)
      const ox = 320;
      const oy = 150;
      const rx = 150;
      const ry = 85;

      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(-0.08); // Leve inclinação dinâmica

      // Arco Vermelho de Fundo da Oval
      ctx.fillStyle = '#c8102e';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx + 12, ry + 12, 0, 0, Math.PI * 2);
      ctx.fill();

      // Oval Branca Principal
      ctx.fillStyle = '#eef1f6';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Texto "Viação" Pequeno
      ctx.fillStyle = '#111318';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Viação', -90, -25);

      // Texto "MIMO" Gigante em Negrito
      ctx.font = '900 68px "Times New Roman", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('MIMO', 10, 35);
      ctx.restore();

      // Prefixo da Frota: 4120
      ctx.fillStyle = '#eef1f6';
      ctx.font = 'bold 32px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('4120', 50, 130);

      // Selo de Qualidade ISO 9001 e Registro ARTESP na Lateral Dianteira
      ctx.fillStyle = '#eef1f6';
      ctx.fillRect(490, 100, 42, 38);
      ctx.fillStyle = '#005b9e';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ISO 9001', 511, 122);
      ctx.fillText('ARTESP', 511, 134);

      return liveryMaterial(fitAboveArches(canvas, 6));
    }
    default:
      return undefined;
  }
}

export function busLiveryMaterial(liveryId: number, cache: THREE.MeshStandardMaterial[]): THREE.MeshStandardMaterial | undefined {
  const cached = cache[liveryId];
  if (cached) return cached;

  const parody = BUS_PARODIES[liveryId - ORIGINAL_PAINT.length];
  const material = parody ? drawParody(parody) : drawOriginal(liveryId);
  if (material) cache[liveryId] = material;
  return material;
}

