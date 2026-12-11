export const LAYER = {
  piso: 0,
  construcao: 1,
  mobiliario: 2,
  arvore: 3,
  superficie: 4,
  tronco: 6,
  detalhe: 7,
} as const;

export type LayerId = (typeof LAYER)[keyof typeof LAYER];

export interface Rect {
  x: number;
  z: number;
  sx: number;
  sz: number;
}

/** A faixa de `depth` metros encostada na borda do retângulo, no eixo e no sentido dados. */
export function edgeRect(r: Rect, depth: number, axis: 'x' | 'z', dir: number): Rect {
  return axis === 'x'
    ? { x: r.x + (dir * (r.sx - depth)) / 2, z: r.z, sx: depth, sz: r.sz }
    : { x: r.x, z: r.z + (dir * (r.sz - depth)) / 2, sx: r.sx, sz: depth };
}

/** O que sobra do retângulo depois de tirar `depth` metros da borda (o oposto de `edgeRect`). */
export function restRect(r: Rect, depth: number, axis: 'x' | 'z', dir: number): Rect {
  return axis === 'x'
    ? { x: r.x - (dir * depth) / 2, z: r.z, sx: r.sx - depth, sz: r.sz }
    : { x: r.x, z: r.z - (dir * depth) / 2, sx: r.sx, sz: r.sz - depth };
}
