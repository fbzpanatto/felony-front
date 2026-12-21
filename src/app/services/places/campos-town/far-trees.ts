import type { Tree } from './forest-planting';

export const FAR_TREES_URL = '/assets/places/campos-town/v1/far-trees.bin';

const BYTES = 20;

export interface FarTree {
  x: number;
  y: number;
  z: number;
  height: number;
  yaw: number;
  girth: number;
  model: number;
  r: number;
  g: number;
  b: number;
}

const byte = (value: number, scale: number) => Math.max(0, Math.min(255, Math.round(value * scale)));

export function encodeFarTrees(trees: Tree[]): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(trees.length * BYTES));
  trees.forEach((t, n) => {
    const o = n * BYTES;
    view.setFloat32(o, t.base.x, true);
    view.setFloat32(o + 4, t.base.y, true);
    view.setFloat32(o + 8, t.base.z, true);
    view.setUint16(o + 12, Math.min(65535, Math.round(t.height * 100)), true);
    view.setUint8(o + 14, Math.round(((t.yaw % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * 256) & 255);
    view.setUint8(o + 15, byte(t.girth ?? 1, 50));
    view.setUint8(o + 16, t.model);
    view.setUint8(o + 17, byte(t.tone.r, 80));
    view.setUint8(o + 18, byte(t.tone.g, 80));
    view.setUint8(o + 19, byte(t.tone.b, 80));
  });
  return view.buffer;
}

export function decodeFarTrees(buffer: ArrayBuffer): FarTree[] {
  if (buffer.byteLength % BYTES) throw Error('Campos far trees: corrupt file');
  const view = new DataView(buffer);
  return Array.from({ length: buffer.byteLength / BYTES }, (_, n) => {
    const o = n * BYTES;
    return {
      x: view.getFloat32(o, true),
      y: view.getFloat32(o + 4, true),
      z: view.getFloat32(o + 8, true),
      height: view.getUint16(o + 12, true) / 100,
      yaw: view.getUint8(o + 14) / 256 * 2 * Math.PI,
      girth: view.getUint8(o + 15) / 50,
      model: view.getUint8(o + 16),
      r: view.getUint8(o + 17) / 80,
      g: view.getUint8(o + 18) / 80,
      b: view.getUint8(o + 19) / 80,
    };
  });
}
