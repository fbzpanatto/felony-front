export function noise(ctx: CanvasRenderingContext2D, w: number, h: number, count: number, alpha: number, size: number) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w, y = Math.random() * h;
    const s = size * (0.4 + Math.random());
    ctx.fillStyle = 'rgba(255,255,255,' + (alpha * Math.random()).toFixed(3) + ')';
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = 'rgba(0,0,0,' + (alpha * Math.random()).toFixed(3) + ')';
    ctx.fillRect(w - x, h - y, s, s);
  }
}
