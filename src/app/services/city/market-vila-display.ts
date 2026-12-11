import { cached, Faces, type InteriorKind, type SignWord } from './building-kit';

function stockBox(f: Faces, x: number, width: number, y: number, height: number, front: number, depth: number, side = false): void {
  const l = x - width / 2, r = x + width / 2, t = y + height, back = front - depth;
  f.poly([[l, y, front], [r, y, front], [r, t, front], [l, t, front]]);
  if (depth > 0) f.poly([[l, t, front], [r, t, front], [r, t, back], [l, t, back]]);
  if (side) f.poly([[r, y, front], [r, y, back], [r, t, back], [r, t, front]]);
}

export function retailDisplay(kind: Exclude<InteriorKind, 'lobby'>, name: SignWord, side: number) {
  const id = `retail-display-${kind}-${name}-${side}`;
  const produce = name === 'MERCADO';
  const build = (items: boolean) => {
    const f = new Faces();
    const box = (item: boolean, x: number, w: number, y: number, h: number, z: number, d: number): void => {
      if (item === items) stockBox(f, x * side, w, y, h, z, d);
    };
    const shelf = (y: number, row: number, count: number, books = false): void => {
      box(false, 0, 0.94, y - 0.034, 0.034, 0.35, 0.28);
      for (let i = 0; i < count; i++) {
        const x = -0.35 + i * 0.7 / (count - 1) + (row % 2) * 0.035;
        const step = (i * 3 + row * 2) % 5;
        box(true, x, books ? 0.046 + step * 0.012 : 0.1 + step * 0.019, y, 0.07 + step * 0.027, 0.22 + step * 0.024, books ? 0.14 : 0);
      }
    };
    if (kind === 'books') {
      [0.17, 0.43, 0.69].forEach((y, row) => shelf(y, row, 4, true));
    } else if (kind === 'tables') {
      if (name === 'BAR' || name === 'LANCHES') {
        shelf(0.69, 1, 4);
        shelf(0.43, 2, 3);
        box(false, 0.11, 0.67, 0, 0.28, 0.87, 0.4);
        box(true, 0.28, 0.12, 0.28, 0.09, 0.78, 0.12);
      } else {
        const pizza = name === 'PIZZA';
        const x = pizza ? 0.13 : -0.16;
        shelf(pizza ? 0.51 : 0.64, 1, 4);
        box(false, x, pizza ? 0.55 : 0.36, 0.29, 0.036, 0.85, 0.42);
        box(false, x, 0.057, 0, 0.29, 0.69, 0.12);
        box(false, -x * 1.4, 0.15, 0.12, 0.044, 0.74, 0.23);
        box(false, -x * 1.6, 0.09, 0.11, 0.22, 0.56, 0.05);
        box(true, x + 0.04, pizza ? 0.2 : 0.077, 0.326, pizza ? 0.025 : 0.08, 0.74, 0.08);
      }
    } else if (kind === 'plants') {
      for (const [i, y] of [0.11, 0.31, 0.52].entries()) {
        const z = 0.91 - 0.25 * i;
        box(false, 0, 0.94 - 0.2 * i, y - 0.095, 0.095, z, 0.26);
        for (const x of [-0.2, 0.04, 0.25]) {
          if (items) {
            const mid = (x - i * 0.02) * side;
            f.poly([[mid - 0.064, y, z - 0.15], [mid + 0.064, y, z - 0.15], [mid, y + 0.16, z - 0.22]]);
            f.poly([[mid - 0.058, y + 0.055, z - 0.18], [mid + 0.062, y + 0.055, z - 0.18], [mid + 0.04 * side, y + 0.19, z - 0.24]]);
          }
        }
      }
    } else {
      const counter = kind === 'counter';
      shelf(counter ? 0.68 : 0.48, 0, produce ? 3 : 2);
      if (!counter && !produce) {
        shelf(0.72, 1, 2);
        shelf(0.23, 2, 2);
      } else {
        const y = counter ? 0.23 : 0.15;
        box(false, -0.04, 0.83, 0.02, y, 0.89, 0.41);
        if (items) for (let i = 0; i < (counter ? 2 : 5); i++) {
          const x = (-0.34 + i * (counter ? 0.39 : 0.15)) * side;
          const z = 0.8 - (i % 2) * 0.1;
          const w = counter ? 0.13 : 0.041;
          const tip = [x + 0.018 * side, y + 0.115, z - 0.055] as const;
          const mid = [x, y + 0.03, z + 0.025] as const;
          f.poly([[x - w, y + 0.025, z], mid, tip]);
          f.poly([mid, [x + w, y + 0.025, z - 0.02], tip]);
        }
      }
    }
    return f.build();
  };
  return [cached(`${id}-furniture`, () => build(false)), cached(`${id}-items`, () => build(true))] as const;
}

export function marketShelves(side: boolean) {
  return cached(`market-vila-shelves-${side}`, () => {
    const f = new Faces();
    for (const y of [0.27, 0.86, 1.45]) stockBox(f, 0, 0.93, y, 0.08, 0.06, 0.22);
    for (const x of [-0.45, -0.13, 0.18, 0.45]) stockBox(f, x, 0.019, 0, 1.83, 0.025, 0.18);
    for (const x of [-0.3, 0, 0.3]) stockBox(f, x, 0.28, 0.025, side ? 0.25 : 0.29, 0.61, 0.36, true);
    return f.build();
  });
}

export function marketPackages(side: boolean) {
  return cached(`market-vila-packages-${side}`, () => {
    const f = new Faces();
    const shelves = side ? [0.35, 0.94, 1.53] : [0.35, 0.94];
    shelves.forEach((y, row) => {
      for (let i = 0; i < (side ? 5 : 4); i++) {
        const x = -0.36 + i * (side ? 0.172 : 0.224) + (row % 2) * 0.024;
        stockBox(f, x, 0.068 + i % 3 * 0.018, y, 0.19 + (i + 2 * row) % 4 * 0.052, 0.025, 0.14);
      }
    });
    for (const x of [-0.3, 0, 0.3]) {
      f.poly([[x - 0.034, 0.09, 0.613], [x + 0.034, 0.09, 0.613], [x + 0.034, 0.16, 0.613], [x - 0.034, 0.16, 0.613]]);
    }
    return f.build();
  });
}

export function marketFruit(side: boolean, middle: boolean) {
  return cached(`market-vila-fruit-${side}-${middle}`, () => {
    const f = new Faces();
    for (const bin of middle ? [0] : [-0.3, 0.3]) {
      for (let i = 0; i < 6; i++) {
        const row = Math.floor(i / 3);
        const x = bin + (i % 3 - 1) * 0.065 + row * 0.027;
        const y = (side ? 0.23 : 0.27) + row * 0.075;
        const z = 0.55 - row * 0.13;
        const size = 0.022 + i % 3 * 0.0025;
        const a = [x - size, y + 0.035, z] as const;
        const b = [x + size, y + 0.035, z] as const;
        const c = [x, y + 0.025, z + 0.07] as const;
        const top = [x, y + 0.117, z] as const;
        f.poly([a, c, top]);
        f.poly([c, b, top]);
        if (!side) f.poly([b, [x, y + 0.045, z - 0.065], top]);
      }
    }
    return f.build();
  });
}
