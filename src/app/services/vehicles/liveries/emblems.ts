export function drawPmespEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
    ctx.save();
    // Base Vermelha Exterior
    ctx.fillStyle = '#d91414';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Círculo Branco Interior
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
    ctx.fill();

    // Anel Vermelho Interno
    ctx.fillStyle = '#d91414';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.65, 0, Math.PI * 2);
    ctx.fill();

    // Estrela de 18 Pontas Amarela (Estrela da PMESP)
    ctx.fillStyle = '#ffdf00';
    const points = 18;
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const angle = (i * Math.PI) / points - Math.PI / 2;
      const dist = i % 2 === 0 ? r * 0.58 : r * 0.32;
      const px = cx + Math.cos(angle) * dist;
      const py = cy + Math.sin(angle) * dist;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Núcleo Azul Central
    ctx.fillStyle = '#002776';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Centro Branco
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

export function drawPmerjEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
    ctx.save();
    // 1. Coroa Dourada Superior
    ctx.fillStyle = '#ffc700';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.4, cy - r * 0.75);
    ctx.lineTo(cx - r * 0.5, cy - r * 1.1);
    ctx.lineTo(cx - r * 0.2, cy - r * 0.9);
    ctx.lineTo(cx, cy - r * 1.2);
    ctx.lineTo(cx + r * 0.2, cy - r * 0.9);
    ctx.lineTo(cx + r * 0.5, cy - r * 1.1);
    ctx.lineTo(cx + r * 0.4, cy - r * 0.75);
    ctx.closePath();
    ctx.fill();

    // 2. Brasão em Formato de Escudo
    ctx.fillStyle = '#d91414'; // Borda Vermelha
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.7, cy - r * 0.75);
    ctx.lineTo(cx + r * 0.7, cy - r * 0.75);
    ctx.lineTo(cx + r * 0.7, cy + r * 0.2);
    ctx.quadraticCurveTo(cx + r * 0.7, cy + r * 0.85, cx, cy + r * 1.05);
    ctx.quadraticCurveTo(cx - r * 0.7, cy + r * 0.85, cx - r * 0.7, cy + r * 0.2);
    ctx.closePath();
    ctx.fill();

    // Fundo Branco do Escudo Interior
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.54, cy - r * 0.62);
    ctx.lineTo(cx + r * 0.54, cy - r * 0.62);
    ctx.lineTo(cx + r * 0.54, cy + r * 0.18);
    ctx.quadraticCurveTo(cx + r * 0.54, cy + r * 0.72, cx, cy + r * 0.90);
    ctx.quadraticCurveTo(cx - r * 0.54, cy + r * 0.72, cx - r * 0.54, cy + r * 0.18);
    ctx.closePath();
    ctx.fill();

    // Ramos de Louro Verdes nas laterais internas
    ctx.fillStyle = '#008037';
    ctx.beginPath();
    ctx.arc(cx - r * 0.28, cy, r * 0.14, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.28, cy, r * 0.14, 0, Math.PI * 2);
    ctx.arc(cx - r * 0.32, cy + r * 0.3, r * 0.12, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.32, cy + r * 0.3, r * 0.12, 0, Math.PI * 2);
    ctx.fill();

    // Selo / Círculo Central Azul e Vermelho
    ctx.fillStyle = '#d91414';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0066cc';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.26, 0, Math.PI * 2);
    ctx.fill();

    // Estrela Branca Central
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    const points = 5;
    for (let i = 0; i < points * 2; i++) {
      const angle = (i * Math.PI) / points - Math.PI / 2;
      const dist = i % 2 === 0 ? r * 0.18 : r * 0.08;
      const px = cx + Math.cos(angle) * dist;
      const py = cy + Math.sin(angle) * dist;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

export function drawMercadoLivreLogo(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
    ctx.save();
    // 1. Círculo do Apertos de Mão (Azul/Roxo `#2d327d`)
    ctx.fillStyle = '#2d327d';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffe600';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
    ctx.fill();

    // Desenho vetorial estilizado das mãos se apertando
    ctx.strokeStyle = '#2d327d';
    ctx.lineWidth = r * 0.14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(cx - r * 0.5, cy - r * 0.1);
    ctx.lineTo(cx - r * 0.1, cy + r * 0.25);
    ctx.lineTo(cx + r * 0.2, cy + r * 0.05);

    ctx.moveTo(cx + r * 0.5, cy - r * 0.1);
    ctx.lineTo(cx + r * 0.1, cy + r * 0.25);
    ctx.lineTo(cx - r * 0.2, cy + r * 0.05);

    ctx.moveTo(cx - r * 0.25, cy - r * 0.25);
    ctx.quadraticCurveTo(cx, cy - r * 0.35, cx + r * 0.25, cy - r * 0.25);
    ctx.stroke();

    ctx.restore();
  }

export function drawBullHorns(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number = 1.0) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Sombra do conjunto dos chifres
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 4;

    // Chifre Esquerdo (Curvado para cima, elegante e afiado)
    ctx.beginPath();
    ctx.moveTo(-15, 5);
    ctx.bezierCurveTo(-45, 5, -85, -25, -80, -75);
    ctx.bezierCurveTo(-60, -45, -35, -10, -8, -5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffd700';
    ctx.stroke();

    // Chifre Direito (Curvado para cima, elegante e afiado)
    ctx.beginPath();
    ctx.moveTo(15, 5);
    ctx.bezierCurveTo(45, 5, 85, -25, 80, -75);
    ctx.bezierCurveTo(60, -45, 35, -10, 8, -5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.stroke();

    // Crânio / Cabeça central do Boi em Dourado
    ctx.beginPath();
    ctx.moveTo(-22, -4);
    ctx.lineTo(22, -4);
    ctx.lineTo(14, 35);
    ctx.lineTo(0, 50);
    ctx.lineTo(-14, 35);
    ctx.closePath();
    ctx.fillStyle = '#ffd700';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Olhos do Boi Bandido (Vermelhos em brasa)
    ctx.fillStyle = '#ff1111';
    ctx.beginPath();
    ctx.arc(-8, 12, 4, 0, Math.PI * 2);
    ctx.arc(8, 12, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

export function drawShopeeLogo(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number) {
    ctx.save();
    // Sacola Branca
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy - h * 0.35, w * 0.22, Math.PI, 0);
    ctx.lineWidth = w * 0.08;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(cx - w / 2, cy - h * 0.2, w, h * 0.7, 8);
    } else {
      ctx.rect(cx - w / 2, cy - h * 0.2, w, h * 0.7);
    }
    ctx.fill();

    // "S" vazado em laranja
    ctx.fillStyle = '#ee4d2d';
    ctx.font = `900 ${Math.floor(h * 0.55)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('S', cx, cy + h * 0.18);
    ctx.restore();
  }

export function drawLocalizaLogo(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number) {
    ctx.save();
    // Ícone de folha/asa em curvatura (Amarelo `#ffcc00` e Verde/Branco)
    ctx.fillStyle = '#ffcc00';
    ctx.beginPath();
    ctx.ellipse(cx - 30 * scale, cy, 25 * scale, 12 * scale, Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx - 20 * scale, cy + 5 * scale, 20 * scale, 8 * scale, Math.PI / 4, 0, Math.PI * 2);
    ctx.fill();

    // Texto "Localiza"
    ctx.fillStyle = '#ffffff';
    ctx.font = `italic 900 ${Math.floor(48 * scale)}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Localiza', cx, cy);
    ctx.restore();
  }
