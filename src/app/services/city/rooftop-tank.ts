import { Placer, tankFittings, tankGeo } from './building-kit';

export function rooftopTank(p: Placer, key: string, u: number, v: number, base: number, width: number, height: number): void {
  const spot = p.roof.place(u, v, width * 1.12, width, base, height * 1.06);
  if (!spot) return;
  const [x, z] = spot;
  p.piece(key === 'shopWood' ? 'tankWood' : key, tankGeo(), x, base, z, width, height, width, 0, 1);
  p.piece('tankFittings', tankFittings(), x, base, z, width, height, width, 0, 1);
}
