/**
 * NORMAL MAP a partir do diffuse: Sobel no brilho tratado como altura. O vidro escuro vira
 * vão rebaixado, peitoril/verga claros viram relevo saliente e a junta de tijolo vira sulco —
 * é o que dá profundidade à fachada sem um triângulo extra. `strength` na casa de 1,5-3.
 */
export function normalFromCanvas(src: HTMLCanvasElement, strength: number, scale = 1): HTMLCanvasElement {
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const flat = document.createElement('canvas');
  flat.width = w;
  flat.height = h;
  const fctx = flat.getContext('2d');
  const octx = out.getContext('2d');
  if (!fctx || !octx) return out;
  fctx.imageSmoothingEnabled = true;
  fctx.drawImage(src, 0, 0, w, h);
  const data = fctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    lum[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
  }
  const img = octx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = lum[y * w + (x > 0 ? x - 1 : x)];
      const r = lum[y * w + (x < w - 1 ? x + 1 : x)];
      const u = lum[(y > 0 ? y - 1 : y) * w + x];
      const d = lum[(y < h - 1 ? y + 1 : y) * w + x];
      const nx = (l - r) * strength;
      const ny = (u - d) * strength;
      const len = Math.sqrt(nx * nx + ny * ny + 1);
      const o = i * 4;
      img.data[o] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[o + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[o + 2] = (1 / len) * 0.5 * 255 + 127.5;
      img.data[o + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}
