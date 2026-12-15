export const LAYER = {
  piso: 0,
  construcao: 1,
  mobiliario: 2,
  arvore: 3,
  superficie: 4,
  tronco: 6,
  detalhe: 7,
} as const;

export interface Rect {
  x: number;
  z: number;
  sx: number;
  sz: number;
}
